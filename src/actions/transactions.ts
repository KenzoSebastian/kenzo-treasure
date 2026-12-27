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
 *
 * Transaksi yang dihapus tetap tersimpan permanen sebagai `isDeleted = true` (Invarian
 * SC-16). Aksi arsip `hardDeleteExpiredTransactions` yang tidak pernah dipanggil dihapus
 * di PLANAUDITUI F5.
 */

import { eq, and, asc, desc, ne } from "drizzle-orm";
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
import { lockCategoriesWithLiability, lockOpenMonth } from "@/lib/row-locks";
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
        .where(eq(transactions.id, parsed.data.clientId))
        .limit(1);
      if (alreadySaved) {
        if (alreadySaved.userId !== userId) {
          return {
            success: false,
            error: "ID transaksi tidak valid atau tidak dapat digunakan.",
          };
        }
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
        // Pastikan halaman dashboard menerima data terbaru bila respons kiriman pertama hilang (B3).
        revalidateDashboardRoutes();
        return {
          success: true,
          data: relocatedToMonth
            ? { ...alreadySaved, relocatedToMonth }
            : alreadySaved,
          isReplay: true,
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
    const { transaction: createdTx, isReplay } = await db.transaction(async (tx) => {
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
      ...(isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "CLIENT_ID_CONFLICT") {
        return {
          success: false,
          error: "ID transaksi tidak valid atau tidak dapat digunakan.",
        };
      }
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

/**
 * Menandai baris transaksi terhapus dan mengembalikan `liabilities.paidAmount` secara
 * atomik di dalam transaksi yang sudah mengunci bulan dan baris transaksi.
 */
async function softDeleteLockedTransactionTx(
  tx: TransactionTx,
  userId: string,
  existing: { txRow: Transaction; category: { liabilityId: string | null } }
): Promise<Transaction> {
  if (existing.txRow.isDeleted) {
    return existing.txRow;
  }

  const [softDeleted] = await tx
    .update(transactions)
    .set({
      isDeleted: true,
      updatedAt: new Date(),
    })
    .where(eq(transactions.id, existing.txRow.id))
    .returning();

  const targetLiabilityId = paymentLiabilityId(
    existing.category.liabilityId,
    existing.txRow.description
  );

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
      const existing = await lockTransactionInOpenMonth(
        tx,
        parsed.data.transactionId,
        userId
      );
      return softDeleteLockedTransactionTx(tx, userId, existing);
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
   2b. SERVER ACTION: cancelClientTransaction (B1, B2, R2)
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Membatalkan pengeluaran dari perangkat, entah kiriman pertamanya sudah sampai server
 * atau belum:
 * - Sudah ada di server -> jalur hapus yang sama dengan `softDeleteTransaction`
 *   (termasuk rekonsiliasi cicilan dan penolakan bulan tertutup).
 * - Belum ada di server -> tulis baris ber-ID sama yang langsung `isDeleted = true`
 *   tanpa menyentuh cicilan, sehingga kiriman pertama yang terlambat menemukan ID itu
 *   dan tidak mencatat pengeluaran aktif (R2).
 * - Pos bukan milik pengguna atau sudah tidak ada -> `never_saved` tanpa menulis apa pun.
 * - ID sudah dipakai akun lain -> ditolak.
 */
export async function cancelClientTransaction(
  input: CreateTransactionInput & { clientId: string },
  explicitUserId?: string
): Promise<ActionResponse<{ outcome: "deleted" | "never_saved" }>> {
  try {
    const parsed = createTransactionSchema.safeParse(input);
    if (!parsed.success || !parsed.data.clientId) {
      return {
        success: false,
        error:
          parsed.success
            ? "ID transaksi perangkat wajib diisi."
            : parsed.error.issues[0]?.message ?? "Validasi data pembatalan gagal.",
      };
    }

    const clientId = parsed.data.clientId;
    const cleanDescription = stripLiabilityRefTags(parsed.data.description);
    if (!cleanDescription) {
      return {
        success: false,
        error: "Keterangan transaksi tidak boleh kosong.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
        retryable: true,
      };
    }

    const cancelExistingRow = async (preloaded?: {
      id: string;
      userId: string;
    }): Promise<ActionResponse<{ outcome: "deleted" | "never_saved" }>> => {
      const row =
        preloaded ??
        (
          await db
            .select({ id: transactions.id, userId: transactions.userId })
            .from(transactions)
            .where(eq(transactions.id, clientId))
            .limit(1)
        )[0];

      if (!row) {
        return { success: true, data: { outcome: "never_saved" } };
      }
      if (row.userId !== userId) {
        return {
          success: false,
          error: "Transaksi tidak ditemukan atau bukan milik akun Anda.",
        };
      }

      try {
        await db.transaction(async (tx) => {
          const existing = await lockTransactionInOpenMonth(tx, clientId, userId);
          await softDeleteLockedTransactionTx(tx, userId, existing);
        });
      } catch (err) {
        if (err instanceof Error && err.message === "MONTH_CLOSED") {
          // Baca ulang status terbaru: bila sudah terhapus sebelum bulan ditutup, anggap idempoten.
          const [latest] = await db
            .select({ isDeleted: transactions.isDeleted })
            .from(transactions)
            .where(and(eq(transactions.id, clientId), eq(transactions.userId, userId)))
            .limit(1);
          if (latest?.isDeleted) {
            return { success: true, data: { outcome: "deleted" } };
          }
        }
        throw err;
      }

      revalidateDashboardRoutes();
      return { success: true, data: { outcome: "deleted" } };
    };

    // 1. Cek primary key `transactions.id` terlebih dahulu (1 lookup PK).
    const [existingRow] = await db
      .select({ id: transactions.id, userId: transactions.userId })
      .from(transactions)
      .where(eq(transactions.id, clientId))
      .limit(1);

    if (existingRow) {
      return await cancelExistingRow(existingRow);
    }

    // 2. Belum ada di server: cari pos asal milik pengguna (sama seperti `createTransaction`).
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
      // Pos mungkin baru dihapus permanen setelah transaksi sempat masuk dan dipindah ke pos lain.
      return await cancelExistingRow();
    }

    let targetCategory = originCategory;
    let cycle = await getMonthCycle(db, userId, targetCategory);

    if (!isDateWithinMonthCycle(parsed.data.date, cycle)) {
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

    // Jika di luar rentang siklus atau bulan sudah ditutup, kiriman terlambat akan ditolak
    // `createTransaction` juga. Pastikan saja barisnya tidak baru saja masuk sebelum tutup buku.
    if (!isDateWithinMonthCycle(parsed.data.date, cycle) || targetCategory.isClosed) {
      return await cancelExistingRow();
    }

    // 3. Kunci bulan -> pos (urutan kanonik sama dengan `createTransaction`), lalu tulis
    //    baris terhapus tanpa menyentuh cicilan. Bila kiriman pertama baru saja masuk
    //    bersamaan, rollback dan delegasikan ke jalur soft-delete agar urutan kunci aman.
    try {
      const outcome = await db.transaction(async (tx) => {
        await lockOpenMonth(tx, targetCategory.monthId, userId);
        const lockedRows = await lockCategoriesWithLiability(
          tx,
          userId,
          [targetCategory.categoryId],
          targetCategory.liabilityId
        );
        if (!lockedRows.some((row) => row.id === targetCategory.categoryId)) {
          throw new Error("RACE_EXISTS_ACTIVE");
        }

        const [inTxExisting] = await tx
          .select({ id: transactions.id, userId: transactions.userId, isDeleted: transactions.isDeleted })
          .from(transactions)
          .where(eq(transactions.id, clientId))
          .limit(1);

        if (inTxExisting) {
          if (inTxExisting.userId !== userId) {
            throw new Error("CLIENT_ID_CONFLICT");
          }
          if (inTxExisting.isDeleted) {
            return "deleted" as const;
          }
          throw new Error("RACE_EXISTS_ACTIVE");
        }

        const [inserted] = await tx
          .insert(transactions)
          .values({
            id: clientId,
            userId,
            categoryId: targetCategory.categoryId,
            amount: parsed.data.amount,
            date: parsed.data.date,
            description: cleanDescription,
            method: parsed.data.method,
            isDeleted: true,
          })
          .onConflictDoNothing({ target: transactions.id })
          .returning();

        if (!inserted) {
          throw new Error("RACE_EXISTS_ACTIVE");
        }
        return "never_saved" as const;
      });

      return { success: true, data: { outcome } };
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message === "RACE_EXISTS_ACTIVE" || err.message === "MONTH_CLOSED")
      ) {
        return await cancelExistingRow();
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof Error && err.message === "CLIENT_ID_CONFLICT") {
      return {
        success: false,
        error: "Transaksi tidak ditemukan atau bukan milik akun Anda.",
      };
    }
    if (err instanceof Error && err.message === "MONTH_CLOSED") {
      return {
        success: false,
        error:
          "Tidak dapat menghapus transaksi pada siklus bulan yang telah ditutup.",
      };
    }
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return { success: true, data: { outcome: "never_saved" } };
    }
    console.error("Gagal membatalkan transaksi perangkat:", err);
    return {
      success: false,
      error: "Gagal membatalkan transaksi.",
      retryable: isConnectionError(err),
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
