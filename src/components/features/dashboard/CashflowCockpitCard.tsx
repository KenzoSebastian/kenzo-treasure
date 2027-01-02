"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Cashflow Cockpit Card (Tier 2 Full-Width Monthly Overview)
 * ==============================================================================
 *
 * Menampilkan ringkasan arus kas siklus berjalan dalam format kartu lebar penuh
 * (Full-Width Viewport-Fitted):
 * 1. Header: Nama Siklus, Status Siklus, Badge Status Kesehatan Anggaran.
 * 2. Headline: Sisa Kas Bulan Ini (pemasukan - belanja, bertanda): plus hijau, minus merah, tabular-nums.
 * 3. 2-Row Breakdown: Total Pemasukan vs Total Belanja aktual.
 * 4. Meter Progress Bar: Rasio penyerapan anggaran dan semantic financial advice.
 */

import * as React from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BUDGET_WARNING_PERCENT,
  formatRupiah,
  getBudgetStatusFromPercent,
} from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";

export interface CashflowCockpitCardProps {
  /** Apakah sudah ada siklus bulan aktif/terpilih */
  hasMonth?: boolean;
  /** Nama bulan siklus (misal: "November 2026") */
  monthName?: string;
  /** Status tutup buku siklus */
  isClosed?: boolean;
  /** Total seluruh pemasukan (gaji + freelance) */
  totalIncome: number;
  /** Total pengeluaran aktual terpakai */
  totalSpent: number;
  /** Sisa kas bulan ini (pemasukan - belanja), bertanda: negatif = defisit */
  remainingCash: number;
  /** Rasio penyerapan kas (%) */
  usageRatio: number;
  /** Gaji pokok rutin baseline */
  baseSalary?: number;
  /** Akumulasi pemasukan freelance */
  additionalIncomes?: number;
  /** Kelas styling tambahan */
  className?: string;
}

export function CashflowCockpitCard({
  hasMonth = true,
  monthName,
  isClosed = false,
  totalIncome,
  totalSpent,
  remainingCash,
  usageRatio,
  baseSalary,
  additionalIncomes,
  className,
}: CashflowCockpitCardProps) {
  // 1. Evaluasi Status Kesehatan Anggaran. Batas 80/100% dibaca dari satu sumber
  // (`getBudgetStatusFromPercent`, Keputusan K4) agar sama dengan kartu pos dan
  // Analitik. Belanja melebihi pemasukan selalu dihitung lewat batas (defisit).
  const healthStatus =
    totalSpent > totalIncome
      ? "overbudget"
      : getBudgetStatusFromPercent(usageRatio);
  let statusBadgeLabel = "Aman";
  let statusBadgeColor =
    "bg-success/10 text-success border-success/30";
  let statusBarColor = "bg-success";
  let statusAdvice =
    `Pengeluaran masih di bawah ${BUDGET_WARNING_PERCENT}% pemasukan bulan ini.`;

  if (!hasMonth) {
    statusBadgeLabel = "Belum Dimulai";
    statusBadgeColor =
      "bg-muted text-muted-foreground border-border";
    statusBarColor = "bg-muted";
    statusAdvice =
      "Buat siklus bulan pertama untuk mulai memantau arus kas bulanan.";
  } else if (healthStatus === "overbudget") {
    statusBadgeLabel = "Defisit";
    statusBadgeColor =
      "bg-destructive/10 text-destructive border-destructive/30";
    statusBarColor = "bg-destructive";
    statusAdvice =
      "Pengeluaran melebihi total pemasukan bulan ini.";
  } else if (healthStatus === "warning") {
    statusBadgeLabel = "Mendekati Batas";
    statusBadgeColor =
      "bg-warning/15 text-foreground border-warning/40";
    statusBarColor = "bg-warning";
    statusAdvice =
      `Pengeluaran sudah mencapai ${usageRatio}% pemasukan.`;
  }

  const progressPercent = Math.min(100, Math.max(0, usageRatio));

  return (
    <Card
      className={cn(
        "w-full rounded-2xl bg-card p-5 sm:p-6 relative overflow-hidden flex flex-col justify-between space-y-4",
        className
      )}
    >
      <div className="space-y-4 relative z-10">
        {/* Header Row: Nama Siklus & Badge Kesehatan */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ArrowLeftRight className="size-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block truncate">
                Arus Kas {monthName ?? "Bulan Ini"}
              </span>
              <span className="text-xs text-muted-foreground">
                {!hasMonth
                  ? "Belum Ada Siklus"
                  : isClosed
                    ? "Sudah Ditutup"
                    : "Aktif"}
              </span>
            </div>
          </div>

          <Badge
            variant="outline"
            className={cn(
              "rounded-full text-[11px] font-semibold px-2.5 py-0.5 shrink-0",
              statusBadgeColor
            )}
          >
            {statusBadgeLabel}
          </Badge>
        </div>

        {/* Headline: Sisa Kas Bulan Ini (pemasukan - belanja, bertanda) */}
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground block font-medium">
            Sisa Kas Bulan Ini
          </span>
          <div
            className={cn(
              "text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums",
              remainingCash > 0
                ? "text-success"
                : remainingCash < 0
                  ? "text-destructive"
                  : "text-foreground"
            )}
          >
            {remainingCash > 0 ? `+${formatRupiah(remainingCash)}` : formatRupiah(remainingCash)}
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {!hasMonth
              ? "Belum ada siklus bulan yang tercatat."
              : remainingCash < 0
                ? "Belanja bulan ini melebihi pemasukan."
                : isClosed
                  ? "Sisa akhir siklus yang tercatat pada bulan ini."
                  : "Pemasukan dikurangi belanja bulan ini (belum dipindah ke Brankas; sisa akhir masuk saat Tutup Buku)."}
          </p>
        </div>

        {/* Clean 2-Row Inflow vs Outflow Mini-Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {/* Row 1: Pemasukan Kas */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 p-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-6 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0">
                <ArrowDownLeft className="size-3.5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-semibold text-foreground block truncate">
                  Total Pemasukan
                </span>
                <span className="text-[11px] text-muted-foreground block truncate tabular-nums">
                  Gaji: {formatRupiah(baseSalary ?? totalIncome)}
                  {additionalIncomes ? ` • Tambahan: +${formatRupiah(additionalIncomes)}` : ""}
                </span>
              </div>
            </div>
            <span className="text-xs sm:text-sm font-bold text-foreground tabular-nums shrink-0">
              {formatRupiah(totalIncome)}
            </span>
          </div>

          {/* Row 2: Pengeluaran Kas */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 p-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-6 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                <ArrowUpRight className="size-3.5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-semibold text-foreground block truncate">
                  Total Belanja
                </span>
                <span className="text-[11px] text-muted-foreground block truncate tabular-nums">
                  Terserap {usageRatio}% dari pemasukan
                </span>
              </div>
            </div>
            <span className="text-xs sm:text-sm font-bold text-foreground tabular-nums shrink-0">
              {formatRupiah(totalSpent)}
            </span>
          </div>
        </div>
      </div>

      {/* Progress Bar & Advice */}
      <div className="pt-2 border-t border-border/60 space-y-1.5 relative z-10">
        <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Penyerapan Anggaran: {usageRatio}%</span>
          <span>Total Pemasukan: {formatRupiah(totalIncome)}</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
              statusBarColor
            )}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <p className="text-[11px] text-muted-foreground pt-0.5 leading-snug">
          {statusAdvice}
        </p>
      </div>
    </Card>
  );
}
