"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Field Tanggal Gajian (PaydayField)
 * ==============================================================================
 *
 * Dipakai Pengaturan dan onboarding. Nilainya disimpan sebagai teks agar kolom bisa
 * dikosongkan saat mengetik; `parsePayday` mengubahnya menjadi angka yang sah.
 */

import { CalendarDays } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Mengembalikan tanggal gajian 1–31, atau `null` bila isian belum sah. */
export function parsePayday(raw: string): number | null {
  const payday = Number(raw);
  return Number.isInteger(payday) && payday >= 1 && payday <= 31 ? payday : null;
}

export interface PaydayFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Keterangan di bawah field saat isian sah, misal rentang siklusnya. */
  describe: (payday: number) => string;
}

export function PaydayField({ id, value, onChange, describe }: PaydayFieldProps) {
  const payday = parsePayday(value);

  return (
    <div className="space-y-1.5">
      <Label
        htmlFor={id}
        className="text-xs font-semibold flex items-center gap-1.5"
      >
        <CalendarDays className="size-3.5 text-primary" />
        <span>Tanggal Gajian (1–31)</span>
      </Label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={2}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        aria-invalid={payday === null}
        aria-describedby={`${id}-hint`}
        className="h-11 rounded-xl text-sm font-bold tabular-nums"
      />
      {payday === null ? (
        <p id={`${id}-hint`} className="text-xs text-destructive">
          Isi angka 1 sampai 31.
        </p>
      ) : (
        <p
          id={`${id}-hint`}
          className="text-[11px] text-muted-foreground tabular-nums"
        >
          {describe(payday)}
        </p>
      )}
    </div>
  );
}
