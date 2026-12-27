"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Finite Liabilities & Installment Tracker (Fase B7 + R8)
 * ==============================================================================
 *
 * Mengelola seluruh mutasi utang/cicilan bertarget lunas (`liabilities`):
 * 1. `createLiability`: Menambah pos cicilan bertarget baru + opsional membuat
 *    pos anggaran `pos_wajib` (`isTemporary = true`) di bulan berjalan dengan
 *    memotong kuota `Uang Bebas` apabila syarat dua lapis terpenuhi.
 * 2. `recordInstallmentPayment`: Mencatat pembayaran cicilan bulanan secara atomik:
 *    - Bila `monthId` disertakan, menyinkronkan ke `transactions` + `budget_categories`
 *      melalui helper atomik `executeCategoryTransactionTx` (`FOR UPDATE`).
 *    - Otomatis menandai `isSettled = true` jika `paidAmount >= totalAmount` dan
 *      menolak overpayment melebihi sisa pokok utang.
 * 3. `updateLiability`: Memperbarui parameter cicilan & menyinkronkan pos bulan aktif.
 */

import { eq, desc } from "drizzle-orm";
import { db } from "@/db";
import { liabilities, budgetCategories } from "@/db/schema";
import {
  createLiabilitySchema,
  recordInstallmentSchema,
  updateLiabilitySchema,
  deleteLiabilitySchema,
  type CreateLiabilityInput,
  type RecordInstallmentInput,
  type UpdateLiabilityInput,
  type DeleteLiabilityInput,
} from "@/schemas/liability.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import { isUniqueViolation } from "@/lib/connection-error";
import { formatRupiah } from "@/lib/financial-calculations";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import {
  getLiabilities,
  getLiabilityById,
  enrichLiabilityWithProgress,
} from "@/lib/queries/liabilities";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import { lockOpenMonthForUpdate, lockUserBudget } from "@/lib/row-locks";
import { verifyAndLockFreeBudgetForLiability } from "@/lib/liability-locks";
import { recordInstallmentPaymentTx } from "@/lib/liability-installment-tx";
import {
  updateLiabilityTx,
  deleteLiabilityTx,
  type DeleteLiabilityResult,
} from "@/lib/liability-mutations-tx";
import type { ActionResponse, LiabilityWithProgress } from "@/types";

export { getLiabilities, getLiabilityById };

export type { DeleteLiabilityResult };

// Helper kunci (`verifyAndLockFreeBudgetForLiability`, `lockLiabilityBudgetRows`) dan badan
// transaksi aksi besar dipindah ke `src/lib/liability-*.ts` (F7, K9) tanpa mengubah urutan kunci.

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: createLiability
   ══════════════════════════════════════════════════════════════════════════════ */

export async function createLiability(
  input: CreateLiabilityInput,
  explicitUserId?: string
): Promise<ActionResponse<LiabilityWithProgress>> {
  try {
    const parsed = createLiabilitySchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi data cicilan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
      };
    }

    const {
      name,
      totalAmount,
      monthlyPayment,
      totalMonths,
      paidAmount,
      icon,
      monthId,
      addToCurrentMonthBudget,
    } = parsed.data;
    const isSettled = paidAmount >= totalAmount;
    const normalizedIcon = resolveCategoryIconKey(icon, "pos_wajib", "liability");

    const allocatesToMonth = Boolean(
      monthId && addToCurrentMonthBudget && !isSettled
    );

    const created = await db.transaction(async (tx) => {
      await lockUserBudget(tx, userId);
      // Audit No 23: kunci bulan lebih dulu (`FOR UPDATE`, karena pos baru disisipkan dan kuota
      // Uang Bebas dipotong) sebelum pos Uang Bebas dikunci, sama dengan aksi pos lain.
      const targetMonth =
        allocatesToMonth && monthId
          ? await lockOpenMonthForUpdate(tx, monthId, userId)
          : null;

      const freeCategory = targetMonth
        ? await verifyAndLockFreeBudgetForLiability(tx, targetMonth.id, userId, monthlyPayment)
        : null;

      const [inserted] = await tx
        .insert(liabilities)
        .values({
          userId,
          name,
          icon: normalizedIcon,
          totalAmount,
          paidAmount,
          monthlyPayment,
          totalMonths:
            totalMonths ?? Math.ceil(Math.max(1, totalAmount / monthlyPayment)),
          isSettled,
        })
        .returning();

      // Jika diminta mengalokasikan langsung ke bulan berjalan yang terbuka
      if (targetMonth && freeCategory) {
        await tx
          .update(budgetCategories)
          .set({
            targetBudget: freeCategory.targetBudget - monthlyPayment,
            updatedAt: new Date(),
          })
          .where(eq(budgetCategories.id, freeCategory.id));

        const [lastCat] = await tx
          .select({ sortOrder: budgetCategories.sortOrder })
          .from(budgetCategories)
          .where(eq(budgetCategories.monthId, targetMonth.id))
          .orderBy(desc(budgetCategories.sortOrder))
          .limit(1);

        await tx.insert(budgetCategories).values({
          monthId: targetMonth.id,
          liabilityId: inserted.id,
          name: inserted.name,
          icon: normalizedIcon,
          group: "pos_wajib",
          targetBudget: inserted.monthlyPayment,
          isTemporary: true,
          sortOrder: (lastCat?.sortOrder ?? 0) + 1,
        });
      }

      return inserted;
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichLiabilityWithProgress(created),
    };
  } catch (err) {
    if (err instanceof Error) {
      if (
        err.message === "INSUFFICIENT_FREE_BUDGET" ||
        err.message === "FREE_CATEGORY_NOT_FOUND"
      ) {
        return {
          success: false,
          error:
            "Kuota atau sisa Uang Bebas bulan berjalan tidak mencukupi untuk menyerap cicilan bulanan ini. Matikan opsi alokasi bulan berjalan atau sesuaikan kuota Uang Bebas.",
        };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat mengalokasikan pos cicilan ke siklus bulan yang telah ditutup.",
        };
      }
      if (err.message === "MONTH_NOT_FOUND") {
        return {
          success: false,
          error: "Siklus bulan berjalan tidak ditemukan.",
        };
      }
    }
    console.error("Gagal membuat pos cicilan baru:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyimpan pos cicilan baru.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: recordInstallmentPayment
   ══════════════════════════════════════════════════════════════════════════════ */

export async function recordInstallmentPayment(
  inputOrLiabilityId: string | RecordInstallmentInput,
  amountArg?: number,
  transactionIdArg?: string | null,
  explicitUserId?: string
): Promise<ActionResponse<LiabilityWithProgress>> {
  let hasClientId = false;
  try {
    const rawPayload =
      typeof inputOrLiabilityId === "string"
        ? {
            liabilityId: inputOrLiabilityId,
            amount: amountArg,
            transactionId: transactionIdArg ?? null,
          }
        : inputOrLiabilityId;

    const parsed = recordInstallmentSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi nominal pembayaran cicilan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const {
      liabilityId,
      amount,
      monthId,
      method,
      description,
      date,
      isExtraPayment,
      clientId,
    } = parsed.data;
    hasClientId = Boolean(clientId);

    // Audit No 4: tanpa bulan, pembayaran tidak punya pos untuk dicatat, sehingga
    // `paidAmount` naik tanpa satu pun transaksi. Jalur lama `transactionId` juga dihapus
    // (review akhir PLANAUDITUANG): ia menaikkan `paidAmount` tanpa memeriksa transaksinya ada,
    // milik pengguna, atau sudah terhitung, sehingga 3 panggilan dengan UUID acak bisa melunasi utang.
    // Kolom `transactionId` di input kini diabaikan; pembayaran selalu lewat pos bulan.
    if (!monthId) {
      throw new Error("MONTH_REQUIRED");
    }

    const { liability: updatedRecord, isReplay } = await db.transaction((tx) =>
      recordInstallmentPaymentTx(tx, userId, {
        liabilityId,
        amount,
        monthId,
        method,
        description,
        date,
        isExtraPayment,
        clientId,
      })
    );

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichLiabilityWithProgress(updatedRecord),
      ...(isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (
      (err instanceof Error && err.message === "CLIENT_ID_CONFLICT") ||
      (hasClientId && isUniqueViolation(err))
    ) {
      return {
        success: false,
        error:
          "Pembayaran ini tidak cocok dengan catatan sebelumnya atau sudah diubah. Muat ulang halaman sebelum mencoba lagi.",
      };
    }
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND") {
        return {
          success: false,
          error: "Data cicilan tidak ditemukan atau bukan milik akun Anda.",
        };
      }
      if (err.message === "LIABILITY_ALREADY_SETTLED") {
        return {
          success: false,
          error: "Cicilan ini sudah lunas. Tidak dapat mencatat pembayaran lagi.",
        };
      }
      if (err.message === "LIABILITY_OVERPAYMENT") {
        return {
          success: false,
          error:
            "Nominal pembayaran melebihi sisa pokok cicilan yang belum dibayar.",
        };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat mencatat pembayaran cicilan pada siklus bulan yang telah ditutup.",
        };
      }
      if (err.message === "INVALID_CYCLE_DATE") {
        return {
          success: false,
          error:
            "Tanggal pembayaran harus berada di dalam rentang siklus bulan terpilih.",
        };
      }
      if (
        err.message === "INSUFFICIENT_FREE_BUDGET" ||
        err.message === "FREE_CATEGORY_NOT_FOUND"
      ) {
        return {
          success: false,
          error:
            "Pos cicilan belum tersedia di bulan berjalan dan kuota Uang Bebas tidak mencukupi untuk membuat pos otomatis.",
        };
      }
      if (err.message === "INSUFFICIENT_FREE_BUDGET_EXTRA") {
        return {
          success: false,
          error:
            "Sisa kuota Uang Bebas / Tabungan tidak mencukupi untuk melakukan pembayaran ekstra cicilan ini.",
        };
      }
      if (err.message === "INSTALLMENT_ALREADY_PAID_THIS_MONTH") {
        return {
          success: false,
          error:
            "Cicilan bulan ini sudah dibayar penuh. Gunakan opsi Bayar Ekstra untuk percepatan pelunasan.",
        };
      }
      if (err.message.startsWith("INSTALLMENT_EXCEEDS_DUE:")) {
        const due = Number(err.message.split(":")[1] ?? 0);
        return {
          success: false,
          error: `Sisa cicilan bulan ini tinggal ${formatRupiah(due)}. Untuk membayar lebih dari itu, gunakan Bayar Ekstra.`,
        };
      }
      if (err.message === "MONTH_REQUIRED") {
        return {
          success: false,
          error: "Buat bulan dulu sebelum mencatat pembayaran cicilan.",
        };
      }
    }
    console.error("Gagal mencatat pembayaran cicilan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat mencatat pembayaran cicilan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: updateLiability
   ══════════════════════════════════════════════════════════════════════════════ */

export async function updateLiability(
  inputOrId: string | UpdateLiabilityInput,
  data?: Partial<Omit<UpdateLiabilityInput, "liabilityId">>,
  explicitUserId?: string
): Promise<ActionResponse<LiabilityWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrId === "string"
        ? { liabilityId: inputOrId, ...(data ?? {}) }
        : inputOrId;

    const parsed = updateLiabilitySchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi pembaruan cicilan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const updated = await db.transaction((tx) =>
      updateLiabilityTx(tx, userId, parsed.data)
    );

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichLiabilityWithProgress(updated),
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND") {
        return {
          success: false,
          error: "Data cicilan tidak ditemukan.",
        };
      }
      if (err.message === "MONTHLY_EXCEEDS_TOTAL") {
        return {
          success: false,
          error: "Cicilan per bulan tidak boleh melebihi total kewajiban utang.",
        };
      }
      if (err.message.startsWith("TOTAL_LESS_THAN_PAID")) {
        const parts = err.message.split(":");
        const paid = parts[1] ? Number(parts[1]) : 0;
        return {
          success: false,
          error: `Total pokok utang tidak boleh lebih kecil dari nominal yang sudah dibayar (${formatRupiah(paid)}).`,
        };
      }
      if (
        err.message === "INSUFFICIENT_FREE_BUDGET" ||
        err.message === "FREE_CATEGORY_NOT_FOUND"
      ) {
        return {
          success: false,
          error:
            "Kenaikan cicilan bulanan melebihi sisa kuota Uang Bebas pada bulan berjalan.",
        };
      }
    }
    console.error("Gagal memperbarui data cicilan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat memperbarui data cicilan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: deleteLiability
   ══════════════════════════════════════════════════════════════════════════════ */


export async function deleteLiability(
  inputOrId: string | DeleteLiabilityInput,
  explicitUserId?: string
): Promise<ActionResponse<DeleteLiabilityResult>> {
  try {
    const rawPayload =
      typeof inputOrId === "string" ? { liabilityId: inputOrId } : inputOrId;

    const parsed = deleteLiabilitySchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi penghapusan cicilan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const result = await db.transaction((tx) =>
      deleteLiabilityTx(tx, userId, parsed.data)
    );

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return {
        success: false,
        error: "Data cicilan tidak ditemukan.",
      };
    }
    console.error("Gagal menghapus data cicilan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menghapus data cicilan.",
    };
  }
}
