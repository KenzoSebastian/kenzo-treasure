/**
 * ==============================================================================
 * Kenzo Treasury — Database Queries: Emergency Fund Vault & Savings (Fase B11)
 * ==============================================================================
 */

import { eq, desc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  savingsAccount,
  months,
  budgetCategories,
  wishlists,
} from "@/db/schema";
import {
  calculateSafetyMonths,
  DEFAULT_EMERGENCY_FUND_TARGET,
} from "@/lib/financial-calculations";
import { resolveAuthenticatedUserId } from "./months";
import type { ActionResponse, SavingsVaultSummary } from "@/types";

export const DEFAULT_MONTHLY_FIXED_EXPENSE = 0;

/**
 * Mengambil akun brankas tabungan & dana darurat pengguna (read-only)
 * beserta kalkulasi *Safety Months* terhadap biaya hidup wajib bulanan.
 */
export async function getSavingsAccount(
  explicitUserId?: string
): Promise<ActionResponse<SavingsVaultSummary>> {
  const userId = await resolveAuthenticatedUserId(explicitUserId);
  if (!userId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
    };
  }

  try {
    // Fungsi baca tidak pernah menulis (audit No 48). Baris brankas dibuat saat daftar/login,
    // onboarding, dan otomatis oleh `lockSavingsAccount` sebelum mutasi tabungan pertama.
    // Membaca `savings_account` dan `SUM(wishlists.saved_amount)` dalam 1 pernyataan SQL
    // (1 MVCC snapshot PostgreSQL) mencegah torn read saat mutasi wishlist berjalan bersamaan.
    const [[vaultRow], [latestMonth]] = await Promise.all([
      db
        .select({
          id: savingsAccount.id,
          balance: savingsAccount.balance,
          emergencyFundBalance: savingsAccount.emergencyFundBalance,
          emergencyFundTarget: savingsAccount.emergencyFundTarget,
          updatedAt: savingsAccount.updatedAt,
          wishlistSavingsBalance: sql<string>`coalesce((select sum(${wishlists.savedAmount}) from ${wishlists} where ${wishlists.userId} = ${userId} and ${wishlists.isPurchased} = false), 0)`,
        })
        .from(users)
        .leftJoin(savingsAccount, eq(savingsAccount.userId, users.id))
        .where(eq(users.id, userId))
        .limit(1),
      db
        .select({ id: months.id })
        .from(months)
        .where(eq(months.userId, userId))
        .orderBy(desc(months.year), desc(months.monthIndex))
        .limit(1),
    ]);

    const parsedWishlistSum = Number(vaultRow?.wishlistSavingsBalance ?? 0);
    const wishlistSavingsBalance = Number.isFinite(parsedWishlistSum)
      ? Math.max(0, Math.round(parsedWishlistSum))
      : 0;

    // Hitung biaya hidup wajib bulanan dari siklus bulan terbaru pengguna di DB
    let monthlyFixedExpense = DEFAULT_MONTHLY_FIXED_EXPENSE;

    if (latestMonth) {
      const categoriesList = await db
        .select({
          group: budgetCategories.group,
          targetBudget: budgetCategories.targetBudget,
        })
        .from(budgetCategories)
        .where(eq(budgetCategories.monthId, latestMonth.id));

      const fixedSum = categoriesList
        .filter((c) => c.group === "pos_wajib" || c.group === "kebutuhan")
        .reduce((sum, c) => sum + c.targetBudget, 0);

      if (fixedSum > 0) {
        monthlyFixedExpense = fixedSum;
      }
    }

    const freeSavingsBalance = vaultRow?.balance ?? 0;
    const emergencyFundBalance = vaultRow?.emergencyFundBalance ?? 0;
    const emergencyFundTarget =
      vaultRow?.emergencyFundTarget ?? DEFAULT_EMERGENCY_FUND_TARGET;

    const safetyResult = calculateSafetyMonths(
      emergencyFundBalance,
      monthlyFixedExpense,
      emergencyFundTarget
    );

    return {
      success: true,
      data: {
        id: vaultRow?.id ?? "",
        userId,
        freeSavingsBalance,
        emergencyFundBalance,
        wishlistSavingsBalance,
        emergencyFundTarget,
        totalVaultBalance:
          freeSavingsBalance + emergencyFundBalance + wishlistSavingsBalance,
        monthlyFixedExpense,
        safetyMonths: safetyResult.safetyMonths,
        percentageOfTarget: safetyResult.percentageOfTarget,
        isTargetReached: safetyResult.isTargetReached,
        updatedAt: vaultRow?.updatedAt ?? new Date(),
      },
    };
  } catch (err) {
    console.error("Gagal memuat brankas tabungan & dana darurat:", err);
    return {
      success: false,
      error: "Gagal memuat data brankas dana darurat.",
    };
  }
}
