"use client";

import * as React from "react";
import { DashboardErrorBoundary } from "@/components/layout/DashboardErrorBoundary";

/**
 * Error boundary rute onboarding (audit No 8): bila konfigurasi pengguna gagal dibaca, wizard
 * tidak dirender dengan nilai cadangan 0 yang bisa menimpa data asli saat diselesaikan.
 */
export default function OnboardingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Onboarding error boundary triggered:", error);
  }, [error]);

  return (
    <DashboardErrorBoundary
      error={error}
      reset={reset}
      title="Kendala Memuat Penyiapan Awal"
      description="Data penyiapan awal belum berhasil dimuat. Coba muat ulang halaman."
    />
  );
}
