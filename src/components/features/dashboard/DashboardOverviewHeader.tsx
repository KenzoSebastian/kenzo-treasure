/**
 * ==============================================================================
 * Kenzo Treasury — Header Ringkasan Dashboard Bulanan (dipindah dari `page.tsx`, F7)
 * ==============================================================================
 *
 * Sapaan personal, status siklus, pemilih bulan, dan tiga tombol aksi (Bulan Baru, Evaluasi AI,
 * Transaksi). Dipindah apa adanya dari halaman Dashboard; komponen ini tanpa hook sehingga tetap
 * dirender di server, dan semua data tetap dibaca oleh `page.tsx` lalu dikirim lewat props.
 * `QuickTransactionDrawer` di sini adalah tombol "Transaksi"; tombol melayang HP tetap di `page.tsx`.
 */

import { Calendar, Lock, Plus, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MonthSelector,
  CreateMonthDialog,
} from "@/components/features/months";
import type { BudgetCategoryItem } from "@/components/features/categories";
import {
  QuickTransactionDrawer,
  type QuickCategoryOption,
} from "@/components/features/transactions";
import { AiMonthlyReviewModal } from "@/components/features/ai";
import type { MonthSummary, MonthlyCycleDetail } from "@/types/month";

interface DashboardOverviewHeaderProps {
  userId?: string;
  firstName: string;
  currentMonthDetail: MonthlyCycleDetail | null;
  monthsList: MonthSummary[];
  defaultSalary: number;
  payday?: number;
  salaryBase: number;
  totalSpent: number;
  activeCategories: BudgetCategoryItem[];
  quickCategories: QuickCategoryOption[];
}

export function DashboardOverviewHeader({
  userId,
  firstName,
  currentMonthDetail,
  monthsList,
  defaultSalary,
  payday,
  salaryBase,
  totalSpent,
  activeCategories,
  quickCategories,
}: DashboardOverviewHeaderProps) {
  return (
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
              Sudah Ditutup
            </span>
          ) : currentMonthDetail ? (
            <span className="font-semibold text-success">Aktif</span>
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

      {/* Right Header Controls: Baris 1 Selector Bulan, Baris 2 Tiga Action Buttons */}
      <div className="flex flex-col gap-2 w-full sm:w-96 shrink-0">
        {/* Baris 1: Selector Bulan (Lebar Penuh Anti-Truncate) */}
        <div className="w-full">
          <MonthSelector
            showCreateButton={false}
            months={monthsList}
            currentMonthId={currentMonthDetail?.id}
            isClosed={currentMonthDetail?.isClosed}
            defaultBaseSalary={defaultSalary}
            payday={payday}
          />
        </div>

        {/* Baris 2: 2 tombol sejajar + tombol utama full-width di < sm, 3 sejajar di sm+ */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full">
          {/* 1. Dialog Buat Bulan Baru */}
          <CreateMonthDialog
            latestMonth={monthsList[0] ?? null}
            defaultBaseSalary={defaultSalary}
            payday={payday}
            trigger={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-2.5 rounded-xl gap-1.5 text-xs font-semibold w-full justify-center bg-background hover:bg-muted/50 text-foreground"
              >
                <Plus className="size-3.5 text-success shrink-0" />
                <span>Bulan Baru</span>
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
                  className="h-9 px-2.5 rounded-xl gap-1.5 text-xs font-semibold bg-warning/10 hover:bg-warning/15 text-foreground w-full justify-center"
                >
                  <Sparkles className="size-3.5 text-warning shrink-0" />
                  <span>Evaluasi AI</span>
                </Button>
              }
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              title="Buat bulan terlebih dahulu untuk evaluasi AI"
              className="h-9 px-2.5 rounded-xl gap-1.5 text-xs font-semibold bg-muted/20 text-muted-foreground w-full justify-center cursor-not-allowed"
            >
              <Sparkles className="size-3.5 shrink-0" />
              <span>Evaluasi AI</span>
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
                  className="h-9 px-2.5 rounded-xl gap-1.5 font-semibold text-xs w-full justify-center col-span-2 sm:col-span-1"
                >
                  <Zap className="size-3.5 shrink-0" />
                  <span>Transaksi</span>
                </Button>
              }
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              title={
                !currentMonthDetail
                  ? "Buat bulan terlebih dahulu untuk mencatat transaksi"
                  : currentMonthDetail.isClosed
                    ? "Siklus bulan sudah ditutup"
                    : "Belum ada pos anggaran aktif"
              }
              className="h-9 px-2.5 rounded-xl gap-1.5 font-semibold text-xs w-full justify-center col-span-2 sm:col-span-1 cursor-not-allowed bg-muted/20 text-muted-foreground"
            >
              <Zap className="size-3.5 shrink-0" />
              <span>Transaksi</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
