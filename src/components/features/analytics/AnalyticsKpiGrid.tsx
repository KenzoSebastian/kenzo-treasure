"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Analytics KPI Grid (Tier 1 Rapor Cepat)
 * ==============================================================================
 *
 * Menampilkan 4 metrik ringkasan utama untuk tahun/periode terpilih:
 * 1. Rata-rata Savings Rate (%)
 * 2. Surplus Bersih Tahunan (Pemasukan - Pengeluaran)
 * 3. Rata-rata Belanja / Bulan (Burn Rate)
 * 4. Pos Pengeluaran Terbesar
 */

import * as React from "react";
import { Percent, TrendingUp, Flame, Award } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatRupiah } from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";
import type { CategoryDistributionItem, YearlyComparisonItem } from "@/types/analytics";

export interface AnalyticsKpiGridProps {
  selectedYear: number;
  yearSummary?: YearlyComparisonItem;
  topCategory?: CategoryDistributionItem | null;
}

export function AnalyticsKpiGrid({
  selectedYear,
  yearSummary,
  topCategory,
}: AnalyticsKpiGridProps) {
  const totalIncome = yearSummary?.totalIncome ?? 0;
  const totalExpense = yearSummary?.totalExpense ?? 0;
  const totalNetSavings = yearSummary?.totalNetSavings ?? 0;
  const averageSavingsRate = yearSummary?.averageSavingsRate ?? 0;
  const monthsCount = yearSummary?.monthsCount ?? 0;
  const avgMonthlyExpense =
    monthsCount > 0 ? Math.round(totalExpense / monthsCount) : 0;

  const isSurplus = totalNetSavings >= 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
      {/* 1. Rata-rata Rasio Tabungan */}
      <Card className="rounded-2xl bg-card p-4 sm:p-5 space-y-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-medium">Rata-rata Rasio Tabungan</span>
          <div className="size-7 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0">
            <Percent className="size-3.5" />
          </div>
        </div>
        <div className="text-2xl font-extrabold tracking-tight text-foreground tabular-nums">
          {averageSavingsRate}%
        </div>
        <p className="text-[11px] text-muted-foreground tabular-nums">
          {monthsCount > 0
            ? `Rata-rata dari ${monthsCount} siklus di ${selectedYear}`
            : `Belum ada siklus di ${selectedYear}`}
        </p>
      </Card>

      {/* 2. Surplus / Defisit Bersih Tahunan */}
      <Card className="rounded-2xl bg-card p-4 sm:p-5 space-y-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-medium">
            {isSurplus ? "Surplus Bersih" : "Defisit Bersih"} ({selectedYear})
          </span>
          <div
            className={cn(
              "size-7 rounded-lg flex items-center justify-center shrink-0",
              isSurplus
                ? "bg-success/10 text-success"
                : "bg-destructive/10 text-destructive"
            )}
          >
            <TrendingUp className="size-3.5" />
          </div>
        </div>
        <div
          className={cn(
            "text-xl xl:text-2xl font-extrabold tracking-tight tabular-nums wrap-break-word",
            isSurplus ? "text-success" : "text-destructive"
          )}
        >
          {isSurplus && totalNetSavings > 0
            ? `+${formatRupiah(totalNetSavings)}`
            : formatRupiah(totalNetSavings)}
        </div>
        <div className="space-y-0.5 text-[11px] text-muted-foreground tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span>Masuk</span>
            <span className="font-medium text-foreground">
              {formatRupiah(totalIncome)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Keluar</span>
            <span className="font-medium text-foreground">
              {formatRupiah(totalExpense)}
            </span>
          </div>
        </div>
      </Card>

      {/* 3. Rata-rata Belanja / Bulan */}
      <Card className="rounded-2xl bg-card p-4 sm:p-5 space-y-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-medium">Rata-rata Belanja / Bulan</span>
          <div className="size-7 rounded-lg bg-warning/10 text-warning flex items-center justify-center shrink-0">
            <Flame className="size-3.5" />
          </div>
        </div>
        <div className="text-xl xl:text-2xl font-extrabold tracking-tight text-foreground tabular-nums wrap-break-word">
          {formatRupiah(avgMonthlyExpense)}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Rata-rata pengeluaran bulanan
        </p>
      </Card>

      {/* 4. Pos Pengeluaran Terbesar */}
      <Card className="rounded-2xl bg-card p-4 sm:p-5 space-y-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-medium">Pos Terbesar</span>
          <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Award className="size-3.5" />
          </div>
        </div>
        {topCategory && topCategory.amount > 0 ? (
          <>
            <div
              title={topCategory.categoryName}
              className="text-xl font-extrabold tracking-tight text-foreground truncate"
            >
              {topCategory.categoryName}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {formatRupiah(topCategory.amount)} ({topCategory.percentageOfTotal}% dari belanja)
            </p>
          </>
        ) : (
          <>
            <div className="text-xl font-extrabold tracking-tight text-muted-foreground">
              Belum ada
            </div>
            <p className="text-[11px] text-muted-foreground">
              Belum ada transaksi tercatat
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
