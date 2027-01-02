"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Budget Category Card (Fase F7, F9, R1, R3, R4)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Menampilkan kartu individual untuk satu pos pengeluaran anggaran bulanan:
 * - Ikon semantik Lucide (`AppCategoryIcon`) & nama pos
 * - Target Alokasi, Realisasi Terpakai, dan Sisa Budget (`tabular-nums`)
 * - Progress bar pemakaian dengan warna semantik & badge status (`Aman`,
 *   `Mendekati Batas`, `Lewat Batas`)
 * - Edit cepat Target Alokasi (`updateCategoryTarget`) secara inline
 * - Hapus Pos Anggaran (`deleteCategory`) dengan proteksi cashflow (Hentikan
 *   Mulai Bulan Depan atau Hapus Permanen & Pindahkan Transaksi)
 * - Modal Box Rincian Riwayat Transaksi Harian (`TransactionSubList`) via Dialog
 */

import * as React from "react";
import {
  Pencil,
  Check,
  X,
  ReceiptText,
  Lock,
  Trash2,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, touchHitAreaClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { cn } from "@/lib/utils";
import { runWithActionToast } from "@/lib/action-toast";
import {
  BUDGET_WARNING_PERCENT,
  formatRupiah,
  parseRupiah,
} from "@/lib/financial-calculations";
import { updateCategoryTarget, deleteCategory } from "@/actions/categories";
import { TransactionSubList } from "@/components/features/transactions/TransactionSubList";
import type { TransactionItem } from "@/types/transaction";

export interface BudgetCategoryItem {
  id?: string;
  name: string;
  icon: string;
  group?: "pos_wajib" | "kebutuhan" | "uang_bebas_tabungan";
  liabilityId?: string | null;
  isTemporary?: boolean;
  target: number;
  spent: number;
  remaining: number;
  usagePercent: number;
  status: string;
  isLocked?: boolean;
  transactions?: TransactionItem[];
}

export interface ReassignCategoryOption {
  id: string;
  name: string;
  group?: "pos_wajib" | "kebutuhan" | "uang_bebas_tabungan";
  liabilityId?: string | null;
}

interface BudgetCategoryCardProps {
  category: BudgetCategoryItem;
  otherCategories?: ReassignCategoryOption[];
  isClosed?: boolean;
}

export function BudgetCategoryCard({
  category,
  otherCategories = [],
  isClosed = false,
}: BudgetCategoryCardProps) {
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const [deleteMode, setDeleteMode] = React.useState<
    "deactivate_next_month" | "permanent_delete"
  >("deactivate_next_month");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [isEditingTarget, setIsEditingTarget] = React.useState(false);
  const [targetInput, setTargetInput] = React.useState(
    String(category.target)
  );
  const [targetError, setTargetError] = React.useState<string | null>(null);
  const [isSaving, startTransition] = React.useTransition();

  const reassignOptions = React.useMemo(
    () =>
      otherCategories.filter(
        (c) => Boolean(c.id) && c.id !== category.id && !c.liabilityId
      ),
    [otherCategories, category.id]
  );

  const defaultReassignId = React.useMemo(() => {
    const freeCat = reassignOptions.find(
      (c) => c.group === "uang_bebas_tabungan"
    );
    return freeCat?.id ?? reassignOptions[0]?.id ?? "";
  }, [reassignOptions]);

  const [reassignTargetId, setReassignTargetId] =
    React.useState(defaultReassignId);

  React.useEffect(() => {
    setReassignTargetId(defaultReassignId);
  }, [defaultReassignId]);

  React.useEffect(() => {
    setTargetInput(String(category.target));
  }, [category.target]);

  const txList = category.transactions ?? [];
  const canEditTarget =
    Boolean(category.id) &&
    !isClosed &&
    !category.liabilityId &&
    category.group !== "uang_bebas_tabungan";
  const canDelete =
    Boolean(category.id) &&
    !isClosed &&
    !category.liabilityId &&
    category.group !== "uang_bebas_tabungan";

  const usageRatio =
    category.target > 0
      ? Math.round((category.spent / category.target) * 100)
      : category.spent > 0
      ? 100
      : 0;

  // Klasifikasi status semantik pos anggaran (Fase F7 & R-Revisi). Lewat batas = terpakai
  // melebihi target, termasuk target 0 yang sudah dipakai, sama dengan `getBudgetStatus`
  // (Keputusan K4, temuan review PLANAUDITUI).
  const isOverbudget = category.spent > category.target;
  const isTargetMet =
    category.spent === category.target && category.target > 0;
  const isWarning =
    !isOverbudget &&
    !isTargetMet &&
    usageRatio >= BUDGET_WARNING_PERCENT &&
    category.group !== "uang_bebas_tabungan";

  let statusLabel = "Aman";
  let badgeClassName =
    "bg-success/10 text-success border-success/25";
  let barClassName = "bg-success";

  // Status dihitung dari angka di kartu, bukan dari `category.status`: server mengirim
  // nilai teknis huruf kecil ("warning"/"overbudget") yang dulu dibandingkan dengan
  // "Overbudget"/"Waspada" sehingga tidak pernah cocok, lalu bocor ke badge sebagai teks
  // Inggris berwarna hijau.
  if (isOverbudget) {
    statusLabel = "Lewat Batas";
    badgeClassName =
      "bg-destructive/10 text-destructive border-destructive/25";
    barClassName = "bg-destructive";
  } else if (isTargetMet) {
    statusLabel = "Target Terpenuhi";
    badgeClassName =
      "bg-success/10 text-success border-success/25";
    barClassName = "bg-success";
  } else if (isWarning) {
    statusLabel = "Mendekati Batas";
    badgeClassName =
      "bg-warning/15 text-foreground border-warning/40";
    barClassName = "bg-warning";
  }

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!category.id) return;

    if (category.liabilityId) {
      setTargetError(
        "Pos cicilan terikat pada data cicilan. Ubah nominalnya di bagian Cicilan & Utang."
      );
      return;
    }

    if (category.group === "uang_bebas_tabungan") {
      setTargetError(
        "Target Uang Bebas / Tabungan dihitung otomatis dari sisa pemasukan setelah pos lain dialokasikan."
      );
      return;
    }

    const numericTarget = parseRupiah(targetInput);
    if (numericTarget < 0) {
      setTargetError("Target alokasi tidak boleh negatif");
      return;
    }

    setTargetError(null);
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menyimpan target pos…",
        run: () =>
          updateCategoryTarget({
            categoryId: category.id!,
            targetBudget: numericTarget,
          }),
        success: () => ({
          type: "success",
          title: `Target pos "${category.name}" diperbarui`,
          description: `Alokasi baru: ${formatRupiah(numericTarget)}`,
        }),
        failure: "Target pos belum tersimpan",
      });

      if (!res.success) {
        setTargetError(res.error);
        return;
      }

      setIsEditingTarget(false);
    });
  };

  const handleDeleteCategory = () => {
    if (!category.id) return;
    setDeleteError(null);

    startTransition(async () => {
      const effectiveMode =
        txList.length === 0 ? "permanent_delete" : deleteMode;
      const isDeactivating = effectiveMode === "deactivate_next_month";
      const res = await runWithActionToast({
        loading: isDeactivating ? "Menghentikan pos…" : "Menghapus pos…",
        run: () =>
          deleteCategory({
            categoryId: category.id!,
            mode: effectiveMode,
            reassignToCategoryId:
              txList.length > 0 && effectiveMode === "permanent_delete"
                ? reassignTargetId
                : undefined,
          }),
        success: (data) => ({
          type: "success",
          title:
            data.modeUsed === "deactivate_next_month"
              ? `Pos "${category.name}" dihentikan mulai bulan depan`
              : `Pos "${category.name}" dihapus`,
          description: data.reallocatedBudget
            ? `Sisa alokasi dikembalikan ke Uang Bebas (${formatRupiah(data.reallocatedBudget)})`
            : undefined,
        }),
        failure: isDeactivating
          ? "Tidak bisa menghentikan pos"
          : "Tidak bisa menghapus pos",
      });

      if (!res.success) {
        setDeleteError(res.error);
        return;
      }

      setIsDeleteOpen(false);
    });
  };

  return (
    <Card
      data-state={isOverbudget ? "overbudget" : undefined}
      className={cn(
        "rounded-xl bg-card p-4 space-y-3.5",
        isOverbudget && "bg-destructive/5"
      )}
    >
      {/* Baris Header: Ikon, Nama Pos, Target & Status Badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <AppCategoryIcon
            iconKey={category.icon}
            group={category.group}
            liabilityId={category.liabilityId}
            size="md"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold text-foreground leading-snug truncate">
                {category.name}
              </h3>
              {category.isLocked && (
                <Lock
                  className="size-3 text-muted-foreground shrink-0"
                  aria-label="Pos Wajib Terkunci"
                />
              )}
            </div>

            {!isEditingTarget ? (
              // Layar sentuh: jarak 24 px agar area sentuh 44 px tombol ubah & hapus tidak menumpuk.
              <div className="flex items-center gap-1.5 pointer-coarse:gap-6 mt-0.5">
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  Target: {formatRupiah(category.target)}
                </span>
                {canEditTarget && (
                  <button
                    type="button"
                    onClick={() => setIsEditingTarget(true)}
                    className={cn(
                      "relative inline-flex items-center justify-center size-5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer",
                      touchHitAreaClassName
                    )}
                    title="Ubah target alokasi"
                    aria-label={`Ubah target alokasi ${category.name}`}
                  >
                    <Pencil className="size-2.5" />
                  </button>
                )}
                {canDelete && (
                  <Dialog
                    open={isDeleteOpen}
                    onOpenChange={(next) => {
                      setIsDeleteOpen(next);
                      if (!next) {
                        setDeleteMode("deactivate_next_month");
                        setDeleteError(null);
                      }
                    }}
                  >
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setDeleteError(null)}
                        className={cn(
                          "relative inline-flex items-center justify-center size-5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors",
                          touchHitAreaClassName
                        )}
                        title="Hapus atau hentikan pos anggaran"
                        aria-label={`Hapus pos anggaran ${category.name}`}
                      >
                        <Trash2 className="size-2.5" />
                      </button>
                    </DialogTrigger>

                    <DialogContent className="sm:max-w-md max-h-[90dvh]">
                      <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
                        <DialogTitle className="text-base font-bold text-foreground">
                          Hapus Pos &ldquo;{category.name}&rdquo;
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                          {txList.length === 0
                            ? `Pos ini belum memiliki catatan pengeluaran di bulan berjalan. Target alokasi ${formatRupiah(category.target)} akan dikembalikan ke pos Uang Bebas / Tabungan.`
                            : `Pos ini memiliki ${txList.length} transaksi senilai ${formatRupiah(category.spent)}. Pilih cara penanganan transaksi sebelum melanjutkan.`}
                        </DialogDescription>
                      </DialogHeader>

                      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5 min-h-0">
                        {txList.length > 0 && (
                          <div className="space-y-3">
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteMode("deactivate_next_month")
                              }
                              className={cn(
                                "w-full rounded-xl border p-3 text-left transition-colors cursor-pointer space-y-1",
                                deleteMode === "deactivate_next_month"
                                  ? "border-primary bg-primary/5"
                                  : "border-border/70 bg-card hover:bg-muted/40"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  Hentikan Mulai Bulan Depan
                                </span>
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0"
                                >
                                  Aman
                                </Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                Riwayat {txList.length} transaksi bulan ini tetap
                                utuh di pos ini, namun pos tidak akan diwariskan
                                lagi ke siklus bulan berikutnya.
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteMode("permanent_delete")}
                              className={cn(
                                "w-full rounded-xl border p-3 text-left transition-colors cursor-pointer space-y-1",
                                deleteMode === "permanent_delete"
                                  ? "border-destructive/60 bg-destructive/5"
                                  : "border-border/70 bg-card hover:bg-muted/40"
                              )}
                            >
                              <span className="text-xs font-semibold text-foreground block">
                                Hapus Permanen & Pindahkan Transaksi
                              </span>
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                Pindahkan seluruh {txList.length} transaksi secara
                                otomatis ke pos tujuan sebelum menghapus pos ini.
                              </p>
                            </button>

                            {deleteMode === "permanent_delete" && (
                              <div className="space-y-1.5 pt-1">
                                <Label
                                  htmlFor={`reassign-${category.id}`}
                                  className="text-xs font-medium"
                                >
                                  Pindahkan Transaksi Ke Pos Tujuan
                                </Label>
                                <select
                                  id={`reassign-${category.id}`}
                                  value={reassignTargetId}
                                  onChange={(e) =>
                                    setReassignTargetId(e.target.value)
                                  }
                                  className="brutal-input flex h-10 w-full rounded-xl bg-background px-3 py-2 text-xs max-md:text-base pointer-coarse:text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {reassignOptions.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}

                      {deleteError && (
                        <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                          <span>{deleteError}</span>
                        </div>
                      )}

                      </div>

                      <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setIsDeleteOpen(false)}
                          className="rounded-xl cursor-pointer"
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          variant={
                            txList.length === 0 ||
                            deleteMode === "permanent_delete"
                              ? "destructive"
                              : "default"
                          }
                          size="sm"
                          disabled={
                            isSaving ||
                            (txList.length > 0 &&
                              deleteMode === "permanent_delete" &&
                              !reassignTargetId)
                          }
                          onClick={handleDeleteCategory}
                          className="rounded-xl gap-1.5 cursor-pointer font-semibold"
                        >
                          {isSaving ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                          <span>
                            {txList.length > 0 &&
                            deleteMode === "deactivate_next_month"
                              ? "Hentikan Bulan Depan"
                              : "Hapus Pos"}
                          </span>
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
            ) : (
              <span className="mt-0.5 block text-[11px] font-medium text-primary">
                Mengubah target alokasi...
              </span>
            )}
          </div>
        </div>

        <Badge
          variant="outline"
          className={cn(
            "text-[10px] font-semibold tracking-tight px-2 py-0.5 rounded-full shrink-0",
            badgeClassName
          )}
        >
          {statusLabel}
        </Badge>
      </div>

      {/* Form edit target inline diletakkan penuh di bawah header agar tombol tidak terpotong di 360px / 3 kolom */}
      {isEditingTarget && (
        <form onSubmit={handleSaveTarget} className="space-y-1.5">
          {/* Layar sentuh: jarak 16 px agar area sentuh tombol 28 px tidak menumpuk kolom & tombol sebelahnya. */}
          <div className="flex items-center gap-1.5 pointer-coarse:gap-4">
            <Input
              type="text"
              inputMode="numeric"
              aria-label={`Target anggaran ${category.name}`}
              aria-invalid={Boolean(targetError) || undefined}
              value={
                parseRupiah(targetInput) > 0
                  ? parseRupiah(targetInput).toLocaleString("id-ID")
                  : "0"
              }
              onChange={(e) => {
                setTargetInput(String(parseRupiah(e.target.value)));
                setTargetError(null);
              }}
              disabled={isSaving}
              className={cn(
                "h-8 text-xs px-2.5 py-0.5 flex-1 min-w-0 rounded-lg tabular-nums",
                targetError && "border-destructive"
              )}
            />
            <Button
              type="submit"
              size="icon"
              variant="ghost"
              disabled={isSaving}
              className="size-7 shrink-0 rounded-lg text-success hover:bg-success/10"
              aria-label="Simpan target"
            >
              <Check className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={isSaving}
              onClick={() => {
                setIsEditingTarget(false);
                setTargetError(null);
                setTargetInput(String(category.target));
              }}
              className="size-7 shrink-0 rounded-lg text-muted-foreground"
              aria-label="Batal ubah target"
            >
              <X className="size-3.5" />
            </Button>
          </div>
          {targetError && (
            <p className="text-xs text-destructive font-medium">
              {targetError}
            </p>
          )}
        </form>
      )}

      {/* Ringkasan Terpakai vs Sisa */}
      <div className="space-y-2 pt-2 border-t border-border/40">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-[10px] text-muted-foreground block">
              Terpakai
            </span>
            <span className="font-semibold text-foreground tabular-nums">
              {formatRupiah(category.spent)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-muted-foreground block">
              Sisa
            </span>
            <span
              className={cn(
                "font-bold tabular-nums",
                category.remaining < 0 || isOverbudget
                  ? "text-destructive"
                  : "text-success"
              )}
            >
              {isOverbudget
                ? `-${formatRupiah(Math.abs(category.target - category.spent))}`
                : formatRupiah(category.remaining)}
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
                barClassName
              )}
              style={{ width: `${Math.min(usageRatio, 100)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
            <span>Penyerapan: {usageRatio}%</span>
            <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
              <DialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-lg px-2.5 text-[11px] font-medium text-foreground/90 tabular-nums"
                  aria-label={`Buka rincian transaksi pos ${category.name} (${txList.length} transaksi)`}
                >
                  <ReceiptText data-icon="inline-start" />
                  <span>Rincian ({txList.length})</span>
                </Button>
              </DialogTrigger>

              {/* Menyentuh toast Undo tidak menutup dialog: sudah ditangani `DialogContent` (No 34). */}
              <DialogContent className="sm:max-w-lg max-h-[90dvh]">
                <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AppCategoryIcon
                        iconKey={category.icon}
                        group={category.group}
                        liabilityId={category.liabilityId}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <DialogTitle className="truncate text-base font-bold text-foreground">
                            {category.name}
                          </DialogTitle>
                          {category.isLocked && (
                            <Lock
                              className="size-3.5 shrink-0 text-muted-foreground"
                              aria-label="Pos Wajib Terkunci"
                            />
                          )}
                        </div>
                        <DialogDescription className="text-xs text-muted-foreground tabular-nums">
                          {txList.length > 0
                            ? `${txList.length} catatan pengeluaran pada siklus bulan ini`
                            : "Belum ada catatan pengeluaran di pos ini"}
                        </DialogDescription>
                      </div>
                    </div>

                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-tight",
                        badgeClassName
                      )}
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto px-6 py-4 min-h-0">
                  <BudgetCategoryDetailsPanel
                    category={category}
                    isOverbudget={isOverbudget}
                    isClosed={isClosed}
                  />
                </div>

                <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
                  <DialogClose asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-xl cursor-pointer"
                    >
                      Tutup
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>
    </Card>
  );
}

interface BudgetCategoryDetailsPanelProps {
  category: BudgetCategoryItem;
  isOverbudget: boolean;
  isClosed?: boolean;
}

/**
 * Konten utama modal box rincian pos pengeluaran agar ringkas di layar mobile
 * dan tetap terisolasi dari tata letak grid kartu pos anggaran.
 */
export function BudgetCategoryDetailsPanel({
  category,
  isOverbudget,
  isClosed = false,
}: BudgetCategoryDetailsPanelProps) {
  const txList = category.transactions ?? [];

  return (
    <div className="flex min-h-0 flex-col gap-3.5">
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-border/60 bg-muted/25 p-3 text-xs tabular-nums">
        <div className="flex flex-col gap-0.5">
          <span className="text-[10px] text-muted-foreground">Target</span>
          <span className="font-semibold text-foreground">
            {formatRupiah(category.target)}
          </span>
        </div>
        <div className="flex flex-col gap-0.5 text-center">
          <span className="text-[10px] text-muted-foreground">Terpakai</span>
          <span className="font-semibold text-foreground">
            {formatRupiah(category.spent)}
          </span>
        </div>
        <div className="flex flex-col gap-0.5 text-right">
          <span className="text-[10px] text-muted-foreground">
            {isOverbudget ? "Lewat Batas" : "Sisa"}
          </span>
          <span
            className={cn(
              "font-bold",
              category.remaining < 0 || isOverbudget
                ? "text-destructive"
                : "text-success"
            )}
          >
            {isOverbudget
              ? `-${formatRupiah(Math.abs(category.target - category.spent))}`
              : formatRupiah(category.remaining)}
          </span>
        </div>
      </div>

      <Separator />

      <div className="max-h-[45dvh] overflow-y-auto pr-1">
        <TransactionSubList transactions={txList} isClosed={isClosed} />
      </div>
    </div>
  );
}
