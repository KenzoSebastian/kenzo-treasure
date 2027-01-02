import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCachedAuthenticatedSession } from "@/lib/queries/auth";
import { assertSessionReadable } from "@/lib/queries/assert-loaded";
import {
  getUserBudgetTemplates,
  getUserFinanceSetup,
} from "@/lib/queries/settings";
import {
  DataExportPanel,
  FinanceDefaultsPanel,
  BudgetTemplateManager,
} from "@/components/features/settings";

export const metadata = {
  title: "Pengaturan & Cadangan Data | Kenzo Treasury",
  description:
    "Atur gaji pokok bawaan, target dana darurat, daftar pos rutin, serta ekspor data dalam format CSV atau JSON.",
};

export default async function SettingsPage() {
  const sessionRes = await getCachedAuthenticatedSession();
  assertSessionReadable(sessionRes);
  const userId = sessionRes.success ? sessionRes.data.userId : undefined;

  // Error baca dibiarkan terlempar ke `error.tsx` (audit No 8). Form Pengaturan tidak boleh
  // dirender dengan gaji 0 hasil cadangan, karena tombol Simpan akan menimpa nilai asli.
  const [setup, templates] = userId
    ? await Promise.all([
        getUserFinanceSetup(userId),
        getUserBudgetTemplates(userId),
      ])
    : [null, []];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/60 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Pengaturan &amp; Cadangan Data
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Atur gaji pokok bawaan, target dana darurat, daftar pos rutin, serta
            ekspor data dalam format CSV atau JSON.
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="gap-1.5 text-xs self-start sm:self-auto rounded-xl"
        >
          <Link href="/dashboard">
            <ArrowLeft className="size-3.5" />
            <span>Kembali ke Dashboard</span>
          </Link>
        </Button>
      </div>

      <FinanceDefaultsPanel
        defaultBaseSalary={setup?.defaultBaseSalary ?? 0}
        payday={setup?.payday}
        emergencyFundTarget={setup?.emergencyFundTarget ?? 0}
      />

      <BudgetTemplateManager
        templates={templates}
        defaultBaseSalary={setup?.defaultBaseSalary ?? 0}
      />

      <DataExportPanel />
    </div>
  );
}
