"use client";

/**
 * ==============================================================================
 * Kenzo Treasury - Quick Transaction Drawer (Fase F8, R1, R6, R7)
 * ==============================================================================
 *
 * Drawer/modal input pengeluaran harian cepat:
 * - Single-scroll sheet tanpa nested scroll container dan dengan sticky footer.
 * - Input nominal uang dengan auto-format titik ribuan (`tabular-nums`),
 *   keyboard angka ponsel (`inputMode="numeric"`), dan tombol `Semua Sisa (<nominal>)`.
 * - Auto-fill `description` saat memilih pos anggaran selain `uang_bebas_tabungan`
 *   dengan pelacakan perubahan manual (`lastAutoDescriptionRef`).
 * - Selector Metode Pembayaran menggunakan `SlidingSegmentedControl`.
 * - React Hook Form + Zod resolver dengan validasi error inline di bawah field
 *   dan optimistic close (<50ms) yang mempertahankan error server saat dibuka ulang.
 * - Saat koneksi terputus, pengeluaran masuk antrean perangkat
 *   (`offline-transaction-queue`) dan dikirim oleh `useOfflineSync`.
 * - Drawer sudah tertutup saat server masih bekerja, jadi statusnya ditampilkan di toast
 *   (`runWithActionToast`): "Menyimpan…" → "Tersimpan" + Batal, atau gagal.
 */

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Zap, Loader2, Check } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { DatePicker } from "@/components/common/DatePicker";
import { SlidingSegmentedControl } from "@/components/common/SlidingSegmentedControl";
import {
  createTransactionSchema,
  type CreateTransactionInput,
} from "@/schemas/transaction.schema";
import {
  cancelClientTransaction,
  createTransaction,
  softDeleteTransaction,
} from "@/actions/transactions";
import {
  cancelQueuedOrSavedTransaction,
  enqueueTransaction,
  type CancelExpenseOutcome,
  type QueuedTransactionInput,
} from "@/lib/offline-transaction-queue";
import { createRequestIdKeeper, type RequestIdKeeper } from "@/lib/request-id";
import {
  runWithActionToast,
  type ActionToast,
  type ToastAction,
} from "@/lib/action-toast";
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
import { cn } from "@/lib/utils";
import { prefersTouchInput } from "@/lib/overlay-guards";
import type { ActionResponse, TransactionMethod } from "@/types";

export interface QuickCategoryOption {
  id: string;
  name: string;
  icon: string;
  remaining: number;
  group?: "pos_wajib" | "kebutuhan" | "uang_bebas_tabungan";
  liabilityId?: string | null;
}

export interface QuickTransactionDrawerProps {
  /** Pemilik antrean offline. Tanpa nilai ini, transaksi tidak disimpan di perangkat. */
  userId?: string;
  monthId?: string;
  categories: QuickCategoryOption[];
  defaultCategoryId?: string;
  /** Rentang siklus aktif untuk default tanggal yang valid */
  cycle?: MonthCycle;
  isClosed?: boolean;
  trigger?: React.ReactNode;
  floatingMobile?: boolean;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialAmount?: number;
  initialDescription?: string;
}

type SaveOutcome =
  | { isQueued: true }
  | { isQueued: false; id: string; relocatedToMonth?: string };

type CancelledFrom = Exclude<CancelExpenseOutcome["outcome"], "failed">;

const PAYMENT_METHODS: Array<{ value: TransactionMethod; label: string }> = [
  { value: "qris", label: "QRIS" },
  { value: "cash", label: "Tunai" },
  { value: "debit", label: "Debit" },
  { value: "transfer", label: "Transfer" },
];

const QUICK_AMOUNTS = [15_000, 25_000, 50_000, 100_000];

/**
 * Helper murni untuk menghitung sisa anggaran maksimum yang dapat dipakai pada
 * tombol cepat "Semua Sisa" (dijamin >= 0).
 */
export function resolveMaxCategoryRemaining(
  categories: QuickCategoryOption[],
  categoryId: string
): number {
  const selected = categories.find((c) => c.id === categoryId);
  if (!selected) return 0;
  return Math.max(0, Math.trunc(selected.remaining));
}

/**
 * Helper murni untuk menentukan nilai auto-fill keterangan berdasarkan pos anggaran.
 * Mengembalikan string kosong untuk `uang_bebas_tabungan` agar pengguna mengisi manual.
 */
export function resolveAutoDescriptionForCategory(
  category?: Pick<QuickCategoryOption, "name" | "group"> | null
): string {
  if (!category) return "";
  if (category.group === "uang_bebas_tabungan") return "";
  return category.name.trim();
}

/** Menutup keyboard HP dengan melepas fokus kolom yang sedang diketik. */
function blurActiveField() {
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}

/**
 * Keeper ID dibagi per akun di level modul agar pengguna HP yang menutup drawer FAB
 * setelah gagal B3 lalu membuka tombol Transaksi di header tetap memakai `clientId` sama.
 */
const expenseRequestIdKeepers = new Map<string, RequestIdKeeper>();
function getExpenseRequestIdKeeper(userId?: string): RequestIdKeeper {
  const key = userId ?? "__anon__";
  let keeper = expenseRequestIdKeepers.get(key);
  if (!keeper) {
    keeper = createRequestIdKeeper();
    expenseRequestIdKeepers.set(key, keeper);
  }
  return keeper;
}

export function QuickTransactionDrawer({
  userId,
  categories,
  defaultCategoryId,
  cycle,
  isClosed = false,
  trigger,
  floatingMobile = false,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  initialAmount = 0,
  initialDescription,
}: QuickTransactionDrawerProps) {
  const amountInputRef = React.useRef<HTMLInputElement>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const isOpen = controlledOpen ?? uncontrolledOpen;
  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (controlledOpen === undefined) {
        setUncontrolledOpen(nextOpen);
      }
      controlledOnOpenChange?.(nextOpen);
    },
    [controlledOpen, controlledOnOpenChange]
  );

  const validCategories = React.useMemo(
    () => categories.filter((c) => Boolean(c.id)),
    [categories]
  );

  const initialCategoryId =
    defaultCategoryId || validCategories[0]?.id || "";
  const initialCategory = validCategories.find(
    (c) => c.id === initialCategoryId
  );
  const computedInitialDesc =
    initialDescription !== undefined
      ? initialDescription
      : resolveAutoDescriptionForCategory(initialCategory);

  const defaultDate = React.useMemo(
    () => resolveDefaultCycleDate(cycle),
    [cycle]
  );

  const lastAutoDescriptionRef = React.useRef<string>(computedInitialDesc);
  const shouldSkipNextOpenResetRef = React.useRef<boolean>(false);
  const wasOpenRef = React.useRef<boolean>(defaultOpen);
  const isSubmittingRef = React.useRef<boolean>(false);

  const form = useForm({
    resolver: zodResolver(createTransactionSchema),
    defaultValues: {
      categoryId: initialCategoryId,
      amount: initialAmount,
      date: defaultDate,
      description: computedInitialDesc,
      method: "qris" as const,
    },
  });

  React.useEffect(() => {
    const transitionedToOpen = !wasOpenRef.current && isOpen;
    wasOpenRef.current = isOpen;

    if (!transitionedToOpen) return;

    isSubmittingRef.current = false;

    if (shouldSkipNextOpenResetRef.current) {
      shouldSkipNextOpenResetRef.current = false;
      return;
    }

    const resetCategoryId =
      defaultCategoryId || validCategories[0]?.id || "";
    const resetCategory = validCategories.find(
      (c) => c.id === resetCategoryId
    );
    const autoDesc =
      initialDescription !== undefined
        ? initialDescription
        : resolveAutoDescriptionForCategory(resetCategory);

    lastAutoDescriptionRef.current = autoDesc;
    form.reset({
      categoryId: resetCategoryId,
      amount: initialAmount,
      date: defaultDate,
      description: autoDesc,
      method: "qris",
    });
  }, [
    isOpen,
    defaultCategoryId,
    validCategories,
    defaultDate,
    initialAmount,
    initialDescription,
    form,
  ]);

  const watchedAmount = form.watch("amount");
  const watchedCategoryId = form.watch("categoryId");
  const watchedMethod = form.watch("method");
  const watchedDate = form.watch("date");
  const { errors } = form.formState;

  const maxCategoryRemaining = React.useMemo(
    () => resolveMaxCategoryRemaining(validCategories, watchedCategoryId),
    [validCategories, watchedCategoryId]
  );

  const handleSelectCategory = (cat: QuickCategoryOption) => {
    form.setValue("categoryId", cat.id, { shouldValidate: true });

    const currentDesc = (form.getValues("description") ?? "").trim();
    const isUntouchedOrAuto =
      currentDesc === "" || currentDesc === lastAutoDescriptionRef.current;

    if (isUntouchedOrAuto) {
      const nextAutoDesc = resolveAutoDescriptionForCategory(cat);
      lastAutoDescriptionRef.current = nextAutoDesc;
      form.setValue("description", nextAutoDesc, {
        shouldValidate: Boolean(errors.description),
      });
    }
  };

  async function onSubmit(values: CreateTransactionInput) {
    if (!isOpen || isClosed || isSubmitting || isSubmittingRef.current) return;
    isSubmittingRef.current = true;

    // Optimistic close (<50ms) untuk pengalaman sub-second logging. Keyboard ditutup lebih
    // dulu supaya tidak menutup belakangan setelah drawer hilang (PLANAUDITUI M3).
    blurActiveField();
    setOpen(false);
    setIsSubmitting(true);

    // ID dibuat di perangkat dan dipertahankan selama isian sama belum mendapat jawaban pasti,
    // sehingga "Coba lagi" setelah koneksi putus & storage penuh tidak mencatat dua kali (B3).
    const signature = JSON.stringify([
      values.categoryId,
      values.amount,
      values.date,
      values.description.trim(),
      values.method,
    ]);
    const keeper = getExpenseRequestIdKeeper(userId);
    const payload = {
      ...values,
      clientId: keeper.idFor(signature),
    };
    const summaryText = `${values.description} • ${formatRupiah(values.amount)}`;

    const res = await runWithActionToast({
      loading: navigator.onLine ? "Menyimpan pengeluaran…" : null,
      loadingDescription: summaryText,
      run: () => saveOrQueue(payload),
      success: (outcome, actionToast) =>
        outcome.isQueued
          ? {
              type: "info",
              title: "Tersimpan di perangkat",
              description: `${summaryText}. Dikirim otomatis saat server terjangkau.`,
              duration: 5000,
              isUndo: true,
              action: buildCancelAction(actionToast, summaryText, () =>
                cancelQueued(payload)
              ),
            }
          : {
              type: "success",
              title: "Pengeluaran tersimpan",
              description: outcome.relocatedToMonth
                ? `${summaryText} (dicatat di bulan ${outcome.relocatedToMonth})`
                : summaryText,
              duration: 5000,
              isUndo: true,
              action: buildCancelAction(actionToast, summaryText, async () => {
                const deleteRes = await softDeleteTransaction(outcome.id);
                return deleteRes.success
                  ? { success: true, data: "deleted_from_server" }
                  : deleteRes;
              }),
            },
      failure: "Pengeluaran belum tersimpan",
    });
    setIsSubmitting(false);

    if (res.success) {
      keeper.confirm();
      // Jangan buka `isSubmittingRef` sebelum animasi tutup Vaul selesai atau drawer
      // dibuka ulang, supaya ketukan ganda saat drawer menutup tidak membuat pengeluaran kedua.
      return;
    }

    isSubmittingRef.current = false;
    // Pertahankan input & error server hanya bila drawer masih tertutup; bila pengguna sudah
    // membuka ulang drawer untuk draf baru saat request masih berjalan, jangan timpa draf barunya.
    if (!wasOpenRef.current) {
      shouldSkipNextOpenResetRef.current = true;
      setOpen(true);
      if (res.fieldErrors?.date?.[0]) {
        form.setError("date", { message: res.fieldErrors.date[0] });
      } else {
        form.setError("description", {
          message: res.error || "Gagal mencatat pengeluaran.",
        });
      }
    }
  }

  /**
   * Kirim ke server, atau simpan ke antrean perangkat bila server tidak terjangkau. Jawaban
   * yang putus di tengah jalan juga masuk antrean: `clientId` mencegahnya tercatat dua kali.
   */
  async function saveOrQueue(
    payload: QueuedTransactionInput
  ): Promise<ActionResponse<SaveOutcome>> {
    const attemptedSend = navigator.onLine;
    const res = attemptedSend
      ? await createTransaction(payload).catch(() => null)
      : null;
    if (res?.success) {
      return {
        success: true,
        data: {
          isQueued: false,
          id: res.data.id,
          relocatedToMonth: res.data.relocatedToMonth,
        },
        ...(res.isReplay ? { isReplay: true } : {}),
      };
    }
    if (res && !res.retryable) return res;
    if (
      userId &&
      enqueueTransaction(userId, payload, undefined, {
        neverSent: !attemptedSend,
      })
    ) {
      return { success: true, data: { isQueued: true } };
    }
    return {
      success: false,
      error:
        "Server tidak terjangkau dan transaksi gagal disimpan di perangkat. Cek daftar transaksi dulu sebelum mencoba lagi.",
    };
  }

  async function cancelQueued(
    payload: QueuedTransactionInput
  ): Promise<ActionResponse<CancelledFrom>> {
    if (!userId) return { success: false, error: "Akun tidak dikenali." };
    const res = await cancelQueuedOrSavedTransaction({
      userId,
      payload,
      cancelOnServer: (itemPayload) =>
        navigator.onLine
          ? cancelClientTransaction(itemPayload, userId)
          : Promise.resolve({
              success: false,
              error: "Perangkat sedang offline.",
              retryable: true,
            }),
    });
    return res.outcome === "failed"
      ? {
          success: false,
          error: res.error || "Pengeluaran sudah terkirim dan gagal dibatalkan.",
        }
      : { success: true, data: res.outcome };
  }

  /** Tombol "Batal" di toast hasil. Prosesnya tampil di toast yang sama. */
  function buildCancelAction(
    actionToast: ActionToast,
    summaryText: string,
    cancel: () => Promise<ActionResponse<CancelledFrom>>
  ): ToastAction {
    return {
      label: "Batal",
      onClick: async () => {
        await runWithActionToast({
          toast: actionToast,
          loading: "Membatalkan pengeluaran…",
          loadingDescription: summaryText,
          run: cancel,
          success: (cancelledFrom) =>
            cancelledFrom === "pending_cancel"
              ? {
                  type: "info",
                  title: "Pembatalan dikirim saat server terjangkau",
                  description: `${summaryText} akan dibatalkan otomatis saat koneksi pulih.`,
                  duration: 5000,
                }
              : {
                  type: "info",
                  title: "Pengeluaran dibatalkan.",
                  description:
                    cancelledFrom === "removed_from_queue"
                      ? `${summaryText} dihapus dari antrean.`
                      : `${summaryText} telah dihapus.`,
                  duration: 3000,
                },
          failure: (failed) => ({
            type: "error",
            title: "Tidak bisa membatalkan pengeluaran",
            description: failed.error,
          }),
        });
      },
    };
  }

  if (isClosed || validCategories.length === 0) {
    return null;
  }

  // PLANAUDITUI M1/K12: fokus otomatis saat drawer masih meluncur membuat Safari iOS
  // menggeser halaman untuk mengejar kolom yang posisinya masih di bawah layar. Di layar
  // sentuh, keyboard baru muncul saat kolom Nominal disentuh; di laptop Nominal difokuskan
  // setelah animasi buka selesai.
  const handleAnimationEnd = (open: boolean) => {
    if (!open) {
      isSubmittingRef.current = false;
      return;
    }
    if (!prefersTouchInput()) {
      amountInputRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <Drawer open={isOpen} onOpenChange={setOpen} onAnimationEnd={handleAnimationEnd}>
      <DrawerTrigger asChild>
        {trigger ? (
          trigger
        ) : floatingMobile ? (
          <Button
            type="button"
            size="lg"
            // Di atas navigasi bawah (±62 px + safe area), bukan `bottom-20` tetap yang menimpa
            // navigasi di HP bergaris home (PLANAUDITUI M7).
            className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] right-4 z-40 md:hidden min-h-12 px-4 rounded-full shadow-lg gap-2 font-semibold"
          >
            <Plus className="size-5" />
            <span>Catat Pengeluaran</span>
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="min-h-10 lg:h-9 lg:min-h-9 px-3.5 rounded-xl gap-1.5 font-medium"
          >
            <Zap className="size-4" />
            <span>Catat Pengeluaran</span>
          </Button>
        )}
      </DrawerTrigger>

      <DrawerContent className="flex flex-col p-0 sm:max-w-lg sm:mx-auto">
        {/* Saat keyboard HP terbuka, header dipadatkan (judul diperkecil, deskripsi
            disembunyikan) agar kolom isian dapat ruang lebih (uji HP 25 Des 2026). */}
        <DrawerHeader className="px-6 pt-4 in-data-[keyboard=open]:pt-2 pb-2 text-left shrink-0 space-y-1">
          <DrawerTitle className="text-xl in-data-[keyboard=open]:text-base font-bold tracking-tight text-foreground">
            Catat Pengeluaran Harian
          </DrawerTitle>
          <DrawerDescription className="text-xs text-muted-foreground leading-relaxed in-data-[keyboard=open]:sr-only">
            Masukkan nominal, pilih pos anggaran, lalu simpan.
          </DrawerDescription>
        </DrawerHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="flex-1 overflow-y-auto space-y-5 px-6 py-4">
            {/* 1. Nominal Uang (Numpad Mobile + Quick Pills + Semua Sisa) */}
            <div className="space-y-2.5">
              <Label htmlFor="quick-amount" className="text-xs font-semibold text-foreground/90">
                Nominal Pengeluaran (Rp)
              </Label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground select-none">
                  Rp
                </span>
                <Input
                  id="quick-amount"
                  ref={amountInputRef}
                  type="text"
                  inputMode="numeric"
                  aria-invalid={Boolean(errors.amount) || undefined}
                  placeholder="0"
                  value={
                    Number(watchedAmount) > 0
                      ? formatRupiah(Number(watchedAmount), { prefix: false })
                      : ""
                  }
                  onChange={(e) => {
                    const parsed = parseRupiah(e.target.value);
                    form.setValue("amount", Math.max(0, parsed), {
                      shouldValidate: Boolean(errors.amount),
                    });
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text");
                    if (!pasted) return;
                    const el = e.currentTarget;
                    const replacesAll =
                      !el.value ||
                      (el.selectionStart === 0 && el.selectionEnd === el.value.length);
                    if (!replacesAll) return;
                    e.preventDefault();
                    form.setValue("amount", Math.max(0, parseRupiah(pasted, { pasted: true })), {
                      shouldValidate: Boolean(errors.amount),
                    });
                  }}
                  className={cn(
                    "min-h-12 pl-11 text-lg font-bold tabular-nums rounded-xl",
                    errors.amount &&
                      "border-destructive focus-visible:ring-destructive"
                  )}
                />
              </div>
              {errors.amount && (
                <p className="text-xs text-destructive">
                  {errors.amount.message}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() =>
                      form.setValue("amount", amt, { shouldValidate: true })
                    }
                    className="min-h-9 pointer-coarse:min-h-11 rounded-lg border border-border/70 bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground tabular-nums transition-[color,background-color,transform,scale] duration-150 hover:bg-muted cursor-pointer active:scale-95 motion-reduce:active:scale-100"
                  >
                    {formatRupiah(amt, { prefix: false })}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={maxCategoryRemaining <= 0}
                  onClick={() => {
                    if (maxCategoryRemaining > 0) {
                      form.setValue("amount", maxCategoryRemaining, {
                        shouldValidate: true,
                      });
                    }
                  }}
                  className={cn(
                    "min-h-9 pointer-coarse:min-h-11 rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-[color,background-color,transform,scale] duration-150",
                    maxCategoryRemaining > 0
                      ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 cursor-pointer active:scale-95 motion-reduce:active:scale-100"
                      : "border-border/50 bg-muted/20 text-muted-foreground cursor-not-allowed opacity-60"
                  )}
                >
                  {maxCategoryRemaining > 0
                    ? `Semua Sisa (${formatRupiah(maxCategoryRemaining)})`
                    : "Sisa Pos Habis"}
                </button>
              </div>
            </div>

            {/* 2. Selector Cepat Pos Kategori Anggaran (Single-scroll tanpa nested overflow) */}
            <div className="space-y-2.5">
              <Label className="text-xs font-semibold text-foreground/90">Pilih Pos Anggaran</Label>
              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
                {validCategories.map((cat) => {
                  const selected = watchedCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleSelectCategory(cat)}
                      className={cn(
                        "flex items-center justify-between gap-2.5 rounded-xl border p-3 text-left text-xs transition-colors duration-150 cursor-pointer",
                        selected
                          ? "border-primary bg-primary/10 text-foreground font-semibold"
                          : "border-border/70 bg-card text-muted-foreground hover:text-foreground hover:bg-muted/30"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AppCategoryIcon
                          iconKey={cat.icon}
                          group={cat.group}
                          liabilityId={cat.liabilityId}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-foreground text-xs font-medium">
                            {cat.name}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                            Sisa: {formatRupiah(cat.remaining)}
                          </p>
                        </div>
                      </div>
                      {selected && (
                        <Check className="size-3.5 text-primary shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
              {errors.categoryId && (
                <p className="text-xs text-destructive">
                  {errors.categoryId.message}
                </p>
              )}
            </div>

            {/* 3. Selector Cepat Metode Bayar (SlidingSegmentedControl) */}
            <div className="space-y-2.5">
              <Label className="text-xs font-semibold text-foreground/90">Metode Pembayaran</Label>
              <SlidingSegmentedControl
                options={PAYMENT_METHODS}
                value={watchedMethod ?? "qris"}
                onValueChange={(val) =>
                  form.setValue(
                    "method",
                    val as "cash" | "debit" | "qris" | "transfer",
                    { shouldValidate: true }
                  )
                }
                role="radiogroup"
                ariaLabel="Metode pembayaran"
                fullWidth
                size="md"
                recalculateTrigger={isOpen}
              />
            </div>

            {/* 4. Keterangan & Tanggal */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2 space-y-2">
                <Label htmlFor="quick-desc" className="text-xs font-semibold text-foreground/90">
                  Keterangan Singkat
                </Label>
                <Input
                  id="quick-desc"
                  type="text"
                  aria-invalid={Boolean(errors.description) || undefined}
                  placeholder="Contoh: Isi bensin Pertamax, Kopi..."
                  {...form.register("description")}
                  className={cn(
                    "min-h-11 rounded-xl text-xs",
                    errors.description &&
                      "border-destructive focus-visible:ring-destructive"
                  )}
                />
                {errors.description && (
                  <p className="text-xs text-destructive">
                    {errors.description.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="quick-date" className="text-xs font-semibold text-foreground/90">
                  Tanggal
                </Label>
                <DatePicker
                  id="quick-date"
                  value={watchedDate}
                  onChange={(date) =>
                    form.setValue("date", date, { shouldValidate: true })
                  }
                  invalid={Boolean(errors.date)}
                  isDateAllowed={
                    cycle && ((date) => isDateWithinMonthCycle(date, cycle))
                  }
                  hint={
                    cycle &&
                    `Bisa dicatat: ${formatCycleRange({
                      startDate: cycle.startDate,
                      endDate: cycle.lastEntryDate,
                    })}`
                  }
                  className="text-xs"
                />
                {errors.date && (
                  <p className="text-xs text-destructive">
                    {errors.date.message}
                  </p>
                )}
              </div>
            </div>
          </div>

          <DrawerFooter className="w-full bg-background border-t border-border/60 px-6 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] shrink-0 flex-row gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                blurActiveField();
                setOpen(false);
              }}
              className="min-h-11 flex-1 rounded-xl text-xs font-medium cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="min-h-11 flex-2 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Plus className="size-4" />
                  <span>Simpan Transaksi</span>
                </>
              )}
            </Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
