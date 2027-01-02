"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Income Section: Gaji Pokok vs Freelance (Fase F10, R1, R3)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Memisahkan tampilan pemasukan bulan berjalan menjadi 2 bagian jelas:
 * 1. Pemasukan Gaji Pokok (terikat pada pos-pos wajib & kebutuhan rutin).
 * 2. Daftar `Pemasukan Tambahan / Freelance` yang secara dinamis memperbesar
 *    kuota Uang Bebas / Tabungan.
 * 3. Modal `Tambah Pemasukan Tambahan` dengan validasi inline dan notifikasi
 *    otomatis bahwa dana freelance dialokasikan ke kuota Uang Bebas.
 */

import * as React from "react";
import {
  Briefcase,
  TrendingUp,
  Plus,
  Trash2,
  Loader2,
  ArrowUpRight,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DatePicker } from "@/components/common/DatePicker";
import { runWithActionToast } from "@/lib/action-toast";
import { createRequestIdKeeper } from "@/lib/request-id";
import {
  formatRupiah,
  parseRupiah,
} from "@/lib/financial-calculations";
import {
  formatCycleRange,
  isDateWithinMonthCycle,
  resolveDefaultCycleDate,
  type MonthCycle,
} from "@/lib/month-cycle";
import { addIncome, deleteIncome } from "@/actions/incomes";
import { cn } from "@/lib/utils";

export interface IncomeDetailItem {
  id: string;
  source: string;
  amount: number;
  date: string;
  isBaseSalary: boolean;
}

interface IncomeSectionProps {
  monthId?: string;
  isClosed?: boolean;
  baseSalary: number;
  incomes?: IncomeDetailItem[];
  cycle?: MonthCycle;
}

export function IncomeSection({
  monthId,
  isClosed = false,
  baseSalary,
  incomes = [],
  cycle,
}: IncomeSectionProps) {
  const [openModal, setOpenModal] = React.useState(false);
  const [source, setSource] = React.useState("");
  const [amountRaw, setAmountRaw] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<{
    source?: string;
    amount?: string;
    date?: string;
  }>({});
  const [isPending, startTransition] = React.useTransition();
  const requestIdKeeperRef = React.useRef(createRequestIdKeeper());
  const isSubmittingRef = React.useRef(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [incomeToDelete, setIncomeToDelete] = React.useState<{
    id: string;
    source: string;
    amount: number;
  } | null>(null);
  const [deficitWarning, setDeficitWarning] = React.useState<{
    id: string;
    source: string;
    amount: number;
    shockDeficit: number;
    errorMessage: string;
  } | null>(null);

  const defaultDate = React.useMemo(
    () => resolveDefaultCycleDate(cycle),
    [cycle]
  );

  const [date, setDate] = React.useState(defaultDate);

  React.useEffect(() => {
    setDate(defaultDate);
  }, [defaultDate]);

  const extraIncomes = React.useMemo(
    () => incomes.filter((inc) => !inc.isBaseSalary),
    [incomes]
  );

  const totalExtra = React.useMemo(
    () => extraIncomes.reduce((acc, item) => acc + item.amount, 0),
    [extraIncomes]
  );

  const handleAddFreelance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!monthId || isPending || isSubmittingRef.current) return;

    const trimmedSource = source.trim();
    const numericAmount = parseRupiah(amountRaw);
    const errors: { source?: string; amount?: string } = {};

    if (trimmedSource.length < 2) {
      errors.source = "Sumber pemasukan minimal 2 karakter (misal: Proyek Lepas)";
    }
    if (numericAmount <= 0) {
      errors.amount = "Nominal pemasukan harus lebih besar dari Rp 0";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const isBaseSalary = false;
    const signature = JSON.stringify([
      monthId,
      trimmedSource,
      numericAmount,
      date,
      isBaseSalary,
    ]);
    const clientId = requestIdKeeperRef.current.idFor(signature);

    isSubmittingRef.current = true;
    setFieldErrors({});
    startTransition(async () => {
      try {
        const res = await runWithActionToast({
          loading: "Menyimpan pemasukan…",
          run: () =>
            addIncome({
              clientId,
              monthId,
              source: trimmedSource,
              amount: numericAmount,
              date,
              isBaseSalary,
            }),
          success: () => ({
            type: "success",
            title: `+${formatRupiah(numericAmount)} ditambahkan`,
            description: `Menambah kuota Uang Bebas dari "${trimmedSource}".`,
          }),
          failure: "Pemasukan belum tersimpan",
        });

        if (!res.success) {
          const hasSpecificFieldError = Boolean(
            res.fieldErrors?.source?.[0] ||
              res.fieldErrors?.amount?.[0] ||
              res.fieldErrors?.date?.[0]
          );
          setFieldErrors({
            source:
              res.fieldErrors?.source?.[0] ??
              (hasSpecificFieldError ? undefined : res.error),
            amount: res.fieldErrors?.amount?.[0],
            date: res.fieldErrors?.date?.[0],
          });
          return;
        }

        requestIdKeeperRef.current.confirm();
        setSource("");
        setAmountRaw("");
        setOpenModal(false);
      } finally {
        isSubmittingRef.current = false;
      }
    });
  };

  const handleDeleteIncome = (
    id: string,
    label: string,
    amount: number = 0,
    allowDeficit = false
  ) => {
    setDeletingId(id);
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menghapus pemasukan…",
        run: () => deleteIncome({ incomeId: id, allowDeficit }),
        success: () => ({
          type: "success",
          title: `Pemasukan "${label}" dihapus`,
        }),
        // Defisit bukan kegagalan akhir: dialog peringatan di bawah yang melanjutkan.
        failure: (failed) =>
          failed.fieldErrors?.allowDeficit
            ? null
            : {
                type: "error",
                title: "Tidak bisa menghapus pemasukan",
                description: failed.error,
              },
      });
      setDeletingId(null);
      if (!res.success) {
        if (res.fieldErrors?.allowDeficit) {
          const raw = res.fieldErrors.allowDeficit[0] ?? "";
          const match = raw.match(/SHOCK_DEFICIT:(\d+)/);
          const shockDeficit = match ? Number(match[1]) : 0;
          setDeficitWarning({
            id,
            source: label,
            amount,
            shockDeficit,
            errorMessage: res.error,
          });
        }
        return;
      }
      setDeficitWarning(null);
    });
  };

  return (
    <section className="space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            Pemasukan Bulan Ini
          </h2>
          <p className="text-xs text-muted-foreground">
            Gaji pokok mendanai pos rutin, sedangkan pemasukan tambahan
            otomatis menambah kuota Uang Bebas.
          </p>
        </div>

        {monthId && !isClosed && (
          <Dialog
            open={openModal}
            onOpenChange={(next) => {
              setOpenModal(next);
              if (!next) {
                setSource("");
                setAmountRaw("");
                setFieldErrors({});
              }
            }}
          >
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-9 px-3.5 rounded-xl gap-1.5 text-xs font-semibold self-start sm:self-auto"
              >
                <Plus className="size-3.5 text-success" />
                <span>Tambah Pemasukan</span>
              </Button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-md max-h-[90dvh]">
              <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
                <DialogTitle className="text-base font-bold text-foreground">
                  Tambah Pemasukan Tambahan
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                  Catat pemasukan di luar gaji pokok seperti proyek freelance,
                  bonus, atau komisi.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleAddFreelance}
                className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
                noValidate
              >
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">

                {/* Informasi Penambahan Kuota Uang Bebas */}
                <div className="flex items-start gap-2.5 rounded-xl border border-success/25 bg-success/10 p-3 text-xs text-success">
                  <TrendingUp className="size-4 shrink-0 mt-0.5 text-success" />
                  <p className="leading-relaxed">
                    Pemasukan tambahan ini otomatis menambah kuota{" "}
                    <strong>Uang Bebas / Tabungan</strong> tanpa mengubah alokasi
                    pos wajib Anda.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="income-source" className="text-xs font-medium">
                      Sumber Pemasukan
                    </Label>
                    <Input
                      id="income-source"
                      placeholder="Contoh: Proyek Freelance / Komisi"
                      aria-invalid={Boolean(fieldErrors.source) || undefined}
                      value={source}
                      onChange={(e) => {
                        setSource(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, source: undefined }));
                      }}
                      className={cn(
                        "h-10 rounded-xl text-xs",
                        fieldErrors.source && "border-destructive"
                      )}
                    />
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {[
                        "Proyek Freelance",
                        "Bonus Kinerja",
                        "Komisi / Insentif",
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setSource(preset);
                            setFieldErrors((prev) => ({ ...prev, source: undefined }));
                          }}
                          className="min-h-8 pointer-coarse:min-h-11 rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    {fieldErrors.source && (
                      <p className="text-xs font-medium text-destructive">
                        {fieldErrors.source}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="income-amount" className="text-xs font-medium">
                        Nominal (Rp)
                      </Label>
                      <Input
                        id="income-amount"
                        type="text"
                        inputMode="numeric"
                        aria-invalid={Boolean(fieldErrors.amount) || undefined}
                        placeholder="250.000"
                        value={
                          parseRupiah(amountRaw) > 0
                            ? parseRupiah(amountRaw).toLocaleString("id-ID")
                            : ""
                        }
                        onChange={(e) => {
                          setAmountRaw(String(parseRupiah(e.target.value)));
                          setFieldErrors((prev) => ({ ...prev, amount: undefined }));
                        }}
                        className={cn(
                          "h-10 rounded-xl text-xs tabular-nums",
                          fieldErrors.amount && "border-destructive"
                        )}
                      />
                      {fieldErrors.amount && (
                        <p className="text-xs font-medium text-destructive">
                          {fieldErrors.amount}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="income-date" className="text-xs font-medium">
                        Tanggal Terima
                      </Label>
                      <DatePicker
                        id="income-date"
                        value={date}
                        onChange={(nextDate) => {
                          setDate(nextDate);
                          setFieldErrors((prev) => ({ ...prev, date: undefined }));
                        }}
                        invalid={Boolean(fieldErrors.date)}
                        isDateAllowed={
                          cycle && ((d) => isDateWithinMonthCycle(d, cycle))
                        }
                        hint={
                          cycle &&
                          `Bisa dicatat: ${formatCycleRange({
                            startDate: cycle.startDate,
                            endDate: cycle.lastEntryDate,
                          })}`
                        }
                        className="h-10 text-xs"
                      />
                      {fieldErrors.date && (
                        <p className="text-xs font-medium text-destructive">
                          {fieldErrors.date}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                </div>

                <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOpenModal(false)}
                    className="rounded-xl cursor-pointer"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPending}
                    className="rounded-xl gap-1.5 cursor-pointer font-semibold"
                  >
                    {isPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Plus className="size-3.5" />
                    )}
                    <span>Simpan Pemasukan</span>
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Kartu Gaji Pokok */}
        <Card className="rounded-2xl bg-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Briefcase className="size-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Pemasukan Utama Rutin
                </span>
                <h3 className="text-sm font-bold text-foreground tabular-nums">
                  {`Gaji Pokok: ${formatRupiah(baseSalary)}`}
                </h3>
              </div>
            </div>
            <Badge
              variant="secondary"
              className="rounded-full text-[10px] font-semibold gap-1 px-2.5 py-0.5"
            >
              <ShieldCheck className="size-3 text-success" />
              <span>Terikat Pos Rutin</span>
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Dipakai untuk mendanai pos wajib, kebutuhan harian, dan cicilan
            bulan ini.
          </p>
        </Card>

        {/* 2. Kartu Pemasukan Tambahan */}
        <Card className="rounded-2xl bg-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
                <ArrowUpRight className="size-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Penambah Uang Bebas
                </span>
                <h3 className="text-sm font-bold text-foreground tabular-nums">
                  {`Pemasukan Tambahan: +${formatRupiah(totalExtra)}`}
                </h3>
              </div>
            </div>
            <Badge
              variant="outline"
              className="rounded-full text-[10px] font-semibold border-success/30 bg-success/10 text-success"
            >
              {extraIncomes.length} Sumber
            </Badge>
          </div>

          {extraIncomes.length === 0 ? (
            <p className="text-xs text-muted-foreground py-1 leading-relaxed">
              Belum ada pemasukan tambahan pada bulan ini. Setiap pemasukan di
              luar gaji pokok otomatis menambah kuota Uang Bebas.
            </p>
          ) : (
            <div className="space-y-1.5 pt-1 max-h-36 overflow-y-auto pr-1">
              {extraIncomes.map((inc) => (
                <div
                  key={inc.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">
                      {inc.source}
                    </p>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {inc.date}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-success tabular-nums">
                      {`+${formatRupiah(inc.amount)}`}
                    </span>
                    {!isClosed && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={deletingId === inc.id || isPending}
                        onClick={() =>
                          setIncomeToDelete({
                            id: inc.id,
                            source: inc.source,
                            amount: inc.amount,
                          })
                        }
                        className="size-7 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                        aria-label={`Hapus pemasukan ${inc.source}`}
                      >
                        {deletingId === inc.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="size-3.5" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Modal Dialog Konfirmasi Hapus Pemasukan */}
      <Dialog
        open={Boolean(incomeToDelete)}
        onOpenChange={(open) => !open && setIncomeToDelete(null)}
      >
        <DialogContent className="sm:max-w-md max-h-[90dvh]">
          <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
            <DialogTitle className="text-base font-bold text-foreground">
              Konfirmasi Hapus Pemasukan
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Apakah Anda yakin ingin menghapus pemasukan ini dari catatan bulan berjalan?
            </DialogDescription>
          </DialogHeader>

          {incomeToDelete && (
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 min-h-0 text-xs">
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Sumber Pemasukan</span>
                  <span className="font-bold text-foreground">
                    {incomeToDelete.source}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Nominal</span>
                  <span className="font-extrabold text-foreground tabular-nums text-sm">
                    {formatRupiah(incomeToDelete.amount)}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Menghapus pemasukan ini akan mengurangi total pemasukan bulan ini dan menyesuaikan kuota Uang Bebas.
              </p>
            </div>
          )}

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIncomeToDelete(null)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!incomeToDelete || deletingId === incomeToDelete?.id}
              onClick={() => {
                if (incomeToDelete) {
                  const { id, source, amount } = incomeToDelete;
                  setIncomeToDelete(null);
                  handleDeleteIncome(id, source, amount);
                }
              }}
              className="rounded-xl gap-1.5 font-semibold cursor-pointer"
            >
              {deletingId === incomeToDelete?.id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              <span>Hapus Pemasukan</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Dialog Peringatan Defisit Anggaran (SC-06) */}
      <Dialog
        open={Boolean(deficitWarning)}
        onOpenChange={(open) => !open && setDeficitWarning(null)}
      >
        <DialogContent className="sm:max-w-md max-h-[90dvh]">
          <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5 shrink-0" />
              <DialogTitle className="text-base font-bold text-foreground">
                Peringatan Defisit Anggaran
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed mt-1">
              Pemasukan ini telah terpakai untuk belanja. Menghapusnya akan menyebabkan anggaran defisit.
            </DialogDescription>
          </DialogHeader>

          {deficitWarning && (
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5 min-h-0 text-xs">
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Pemasukan Dihapus</span>
                  <span className="font-bold text-foreground">
                    {deficitWarning.source}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Nominal</span>
                  <span className="font-extrabold text-foreground tabular-nums text-sm">
                    {formatRupiah(deficitWarning.amount)}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-destructive/20 flex items-center justify-between text-destructive">
                  <span className="font-semibold">Potensi Defisit Anggaran</span>
                  <span className="font-black tabular-nums text-sm">
                    {`-${formatRupiah(deficitWarning.shockDeficit)}`}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-[11px] text-muted-foreground leading-relaxed">
                <p>
                  Kuotanya sudah terlanjur Anda belanjakan di bulan berjalan. Jika tetap dihapus, Uang Bebas / Saldo bulan ini akan menjadi <strong>minus (defisit)</strong>.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeficitWarning(null)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!deficitWarning || deletingId === deficitWarning?.id}
              onClick={() => {
                if (deficitWarning) {
                  const { id, source, amount } = deficitWarning;
                  handleDeleteIncome(id, source, amount, true);
                }
              }}
              className="rounded-xl gap-1.5 font-semibold cursor-pointer"
            >
              {deletingId === deficitWarning?.id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              <span>Tetap Hapus</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
