/**
 * ==============================================================================
 * Kenzo Treasury — Helper Kunci Utang/Cicilan (dipindah dari `actions/liabilities.ts`, F7)
 * ==============================================================================
 *
 * Berkas ini sengaja TIDAK memakai `"use server"`: helper di sini hanya dipanggil di dalam
 * transaksi milik server action `actions/liabilities.ts` dan tidak boleh menjadi endpoint
 * publik baru. Isi fungsi dipindah apa adanya; urutan kunci tidak berubah (lihat `row-locks.ts`).
 */

import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/db";
import { budgetCategories } from "@/db/schema";
import { getEffectiveFreeRemainingTx } from "@/lib/category-transaction-tx";
import {
  lockCategoriesWithLiability,
  lockUserBudget,
  lockOpenMonthsForUpdate,
} from "@/lib/row-locks";

export type LiabilityTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Helper internal: memeriksa syarat dua lapis Uang Bebas pada bulan terbuka
 * (`freeCategory.targetBudget >= requiredAmount` DAN `effectiveFreeRemaining >= requiredAmount`).
 */
export async function verifyAndLockFreeBudgetForLiability(
  tx: LiabilityTx,
  monthId: string,
  userId: string,
  requiredAmount: number
) {
  const [freeCategory] = await tx
    .select()
    .from(budgetCategories)
    .where(
      and(
        eq(budgetCategories.monthId, monthId),
        eq(budgetCategories.group, "uang_bebas_tabungan")
      )
    )
    .for("update");

  if (!freeCategory) {
    throw new Error("FREE_CATEGORY_NOT_FOUND");
  }

  const effectiveFreeRemaining = await getEffectiveFreeRemainingTx(
    tx,
    freeCategory,
    monthId,
    userId
  );

  if (
    freeCategory.targetBudget < requiredAmount ||
    effectiveFreeRemaining < requiredAmount
  ) {
    throw new Error("INSUFFICIENT_FREE_BUDGET");
  }

  return freeCategory;
}

/**
 * Helper internal (audit No 23): kunci untuk aksi yang mengubah pos cicilan dan pos Uang Bebas
 * sebuah utang di semua bulan terbuka (`updateLiability`, `deleteLiability`).
 *
 * Urutan: semua bulan terbuka `FOR UPDATE` (urut ID) → pos cicilan utang ini + pos Uang Bebas di
 * bulan-bulan tempat pos itu berada (urut ID) → baru kemudian baris utang oleh pemanggil.
 * Tanpa kunci bulan, aksi ini mengunci pos cicilan lalu pos Uang Bebas, sedangkan `deleteCategory`
 * mengunci bulan lalu semua pos bulan itu urut `sortOrder`; keduanya bisa saling menunggu.
 * `FOR UPDATE` (bukan `FOR SHARE`) karena aksi ini mengubah kuota pos: pencatatan dan Bayar
 * Cicilan di bulan-bulan itu menunggu sampai selesai, bukan membaca kuota setengah jadi.
 */
export async function lockLiabilityBudgetRows(
  tx: LiabilityTx,
  userId: string,
  liabilityId: string
): Promise<void> {
  await lockUserBudget(tx, userId);
  const openMonths = await lockOpenMonthsForUpdate(tx, userId);
  if (openMonths.length === 0) {
    await lockCategoriesWithLiability(tx, userId, [], liabilityId);
    return;
  }

  const linkedMonthIds = [
    ...new Set(
      (
        await tx
          .select({ monthId: budgetCategories.monthId })
          .from(budgetCategories)
          .where(
            and(
              eq(budgetCategories.liabilityId, liabilityId),
              inArray(
                budgetCategories.monthId,
                openMonths.map((month) => month.id)
              )
            )
          )
      ).map((row) => row.monthId)
    ),
  ];
  const freeCategoryIds =
    linkedMonthIds.length > 0
      ? (
          await tx
            .select({ id: budgetCategories.id })
            .from(budgetCategories)
            .where(
              and(
                inArray(budgetCategories.monthId, linkedMonthIds),
                eq(budgetCategories.group, "uang_bebas_tabungan")
              )
            )
        ).map((row) => row.id)
      : [];

  await lockCategoriesWithLiability(tx, userId, freeCategoryIds, liabilityId);
}
