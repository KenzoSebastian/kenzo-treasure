/**
 * Seksi hub Dashboard: pratinjau Wishlist teratas dan ringkasan Analitik (dipindah apa adanya
 * dari `page.tsx`, F7). Memakai primitive `DashboardHubCard`; data tetap dibaca `page.tsx`.
 * Tanpa hook, tetap dirender di server.
 */

import { Sparkles, BarChart3 } from "lucide-react";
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
  );
}
