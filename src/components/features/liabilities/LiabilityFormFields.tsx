"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Isian Bersama Form Tambah & Ubah Cicilan (F7, temuan F6)
 * ==============================================================================
 *
 * Form tambah dan form ubah utang dulu menyalin isian yang sama (±86% kembar). Komponen ini
 * menyatukan isian nama, total pokok, tenor, cicilan per bulan (hitung otomatis dua arah), dan
 * ikon. State tetap milik `LiabilityTrackerCard`, sehingga perilaku kedua form tidak berubah:
 * - Ubah total atau tenor → cicilan dihitung ulang (`calculateMonthlyInstallment`).
 * - Ubah cicilan → tenor dihitung ulang (`calculateTenorFromMonthly`).
 * - Tenor disimpan sebagai teks selama diketik (`sanitizeDigitInput`, audit UI No 37) dan baru
 *   divalidasi saat simpan (`parseTenorMonths`) oleh pemanggil.
 *
 * `idPrefix` menjaga `id`/`htmlFor` lama (`liab-*` dan `edit-liab-*`). Komponen merender Fragment
 * agar setiap isian tetap anak langsung kontainer `space-y-3` milik form.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IconPicker } from "@/components/common/IconPicker";
import {
  parseRupiah,
  calculateMonthlyInstallment,
  calculateTenorFromMonthly,
} from "@/lib/financial-calculations";
import {
  sanitizeDigitInput,
  TENOR_MONTHS_MAX_DIGITS,
} from "@/lib/numeric-input";

interface LiabilityFormFieldsProps {
  /** Awalan `id` isian: `liab` (form tambah) atau `edit-liab` (form ubah). */
  idPrefix: "liab" | "edit-liab";
  namePlaceholder: string;
  name: string;
  onNameChange: (value: string) => void;
  totalRaw: string;
  onTotalRawChange: (value: string) => void;
  tenorMonths: string;
  onTenorMonthsChange: (value: string) => void;
  monthlyRaw: string;
  onMonthlyRawChange: (value: string) => void;
  icon: string;
  onIconChange: (value: string) => void;
  /** Dipanggil setiap isian teks berubah (menghapus pesan galat form). */
  onFieldChange: () => void;
}

export function LiabilityFormFields({
  idPrefix,
  namePlaceholder,
  name,
  onNameChange,
  totalRaw,
  onTotalRawChange,
  tenorMonths,
  onTenorMonthsChange,
  monthlyRaw,
  onMonthlyRawChange,
  icon,
  onIconChange,
  onFieldChange,
}: LiabilityFormFieldsProps) {
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-name`} className="text-xs">
          Nama Kewajiban / Cicilan
        </Label>
        <Input
          id={`${idPrefix}-name`}
          placeholder={namePlaceholder}
          value={name}
          onChange={(e) => {
            onNameChange(e.target.value);
            onFieldChange();
          }}
          className="h-10 rounded-xl text-xs"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-total`} className="text-xs">
            Total Pokok Utang (Rp)
          </Label>
          <Input
            id={`${idPrefix}-total`}
            type="text"
            inputMode="numeric"
            placeholder="12.000.000"
            value={
              parseRupiah(totalRaw) > 0
                ? parseRupiah(totalRaw).toLocaleString("id-ID")
                : ""
            }
            onChange={(e) => {
              const newTotal = parseRupiah(e.target.value);
              onTotalRawChange(String(newTotal));
              onFieldChange();
              const tenor = Number(tenorMonths);
              if (newTotal > 0 && tenor > 0) {
                onMonthlyRawChange(
                  String(
                    calculateMonthlyInstallment(newTotal, tenor)
                  )
                );
              }
            }}
            className="h-10 rounded-xl text-xs tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-tenor`} className="text-xs">
            Tenor Pelunasan (Bulan)
          </Label>
          <Input
            id={`${idPrefix}-tenor`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="12"
            value={tenorMonths}
            onChange={(e) => {
              const newTenorStr = sanitizeDigitInput(
                e.target.value,
                TENOR_MONTHS_MAX_DIGITS
              );
              onTenorMonthsChange(newTenorStr);
              onFieldChange();
              const tenor = Number(newTenorStr);
              const total = parseRupiah(totalRaw);
              if (total > 0 && tenor > 0) {
                onMonthlyRawChange(
                  String(
                    calculateMonthlyInstallment(total, tenor)
                  )
                );
              }
            }}
            className="h-10 rounded-xl text-xs tabular-nums"
          />
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <Label htmlFor={`${idPrefix}-monthly`} className="text-xs">
            Cicilan / Bulan (Rp)
          </Label>
          <span className="text-[10px] text-muted-foreground italic">
            Otomatis: Total ÷ Tenor
          </span>
        </div>
        <Input
          id={`${idPrefix}-monthly`}
          type="text"
          inputMode="numeric"
          placeholder="1.000.000"
          value={
            parseRupiah(monthlyRaw) > 0
              ? parseRupiah(monthlyRaw).toLocaleString("id-ID")
              : ""
          }
          onChange={(e) => {
            const newMonthly = parseRupiah(e.target.value);
            onMonthlyRawChange(String(newMonthly));
            onFieldChange();
            const total = parseRupiah(totalRaw);
            if (total > 0 && newMonthly > 0) {
              onTenorMonthsChange(
                String(calculateTenorFromMonthly(total, newMonthly))
              );
            }
          }}
          className="h-10 rounded-xl text-xs tabular-nums"
        />
      </div>

      <IconPicker
        value={icon}
        onChange={onIconChange}
        fallbackGroup="pos_wajib"
        label="Pilih Ikon Cicilan"
      />
    </>
  );
}
