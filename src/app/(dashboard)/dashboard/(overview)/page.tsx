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
import Link from "next/link";
import {
  Calendar,
  Lock,
  Plus,
  Sparkles,
  BarChart3,
  AlertTriangle,
  Settings,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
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
import {
  calculateSavingsRate,
  formatRupiah,
} from "@/lib/financial-calculations";
import {
  MonthSelector,
  CreateMonthDialog,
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
  DashboardHubCard,
  WealthHeroCard,
  CashflowCockpitCard,
} from "@/components/features/dashboard";
import {
  BudgetCategoryList,
  type BudgetCategoryItem,
} from "@/components/features/categories";
import { QuickTransactionDrawer } from "@/components/features/transactions";
import { IncomeSection } from "@/components/features/incomes";
import { LiabilityTrackerCard } from "@/components/features/liabilities";
import { AiMonthlyReviewModal } from "@/components/features/ai";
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
    salaryBase > 0 ? Math.round((totalSpent / salaryBase) * 100) : 0;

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
      <div className="space-y-8 animate-in fade-in-50 duration-200">
        {/* 1. Header Ringkasan: Sapaan Personal & 2x2 Desktop Right Action Grid */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 border-b border-border/60 pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
              <Calendar className="size-3.5 text-foreground/70" />
              <span>
                {currentMonthDetail
                  ? currentMonthDetail.name
                  : "Belum Ada Bulan Aktif"}
              </span>
              <span className="text-border">•</span>
              {currentMonthDetail?.isClosed ? (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Lock className="size-3" />
                  Tutup Buku (Arsip)
                </span>
              ) : currentMonthDetail ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <span className="size-1.5 rounded-full bg-success" />
                  Aktif Berjalan
                </span>
              ) : (
                <span className="text-muted-foreground">Siap Dimulai</span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Halo, {firstName}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-xl leading-relaxed">
              Pantau pemasukan, pos belanja, dan tabungan Anda bulan ini.
            </p>
          </div>

          {/* Right Header Controls: Baris 1 Selector Bulan Lebar Ringkas, Baris 2 Tiga Action Buttons Simetris (Bagi 3) */}
          <div className="flex flex-col gap-2 w-full sm:w-[360px] shrink-0">
            {/* Baris 1: Selector Bulan (Lebar Penuh Anti-Truncate) */}
            <div className="w-full">
              <MonthSelector
                showCreateButton={false}
                months={monthsList}
                currentMonthId={currentMonthDetail?.id}
                isClosed={currentMonthDetail?.isClosed}
                defaultBaseSalary={defaultSalary}
                payday={setup?.payday}
              />
            </div>

            {/* Baris 2: 3 Action Buttons Simetris (Masing-masing 1/3 Lebar Baris 1) */}
            <div className="grid grid-cols-3 gap-2 w-full">
              {/* 1. Dialog Buat Bulan Baru (Single Plus) */}
              <CreateMonthDialog
                latestMonth={monthsList[0] ?? null}
                defaultBaseSalary={defaultSalary}
                payday={setup?.payday}
                trigger={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 px-2 rounded-xl gap-1 text-xs font-semibold w-full justify-center border-border/80 bg-background hover:bg-muted/50 text-foreground shadow-2xs"
                  >
                    <Plus className="size-3.5 text-success shrink-0" />
                    <span className="truncate">Bulan Baru</span>
                  </Button>
                }
              />

              {/* 2. Modal Evaluasi AI */}
              {currentMonthDetail ? (
                <AiMonthlyReviewModal
                  userId={userId}
                  monthId={currentMonthDetail.id}
                  monthName={currentMonthDetail.name}
                  isClosed={currentMonthDetail.isClosed}
                  sweptAmount={currentMonthDetail.sweptAmount}
                  totalIncome={salaryBase}
                  totalSpent={totalSpent}
                  categories={activeCategories}
                  trigger={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 px-2 rounded-xl gap-1 text-xs font-semibold border-warning/30 bg-warning/5 hover:bg-warning/10 text-foreground shadow-2xs w-full justify-center"
                    >
                      <Sparkles className="size-3.5 text-warning shrink-0" />
                      <span className="truncate">Evaluasi AI</span>
                    </Button>
                  }
                />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled
                  title="Buat siklus bulan terlebih dahulu untuk evaluasi AI"
                  className="h-9 px-2 rounded-xl gap-1 text-xs font-semibold border-border/60 bg-muted/20 text-muted-foreground/60 shadow-2xs w-full justify-center opacity-60 cursor-not-allowed"
                >
                  <Sparkles className="size-3.5 text-muted-foreground/60 shrink-0" />
                  <span className="truncate">Evaluasi AI</span>
                </Button>
              )}

              {/* 3. Drawer Catat Transaksi Cepat */}
              {currentMonthDetail &&
              !currentMonthDetail.isClosed &&
              quickCategories.length > 0 ? (
                <QuickTransactionDrawer
                  userId={userId}
                  monthId={currentMonthDetail.id}
                  isClosed={currentMonthDetail.isClosed}
                  cycle={currentMonthDetail.cycle}
                  categories={quickCategories}
                  trigger={
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 px-2 rounded-xl gap-1 font-semibold text-xs shadow-xs w-full justify-center bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      <Zap className="size-3.5 shrink-0" />
                      <span className="truncate">Transaksi</span>
                    </Button>
                  }
                />
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled
                  title={
                    !currentMonthDetail
                      ? "Buat siklus bulan terlebih dahulu untuk mencatat transaksi"
                      : currentMonthDetail.isClosed
                        ? "Siklus bulan telah diarsipkan"
                        : "Belum ada pos anggaran aktif"
                  }
                  className="h-9 px-2 rounded-xl gap-1 font-semibold text-xs shadow-xs w-full justify-center opacity-50 cursor-not-allowed border border-border/60 bg-muted/20 text-muted-foreground/60"
                >
                  <Zap className="size-3.5 shrink-0" />
                  <span className="truncate">Transaksi</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* 1b. Incomplete Setup Warning Card atau Zero-State Banner */}
        {isSetupIncomplete && (
          <div className="rounded-2xl border border-warning/40 bg-warning/5 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-warning">
                <AlertTriangle className="size-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-foreground">
                  Setup Keuangan Belum Lengkap
                </h3>
                <p className="text-xs text-muted-foreground max-w-xl leading-relaxed">
                  Anda belum mengatur gaji pokok default atau template pos
                  anggaran rutin. Lengkapi setup awal agar pembuatan siklus
                  bulanan terisi otomatis sesuai profil Anda.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                asChild
                size="sm"
                className="h-9 px-3.5 rounded-xl text-xs font-semibold gap-1.5"
              >
                <Link href="/onboarding">
                  <Sparkles className="size-3.5" />
                  <span>Lengkapi via Wizard</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 px-3.5 rounded-xl text-xs font-medium gap-1.5"
              >
                <Link href="/dashboard/settings">
                  <Settings className="size-3.5" />
                  <span>Buka Settings</span>
                </Link>
              </Button>
            </div>
          </div>
        )}

        {monthsList.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border/80 p-6 bg-muted/20 text-center space-y-3">
            <div className="mx-auto size-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Sparkles className="size-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-foreground">
                Mulai Siklus Anggaran Pertama Anda
              </h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Belum ada lembar kerja siklus bulanan di database. Klik tombol di
                bawah untuk membuat siklus bulan pertama Anda.
              </p>
            </div>
            <CreateMonthDialog
              defaultBaseSalary={defaultSalary}
              payday={setup?.payday}
              trigger={
                <Button
                  size="sm"
                  className="h-9 px-4 rounded-xl gap-1.5 font-medium"
                >
                  <Plus className="size-4" />
                  <span>Buat Lembar Bulan Pertama</span>
                </Button>
              }
            />
          </div>
        )}

        {/* 2. Tier 1: Full-Width Wealth Hero Card with Interactive Trajectory Chart */}
        <WealthHeroCard
          vault={activeVault}
          snapshotsByTimeframe={snapshotsData}
        />

        {/* 3. Tier 2: Full-Width Cashflow Cockpit Card */}
        <CashflowCockpitCard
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <DashboardHubCard
            icon={<Sparkles className="size-4 text-primary" />}
            title="Wishlist Barang Impian"
            description="Sisihkan tabungan secara bertahap untuk barang impian Anda."
            href="/dashboard/wishlists"
            linkText="Buka Hub"
          >
            {topWishlist ? (
              <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-3.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <AppCategoryIcon
                      iconKey={topWishlist.icon}
                      size="xs"
                      variant="inline"
                    />
                    <span>{topWishlist.name}</span>
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {topWishlist.progress.percentage}% Tercapai
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      topWishlist.progress.percentage >= 100
                        ? "bg-success"
                        : "bg-warning"
                    }`}
                    style={{
                      width: `${Math.min(100, topWishlist.progress.percentage)}%`,
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>Terkumpul: {formatRupiah(topWishlist.savedAmount)}</span>
                  <span>Target: {formatRupiah(topWishlist.targetAmount)}</span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border/60 bg-muted/15 p-3.5 text-xs text-muted-foreground">
                Belum ada barang impian aktif. Tambahkan target impian pertama
                Anda di halaman Wishlist.
              </div>
            )}
          </DashboardHubCard>

          <DashboardHubCard
            icon={<BarChart3 className="size-4 text-primary" />}
            title="Analitik & Historis Kas"
            description="Pantau kestabilan rasio tabungan, tren pengeluaran mingguan, dan proyeksi pelunasan cicilan Anda."
            href="/dashboard/analytics"
            linkText="Lihat Tren"
          >
            <div className="flex items-center justify-around gap-2 rounded-xl border border-border/60 bg-muted/20 p-3.5 text-center">
              <div>
                <span className="text-[11px] text-muted-foreground block">
                  Rasio Tabungan
                </span>
                <span className="text-base font-bold text-foreground tabular-nums">
                  {currentSavingsRate}%
                </span>
              </div>
              <div className="h-8 w-px bg-border/60" />
              <div>
                <span className="text-[11px] text-muted-foreground block">
                  Cicilan Aktif
                </span>
                <span className="text-base font-bold text-foreground tabular-nums">
                  {activeLiabilities.filter((l) => !l.isSettled).length} Pos
                </span>
              </div>
              <div className="h-8 w-px bg-border/60" />
              <div>
                <span className="text-[11px] text-muted-foreground block">
                  Ketahanan Darurat
                </span>
                <span className="text-base font-bold text-success tabular-nums">
                  {activeVault.safetyMonths.toLocaleString("id-ID")} Bln
                </span>
              </div>
            </div>
          </DashboardHubCard>
        </div>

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
