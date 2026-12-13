"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Sub-Second Transactions & Undo 5s (Fase B9 + R8)
 * ==============================================================================
 *
 * Mengelola seluruh mutasi pengeluaran harian (`transactions`) dengan integritas tinggi:
 * 1. `createTransaction`:
 *    - Validasi integer nominal > 0 dan format tanggal YYYY-MM-DD.
 *    - Validasi *Strict Month-Date Boundary* (`isDateWithinMonthCycle`).
 *    - Rekonsiliasi atomik terpusat via `executeCategoryTransactionTx` dengan
 *      row-level locking (`FOR UPDATE`) serta guard anti-overpayment bila pos
 *      terikat `liabilityId`.
 * 2. `softDeleteTransaction`:
 *    - Mengubah flag `isDeleted = true` untuk mendukung fitur Undo 5 detik.
 *    - Rekonsiliasi balik `liabilities.paidAmount` secara terkunci (`FOR UPDATE`).
 * 3. `restoreTransaction`:
 *    - Mengembalikan `isDeleted = false` saat pengguna menekan tombol Undo.
 *    - Rekonsiliasi ulang `liabilities.paidAmount` secara atomik.
 * 4. `hardDeleteExpiredTransactions`:
 *    - Membersihkan transaksi yang sudah di-soft-delete dan melewati window undo.
 */

import { eq, and, asc, desc, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  transactions,
  budgetCategories,
  months,
  liabilities,
  type Liability,
} from "@/db/schema";
import {
  createTransactionSchema,
  softDeleteTransactionSchema,
  restoreTransactionSchema,
  type CreateTransactionInput,
  type SoftDeleteTransactionInput,
  type RestoreTransactionInput,
} from "@/schemas/transaction.schema";
import { isConnectionError } from "@/lib/connection-error";
import {
  executeCategoryTransactionTx,
  getEffectiveFreeRemainingTx,
  stripLiabilityRefTags,
} from "@/lib/category-transaction-tx";
import { formatRupiah } from "@/lib/financial-calculations";
import {
  describeCycleDateError,
  isDateWithinMonthCycle,
} from "@/lib/month-cycle";
import { getMonthCycle } from "@/lib/queries/month-cycles";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import {
  getTransactionsByMonth,
  getTransactionsByCategory,
} from "@/lib/queries/transactions";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import { lockOpenMonth } from "@/lib/row-locks";
import type {
  ActionResponse,
  CreateTransactionResult,
  Transaction,
} from "@/types";

export { getTransactionsByMonth, getTransactionsByCategory };

/** Kolom pos anggaran + bulan induk yang dibutuhkan validasi `createTransaction`. */
const CATEGORY_WITH_MONTH = {
  categoryId: budgetCategories.id,
  name: budgetCategories.name,
  group: budgetCategories.group,
  liabilityId: budgetCategories.liabilityId,
  monthId: months.id,
  monthName: months.name,
  year: months.year,
  monthIndex: months.monthIndex,
  startDate: months.startDate,
  isClosed: months.isClosed,
};

/**
 * Mencari pos bernama & bergrup sama di bulan terbuka milik pengguna yang siklusnya memuat
 * `date` (audit No 25, Keputusan K2). `null` bila tidak ada, sehingga transaksi tetap ditolak
 * dengan pesan rentang siklus dan tetap tersimpan di antrean perangkat.
 */
async function findCategoryInCycleOfDate(
  userId: string,
  origin: { categoryId: string; name: string; group: string },
  date: string
) {
  const candidates = await db
    .select(CATEGORY_WITH_MONTH)
    .from(budgetCategories)
    .innerJoin(months, eq(budgetCategories.monthId, months.id))
    .where(
      and(
        eq(months.userId, userId),
        eq(months.isClosed, false),
        eq(budgetCategories.name, origin.name),
        ne(budgetCategories.id, origin.categoryId)
      )
    )
    // Siklus berbagi tanggal gajian (`lastEntryDate` = awal siklus berikutnya); pilih yang
    // terbaru agar hasilnya pasti, sama seperti pencatatan pada hari gajian.
    .orderBy(desc(months.year), desc(months.monthIndex), asc(budgetCategories.sortOrder));

  for (const category of candidates) {
    if (category.group !== origin.group) continue;
    const cycle = await getMonthCycle(db, userId, category);
    if (isDateWithinMonthCycle(date, cycle)) return { category, cycle };
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: createTransaction
   ══════════════════════════════════════════════════════════════════════════════ */

export async function createTransaction(
  input: CreateTransactionInput,
  explicitUserId?: string
): Promise<ActionResponse<CreateTransactionResult>> {
  try {
    const parsed = createTransactionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi data transaksi gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const cleanDescription = stripLiabilityRefTags(parsed.data.description);
    if (!cleanDescription) {
      return {
        success: false,
        error: "Keterangan transaksi tidak boleh kosong.",
        fieldErrors: {
          description: ["Keterangan transaksi tidak boleh kosong."],
        },
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
        // Sesi juga terbaca kosong saat server belum bisa menghubungi Supabase Auth,
        // jadi perangkat tidak boleh menganggap transaksinya ditolak.
        retryable: true,
      };
    }

    // 0. Pengiriman ulang dari perangkat: kembalikan transaksi yang sudah tersimpan,
    //    termasuk bila bulannya sudah ditutup setelah pengiriman pertama berhasil.
    if (parsed.data.clientId) {
      const [alreadySaved] = await db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, parsed.data.clientId),
            eq(transactions.userId, userId)
          )
        )
        .limit(1);
      if (alreadySaved) {
        let relocatedToMonth: string | undefined;
        if (alreadySaved.categoryId !== parsed.data.categoryId) {
          const [[savedCat], [originCat]] = await Promise.all([
            db
              .select({ monthId: months.id, monthName: months.name })
              .from(budgetCategories)
              .innerJoin(months, eq(budgetCategories.monthId, months.id))
              .where(
                and(
                  eq(budgetCategories.id, alreadySaved.categoryId),
                  eq(months.userId, userId)
                )
              )
              .limit(1),
            db
              .select({ monthId: months.id })
              .from(budgetCategories)
              .innerJoin(months, eq(budgetCategories.monthId, months.id))
              .where(
                and(
                  eq(budgetCategories.id, parsed.data.categoryId),
                  eq(months.userId, userId)
                )
              )
              .limit(1),
          ]);
          if (savedCat && (!originCat || savedCat.monthId !== originCat.monthId)) {
            relocatedToMonth = savedCat.monthName;
          }
        }
        return {
          success: true,
          data: relocatedToMonth
            ? { ...alreadySaved, relocatedToMonth }
            : alreadySaved,
        };
      }
    }

    // 1. Ambil pos anggaran beserta bulan induknya untuk validasi kepemilikan & batas tanggal
    const [originCategory] = await db
      .select(CATEGORY_WITH_MONTH)
      .from(budgetCategories)
      .innerJoin(months, eq(budgetCategories.monthId, months.id))
      .where(
        and(
          eq(budgetCategories.id, parsed.data.categoryId),
          eq(months.userId, userId)
        )
      )
      .limit(1);

    if (!originCategory) {
      return {
        success: false,
        error: "Pos anggaran tidak ditemukan atau bukan milik akun Anda.",
      };
    }

    let targetCategory = originCategory;
    let cycle = await getMonthCycle(db, userId, targetCategory);

    // Transaksi dari perangkat (`clientId`) bisa tertahan offline sampai siklus berganti.
    // Pindahkan ke pos bernama sama di siklus yang memuat tanggalnya (audit No 25, K2).
    if (
      parsed.data.clientId &&
      !isDateWithinMonthCycle(parsed.data.date, cycle)
    ) {
      const relocated = await findCategoryInCycleOfDate(
        userId,
        originCategory,
        parsed.data.date
      );
      if (relocated) {
        targetCategory = relocated.category;
        cycle = relocated.cycle;
      }
    }

    // 2. Validasi Strict Month-Date Boundary (sebelum cek arsip, agar transaksi offline
    //    yang tidak bisa dipindahkan mendapat pesan rentang siklus, bukan "bulan ditutup")
    if (!isDateWithinMonthCycle(parsed.data.date, cycle)) {
      const message = describeCycleDateError(
        parsed.data.date,
        targetCategory.monthName,
        cycle
      );
      return {
        success: false,
        error: message,
        fieldErrors: { date: [message] },
      };
    }

    if (targetCategory.isClosed) {
      return {
        success: false,
        error:
          "Tidak dapat mencatat pengeluaran pada siklus bulan yang telah ditutup (arsip).",
      };
    }

    // 3. Eksekusi mutasi atomik terpusat (insert transactions + update liabilities FOR UPDATE)
    const { transaction: createdTx } = await db.transaction(async (tx) => {
      await lockOpenMonth(tx, targetCategory.monthId, userId);
      return executeCategoryTransactionTx({
        tx,
        userId,
        categoryId: targetCategory.categoryId,
        amount: parsed.data.amount,
        date: parsed.data.date,
        description: cleanDescription,
        method: parsed.data.method,
        transactionId: parsed.data.clientId,
      });
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: {
        ...createdTx,
        // Audit U4: perangkat mengabarkan pengguna bahwa transaksinya masuk bulan lain.
        relocatedToMonth:
          targetCategory.monthId !== originCategory.monthId
            ? targetCategory.monthName
            : undefined,
      },
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat mencatat pengeluaran pada siklus bulan yang telah ditutup (arsip).",
        };
      }
      if (err.message === "LIABILITY_ALREADY_SETTLED") {
        return {
          success: false,
          error:
            "Cicilan pada pos ini sudah lunas. Tidak dapat mencatat pembayaran tambahan.",
        };
      }
      if (err.message === "LIABILITY_OVERPAYMENT") {
        return {
          success: false,
          error:
            "Nominal pengeluaran melebihi sisa pokok utang yang belum dibayar.",
        };
      }
    }
    console.error("Gagal mencatat transaksi pengeluaran:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyimpan transaksi pengeluaran.",
      retryable: isConnectionError(err),
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: softDeleteTransaction (Undo 5s Support)
   ══════════════════════════════════════════════════════════════════════════════ */

type TransactionTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockTransactionInOpenMonth(tx: TransactionTx, transactionId: string, userId: string) {
  const ownedTransaction = and(eq(transactions.id, transactionId), eq(transactions.userId, userId));
  const [location] = await tx
    .select({ monthId: budgetCategories.monthId })
    .from(transactions)
    .innerJoin(budgetCategories, eq(transactions.categoryId, budgetCategories.id))
    .where(ownedTransaction);
  if (!location) throw new Error("NOT_FOUND");

  // Penghapusan pos dapat memindahkan transaksi dalam bulan ini. Baca posnya kembali
  // setelah bulan terkunci, sebelum mengunci transaksi untuk Hapus/Undo yang idempoten.
  await lockOpenMonth(tx, location.monthId, userId);
  const [existing] = await tx
    .select({ txRow: transactions, category: budgetCategories })
    .from(transactions)
    .innerJoin(budgetCategories, eq(transactions.categoryId, budgetCategories.id))
    .where(and(ownedTransaction, eq(budgetCategories.monthId, location.monthId)))
    .for("update", { of: transactions });
  if (!existing) throw new Error("NOT_FOUND");
  return existing;
}

function paymentLiabilityId(linkedLiabilityId: string | null, description: string) {
  return linkedLiabilityId ?? description.match(/\[ref:liability:([0-9a-fA-F-]{36})\]\s*$/)?.[1];
}

export async function softDeleteTransaction(
  inputOrId: string | SoftDeleteTransactionInput,
  explicitUserId?: string
): Promise<ActionResponse<Transaction>> {
  try {
    const rawPayload =
      typeof inputOrId === "string"
        ? { transactionId: inputOrId }
        : inputOrId;

    const parsed = softDeleteTransactionSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "ID transaksi tidak valid.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const updatedTx = await db.transaction(async (tx) => {
      const existing = await lockTransactionInOpenMonth(tx, parsed.data.transactionId, userId);

      if (existing.txRow.isDeleted) {
        return existing.txRow;
      }

      const [softDeleted] = await tx
        .update(transactions)
        .set({
          isDeleted: true,
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, parsed.data.transactionId))
        .returning();

      const targetLiabilityId = paymentLiabilityId(existing.category.liabilityId, existing.txRow.description);

      if (targetLiabilityId) {
        const [liabilityRow] = await tx
          .select()
          .from(liabilities)
          .where(
            and(
              eq(liabilities.id, targetLiabilityId),
              eq(liabilities.userId, userId)
            )
          )
          .for("update");

        if (liabilityRow) {
          const nextPaid = Math.max(
            0,
            liabilityRow.paidAmount - existing.txRow.amount
          );
          const nextSettled = nextPaid >= liabilityRow.totalAmount;

          await tx
            .update(liabilities)
            .set({
              paidAmount: nextPaid,
              isSettled: nextSettled,
              updatedAt: new Date(),
            })
            .where(eq(liabilities.id, liabilityRow.id));
        }
      }

      return softDeleted;
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: updatedTx,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return {
        success: false,
        error: "Transaksi tidak ditemukan.",
      };
    }
    if (err instanceof Error && err.message === "MONTH_CLOSED") {
      return {
        success: false,
        error:
          "Tidak dapat menghapus transaksi pada siklus bulan yang telah ditutup.",
      };
    }
    console.error("Gagal menghapus transaksi:", err);
    return {
      success: false,
      error: "Gagal menghapus transaksi.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: restoreTransaction (Undo Action)
   ══════════════════════════════════════════════════════════════════════════════ */

/** Dilempar di dalam transaksi DB agar rollback, lalu diubah jadi pesan untuk pengguna. */
class RestoreOverpaymentError extends Error {
  readonly liabilityName: string;
  readonly paidAmount: number;
  readonly totalAmount: number;

  constructor(liability: Pick<Liability, "name" | "paidAmount" | "totalAmount">) {
    super("LIABILITY_RESTORE_OVERPAYMENT");
    this.liabilityName = liability.name;
    this.paidAmount = liability.paidAmount;
    this.totalAmount = liability.totalAmount;
  }
}

export async function restoreTransaction(
  inputOrId: string | RestoreTransactionInput,
  explicitUserId?: string
): Promise<ActionResponse<Transaction>> {
  try {
    const rawPayload =
      typeof inputOrId === "string"
        ? { transactionId: inputOrId }
        : inputOrId;

    const parsed = restoreTransactionSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "ID transaksi tidak valid.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const restoredTx = await db.transaction(async (tx) => {
      const existing = await lockTransactionInOpenMonth(tx, parsed.data.transactionId, userId);

      if (!existing.txRow.isDeleted) {
        return existing.txRow;
      }

      const { category, txRow } = existing;
      const targetLiabilityId = paymentLiabilityId(category.liabilityId, txRow.description);
      // Kunci pos Uang Bebas sebelum baris `liabilities` (urutan `months` → `budget_categories` → `liabilities`),
      // lalu pastikan utangnya masih ada sebelum mengecek kecukupan sisa Uang Bebas.
      const free =
        targetLiabilityId && category.group === "uang_bebas_tabungan"
          ? (
              await tx
                .select()
                .from(budgetCategories)
                .where(eq(budgetCategories.id, category.id))
                .for("update")
            )[0]
          : null;
      if (targetLiabilityId && category.group === "uang_bebas_tabungan" && !free) {
        throw new Error("NOT_FOUND");
      }

      // Audit No 5: kunci dan cek cicilan SEBELUM transaksi dipulihkan. Setelah transaksi
      // dihapus, pengguna bisa sudah membayar ulang; memulihkan transaksi lama lalu membuat
      // terbayar melebihi total utang (contoh: 400 rb dari 200 rb).
      const [liabilityRow] = targetLiabilityId
        ? await tx
            .select()
            .from(liabilities)
            .where(
              and(
                eq(liabilities.id, targetLiabilityId),
                eq(liabilities.userId, userId)
              )
            )
            .for("update")
        : [];

      if (targetLiabilityId && !liabilityRow) throw new Error("PAYMENT_LIABILITY_DELETED");

      if (free) {
        const remaining = await getEffectiveFreeRemainingTx(tx, free, free.monthId, userId);
        if (remaining < txRow.amount) throw new Error("INSUFFICIENT_FREE_BUDGET");
      }

      const nextPaid = liabilityRow
        ? liabilityRow.paidAmount + existing.txRow.amount
        : 0;
      if (liabilityRow && nextPaid > liabilityRow.totalAmount) {
        throw new RestoreOverpaymentError(liabilityRow);
      }

      const [restored] = await tx
        .update(transactions)
        .set({
          isDeleted: false,
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, parsed.data.transactionId))
        .returning();

      if (liabilityRow) {
        await tx
          .update(liabilities)
          .set({
            paidAmount: nextPaid,
            isSettled: nextPaid >= liabilityRow.totalAmount,
            updatedAt: new Date(),
          })
          .where(eq(liabilities.id, liabilityRow.id));
      }

      return restored;
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: restoredTx,
    };
  } catch (err) {
    if (err instanceof RestoreOverpaymentError) {
      return {
        success: false,
        error: `Transaksi ini tidak bisa dipulihkan: cicilan "${err.liabilityName}" sudah terbayar ${formatRupiah(err.paidAmount)} dari ${formatRupiah(err.totalAmount)}, jadi pembayarannya akan melebihi total utang.`,
      };
    }
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return {
        success: false,
        error: "Transaksi tidak ditemukan.",
      };
    }
    if (err instanceof Error && err.message === "MONTH_CLOSED") {
      return {
        success: false,
        error:
          "Tidak dapat memulihkan transaksi pada siklus bulan yang telah ditutup.",
      };
    }
    if (err instanceof Error && err.message === "PAYMENT_LIABILITY_DELETED") {
      return { success: false, error: "Pembayaran tidak bisa dipulihkan karena utangnya sudah dihapus." };
    }
    if (err instanceof Error && err.message === "INSUFFICIENT_FREE_BUDGET") {
      return {
        success: false,
        error:
          "Sisa Uang Bebas tidak cukup untuk memulihkan pembayaran ekstra ini.",
      };
    }
    console.error("Gagal memulihkan transaksi (Undo):", err);
    return {
      success: false,
      error: "Gagal memulihkan transaksi.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: hardDeleteExpiredTransactions (SC-16 Permanent Audit Trail)
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Invarian SC-16: Pertahankan soft-delete permanen (`isDeleted = true`) untuk kebutuhan
 * analitik dan jejak riwayat audit finansial tahunan (Zero Hard-Delete Invariant).
 * Record transaksi yang dihapus tidak dimusnahkan secara fisik dari database, melainkan
 * diarsipkan dengan status isDeleted = true secara permanen.
 */
export async function hardDeleteExpiredTransactions(
  retentionSeconds = 30,
  explicitUserId?: string
): Promise<ActionResponse<{ deletedCount: number; archivedCount: number }>> {
  try {
    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const cutoffDate = new Date(Date.now() - retentionSeconds * 1000);

    // Hitung record yang telah melewati window undo dan diarsipkan permanen
    const archivedRows = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.isDeleted, true),
          lt(transactions.updatedAt, cutoffDate)
        )
      );

    // Invarian SC-16: Record tidak dihapus secara fisik (DELETE) agar riwayat audit terjaga
    return {
      success: true,
      data: {
        deletedCount: 0,
        archivedCount: archivedRows.length,
      },
    };
  } catch (err) {
    console.error("Gagal mengarsipkan transaksi expired:", err);
    return {
      success: false,
      error: "Gagal memproses arsip jejak audit transaksi.",
    };
  }
}
