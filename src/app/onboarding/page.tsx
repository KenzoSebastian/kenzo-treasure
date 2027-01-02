/**
 * ==============================================================================
 * Kenzo Treasury — Onboarding Page Orchestrator (`/onboarding`) (Fase R3)
 * ==============================================================================
 *
 * Server Component orchestrator untuk alur onboarding pengguna baru:
 * - Memastikan sesi pengguna terautentikasi via `getCachedAuthenticatedSession()`.
 * - Membaca konfigurasi awal pengguna via `getUserFinanceSetup()`.
 * - Menyajikan `OnboardingWizard` 3 langkah.
 */

import * as React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCachedAuthenticatedSession } from "@/lib/queries/auth";
import { getUserFinanceSetup } from "@/lib/queries/settings";
import { assertSessionReadable } from "@/lib/queries/assert-loaded";
import { OnboardingWizard } from "@/components/features/onboarding";
import { AuthSync } from "@/components/layout/AuthSync";

export const metadata: Metadata = {
  title: "Penyiapan Awal Keuangan | Kenzo Treasury",
  description:
    "Atur gaji pokok, target dana darurat, dan pos anggaran rutin Anda.",
};

export default async function OnboardingPage() {
  const sessionResult = await getCachedAuthenticatedSession();
  assertSessionReadable(sessionResult);
  if (!sessionResult.success) {
    redirect("/login");
  }

  // Error baca dibiarkan terlempar (audit No 8): wizard yang terisi gaji 0 hasil cadangan
  // bisa menimpa konfigurasi asli saat diselesaikan.
  const setup = await getUserFinanceSetup(sessionResult.data.userId);

  if (setup?.onboardingCompletedAt) {
    redirect("/dashboard");
  }

  return (
    <main className="min-h-dvh w-full max-w-full overflow-x-clip bg-background text-foreground">
      {/* Logout di tab lain ikut memindahkan wizard ke /login (audit No 60, temuan review). */}
      <AuthSync />
      <OnboardingWizard
        userName={setup?.name ?? sessionResult.data.name}
        initialBaseSalary={setup?.defaultBaseSalary ?? 0}
        initialPayday={setup?.payday}
        initialEmergencyFundTarget={setup?.emergencyFundTarget ?? 0}
        initialTemplates={setup?.templates ?? []}
      />
    </main>
  );
}
