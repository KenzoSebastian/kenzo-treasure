"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Budget Discipline & Savings Rate Trend (Tier 4)
 * ==============================================================================
 *
 * 2 Kolom:
 * - Kiri: Target vs Realisasi Anggaran per pos pada periode terpilih.
 * - Kanan: Tren Savings Rate (%) bulanan sepanjang tahun terpilih.
 */

import * as React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { Target, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import {
  formatRupiah,
  getBudgetStatusFromPercent,
} from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";
import type {
  CategoryDistributionItem,
  MonthlyCashflowPoint,
} from "@/types/analytics";
import type { ChartTooltipProps } from "@/types/chart";

export interface BudgetDisciplineSectionProps {
  budgetItems: CategoryDistributionItem[];
  monthlyCashflow: MonthlyCashflowPoint[];
  averageSavingsRate: number;
  selectedYear: number;
}

export function BudgetDisciplineSection({
  budgetItems,
  monthlyCashflow,
  averageSavingsRate,
  selectedYear,
}: BudgetDisciplineSectionProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = React.useState(false);

  React.useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(mediaQuery.matches);
    updatePreference();
    mediaQuery.addEventListener("change", updatePreference);
    return () => mediaQuery.removeEventListener("change", updatePreference);
  }, []);

  const activeBudgetItems = React.useMemo(
    () =>
      budgetItems
        .filter((b) => b.target > 0 || b.amount > 0)
        .sort((a, b) => {
          const ratioA = a.target > 0 ? a.amount / a.target : 0;
          const ratioB = b.target > 0 ? b.amount / b.target : 0;
          return ratioB - ratioA;
        }),
    [budgetItems]
  );

  const hasTrendData = monthlyCashflow.length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Kolom Kiri: Target vs Realisasi Anggaran */}
      <Card className="rounded-2xl bg-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Target className="size-4 text-primary" />
              <span>Target vs Realisasi Anggaran</span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Perbandingan pengeluaran aktual terhadap target tiap pos.
            </p>
          </div>
        </div>

        {activeBudgetItems.length === 0 ? (
          <div className="h-55 w-full rounded-xl border border-dashed border-border/70 bg-muted/15 flex flex-col items-center justify-center text-center px-4 gap-1.5">
            <p className="text-xs font-semibold text-foreground">
              Belum ada target pos anggaran
            </p>
            <p className="text-[11px] text-muted-foreground max-w-xs">
              Atur target anggaran di Dashboard agar perbandingan realisasi muncul di sini.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-65 overflow-y-auto pr-1">
            {activeBudgetItems.map((item) => {
              const usagePct =
                item.target > 0
                  ? Math.round((item.amount / item.target) * 100)
                  : item.amount > 0
                  ? 100
                  : 0;
              // Target 0 yang sudah dipakai juga lewat batas, sama dengan `getBudgetStatus`.
              const isOver = item.amount > item.target;
              // Batas 80% sama dengan kartu pos & Arus Kas (Keputusan K4).
              const isWarn =
                !isOver && getBudgetStatusFromPercent(usagePct) !== "healthy";

              return (
                <div
                  key={`${item.categoryId}-${item.categoryName}`}
                  className="space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 tabular-nums">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground min-w-0">
                      <AppCategoryIcon
                        iconKey={item.icon}
                        group={item.group}
                        size="xs"
                        variant="inline"
                        className="text-muted-foreground shrink-0"
                      />
                      <span className="min-w-0 wrap-anywhere">{item.categoryName}</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-muted-foreground">
                        {formatRupiah(item.amount)} / {formatRupiah(item.target)}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] px-1.5 py-0 rounded-full tabular-nums",
                          isOver
                            ? "border-destructive/30 bg-destructive/10 text-destructive"
                            : isWarn
                            ? "border-warning/40 bg-warning/15 text-foreground"
                            : "border-success/30 bg-success/10 text-success"
                        )}
                      >
                        {usagePct}%
                      </Badge>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
                        isOver
                          ? "bg-destructive"
                          : isWarn
                          ? "bg-warning"
                          : "bg-success"
                      )}
                      style={{ width: `${Math.min(100, Math.max(0, usagePct))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Kolom Kanan: Tren Rasio Tabungan (%) */}
      <Card className="rounded-2xl bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <TrendingUp className="size-4 text-success" />
              <span>Tren Rasio Tabungan ({selectedYear})</span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Persentase pemasukan yang tersisa setelah belanja setiap bulan.
            </p>
          </div>
          <Badge
            variant="outline"
            className="text-[10px] rounded-full border-success/30 bg-success/10 text-success tabular-nums shrink-0"
          >
            Rata-rata: {averageSavingsRate}%
          </Badge>
        </div>

        <div className="w-full h-55 sm:h-60">
          {!hasTrendData ? (
            <div className="h-full w-full rounded-xl border border-dashed border-border/70 bg-muted/15 flex flex-col items-center justify-center text-center px-4 gap-1.5">
              <p className="text-xs font-semibold text-foreground">
                Belum ada tren rasio tabungan
              </p>
              <p className="text-[11px] text-muted-foreground max-w-xs">
                Data rasio tabungan bulanan akan muncul setelah ada minimal satu siklus aktif.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyCashflow}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="savingsRateGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border)"
                  strokeOpacity={0.6}
                />
                <XAxis
                  dataKey="shortMonth"
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  dy={6}
                />
                <YAxis
                  width={54}
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<SavingsRateTooltip />} isAnimationActive={false} />
                {averageSavingsRate > 0 && (
                  <ReferenceLine
                    y={averageSavingsRate}
                    stroke="var(--muted-foreground)"
                    strokeDasharray="4 4"
                    strokeWidth={1.2}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="savingsRate"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#savingsRateGrad)"
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={200}
                  activeDot={{
                    r: 5,
                    fill: "var(--chart-1)",
                    stroke: "var(--card)",
                    strokeWidth: 2,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
    </div>
  );
}

function SavingsRateTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload as MonthlyCashflowPoint;

  return (
    <div className="rounded-xl border border-border bg-popover p-2.5 shadow-md text-xs space-y-1 min-w-45">
      <div className="font-semibold text-foreground border-b border-border/60 pb-1">
        {pt.monthName}
      </div>
      <div className="flex justify-between items-center gap-4">
        <span className="text-muted-foreground">Rasio Tabungan:</span>
        <span className="font-bold text-success tabular-nums">
          {pt.savingsRate}%
        </span>
      </div>
      <div className="flex justify-between items-center gap-4">
        <span className="text-muted-foreground">
          {pt.netSavings >= 0 ? "Surplus:" : "Defisit:"}
        </span>
        <span
          className={cn(
            "font-semibold tabular-nums",
            pt.netSavings >= 0 ? "text-foreground" : "text-destructive"
          )}
        >
          {formatRupiah(pt.netSavings)}
        </span>
      </div>
    </div>
  );
}
