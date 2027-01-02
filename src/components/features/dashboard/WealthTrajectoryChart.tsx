"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Wealth Trajectory Chart Component (Fase 4)
 * ==============================================================================
 *
 * Visualisasi time-series akumulasi simpanan riil pengguna:
 * 1. Dual Mode Visualisasi: Area/Garis Halus (`line`) vs Volume Bar (`bar`).
 * 2. 4 Timeframe Fleksibel: Harian (30D), Mingguan (12W), Bulanan (12M), Tahunan (3Y).
 * 3. 2-Axis Dashed Crosshair: Garis putus-putus pada sumbu X & Y dengan proyeksi
 *    nilai nominal Rupiah saat kursor melayang (hover).
 * 4. Mobile Touch Ergonomics: Readout bar aktif saat jari melakukan drag sentuh.
 * 5. Invarian Tipografi: 100% sans-serif dengan `tabular-nums` (Zero monospace).
 */

import * as React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  type MouseHandlerDataParam,
} from "recharts";
import {
  TrendingUp,
  BarChart3,
  Calendar,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";
import { SlidingSegmentedControl } from "@/components/common/SlidingSegmentedControl";
import { formatRupiah } from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";
import type {
  AllTimeframeSnapshots,
  TimeframeOption,
  WealthSnapshotPoint,
} from "@/types/savings-snapshots";
import type { ChartTooltipProps } from "@/types/chart";

export interface WealthTrajectoryChartProps {
  /** Dataset lengkap 4 timeframe yang telah di-forward fill dari server */
  snapshotsByTimeframe: AllTimeframeSnapshots;
  /** Timeframe default yang aktif saat komponen pertama kali dimuat */
  initialTimeframe?: TimeframeOption;
  /** Kelas styling tambahan untuk wrapper */
  className?: string;
}

type ChartMode = "line" | "bar";

export function WealthTrajectoryChart({
  snapshotsByTimeframe,
  initialTimeframe = "monthly",
  className,
}: WealthTrajectoryChartProps) {
  const [timeframe, setTimeframe] =
    React.useState<TimeframeOption>(initialTimeframe);
  const [chartMode, setChartMode] = React.useState<ChartMode>("line");
  const [hoveredValue, setHoveredValue] = React.useState<number | null>(null);
  const [hoveredPoint, setHoveredPoint] =
    React.useState<WealthSnapshotPoint | null>(null);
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

  const activeData = React.useMemo(() => {
    return snapshotsByTimeframe[timeframe] || [];
  }, [snapshotsByTimeframe, timeframe]);

  const hasWealthData = React.useMemo(() => {
    return activeData.length > 0 && activeData.some((d) => d.totalWealth > 0);
  }, [activeData]);

  // Hitung min dan max domain Y untuk padding visual yang proporsional
  const { minDomain, maxDomain } = React.useMemo(() => {
    if (activeData.length === 0) {
      return { minDomain: 0, maxDomain: 10_000_000 };
    }
    const values = activeData.map((d) => d.totalWealth);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const padding = Math.max(500_000, Math.round((maxVal - minVal) * 0.15));
    return {
      minDomain: Math.max(0, minVal - padding),
      maxDomain: maxVal + padding,
    };
  }, [activeData]);

  // Handler interaksi mouse move untuk crosshair 2-axis.
  // Recharts 3 tidak lagi mengirim `activePayload` ke `onMouseMove` (dulu dibaca lewat
  // `any`, sehingga crosshair tidak pernah aktif). Titik aktif kini diambil dari
  // `activeTooltipIndex` pada data yang sedang ditampilkan (PLANAUDITUI No 63).
  const handleMouseMove = React.useCallback(
    (state: MouseHandlerDataParam) => {
      if (
        !state.isTooltipActive ||
        state.activeTooltipIndex === null ||
        state.activeTooltipIndex === undefined ||
        state.activeTooltipIndex === ""
      ) {
        setHoveredValue(null);
        setHoveredPoint(null);
        return;
      }
      const index = Number(state.activeTooltipIndex);
      const point = Number.isInteger(index) ? activeData[index] : undefined;
      if (!point) {
        setHoveredValue(null);
        setHoveredPoint(null);
        return;
      }
      setHoveredValue(point.totalWealth);
      setHoveredPoint(point);
    },
    [activeData]
  );

  const handleMouseLeave = React.useCallback(() => {
    setHoveredValue(null);
    setHoveredPoint(null);
  }, []);

  const formatYAxisTick = (val: number) => {
    if (val >= 1_000_000_000) {
      return `${(val / 1_000_000_000).toLocaleString("id-ID", {
        maximumFractionDigits: 1,
      })}M`;
    }
    if (val >= 1_000_000) {
      return `${(val / 1_000_000).toLocaleString("id-ID", {
        maximumFractionDigits: 1,
      })}jt`;
    }
    if (val >= 1_000) {
      return `${(val / 1_000).toLocaleString("id-ID", {
        maximumFractionDigits: 0,
      })}rb`;
    }
    return String(val);
  };

  const timeframeOptions = [
    {
      value: "daily" as const,
      label: (
        <span className="tabular-nums">
          <span className="hidden sm:inline">30 Hari</span>
          <span className="inline sm:hidden">30H</span>
        </span>
      ),
    },
    {
      value: "weekly" as const,
      label: (
        <span className="tabular-nums">
          <span className="hidden sm:inline">12 Minggu</span>
          <span className="inline sm:hidden">12Mgg</span>
        </span>
      ),
    },
    {
      value: "monthly" as const,
      label: (
        <span className="tabular-nums">
          <span className="hidden sm:inline">12 Bulan</span>
          <span className="inline sm:hidden">12Bln</span>
        </span>
      ),
    },
    {
      // Deret tahunan hanya memuat 3 tahun terakhir (`buildYearlyPoints`,
      // `yearsCount = 3` di `queries/savings-snapshots.ts`), bukan semua tahun
      // (audit No 64). Ubah label ini bila jumlah tahunnya diubah.
      value: "yearly" as const,
      label: (
        <span className="tabular-nums">
          <span className="hidden sm:inline">3 Tahun</span>
          <span className="inline sm:hidden">3Thn</span>
        </span>
      ),
    },
  ];

  const modeOptions = [
    {
      value: "line" as const,
      label: (
        <span className="inline-flex items-center gap-1.5 font-medium">
          <TrendingUp className="size-3.5" />
          <span className="sr-only sm:not-sr-only">Garis</span>
        </span>
      ),
    },
    {
      value: "bar" as const,
      label: (
        <span className="inline-flex items-center gap-1.5 font-medium">
          <BarChart3 className="size-3.5" />
          <span className="sr-only sm:not-sr-only">Batang</span>
        </span>
      ),
    },
  ];

  return (
    <div className={cn("space-y-3.5 flex flex-col justify-between h-full", className)}>
      {/* 1. Bar Kontrol: Timeframe Selector (Kiri) & Mode Toggle (Kanan) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <SlidingSegmentedControl<TimeframeOption>
          ariaLabel="Pilih rentang waktu grafik"
          options={timeframeOptions}
          value={timeframe}
          onValueChange={(val) => {
            setTimeframe(val);
            setHoveredValue(null);
            setHoveredPoint(null);
          }}
          size="sm"
        />

        <div className="flex items-center gap-2">
          <SlidingSegmentedControl<ChartMode>
            ariaLabel="Pilih mode tampilan grafik"
            options={modeOptions}
            value={chartMode}
            onValueChange={(val) => {
              setChartMode(val);
              setHoveredValue(null);
              setHoveredPoint(null);
            }}
            size="sm"
          />
        </div>
      </div>

      {/* 2. Interactive Readout Strip (Muncul saat hover/touch scrub) */}
      <div className="min-h-7 flex items-center justify-between text-xs px-1 border-b border-border/40 pb-1.5">
        {hoveredPoint ? (
          <div className="flex items-center gap-2 sm:gap-4 flex-wrap">
            <span className="text-muted-foreground font-medium flex items-center gap-1">
              <Calendar className="size-3 text-muted-foreground" />
              <span>{hoveredPoint.label} ({hoveredPoint.date})</span>
            </span>
            <span className="text-foreground font-bold tabular-nums">
              {formatRupiah(hoveredPoint.totalWealth)}
            </span>
            {hoveredPoint.delta !== 0 && (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md",
                  hoveredPoint.delta > 0
                    ? "bg-success/10 text-success"
                    : "bg-destructive/10 text-destructive"
                )}
              >
                {hoveredPoint.delta > 0 ? (
                  <ArrowUpRight className="size-3 shrink-0" />
                ) : (
                  <ArrowDownLeft className="size-3 shrink-0" />
                )}
                <span>
                  {hoveredPoint.delta > 0 ? "+" : ""}
                  {formatRupiah(hoveredPoint.delta)}
                </span>
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Layers className="size-3 text-muted-foreground/80" />
            <span>Sentuh atau arahkan kursor ke grafik untuk detail saldo.</span>
          </span>
        )}
      </div>

      {/* 3. Kanvas Recharts Responsive atau Empty State */}
      <div className="w-full h-52.5 sm:h-65 lg:h-75">
        {!hasWealthData ? (
          <div className="h-full w-full rounded-xl border border-dashed border-border/70 bg-muted/15 flex flex-col items-center justify-center text-center px-4 gap-2">
            <div className="size-10 rounded-full bg-muted/40 border border-border/60 flex items-center justify-center text-muted-foreground">
              <TrendingUp className="size-4" />
            </div>
            <div className="space-y-1 max-w-sm">
              <p className="text-xs sm:text-sm font-semibold text-foreground">
                Belum ada data riwayat simpanan
              </p>
              <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed">
                Grafik akan terisi otomatis saat Anda memiliki saldo tabungan, dana darurat, dana impian, atau melakukan tutup buku bulanan.
              </p>
            </div>
          </div>
        ) : (
        <ResponsiveContainer width="100%" height="100%">
          {chartMode === "line" ? (
            <AreaChart
              data={activeData}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="wealthGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor="var(--chart-1)"
                    stopOpacity={0.22}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--chart-1)"
                    stopOpacity={0.01}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--border)"
                strokeOpacity={0.6}
              />

              <XAxis
                dataKey="label"
                stroke="var(--muted-foreground)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dy={6}
                interval="preserveStartEnd"
                minTickGap={24}
              />

              <YAxis
                width={54}
                domain={[minDomain, maxDomain]}
                tickFormatter={formatYAxisTick}
                stroke="var(--muted-foreground)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dx={-2}
              />

              <Tooltip
                cursor={{
                  stroke: "var(--muted-foreground)",
                  strokeDasharray: "4 4",
                  strokeWidth: 1.5,
                }}
                content={<WealthChartCustomTooltip />}
                isAnimationActive={false}
              />

              {hoveredValue !== null && (
                <ReferenceLine
                  y={hoveredValue}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              )}

              <Area
                type="monotone"
                dataKey="totalWealth"
                stroke="var(--chart-1)"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#wealthGradient)"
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
          ) : (
            <BarChart
              data={activeData}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--border)"
                strokeOpacity={0.6}
              />

              <XAxis
                dataKey="label"
                stroke="var(--muted-foreground)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dy={6}
                interval="preserveStartEnd"
                minTickGap={24}
              />

              <YAxis
                width={54}
                domain={[minDomain, maxDomain]}
                tickFormatter={formatYAxisTick}
                stroke="var(--muted-foreground)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dx={-2}
              />

              <Tooltip
                cursor={{
                  fill: "var(--muted)",
                  fillOpacity: 0.3,
                }}
                content={<WealthChartCustomTooltip />}
                isAnimationActive={false}
              />

              {hoveredValue !== null && (
                <ReferenceLine
                  y={hoveredValue}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              )}

              <Bar
                dataKey="totalWealth"
                fill="var(--chart-1)"
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
                isAnimationActive={!prefersReducedMotion}
                animationDuration={200}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

/**
 * Custom Floating Tooltip Recharts dengan styling modern dan sans-serif tabular-nums
 */
export function WealthChartCustomTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const data = payload[0]?.payload as WealthSnapshotPoint | undefined;
  if (!data) return null;

  return (
    <div className="rounded-xl border border-border bg-popover p-3 shadow-md text-xs space-y-1.5 min-w-55">
      <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-1">
        <span className="font-semibold text-foreground">{data.label}</span>
        <span className="text-[10px] text-muted-foreground tabular-nums">{data.date}</span>
      </div>

      <div className="space-y-1 pt-0.5">
        <div className="flex justify-between items-center gap-4 text-muted-foreground">
          <span>Tabungan Bebas:</span>
          <span className="font-semibold text-foreground tabular-nums">
            {formatRupiah(data.freeSavings)}
          </span>
        </div>

        <div className="flex justify-between items-center gap-4 text-muted-foreground">
          <span>Dana Darurat:</span>
          <span className="font-semibold text-foreground tabular-nums">
            {formatRupiah(data.emergencyFund)}
          </span>
        </div>

        <div className="flex justify-between items-center gap-4 text-muted-foreground">
          <span>Dana Impian:</span>
          <span className="font-semibold text-foreground tabular-nums">
            {formatRupiah(data.wishlistSavings)}
          </span>
        </div>

        <div className="flex justify-between items-center gap-4 pt-1 border-t border-border/50 text-foreground font-bold">
          <span>Total Simpanan:</span>
          <span className="text-primary tabular-nums">
            {formatRupiah(data.totalWealth)}
          </span>
        </div>
      </div>
    </div>
  );
}
