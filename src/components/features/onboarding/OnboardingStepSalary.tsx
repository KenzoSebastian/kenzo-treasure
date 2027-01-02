"use client";

/**
 * Langkah 1 Onboarding Wizard: gaji pokok, tanggal gajian, target dana darurat, dan simpanan
 * awal opsional (dipindah apa adanya dari `OnboardingWizard.tsx`, F7). State milik
 * `useOnboardingWizard`.
 */

import { Wallet, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaydayField } from "@/components/common/PaydayField";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import {
  formatCycleRange,
  getJakartaToday,
  resolveCurrentCycle,
} from "@/lib/month-cycle";
import { INDONESIAN_MONTH_NAMES } from "@/lib/month-generator";
import { MAX_RUPIAH_AMOUNT } from "@/schemas/money";

/** Siklus yang akan dibuat di akhir onboarding untuk tanggal gajian yang sedang diisi. */
function describeFirstCycle(payday: number): string {
  const { year, monthIndex, cycle } = resolveCurrentCycle(getJakartaToday(), payday);
  return `Siklus pertama Anda, ${INDONESIAN_MONTH_NAMES[monthIndex - 1]} ${year}: ${formatCycleRange(cycle)}.`;
}

interface OnboardingStepSalaryProps {
  baseSalary: number;
  applyBaseSalary: (nextSalary: number) => void;
  setErrorMsg: (value: string | null) => void;
  paydayRaw: string;
  setPaydayRaw: (value: string) => void;
  emergencyFundTarget: number;
  setEmergencyRaw: (value: string) => void;
  initialFreeSavings: number;
  setInitialFreeSavingsRaw: (value: string) => void;
  initialEmergencyFund: number;
  setInitialEmergencyRaw: (value: string) => void;
}

export function OnboardingStepSalary({
  baseSalary,
  applyBaseSalary,
  setErrorMsg,
  paydayRaw,
  setPaydayRaw,
  emergencyFundTarget,
  setEmergencyRaw,
  initialFreeSavings,
  setInitialFreeSavingsRaw,
  initialEmergencyFund,
  setInitialEmergencyRaw,
}: OnboardingStepSalaryProps) {
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-foreground">
          Gaji Pokok & Target Dana Darurat
        </h2>
        <p className="text-xs text-muted-foreground">
          Masukkan pemasukan bulanan utama, tanggal gajian, dan target dana
          darurat ideal Anda. Anda dapat mengubahnya kapan saja di Pengaturan.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label
            htmlFor="onboard-salary"
            className="text-xs font-semibold flex items-center gap-1.5"
          >
            <Wallet className="size-3.5 text-primary" aria-hidden="true" />
            <span>Gaji Pokok Bulanan (Rp)</span>
          </Label>
          <Input
            id="onboard-salary"
            type="text"
            inputMode="numeric"
            placeholder="0"
            value={
              baseSalary > 0 ? baseSalary.toLocaleString("id-ID") : "0"
            }
            onChange={(e) => {
              applyBaseSalary(parseRupiah(e.target.value));
              setErrorMsg(null);
            }}
            className="h-11 rounded-xl text-base font-bold tabular-nums"
          />
          <div className="flex flex-wrap gap-2 pt-1">
            {[3_000_000, 5_000_000, 8_000_000, 12_000_000].map(
              (preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyBaseSalary(preset)}
                  className="min-h-8 pointer-coarse:min-h-11 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring tabular-nums cursor-pointer"
                >
                  {formatRupiah(preset)}
                </button>
              )
            )}
          </div>
        </div>

        <PaydayField
          id="onboard-payday"
          value={paydayRaw}
          onChange={(value) => {
            setPaydayRaw(value);
            setErrorMsg(null);
          }}
          describe={describeFirstCycle}
        />

        <div className="space-y-1.5 sm:col-span-2">
          <Label
            htmlFor="onboard-emergency"
            className="text-xs font-semibold flex items-center gap-1.5"
          >
            <ShieldCheck className="size-3.5 text-success" aria-hidden="true" />
            <span>Target Dana Darurat Ideal (Rp)</span>
          </Label>
          <Input
            id="onboard-emergency"
            type="text"
            inputMode="numeric"
            placeholder="0"
            value={
              emergencyFundTarget > 0
                ? emergencyFundTarget.toLocaleString("id-ID")
                : "0"
            }
            onChange={(e) => {
              setEmergencyRaw(String(parseRupiah(e.target.value)));
              setErrorMsg(null);
            }}
            className="h-11 rounded-xl text-base font-bold tabular-nums"
          />
          {baseSalary > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {[
                { label: "3x Gaji", val: Math.min(baseSalary * 3, MAX_RUPIAH_AMOUNT) },
                { label: "6x Gaji", val: Math.min(baseSalary * 6, MAX_RUPIAH_AMOUNT) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setEmergencyRaw(String(opt.val))}
                  className="min-h-8 pointer-coarse:min-h-11 rounded-lg border border-success/30 bg-success/10 px-2.5 py-1 text-xs font-medium text-success transition-colors duration-150 hover:bg-success/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring tabular-nums cursor-pointer"
                >
                  {opt.label} ({formatRupiah(opt.val)})
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Simpanan Awal (Opening Balance - Opsional) */}
      <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3">
        <div>
          <h3 className="text-xs font-bold text-foreground">
            Simpanan Awal Anda (Opsional)
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
            Jika sudah punya tabungan sebelumnya, masukkan di sini agar langsung tercatat di Brankas dan grafik kekayaan tanpa terhitung sebagai pemasukan bulan ini.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <Label
              htmlFor="onboard-initial-free-savings"
              className="text-xs font-semibold flex items-center gap-1.5"
            >
              <Wallet className="size-3.5 text-primary" aria-hidden="true" />
              <span>Tabungan Bebas Saat Ini (Rp)</span>
            </Label>
            <Input
              id="onboard-initial-free-savings"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={
                initialFreeSavings > 0
                  ? initialFreeSavings.toLocaleString("id-ID")
                  : ""
              }
              onChange={(e) => {
                setInitialFreeSavingsRaw(String(parseRupiah(e.target.value)));
                setErrorMsg(null);
              }}
              className="h-10 rounded-xl text-sm font-bold tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="onboard-initial-emergency-fund"
              className="text-xs font-semibold flex items-center gap-1.5"
            >
              <ShieldCheck className="size-3.5 text-warning" aria-hidden="true" />
              <span>Dana Darurat Saat Ini (Rp)</span>
            </Label>
            <Input
              id="onboard-initial-emergency-fund"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={
                initialEmergencyFund > 0
                  ? initialEmergencyFund.toLocaleString("id-ID")
                  : ""
              }
              onChange={(e) => {
                setInitialEmergencyRaw(String(parseRupiah(e.target.value)));
                setErrorMsg(null);
              }}
              className="h-10 rounded-xl text-sm font-bold tabular-nums"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
