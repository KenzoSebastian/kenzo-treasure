"use client";

/**
 * Langkah 3 Onboarding Wizard: daftar cicilan / utang aktif opsional (dipindah apa adanya dari
 * `OnboardingWizard.tsx`, F7). Tenor disimpan sebagai teks selama diketik (audit UI No 37) dan
 * divalidasi saat submit oleh `useOnboardingWizard`.
 */

import { CreditCard, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { parseRupiah } from "@/lib/financial-calculations";
import {
  sanitizeDigitInput,
  TENOR_MONTHS_MAX_DIGITS,
} from "@/lib/numeric-input";
import type { OnboardingLiabilityItem } from "./use-onboarding-wizard";

interface OnboardingStepLiabilitiesProps {
  liabilities: OnboardingLiabilityItem[];
  handleAddLiabilityRow: () => void;
  handleRemoveLiabilityRow: (id: string) => void;
  handleUpdateLiabilityRow: (
    id: string,
    patch: Partial<OnboardingLiabilityItem>
  ) => void;
}

export function OnboardingStepLiabilities({
  liabilities,
  handleAddLiabilityRow,
  handleRemoveLiabilityRow,
  handleUpdateLiabilityRow,
}: OnboardingStepLiabilitiesProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Cicilan & Utang Aktif (Opsional)
          </h2>
          <p className="text-xs text-muted-foreground">
            Jika Anda memiliki kewajiban cicilan berjalan, tambahkan di
            sini agar otomatis masuk ke dalam pos wajib bulanan.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddLiabilityRow}
          className="h-9 rounded-xl gap-1.5 text-xs font-semibold self-start sm:self-auto"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Tambah Cicilan Aktif</span>
        </Button>
      </div>

      {liabilities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/15 p-6 text-center space-y-1.5">
          <CreditCard className="size-6 mx-auto text-muted-foreground/60" aria-hidden="true" />
          <p className="text-xs font-semibold text-foreground">
            Tidak ada cicilan yang ditambahkan
          </p>
          <p className="text-xs text-muted-foreground">
            Anda dapat melanjutkan tanpa cicilan, atau pilih tombol
            &ldquo;Tambah Cicilan Aktif&rdquo; di atas.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {liabilities.map((liab, index) => {
            const rowLabel = liab.name.trim() || `cicilan ${index + 1}`;
            return (
              <div
                key={liab.id}
                className="rounded-xl border border-border/70 bg-background p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1">
                    <AppCategoryIcon
                      iconKey={liab.icon}
                      group="pos_wajib"
                      liabilityId={liab.id}
                      size="sm"
                    />
                    <Input
                      id={`onboard-liab-name-${liab.id}`}
                      type="text"
                      aria-label={`Nama cicilan ${index + 1}`}
                      placeholder="Nama cicilan (misal: Cicilan Kendaraan)"
                      value={liab.name}
                      onChange={(e) =>
                        handleUpdateLiabilityRow(liab.id, {
                          name: e.target.value,
                        })
                      }
                      className="h-9 rounded-lg text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveLiabilityRow(liab.id)}
                    className="size-8 rounded-lg text-muted-foreground hover:text-destructive"
                    aria-label={`Hapus ${rowLabel}`}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor={`onboard-liab-total-${liab.id}`}
                      className="text-xs"
                    >
                      Total Pokok Utang (Rp)
                    </Label>
                    <Input
                      id={`onboard-liab-total-${liab.id}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="12.000.000"
                      value={
                        liab.totalAmount > 0
                          ? liab.totalAmount.toLocaleString("id-ID")
                          : ""
                      }
                      onChange={(e) =>
                        handleUpdateLiabilityRow(liab.id, {
                          totalAmount: parseRupiah(e.target.value),
                        })
                      }
                      className="h-9 rounded-lg text-xs tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor={`onboard-liab-monthly-${liab.id}`}
                      className="text-xs"
                    >
                      Cicilan / Bulan (Rp)
                    </Label>
                    <Input
                      id={`onboard-liab-monthly-${liab.id}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="1.000.000"
                      value={
                        liab.monthlyPayment > 0
                          ? liab.monthlyPayment.toLocaleString("id-ID")
                          : ""
                      }
                      onChange={(e) =>
                        handleUpdateLiabilityRow(liab.id, {
                          monthlyPayment: parseRupiah(e.target.value),
                        })
                      }
                      className="h-9 rounded-lg text-xs tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor={`onboard-liab-tenor-${liab.id}`}
                      className="text-xs"
                    >
                      Tenor (Bulan)
                    </Label>
                    <Input
                      id={`onboard-liab-tenor-${liab.id}`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="12"
                      value={liab.totalMonths}
                      onChange={(e) =>
                        handleUpdateLiabilityRow(liab.id, {
                          totalMonths: sanitizeDigitInput(
                            e.target.value,
                            TENOR_MONTHS_MAX_DIGITS
                          ),
                        })
                      }
                      className="h-9 rounded-lg text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
