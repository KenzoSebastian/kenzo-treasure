"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Pemilih Tanggal (DatePicker)
 * ==============================================================================
 *
 * Kalender Shadcn (`Calendar` + `Popover`) pengganti `<input type="date">`, yang
 * tampilannya berbeda di tiap browser dan ikonnya tidak bisa ditekan di dalam Drawer.
 *
 * Nilai masuk dan keluar berupa tanggal kalender `YYYY-MM-DD`, sama seperti kontrak
 * Server Actions. Konversi ke `Date` memakai waktu lokal karena `react-day-picker`
 * juga bekerja di waktu lokal, sehingga tanggal tidak bergeser oleh zona waktu.
 */

import * as React from "react";
import { format, isValid, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { id as indonesianLocale } from "react-day-picker/locale/id";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatCycleDate, getJakartaToday } from "@/lib/month-cycle";
import { cn } from "@/lib/utils";

const toDateValue = (date: Date) => format(date, "yyyy-MM-dd");

export interface DatePickerProps {
  /** Dipasangkan dengan `htmlFor` pada `Label`. */
  id: string;
  /** Tanggal terpilih (`YYYY-MM-DD`), atau string kosong. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Tanggal yang ditolak tampil abu-abu. Pakai aturan yang sama dengan validasi server. */
  isDateAllowed?: (date: string) => boolean;
  /** Keterangan singkat di bawah kalender, misal rentang tanggal yang diterima. */
  hint?: string;
  className?: string;
}

export function DatePicker({
  id,
  value,
  onChange,
  disabled = false,
  invalid = false,
  isDateAllowed,
  hint,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const valueId = `${id}-value`;

  const parsed = parseISO(value);
  const selected = isValid(parsed) ? parsed : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        disabled={disabled}
        aria-invalid={invalid}
        // Nama tombol diambil dari Label, jadi tanggalnya perlu disebut terpisah.
        aria-describedby={valueId}
        className={cn(
          "brutal-input flex h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl bg-card px-3 text-left text-sm tabular-nums transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
          className
        )}
      >
        <span
          id={valueId}
          className={cn("truncate", !selected && "text-muted-foreground")}
        >
          {selected ? formatCycleDate(value) : "Pilih tanggal"}
        </span>
        <CalendarDays
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="w-auto p-1"
      >
        <Calendar
          mode="single"
          required
          autoFocus
          locale={indonesianLocale}
          selected={selected}
          defaultMonth={selected}
          today={parseISO(getJakartaToday())}
          disabled={
            isDateAllowed && ((date) => !isDateAllowed(toDateValue(date)))
          }
          onSelect={(date) => {
            onChange(toDateValue(date));
            setOpen(false);
          }}
          className="tabular-nums [--cell-size:--spacing(10)]"
        />
        {hint && (
          <p className="px-2 pb-2 text-center text-xs text-muted-foreground tabular-nums">
            {hint}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
