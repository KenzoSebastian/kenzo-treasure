import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  months,
  savingsAccount,
  userBudgetTemplates,
  users,
  type UserBudgetTemplate,
} from "@/db/schema";
import { DEFAULT_EMERGENCY_FUND_TARGET } from "@/lib/financial-calculations";
import { DEFAULT_PAYDAY } from "@/lib/month-cycle";
import { resolveAuthenticatedUserId } from "./months";

export interface UserFinanceSetup {
  name: string;
  defaultBaseSalary: number | null;
  payday: number;
  onboardingCompletedAt: Date | null;
  emergencyFundTarget: number;
  emergencyFundBalance: number;
  balance: number;
  templates: UserBudgetTemplate[];
  templatesCount: number;
  monthsCount: number;
}

/**
 * Mengambil seluruh daftar template pos anggaran milik pengguna.
 */
export async function getUserBudgetTemplates(
  explicitUserId?: string
): Promise<UserBudgetTemplate[]> {
  const userId = await resolveAuthenticatedUserId(explicitUserId);
  if (!userId) {
    return [];
  }

  // Error database dibiarkan terlempar (audit No 8): daftar kosong akan terlihat seperti
  // "belum punya template", padahal datanya gagal dibaca.
  return db
    .select()
    .from(userBudgetTemplates)
    .where(eq(userBudgetTemplates.userId, userId))
    .orderBy(
      asc(userBudgetTemplates.sortOrder),
      asc(userBudgetTemplates.createdAt)
    );
}

/**
 * Mengambil konfigurasi finansial dasar pengguna untuk halaman Pengaturan & Onboarding.
 *
 * `null` hanya berarti belum login. Error database dilempar (audit No 8), karena nilai cadangan
 * (gaji 0, tanggal gajian 1) akan tampil di form Pengaturan dan menimpa nilai asli saat disimpan.
 */
export async function getUserFinanceSetup(
  explicitUserId?: string
): Promise<UserFinanceSetup | null> {
  const userId = await resolveAuthenticatedUserId(explicitUserId);
  if (!userId) {
    return null;
  }

  const [[userRow], [savingsRow], templates, userMonths] = await Promise.all([
    db
      .select({
        fullName: users.fullName,
        email: users.email,
        defaultBaseSalary: users.defaultBaseSalary,
        payday: users.payday,
        onboardingCompletedAt: users.onboardingCompletedAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db
      .select()
      .from(savingsAccount)
      .where(eq(savingsAccount.userId, userId))
      .limit(1),
    db
      .select()
      .from(userBudgetTemplates)
      .where(eq(userBudgetTemplates.userId, userId))
      .orderBy(
        asc(userBudgetTemplates.sortOrder),
        asc(userBudgetTemplates.createdAt)
      ),
    db
      .select({ id: months.id })
      .from(months)
      .where(eq(months.userId, userId)),
  ]);

  return {
    name:
      userRow?.fullName ||
      userRow?.email?.split("@")[0] ||
      "Pengguna",
    defaultBaseSalary: userRow?.defaultBaseSalary ?? null,
    payday: userRow?.payday ?? DEFAULT_PAYDAY,
    onboardingCompletedAt: userRow?.onboardingCompletedAt ?? null,
    emergencyFundTarget:
      savingsRow?.emergencyFundTarget ?? DEFAULT_EMERGENCY_FUND_TARGET,
    emergencyFundBalance: savingsRow?.emergencyFundBalance ?? 0,
    balance: savingsRow?.balance ?? 0,
    templates,
    templatesCount: templates.length,
    monthsCount: userMonths.length,
  };
}
