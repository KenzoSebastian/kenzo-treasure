"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — 1-Click Month Generator Dialog (CreateMonthDialog)
 * ==============================================================================
 *
 * Antarmuka modal untuk membuat siklus bulan baru.
 * Mewarisi `defaultBaseSalary` pengguna dari database dan menavigasikan ke
 * siklus bulan baru menggunakan `startMonthSwitch` (`MonthNavigationContext`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Loader2,
  CalendarPlus,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/common/DatePicker";
import { createMonthlyCycle } from "@/actions/months";
import { runWithActionToast } from "@/lib/action-toast";
import { INDONESIAN_MONTH_NAMES } from "@/lib/month-generator";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import {
  DEFAULT_PAYDAY,
  calculateCycleStartDate,
  formatCycleRange,
  getJakartaToday,
  resolveCycleMonth,
  resolveMonthCycle,
  validateCycleStartDate,
} from "@/lib/month-cycle";
import { sanitizeDigitInput } from "@/lib/numeric-input";
import { useMonthNavigation } from "./MonthNavigationContext";

export interface CreateMonthDialogProps {
  trigger?: React.ReactNode;
  latestMonth?: {
    year: number;
    monthIndex: number;
    startDate?: string | null;
  } | null;
  defaultBaseSalary?: number | null;
  /** Tanggal gajian dari Pengaturan (1-31). */
  payday?: number;
  templateCount?: number;
  initialTrigger?: boolean;
}

export function CreateMonthDialog({
  trigger,
  latestMonth,
  defaultBaseSalary = null,
  payday = DEFAULT_PAYDAY,
  templateCount = 0,
  initialTrigger = false,
}: CreateMonthDialogProps) {
  const router = useRouter();
  const { startMonthSwitch } = useMonthNavigation();
  const [open, setOpen] = React.useState(initialTrigger);
  const [unclosedWarning, setUnclosedWarning] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const defaultYear = React.useMemo(() => {
    if (!latestMonth) return resolveCycleMonth(getJakartaToday(), payday).year;
    return latestMonth.monthIndex === 12
      ? latestMonth.year + 1
      : latestMonth.year;
  }, [latestMonth, payday]);

  const defaultMonthIndex = React.useMemo(() => {
    if (!latestMonth) {
      return resolveCycleMonth(getJakartaToday(), payday).monthIndex;
    }
    return latestMonth.monthIndex === 12 ? 1 : latestMonth.monthIndex + 1;
  }, [latestMonth, payday]);

  const [year, setYear] = React.useState<number>(defaultYear);
  // Teks kolom Tahun selama diketik (audit UI No 37). `year` hanya diganti saat teksnya
  // sudah 4 digit, jadi menghapus "2026" lalu mengetik "2027" tidak pernah menjadi 0 atau
  // "02027", dan pratinjau siklus tidak dihitung dari tahun setengah jadi.
  const [yearText, setYearText] = React.useState<string>(String(defaultYear));
  const [monthIndex, setMonthIndex] = React.useState<number>(defaultMonthIndex);
  const [baseSalary, setBaseSalary] = React.useState<number>(
    defaultBaseSalary && defaultBaseSalary > 0 ? defaultBaseSalary : 0
  );
  // `null` = ikut jadwal gajian, sehingga berganti bulan langsung memperbarui tanggalnya.
  const [customStartDate, setCustomStartDate] = React.useState<string | null>(null);
  const [hasEditedSalary, setHasEditedSalary] = React.useState<boolean>(false);

  React.useEffect(() => {
    setYear(defaultYear);
    setYearText(String(defaultYear));
    setMonthIndex(defaultMonthIndex);
  }, [defaultYear, defaultMonthIndex]);

  React.useEffect(() => {
    if (!hasEditedSalary && defaultBaseSalary && defaultBaseSalary > 0) {
      setBaseSalary(defaultBaseSalary);
    }
  }, [defaultBaseSalary, hasEditedSalary]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setYear(defaultYear);
      setYearText(String(defaultYear));
      setMonthIndex(defaultMonthIndex);
      setHasEditedSalary(false);
      setCustomStartDate(null);
      setBaseSalary(defaultBaseSalary && defaultBaseSalary > 0 ? defaultBaseSalary : 0);
      setUnclosedWarning(null);
    }
  };

  const handleSalaryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setHasEditedSalary(true);
    const rawValue = e.target.value;
    const numericValue = parseRupiah(rawValue);
    setBaseSalary(numericValue);
  };

  const isBeforeLatestMonth = React.useMemo(() => {
    if (!latestMonth) return false;
    return year * 12 + monthIndex < latestMonth.year * 12 + latestMonth.monthIndex;
  }, [latestMonth, year, monthIndex]);

  const startDate =
    customStartDate ?? calculateCycleStartDate(year, monthIndex, payday);
  const getStartDateError = (candidate: string) =>
    validateCycleStartDate({
      startDate: candidate,
      year,
      monthIndex,
      payday,
      previousMonth: latestMonth,
    });
  const startDateError = getStartDateError(startDate);
  const yearError =
    yearText.length !== 4 ? "Tahun harus 4 digit, misalnya 2027." : null;

  const executeCreateMonth = (allowUnclosed = false) => {
    // Enter ditekan saat kolom Tahun belum 4 digit: jangan diam-diam memakai tahun sah terakhir.
    if (yearText.length !== 4) {
      toast.error("Tahun harus 4 digit, misalnya 2027.");
      return;
    }
    if (isBeforeLatestMonth) {
      toast.error("Tidak dapat memilih bulan sebelum siklus terakhir.");
      return;
    }

    if (startDateError) {
      toast.error(startDateError);
      return;
    }

    if (baseSalary <= 0) {
      toast.error("Gaji pokok harus bernilai positif (lebih besar dari Rp 0)");
      return;
    }

    startTransition(async () => {
      const result = await runWithActionToast({
        loading: "Membuat siklus bulan…",
        run: () =>
          createMonthlyCycle({
            year,
            monthIndex,
            startDate,
            baseSalary,
            allowUnclosedPrevious: allowUnclosed,
          }),
        success: (data) => ({
          type: "success",
          title: "Bulan baru dibuat",
          description: `${data.name} aktif dengan ${data.categoriesCreated} pos anggaran.`,
        }),
        failure: (failed) =>
          // Peringatannya tampil di dalam dialog, lengkap dengan tombol lanjutannya.
          failed.error.includes("belum ditutup buku")
            ? null
            : {
                type: "error",
                title: "Tidak bisa membuat siklus bulan",
                description: failed.error,
              },
      });

      if (!result.success) {
        if (result.error.includes("belum ditutup buku")) {
          setUnclosedWarning(result.error);
        }
        return;
      }

      if (result.data.budgetShortfall > 0) {
        toast.warning("Gaji belum menutup semua pos", {
          description: `Total pos melebihi gaji ${formatRupiah(result.data.budgetShortfall)}. Uang Bebas diisi Rp 0; kurangi target pos lain.`,
          duration: 10_000,
        });
      }

      setUnclosedWarning(null);
      setOpen(false);
      startMonthSwitch(result.data.monthId, result.data.name, () => {
        router.push(`/dashboard?month=${result.data.monthId}`);
        router.refresh();
      });
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeCreateMonth(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button
            size="sm"
            className="h-9 px-3.5 gap-1.5 font-medium rounded-xl"
          >
            <Plus className="size-4" />
            <span>Buat Bulan Baru</span>
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <CalendarPlus className="size-3.5 text-foreground/80" />
            <span>Siklus Bulanan</span>
          </div>
          <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
            Buat Bulan Baru
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            {latestMonth
              ? "Menyalin pos anggaran dan cicilan aktif dari bulan sebelumnya."
              : templateCount > 0
              ? `Membuat bulan pertama dari ${templateCount} pos anggaran rutin Anda.`
              : "Buat catatan anggaran untuk bulan ini."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 w-full m-0 p-0">
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {unclosedWarning && (
              <div className="rounded-xl border border-warning/40 bg-warning/15 p-3.5 space-y-3">
                <div className="flex items-start gap-2 text-xs text-foreground">
                  <AlertCircle className="size-4 shrink-0 text-warning mt-0.5" />
                  <span className="leading-relaxed">{unclosedWarning}</span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setUnclosedWarning(null)}
                    className="rounded-lg h-9 px-3 text-xs cursor-pointer"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isPending}
                    onClick={() => executeCreateMonth(true)}
                    className="rounded-lg h-9 px-3 text-xs font-semibold bg-warning hover:bg-warning/90 text-warning-foreground cursor-pointer"
                  >
                    Tetap Buat
                  </Button>
                </div>
              </div>
            )}

            {/* 1. Baris Pemilih Bulan & Tahun */}
            <div className="grid grid-cols-2 gap-3 items-start">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="month-select" className="text-xs font-medium">
                  Bulan
                </Label>
                <Select
                  value={String(monthIndex)}
                  onValueChange={(val) => {
                    setMonthIndex(Number(val));
                    setCustomStartDate(null);
                  }}
                  disabled={isPending}
                >
                  <SelectTrigger
                    id="month-select"
                    className="h-10! w-full rounded-xl"
                  >
                    <SelectValue placeholder="Pilih Bulan" />
                  </SelectTrigger>
                  <SelectContent
                    className="rounded-xl max-h-56"
                    position="popper"
                  >
                    {INDONESIAN_MONTH_NAMES.map((name, idx) => {
                      const candidateMonthIndex = idx + 1;
                      const isPastOrCurrentLatest = Boolean(
                        latestMonth &&
                          year * 12 + candidateMonthIndex <=
                            latestMonth.year * 12 + latestMonth.monthIndex
                      );
                      return (
                        <SelectItem
                          key={candidateMonthIndex}
                          value={String(candidateMonthIndex)}
                          disabled={isPastOrCurrentLatest}
                        >
                          {name}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="year-input" className="text-xs font-medium">
                  Tahun
                </Label>
                <Input
                  id="year-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  aria-invalid={Boolean(yearError) || undefined}
                  value={yearText}
                  onChange={(e) => {
                    const next = sanitizeDigitInput(e.target.value, 4);
                    setYearText(next);
                    if (next.length === 4) {
                      setYear(Number(next));
                      setCustomStartDate(null);
                    }
                  }}
                  // Teks belum 4 digit saat kolom ditinggalkan: kembali ke tahun terakhir yang sah.
                  onBlur={() => setYearText(String(year))}
                  disabled={isPending}
                  required
                  className="h-10! w-full rounded-xl tabular-nums"
                />
              </div>
            </div>

            {yearError && (
              <p className="text-xs font-medium text-destructive">
                {yearError}
              </p>
            )}

            {isBeforeLatestMonth && (
              <p className="text-[11px] font-medium text-destructive">
                Tidak dapat memilih bulan sebelum siklus terakhir ({INDONESIAN_MONTH_NAMES[(latestMonth?.monthIndex ?? 1) - 1]} {latestMonth?.year}).
              </p>
            )}

            {/* 2. Tanggal Gajian yang Membuka Siklus */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cycle-start-input" className="text-xs font-medium">
                Mulai dari Tanggal Gajian
              </Label>
              <DatePicker
                id="cycle-start-input"
                value={startDate}
                onChange={setCustomStartDate}
                disabled={isPending}
                invalid={Boolean(startDateError)}
                isDateAllowed={(date) => getStartDateError(date) === null}
                className="h-10"
              />
              {startDateError ? (
                <p className="text-[11px] font-medium text-destructive">
                  {startDateError}
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Siklus {formatCycleRange(resolveMonthCycle({ year, monthIndex, startDate }, null, payday))}.
                  Ubah jika gaji cair lebih cepat atau telat.
                </p>
              )}
            </div>

            {/* 3. Gaji Pokok Rutin */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="salary-input" className="text-xs font-medium">
                Gaji Pokok Awal
              </Label>
              <div className="relative">
                <Input
                  id="salary-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={
                    baseSalary > 0
                      ? formatRupiah(baseSalary, { prefix: false })
                      : ""
                  }
                  onChange={handleSalaryChange}
                  placeholder="Contoh: 5.000.000"
                  disabled={isPending}
                  required
                  className="h-10! w-full rounded-xl tabular-nums pl-9"
                />
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground pointer-events-none select-none">
                  Rp
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Menjadi dasar alokasi pos pengeluaran bulan ini.
              </p>
            </div>

            {/* 4. Infobox Cicilan Lunas */}
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-warning/15 border border-warning/40 text-foreground">
              <AlertCircle className="size-4 shrink-0 mt-0.5 text-warning" />
              <div className="text-xs leading-relaxed">
                <strong>Cicilan Lunas:</strong> Cicilan yang sudah{" "}
                <span className="inline-flex items-center gap-0.5 font-semibold">
                  <CheckCircle2 className="size-3 inline shrink-0" />
                  Lunas
                </span>{" "}
                tidak akan muncul lagi di bulan baru.
              </div>
            </div>
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={isPending}
              className="h-9 px-4 rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isPending ||
                baseSalary <= 0 ||
                isBeforeLatestMonth ||
                Boolean(startDateError) ||
                Boolean(yearError)
              }
              className="h-9 px-4 rounded-xl gap-1.5 font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Membuat...</span>
                </>
              ) : (
                <>
                  <Plus className="size-4" />
                  <span>Buat Bulan</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
