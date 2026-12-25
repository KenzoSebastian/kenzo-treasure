"use client";

import * as React from "react";
import { Info } from "lucide-react";
import { DashboardSkeleton } from "@/components/layout/DashboardSkeleton";
import { useMonthNavigation } from "./MonthNavigationContext";

export interface DashboardMonthShellProps {
  children: React.ReactNode;
  resolvedMonthId?: string | null;
  /**
   * Pemberitahuan di atas konten, misalnya `?month=` yang tidak bisa dibuka (audit UI No 58).
   *
   * Sengaja banner statis, bukan toast: dirender server sehingga langsung terlihat tanpa
   * menunggu hidrasi, tidak muncul ganda saat `router.refresh()`, dan tidak hilang sebelum
   * terbaca. Banner otomatis hilang begitu pengguna memilih bulan yang sah.
   */
  notice?: string | null;
}

/**
 * Shell klien yang membungkus konten bulan aktif/terpilih di `/dashboard`.
 * Begitu `isSwitching` bernilai `true`, konten lama segera diganti `<DashboardSkeleton hideHeader />`
 * sehingga pengguna tidak pernah melihat data bulan sebelumnya yang basi saat fetching berlangsung.
 */
export function DashboardMonthShell({
  children,
  resolvedMonthId,
  notice,
}: DashboardMonthShellProps) {
  const { isSwitching, pendingMonthId, clearMonthSwitch } =
    useMonthNavigation();

  React.useEffect(() => {
    if (pendingMonthId && resolvedMonthId === pendingMonthId) {
      clearMonthSwitch();
    }
  }, [pendingMonthId, resolvedMonthId, clearMonthSwitch]);

  if (isSwitching) {
    return <DashboardSkeleton hideHeader />;
  }

  return (
    <>
      {notice && (
        <div
          role="status"
          className="mb-5 flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-2.5 text-xs font-semibold text-foreground"
        >
          <Info className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {children}
    </>
  );
}
