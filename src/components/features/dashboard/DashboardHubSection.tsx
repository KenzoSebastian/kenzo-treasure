/**
 * Seksi hub Dashboard: pratinjau Wishlist teratas dan ringkasan Analitik (dipindah apa adanya
 * dari `page.tsx`, F7). Memakai primitive `DashboardHubCard`; data tetap dibaca `page.tsx`.
 * Tanpa hook, tetap dirender di server.
 */

import { Target, BarChart3 } from "lucide-react";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { formatRupiah } from "@/lib/financial-calculations";
import { DashboardHubCard } from "./DashboardHubCard";
import type { LiabilityWithProgress } from "@/types/liability";
import type { SavingsVaultSummary } from "@/types/savings";
import type { WishlistWithProgress } from "@/types/wishlist";

interface DashboardHubSectionProps {
  topWishlist: WishlistWithProgress | null;
  currentSavingsRate: number;
  activeLiabilities: LiabilityWithProgress[];
  activeVault: SavingsVaultSummary;
}

export function DashboardHubSection({
  topWishlist,
  currentSavingsRate,
  activeLiabilities,
  activeVault,
}: DashboardHubSectionProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
      <DashboardHubCard
        icon={<Target className="size-4 text-primary" />}
        title="Wishlist"
        description="Sisihkan tabungan secara bertahap untuk barang impian Anda."
        href="/dashboard/wishlists"
        linkText="Buka Wishlist"
      >
        {topWishlist ? (
          <div className="space-y-3 rounded-xl bg-muted/35 p-3.5">
            <div className="flex justify-between items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground min-w-0">
                <AppCategoryIcon
                  iconKey={topWishlist.icon}
                  size="xs"
                  variant="inline"
                  className="shrink-0"
                />
                <span className="truncate" title={topWishlist.name}>
                  {topWishlist.name}
                </span>
              </span>
              <span className="font-semibold text-foreground tabular-nums shrink-0">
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
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
              <span>Terkumpul: {formatRupiah(topWishlist.savedAmount)}</span>
              <span>Target: {formatRupiah(topWishlist.targetAmount)}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border/60 bg-muted/15 p-3.5 text-xs text-muted-foreground">
            Belum ada target aktif. Tambahkan target pertama Anda di halaman
            Wishlist.
          </div>
        )}
      </DashboardHubCard>

      <DashboardHubCard
        icon={<BarChart3 className="size-4 text-primary" />}
        title="Analitik Kas"
        description="Pantau rasio tabungan, tren pengeluaran, dan progres pelunasan cicilan."
        href="/dashboard/analytics"
        linkText="Buka Analitik"
      >
        <div className="flex items-center justify-around gap-2 rounded-xl bg-muted/35 p-3.5 text-center">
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
              Dana Darurat
            </span>
            <span className="text-base font-bold text-success tabular-nums">
              {activeVault.safetyMonths.toLocaleString("id-ID")} Bln
            </span>
          </div>
        </div>
      </DashboardHubCard>
    </div>
  );
}
