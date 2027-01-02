"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — 3-Step Guided Onboarding Wizard (Fase R3)
 * ==============================================================================
 *
 * Wizard penyiapan awal keuangan pengguna baru di `/onboarding`:
 * - Step 1: Gaji Pokok Bulanan Default (`defaultBaseSalary`) & Target Dana
 *   Darurat (`emergencyFundTarget`), keduanya default Rp 0 tanpa angka dummy, serta
 *   Tanggal Gajian (`payday`) yang menentukan rentang siklus pertama.
 * - Step 2: Template Pos Anggaran Rutin (`budgetTemplates`) dengan pilihan cepat
 *   "Gunakan 6 Template Netral" atau "Mulai dari Kosong", dilengkapi bar
 *   alokasi real-time terhadap gaji pokok.
 * - Step 3: Daftar Utang / Cicilan Aktif (`liabilities`) opsional (boleh kosong).
 * - Tombol "Lewati untuk Sekarang" (`skipOnboarding`) di pojok kanan atas.
 */

import { ArrowRight, ArrowLeft, Check, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_PAYDAY } from "@/lib/month-cycle";
import { cn } from "@/lib/utils";
import type { CategoryGroup } from "@/db/schema";
import { useOnboardingWizard } from "./use-onboarding-wizard";
import { OnboardingStepSalary } from "./OnboardingStepSalary";
import { OnboardingStepTemplates } from "./OnboardingStepTemplates";
import { OnboardingStepLiabilities } from "./OnboardingStepLiabilities";

// Tipe baris dan helper persen dipindah ke `use-onboarding-wizard.ts` (F7); diekspor ulang di
// sini agar impor lama (`../OnboardingWizard`) tetap berlaku.
export {
  recalculatePercentTemplates,
  type OnboardingTemplateItem,
  type OnboardingLiabilityItem,
} from "./use-onboarding-wizard";

export interface OnboardingWizardProps {
  userName?: string;
  initialBaseSalary?: number | null;
  initialPayday?: number;
  initialEmergencyFundTarget?: number;
  initialTemplates?: Array<{
    id: string;
    name: string;
    icon: string;
    group: CategoryGroup;
    targetBudget: number;
    sortOrder: number;
  }>;
}

export function OnboardingWizard({
  userName,
  initialBaseSalary,
  initialPayday = DEFAULT_PAYDAY,
  initialEmergencyFundTarget,
  initialTemplates,
}: OnboardingWizardProps) {
  const {
    step,
    setStep,
    paydayRaw,
    setPaydayRaw,
    setEmergencyRaw,
    setInitialFreeSavingsRaw,
    setInitialEmergencyRaw,
    templates,
    liabilities,
    activeIconRowId,
    setActiveIconRowId,
    errorMsg,
    setErrorMsg,
    isSubmitting,
    isSkipping,
    baseSalary,
    emergencyFundTarget,
    initialFreeSavings,
    initialEmergencyFund,
    allocatedFixedBudget,
    applyBaseSalary,
    remainingUnallocated,
    allocationPercent,
    handleAddTemplateRow,
    handleRemoveTemplateRow,
    handleUpdateTemplateRow,
    handleAddLiabilityRow,
    handleRemoveLiabilityRow,
    handleUpdateLiabilityRow,
    handleNextStep,
    handleSkip,
    handleComplete,
  } = useOnboardingWizard({
    initialBaseSalary,
    initialPayday,
    initialEmergencyFundTarget,
    initialTemplates,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12 space-y-6">
      {/* Top Bar: Brand + Skip Button */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <Badge variant="outline" className="rounded-full mb-1.5">
            Langkah {step} dari 3
          </Badge>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground">
            {userName
              ? `Selamat Datang, ${userName}`
              : "Atur Keuangan Awal Anda"}
          </h1>
          <p className="text-xs text-muted-foreground">
            Sesuaikan gaji pokok, pos anggaran rutin, dan cicilan sesuai
            kondisi Anda.
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isSkipping || isSubmitting}
          onClick={handleSkip}
          className="self-start sm:self-auto h-9 px-3 rounded-xl gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground shrink-0"
        >
          {isSkipping ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : null}
          <span>Lewati untuk Sekarang</span>
        </Button>
      </div>

      {/* Step Progress Indicator */}
      <nav aria-label="Tahapan penyiapan awal" className="grid grid-cols-3 gap-2">
        {[
          { num: 1, shortTitle: "1. Gaji", title: "1. Gaji & Dana Darurat" },
          { num: 2, shortTitle: "2. Pos Rutin", title: "2. Pos Anggaran Rutin" },
          { num: 3, shortTitle: "3. Cicilan", title: "3. Cicilan Aktif" },
        ].map((item) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              disabled={item.num >= step || isSubmitting || isSkipping}
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => {
                if (item.num < step && !isSubmitting && !isSkipping) {
                  setStep(item.num as 1 | 2 | 3);
                }
              }}
              className={cn(
                "min-h-11 rounded-xl border px-2.5 sm:px-3 py-2 text-left text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isCurrent
                  ? "border-primary bg-primary/10 text-foreground cursor-default"
                  : isDone
                  ? "border-success/40 bg-success/5 text-success hover:bg-success/10 cursor-pointer"
                  : "border-border/60 bg-muted/20 text-muted-foreground opacity-70 cursor-not-allowed"
              )}
            >
              <span className="block truncate sm:hidden">{item.shortTitle}</span>
              <span className="hidden truncate sm:block">{item.title}</span>
            </button>
          );
        })}
      </nav>

      <Card className="p-5 sm:p-6">
        <form onSubmit={handleComplete} className="space-y-6" noValidate>
          {/* STEP 1: GAJI POKOK & TARGET DANA DARURAT */}
          {step === 1 && (
            <OnboardingStepSalary
              baseSalary={baseSalary}
              applyBaseSalary={applyBaseSalary}
              setErrorMsg={setErrorMsg}
              paydayRaw={paydayRaw}
              setPaydayRaw={setPaydayRaw}
              emergencyFundTarget={emergencyFundTarget}
              setEmergencyRaw={setEmergencyRaw}
              initialFreeSavings={initialFreeSavings}
              setInitialFreeSavingsRaw={setInitialFreeSavingsRaw}
              initialEmergencyFund={initialEmergencyFund}
              setInitialEmergencyRaw={setInitialEmergencyRaw}
            />
          )}

          {/* STEP 2: TEMPLATE POS ANGGARAN RUTIN */}
          {step === 2 && (
            <OnboardingStepTemplates
              baseSalary={baseSalary}
              allocatedFixedBudget={allocatedFixedBudget}
              remainingUnallocated={remainingUnallocated}
              allocationPercent={allocationPercent}
              templates={templates}
              activeIconRowId={activeIconRowId}
              setActiveIconRowId={setActiveIconRowId}
              handleAddTemplateRow={handleAddTemplateRow}
              handleRemoveTemplateRow={handleRemoveTemplateRow}
              handleUpdateTemplateRow={handleUpdateTemplateRow}
            />
          )}

          {/* STEP 3: CICILAN AKTIF (OPSIONAL) */}
          {step === 3 && (
            <OnboardingStepLiabilities
              liabilities={liabilities}
              handleAddLiabilityRow={handleAddLiabilityRow}
              handleRemoveLiabilityRow={handleRemoveLiabilityRow}
              handleUpdateLiabilityRow={handleUpdateLiabilityRow}
            />
          )}

          {errorMsg && (
            <p className="text-xs font-medium text-destructive">{errorMsg}</p>
          )}

          {/* Wizard Navigation Footer */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-border/60">
            {step > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting || isSkipping}
                onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3)}
                className="h-11 sm:h-10 w-full sm:w-auto px-4 rounded-xl gap-1.5 text-xs font-semibold"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Kembali</span>
              </Button>
            ) : (
              <div className="hidden sm:block" />
            )}

            {step < 3 ? (
              <Button
                key="btn-next-step"
                type="button"
                size="sm"
                onClick={handleNextStep}
                className="h-11 sm:h-10 w-full sm:w-auto px-5 rounded-xl gap-1.5 text-xs font-semibold"
              >
                <span>Lanjut ke Langkah {step + 1}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                key="btn-submit-onboarding"
                type="submit"
                size="sm"
                disabled={isSubmitting || isSkipping}
                className="h-11 sm:h-10 w-full sm:w-auto px-5 rounded-xl gap-1.5 text-xs font-semibold"
              >
                {isSubmitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                <span>Simpan & Mulai</span>
              </Button>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
