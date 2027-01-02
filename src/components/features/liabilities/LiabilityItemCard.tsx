"use client";

/**
 * Kartu satu cicilan di `LiabilityTrackerCard` (dipindah apa adanya, F7): ikon, tombol ubah &
 * hapus, badge status, progres pelunasan, dan tombol Bayar / Bayar Ekstra. Tombol bayar hanya
 * membuka dialog konfirmasi (`setPayItem`); pembayaran tetap dijalankan `LiabilityTrackerCard`.
 */

import {
  Trophy,
  Pencil,
  Trash2,
  CheckCircle2,
  Loader2,
  CalendarClock,
  FastForward,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, touchHitAreaClassName } from "@/components/ui/button";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import {
  formatRupiah,
  calculateInstallmentDueThisCycle,
} from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";
import type { LiabilityWithProgress } from "@/types/liability";
import type { LiabilityPayRequest } from "./LiabilityPayDialog";

interface LiabilityItemCardProps {
  item: LiabilityWithProgress;
  monthId?: string;
  freeBudgetRemaining?: number;
  paidLiabilityIds?: string[];
  paidThisCycleByLiabilityId?: Record<string, number>;
  isClosed: boolean;
  isPending: boolean;
  payingId: string | null;
  handleOpenEditModal: (item: LiabilityWithProgress) => void;
  setDeletingItem: (item: LiabilityWithProgress | null) => void;
  setDeleteError: (value: string | null) => void;
  setPayItem: (value: LiabilityPayRequest | null) => void;
}

export function LiabilityItemCard({
  item,
  monthId,
  freeBudgetRemaining,
  paidLiabilityIds,
  paidThisCycleByLiabilityId,
  isClosed,
  isPending,
  payingId,
  handleOpenEditModal,
  setDeletingItem,
  setDeleteError,
  setPayItem,
}: LiabilityItemCardProps) {
  const isPreview = item.id.startsWith("preview-");
  // Audit No 1: tombol reguler hanya menagih sisa cicilan siklus ini; bayar ekstra
  // tetap sebesar satu cicilan (dibatasi sisa pokok) dan memotong Uang Bebas.
  const dueThisCycle = calculateInstallmentDueThisCycle({
    monthlyPayment: item.monthlyPayment,
    remainingDebt: item.remainingAmount,
    paidThisCycle: paidThisCycleByLiabilityId?.[item.id] ?? 0,
  });
  const isPaidThisMonth =
    Boolean(paidLiabilityIds?.includes(item.id)) || dueThisCycle <= 0;
  const extraAmount = Math.min(item.monthlyPayment, item.remainingAmount);
  const isFreeBudgetInsufficient =
    isPaidThisMonth && (freeBudgetRemaining ?? 0) < extraAmount;

  return (
    <Card
      className={cn(
        "rounded-2xl bg-card p-5 space-y-4",
        item.isSettled && "bg-success/5"
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {item.isSettled ? (
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
              <Trophy className="size-5" />
            </div>
          ) : (
            <AppCategoryIcon
              iconKey={item.icon ?? "credit-card"}
              group="pos_wajib"
              liabilityId={item.id}
              size="md"
            />
          )}
          <div className="min-w-0">
            {/* Layar sentuh: jarak 24 px agar area sentuh 44 px tombol ubah & hapus tidak menumpuk. */}
            <div className="flex items-center gap-1.5 pointer-coarse:gap-6">
              <h3 className="text-sm font-bold text-foreground">
                {item.name}
              </h3>
              {!isClosed && !isPreview && !item.isSettled && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(item)}
                    className={cn(
                      "relative inline-flex items-center justify-center size-5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer",
                      touchHitAreaClassName
                    )}
                    title={`Ubah cicilan ${item.name}`}
                    aria-label={`Ubah cicilan ${item.name}`}
                  >
                    <Pencil className="size-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingItem(item);
                      setDeleteError(null);
                    }}
                    className={cn(
                      "relative inline-flex items-center justify-center size-5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer",
                      touchHitAreaClassName
                    )}
                    title={`Hapus cicilan ${item.name}`}
                    aria-label={`Hapus cicilan ${item.name}`}
                  >
                    <Trash2 className="size-2.5" />
                  </button>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              Tagihan: {formatRupiah(item.monthlyPayment)} / bln
            </p>
          </div>
        </div>

        {item.isSettled ? (
          <Badge className="rounded-full bg-success text-success-foreground hover:bg-success text-[10px] font-bold gap-1 px-2.5 py-0.5">
            <Trophy className="size-3 shrink-0" />
            <span>Lunas</span>
          </Badge>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {isPaidThisMonth && (
              <Badge
                variant="outline"
                className="rounded-full bg-success/10 text-success border-success/25 text-[10px] font-semibold gap-1 px-2.5 py-0.5"
              >
                <CheckCircle2 className="size-3 text-success shrink-0" />
                <span>Sudah Dibayar Bulan Ini</span>
              </Badge>
            )}
            <Badge
              variant="outline"
              className="rounded-full text-[10px] font-semibold gap-1 px-2.5 py-0.5 tabular-nums"
            >
              <CalendarClock className="size-3 text-warning" />
              <span>{`${item.remainingMonths} Bulan Tersisa`}</span>
            </Badge>
          </div>
        )}
      </div>

      {/* Progress Bar Pelunasan */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            Progres Pelunasan Pokok:
          </span>
          <span className="font-bold text-foreground tabular-nums">
            {item.percentage}%
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
              item.isSettled ? "bg-success" : "bg-warning"
            )}
            style={{
              width: `${Math.min(100, item.percentage)}%`,
            }}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs sm:text-[11px] tabular-nums">
          <div className="flex items-center justify-between sm:block">
            <span className="text-muted-foreground sm:block">
              Total Utang
            </span>
            <span className="font-semibold text-foreground">
              {formatRupiah(item.totalAmount)}
            </span>
          </div>
          <div className="flex items-center justify-between sm:block">
            <span className="text-muted-foreground sm:block">
              Sudah Dibayar
            </span>
            <span className="font-semibold text-success">
              {formatRupiah(item.paidAmount)}
            </span>
          </div>
          <div className="flex items-center justify-between sm:block sm:text-right">
            <span className="text-muted-foreground sm:block">
              Sisa Pokok
            </span>
            <span className="font-bold text-foreground">
              {formatRupiah(item.remainingAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Action / Settled Banner */}
      <div className="pt-2 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        {item.isSettled ? (
          <p className="text-[11px] text-success font-medium">
            Kewajiban ini telah lunas penuh dan tidak lagi memotong gaji
            bulan berikutnya.
          </p>
        ) : (
          <>
            <div className="flex flex-col">
              <span className="text-[11px] text-muted-foreground tabular-nums">
                Tenor: {item.totalMonths ?? Math.ceil(item.totalAmount / Math.max(1, item.monthlyPayment))} bln ({item.remainingMonths} bln tersisa)
              </span>
              {isPaidThisMonth && isFreeBudgetInsufficient && (
                <span className="mt-1 inline-block rounded-lg border border-warning/40 bg-warning/15 px-2 py-1 text-[11px] font-medium text-foreground tabular-nums">
                  Sisa Uang Bebas ({formatRupiah(freeBudgetRemaining ?? 0)}) tidak cukup untuk bayar ekstra
                </span>
              )}
            </div>
            {!isClosed && !isPreview && !monthId && (
              <span className="text-[11px] text-muted-foreground">
                Buat bulan dulu untuk mencatat pembayaran cicilan.
              </span>
            )}
            {monthId && !isClosed && !isPreview && (
              isPaidThisMonth ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isFreeBudgetInsufficient || payingId === item.id || isPending}
                  onClick={() =>
                    setPayItem({ item, isExtra: true, amount: extraAmount })
                  }
                  title={
                    isFreeBudgetInsufficient
                      ? `Sisa Uang Bebas (${formatRupiah(freeBudgetRemaining ?? 0)}) tidak mencukupi untuk bayar ekstra`
                      : `Bayar ekstra ${formatRupiah(extraAmount)} memotong Uang Bebas`
                  }
                  aria-label={`Bayar ekstra cicilan ${item.name}`}
                  className="h-8 px-3 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer text-primary hover:bg-primary/5 disabled:cursor-not-allowed"
                >
                  {payingId === item.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <FastForward className="size-3.5 text-primary" />
                  )}
                  <span>
                    Bayar Ekstra {formatRupiah(extraAmount)}
                  </span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={payingId === item.id || isPending}
                  onClick={() =>
                    setPayItem({ item, isExtra: false, amount: dueThisCycle })
                  }
                  aria-label={`Bayar cicilan ${item.name}`}
                  className="h-8 px-3 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  {payingId === item.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="size-3.5 text-success" />
                  )}
                  <span>
                    Bayar {formatRupiah(dueThisCycle)}
                  </span>
                </Button>
              )
            )}
          </>
        )}
      </div>
    </Card>
  );
}
