/**
 * ==============================================================================
 * Kenzo Treasury — Dashboard Page (Server Component Orchestrator) (Fase F5–F16, R1–R10)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Berkas ini bertindak murni sebagai Server Component Orchestrator utama untuk
 * panel kerja bulanan:
 * - Membaca sesi terautentikasi ter-cache (`getCachedAuthenticatedSession`).
 * - Tidak memuat data finansial dummy/hardcoded; seluruh angka bersumber 100%
 *   dari database pengguna.
 * - Membungkus konten siklus bulan dengan `MonthNavigationProvider`, `Suspense`
 *   (`DashboardSkeleton`), dan `DashboardMonthShell` untuk pengalaman perpindahan
 *   bulan yang mulus tanpa layar beku.
 * - Menyajikan grid 2x2 simetris di kanan header desktop untuk kontrol siklus.
 */

import * as React from "react";
import { DashboardSkeleton } from "@/components/layout/DashboardSkeleton";
import { getCachedAuthenticatedSession } from "@/lib/queries/auth";
import { getUserFinanceSetup } from "@/lib/queries/settings";
import {
  getAllMonths,
  getActiveMonth,
  getMonthDetailById,
} from "@/lib/queries/months";
import { getLiabilities } from "@/lib/queries/liabilities";
import { getSavingsAccount } from "@/lib/queries/savings";
import { getWishlists } from "@/lib/queries/wishlists";
import { calculateSavingsRate } from "@/lib/financial-calculations";
import {
  MonthNavigationProvider,
  DashboardMonthShell,
} from "@/components/features/months";
import { getAllTimeframeSnapshots } from "@/lib/queries/savings-snapshots";
import {
  getMonthFallbackNotice,
  parseMonthSearchParam,
  type MonthSearchParam,
} from "@/lib/month-search-param";
import { assertLoaded, assertSessionReadable } from "@/lib/queries/assert-loaded";
import {
  WealthHeroCard,
  CashflowCockpitCard,
  DashboardOverviewHeader,
  DashboardSetupNotices,
  DashboardHubSection,
} from "@/components/features/dashboard";
import {
  BudgetCategoryList,
  type BudgetCategoryItem,
} from "@/components/features/categories";
import { QuickTransactionDrawer } from "@/components/features/transactions";
import { IncomeSection } from "@/components/features/incomes";
import { LiabilityTrackerCard } from "@/components/features/liabilities";
import type { SavingsVaultSummary } from "@/types/savings";
import type { AllTimeframeSnapshots } from "@/types/savings-snapshots";

interface DashboardPageProps {
  searchParams?: Promise<{
    // Next.js memberi array bila parameter diulang (`?month=a&month=b`).
    month?: string | string[];
  }>;
}

export default async function DashboardPage(props: DashboardPageProps) {
  const searchParams = await props.searchParams;
  // Divalidasi format UUID dulu agar `?month=` asal-asalan tidak sampai ke Postgres (audit UI No 58).
  const monthParam = parseMonthSearchParam(searchParams?.month);

  const sessionRes = await getCachedAuthenticatedSession();
  assertSessionReadable(sessionRes);
  const userId = sessionRes.success ? sessionRes.data.userId : undefined;
  const firstName = sessionRes.success
    ? sessionRes.data.name.split(" ")[0] || "Pengguna"
    : "Pengguna";

  return (
    <MonthNavigationProvider>
      <React.Suspense fallback={<DashboardSkeleton />}>
        <DashboardMonthContent
          userId={userId}
          firstName={firstName}
          monthParam={monthParam}
        />
      </React.Suspense>
    </MonthNavigationProvider>
  );
}

interface DashboardMonthContentProps {
  userId?: string;
  firstName: string;
  monthParam: MonthSearchParam;
}

async function DashboardMonthContent({
  userId,
  firstName,
  monthParam,
}: DashboardMonthContentProps) {
  const [monthsResult, liabilitiesRes, savingsRes, wishlistsRes, setup, snapshotsRes] =
    userId
      ? await Promise.all([
          getAllMonths(userId),
          getLiabilities(userId),
          getSavingsAccount(userId),
          getWishlists(userId),
          getUserFinanceSetup(userId),
          getAllTimeframeSnapshots(userId),
        ])
      : [
          { success: false as const, error: "" },
          { success: false as const, error: "" },
          { success: false as const, error: "" },
          { success: false as const, error: "" },
          null,
          null,
        ];

  // Data yang gagal dibaca tidak boleh tampil sebagai Rp 0 atau daftar kosong (audit No 8).
  // Error dilempar ke `error.tsx` segmen dashboard yang menampilkan tombol coba lagi.
  if (userId) {
    assertLoaded(monthsResult, liabilitiesRes, savingsRes, wishlistsRes);
  }

  const defaultSnapshots: AllTimeframeSnapshots = {
    daily: [],
    weekly: [],
    monthly: [],
    yearly: [],
  };
  const snapshotsData = snapshotsRes ?? defaultSnapshots;

  const monthsList =
    monthsResult.success && monthsResult.data ? monthsResult.data : [];

  let currentMonthDetail = null;
  let requestedMonthFound = false;
  if (userId) {
    if (monthParam.kind === "candidate") {
      // Query memfilter `userId`: bulan akun lain sama dengan "tidak ada" (Keputusan K7).
      const detailRes = await getMonthDetailById(monthParam.monthId, userId);
      if (detailRes.success && detailRes.data) {
        currentMonthDetail = detailRes.data;
        requestedMonthFound = true;
      }
    }
    if (!currentMonthDetail) {
      const activeRes = await getActiveMonth(userId);
      assertLoaded(activeRes);
      if (activeRes.success && activeRes.data) {
        currentMonthDetail = activeRes.data;
      }
    }
  }
  const monthFallbackNotice = getMonthFallbackNotice({
    param: monthParam,
    requestedMonthFound,
    hasFallbackMonth: currentMonthDetail !== null,
  });

  const defaultSalary = setup?.defaultBaseSalary ?? 0;
  const isSetupIncomplete =
    monthsList.length === 0 &&
    (setup?.defaultBaseSalary === null || (setup?.templatesCount ?? 0) === 0);

  const salaryBase = currentMonthDetail ? currentMonthDetail.totalIncome : 0;
  const totalSpent = currentMonthDetail ? currentMonthDetail.totalSpent : 0;
  // Selisih bertanda dari `calculateNetCashflow` (lewat query); defisit tampil minus.
  const remainingCash = currentMonthDetail ? currentMonthDetail.netCashflow : 0;
  const usageRatio =
    salaryBase > 0
      ? Math.round((totalSpent / salaryBase) * 100)
      : totalSpent > 0
        ? 100
        : 0;

  const baseSalary =
    currentMonthDetail?.incomes?.find((inc) => inc.isBaseSalary)?.amount ?? 0;
  const additionalIncomes =
    currentMonthDetail?.incomes
      ?.filter((inc) => !inc.isBaseSalary)
      .reduce((sum, inc) => sum + inc.amount, 0) ?? 0;

  const activeCategories: BudgetCategoryItem[] = currentMonthDetail
    ? currentMonthDetail.categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        icon: cat.icon || "wallet",
        group: cat.group,
        liabilityId: cat.liabilityId,
        isTemporary: cat.isTemporary,
        target: cat.targetBudget,
        spent: cat.spentAmount,
        remaining: cat.remainingBudget,
        usagePercent:
          cat.targetBudget > 0
            ? Math.round((cat.spentAmount / cat.targetBudget) * 100)
            : 0,
        status: cat.status,
        isLocked: cat.group === "pos_wajib",
        transactions: cat.transactions,
      }))
    : [];

  const totalTargetWajib = activeCategories.reduce(
    (sum, c) => sum + c.target,
    0
  );

  const freeBudgetCategory = activeCategories.find(
    (cat) => cat.group === "uang_bebas_tabungan"
  );

  const paidLiabilityIds = activeCategories
    .filter(
      (cat) => cat.liabilityId && cat.spent >= cat.target && cat.target > 0
    )
    .map((cat) => cat.liabilityId!);
  // Total terbayar siklus ini per cicilan, agar tombol bayar hanya menagih sisanya (audit No 1).
  const paidThisCycleByLiabilityId = Object.fromEntries(
    activeCategories
      .filter((cat) => cat.liabilityId)
      .map((cat) => [cat.liabilityId!, cat.spent])
  );

  const activeLiabilities =
    liabilitiesRes.success && liabilitiesRes.data
      ? liabilitiesRes.data.items
      : [];

  const emptyVault: SavingsVaultSummary = {
    id: "empty-vault",
    userId: userId ?? "anonymous",
    freeSavingsBalance: 0,
    emergencyFundBalance: 0,
    wishlistSavingsBalance: 0,
    emergencyFundTarget: setup?.emergencyFundTarget ?? 0,
    totalVaultBalance: 0,
    percentageOfTarget: 0,
    isTargetReached: false,
    safetyMonths: 0,
    monthlyFixedExpense: 0,
    updatedAt: new Date(),
  };

  const activeVault =
    savingsRes.success && savingsRes.data ? savingsRes.data : emptyVault;

  const topWishlist =
    wishlistsRes.success && wishlistsRes.data.items.length > 0
      ? wishlistsRes.data.items[0]
      : null;

  const currentSavingsRate = currentMonthDetail
    ? calculateSavingsRate(
        currentMonthDetail.totalIncome,
        currentMonthDetail.netCashflow
      )
    : 0;

  const quickCategories = activeCategories
    .filter((c) => Boolean(c.id))
    .map((c) => ({
      id: c.id!,
      name: c.name,
      icon: c.icon,
      remaining: c.remaining,
      group: c.group,
      liabilityId: c.liabilityId,
    }));

  return (
    <DashboardMonthShell notice={monthFallbackNotice}>
      <div className="space-y-8">
        {/* 1. Header Ringkasan: Sapaan Personal & 2x2 Desktop Right Action Grid */}
        <DashboardOverviewHeader
          userId={userId}
          firstName={firstName}
          currentMonthDetail={currentMonthDetail}
          monthsList={monthsList}
          defaultSalary={defaultSalary}
          payday={setup?.payday}
          salaryBase={salaryBase}
          totalSpent={totalSpent}
          activeCategories={activeCategories}
          quickCategories={quickCategories}
        />

        {/* 1b. Incomplete Setup Warning Card atau Zero-State Banner */}
        <DashboardSetupNotices
          isSetupIncomplete={isSetupIncomplete}
          monthsCount={monthsList.length}
          defaultSalary={defaultSalary}
          payday={setup?.payday}
        />

        {/* 2. Tier 1: Full-Width Wealth Hero Card with Interactive Trajectory Chart */}
        <WealthHeroCard
          vault={activeVault}
          snapshotsByTimeframe={snapshotsData}
          openMonthRemainingCash={
            currentMonthDetail &&
            !currentMonthDetail.isClosed &&
            remainingCash > 0
              ? remainingCash
              : undefined
          }
        />

        {/* 3. Tier 2: Full-Width Cashflow Cockpit Card */}
        <CashflowCockpitCard
          hasMonth={Boolean(currentMonthDetail)}
          monthName={currentMonthDetail?.name}
          isClosed={currentMonthDetail?.isClosed}
          totalIncome={salaryBase}
          totalSpent={totalSpent}
          remainingCash={remainingCash}
          usageRatio={usageRatio}
          baseSalary={baseSalary}
          additionalIncomes={additionalIncomes}
        />

        {/* 3. Seksi Pemasukan: Gaji Pokok vs Freelance (Fase F10) */}
        <IncomeSection
          monthId={currentMonthDetail?.id}
          isClosed={currentMonthDetail?.isClosed}
          baseSalary={baseSalary}
          incomes={currentMonthDetail?.incomes}
          cycle={currentMonthDetail?.cycle}
        />

        {/* 4. Seksi Pos Anggaran & Sub-List Transaksi (Fase F7 & F9) */}
        <BudgetCategoryList
          categories={activeCategories}
          salaryBase={salaryBase}
          totalTarget={totalTargetWajib}
          monthId={currentMonthDetail?.id}
          isClosed={currentMonthDetail?.isClosed}
        />

        {/* 5. Seksi Tracking Cicilan / Utang Bertarget Lunas (Fase F11 & R8) */}
        <LiabilityTrackerCard
          liabilities={activeLiabilities}
          monthId={currentMonthDetail?.id}
          freeBudgetRemaining={freeBudgetCategory?.remaining}
          paidLiabilityIds={paidLiabilityIds}
          paidThisCycleByLiabilityId={paidThisCycleByLiabilityId}
          isClosed={currentMonthDetail?.isClosed}
        />

        {/* 6. Seksi Hub Sinking Fund & Analitik */}
        <DashboardHubSection
          topWishlist={topWishlist}
          currentSavingsRate={currentSavingsRate}
          activeLiabilities={activeLiabilities}
          activeVault={activeVault}
        />

        {/* Floating Quick Transaction Trigger untuk Mobile */}
        {currentMonthDetail && (
          <QuickTransactionDrawer
            userId={userId}
            monthId={currentMonthDetail.id}
            isClosed={currentMonthDetail.isClosed}
            cycle={currentMonthDetail.cycle}
            categories={quickCategories}
            floatingMobile
          />
        )}
      </div>
    </DashboardMonthShell>
  );
}
