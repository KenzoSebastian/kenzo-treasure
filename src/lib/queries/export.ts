/**
 * ==============================================================================
 * Kenzo Treasury — Query Baca: Data Ekspor & Cadangan Pengguna (PLANAUDITUI No 61)
 * ==============================================================================
 *
 * Sebelumnya seluruh query ini berada di server action `exportFinancialData`
 * (`src/actions/export.ts`), padahal aturan proyek memisahkan mutasi (`actions/`)
 * dari pembacaan (`lib/queries/`). Action kini hanya memeriksa sesi, memilih format,
 * dan menyusun berkas dari data yang dikembalikan fungsi ini.
 *
 * Biaya baca: 10 query berfilter pemilik (`users.id` / `user_id`) milik satu
 * akun, ditambah satu query pos anggaran berfilter `month_id` milik akun itu. Fungsi
 * hanya dipanggil saat pengguna menekan tombol ekspor, bukan di loader halaman.
 * Volumenya sebanding dengan riwayat satu akun pribadi.
 */

import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  budgetCategories,
  incomes,
  liabilities,
  months,
  savingsAccount,
  savingsSnapshots,
  transactions,
  userBudgetTemplates,
  users,
  wishlistAllocations,
  wishlists,
} from "@/db/schema";

/**
 * Seluruh baris milik `userId` yang masuk ke ekspor CSV dan Cadangan Data (JSON).
 * Semua query memfilter pemilik; pos anggaran dibatasi ke bulan milik pengguna.
 */
export async function getUserExportData(userId: string) {
  const [
    [profile],
    [savingsRow],
    userSnapshots,
    userMonths,
    userIncomes,
    userLiabilities,
    userTransactions,
    userWishlists,
    userAllocations,
    userTemplates,
  ] = await Promise.all([
    db.select().from(users).where(eq(users.id, userId)).limit(1),
    db
      .select()
      .from(savingsAccount)
      .where(eq(savingsAccount.userId, userId))
      .limit(1),
    db
      .select()
      .from(savingsSnapshots)
      .where(eq(savingsSnapshots.userId, userId))
      .orderBy(asc(savingsSnapshots.snapshotDate), asc(savingsSnapshots.createdAt)),
    db
      .select()
      .from(months)
      .where(eq(months.userId, userId))
      .orderBy(desc(months.year), desc(months.monthIndex)),
    db
      .select()
      .from(incomes)
      .where(eq(incomes.userId, userId))
      .orderBy(desc(incomes.date)),
    db
      .select()
      .from(liabilities)
      .where(eq(liabilities.userId, userId))
      .orderBy(asc(liabilities.createdAt)),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.date), desc(transactions.createdAt)),
    db
      .select()
      .from(wishlists)
      .where(eq(wishlists.userId, userId))
      .orderBy(desc(wishlists.createdAt)),
    db
      .select()
      .from(wishlistAllocations)
      .where(eq(wishlistAllocations.userId, userId))
      .orderBy(desc(wishlistAllocations.createdAt)),
    db
      .select()
      .from(userBudgetTemplates)
      .where(eq(userBudgetTemplates.userId, userId))
      .orderBy(asc(userBudgetTemplates.sortOrder)),
  ]);

  const monthIds = userMonths.map((m) => m.id);
  const allCategories =
    monthIds.length > 0
      ? await db
          .select()
          .from(budgetCategories)
          .where(inArray(budgetCategories.monthId, monthIds))
          .orderBy(asc(budgetCategories.sortOrder))
      : [];

  return {
    profile: profile ?? null,
    savingsAccount: savingsRow ?? null,
    savingsSnapshots: userSnapshots,
    budgetTemplates: userTemplates,
    months: userMonths,
    incomes: userIncomes,
    liabilities: userLiabilities,
    budgetCategories: allCategories,
    transactions: userTransactions,
    wishlists: userWishlists,
    wishlistAllocations: userAllocations,
  };
}
