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
      <div className="flex flex-col gap-2 w-full sm:w-90 shrink-0">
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

        {/* Baris 2: 3 Action Buttons Simetris (Masing-masing 1/3 Lebar Baris 1) */}
        <div className="grid grid-cols-3 gap-2 w-full">
          {/* 1. Dialog Buat Bulan Baru (Single Plus) */}
          <CreateMonthDialog
            latestMonth={monthsList[0] ?? null}
            defaultBaseSalary={defaultSalary}
            payday={payday}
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
  );
}
