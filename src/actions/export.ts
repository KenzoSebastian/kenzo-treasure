"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Action: Sovereign Financial Data Export (Fase B13)
 * ==============================================================================
 *
 * Menyediakan ekspor data mandiri untuk kedaulatan penuh data pengguna:
 * 1. Format `"csv"` (serta alias `"excel"` demi kompatibilitas): CSV rekap pos
 *    anggaran dan log transaksi aktif ber-BOM (`\uFEFF`) yang aman dibuka di
 *    aplikasi spreadsheet.
 * 2. Format `"json"`: Cadangan Data (JSON) lengkap milik pengguna, termasuk
 *    `savingsSnapshots` dan transaksi yang telah dihapus lunak (`isDeleted`).
 */

import { eq, asc, desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  savingsAccount,
  savingsSnapshots,
  months,
  incomes,
  liabilities,
  budgetCategories,
  transactions,
  wishlists,
  wishlistAllocations,
  userBudgetTemplates,
} from "@/db/schema";
import {
  buildCsvExportPayload,
  buildJsonBackupPayload,
} from "@/lib/export-builder";
import { getJakartaToday } from "@/lib/month-cycle";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import type {
  ActionResponse,
  ExportFormat,
  ExportFilePayload,
} from "@/types";

/**
 * Mengekspor data finansial pengguna:
 * - Mendukung pemanggilan:
 *   1. `exportFinancialData(userId, format)`
 *   2. `exportFinancialData(format)`
 */
export async function exportFinancialData(
  userIdOrFormat: string | ExportFormat,
  formatArg?: ExportFormat
): Promise<ActionResponse<ExportFilePayload>> {
  let format: ExportFormat = "json";
  let explicitUserId: string | undefined;

  if (
    userIdOrFormat === "csv" ||
    userIdOrFormat === "json" ||
    userIdOrFormat === "excel"
  ) {
    format = userIdOrFormat;
  } else {
    explicitUserId = userIdOrFormat;
    format = formatArg ?? "json";
  }

  const userId = await resolveAuthenticatedUserId(explicitUserId);
  if (!userId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
    };
  }

  try {
    const [
      [userProfile],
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

    const dateStamp = getJakartaToday();
    const exportedAt = new Date().toISOString();

    if (format === "json") {
      return {
        success: true,
        data: buildJsonBackupPayload({
          dateStamp,
          exportedAt,
          profile: userProfile ?? null,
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
        }),
      };
    }

    return {
      success: true,
      data: buildCsvExportPayload({
        dateStamp,
        exportedAt,
        months: userMonths,
        budgetCategories: allCategories,
        transactions: userTransactions,
      }),
    };
  } catch (err) {
    console.error("Gagal mengekspor data finansial:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyiapkan file ekspor data.",
    };
  }
}
