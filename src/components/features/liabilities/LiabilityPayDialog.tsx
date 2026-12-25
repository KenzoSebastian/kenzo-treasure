"use client";

/**
 * Dialog konfirmasi Bayar Cicilan (reguler / ekstra) milik `LiabilityTrackerCard`
 * (dipindah apa adanya, F7). Pembayaran tetap dijalankan `handlePayInstallment` milik
 * `LiabilityTrackerCard`; dialog ditutup lebih dulu sebelum pembayaran dikirim.
 */

import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatRupiah } from "@/lib/financial-calculations";
import type { LiabilityWithProgress } from "@/types/liability";

/** Permintaan bayar yang menunggu konfirmasi: cicilan, jenis (ekstra/reguler), dan nominal. */
export interface LiabilityPayRequest {
  item: LiabilityWithProgress;
  isExtra: boolean;
  amount: number;
}

interface LiabilityPayDialogProps {
  payItem: LiabilityPayRequest | null;
  setPayItem: (value: LiabilityPayRequest | null) => void;
  freeBudgetRemaining?: number;
  payingId: string | null;
  handlePayInstallment: (
    item: LiabilityWithProgress,
    isExtraPayment: boolean,
    amount: number
  ) => void;
}

export function LiabilityPayDialog({
  payItem,
  setPayItem,
  freeBudgetRemaining,
  payingId,
  handlePayInstallment,
}: LiabilityPayDialogProps) {
  return (
    <Dialog
      open={Boolean(payItem)}
      onOpenChange={(open) => !open && setPayItem(null)}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-foreground">
            {payItem?.isExtra
              ? "Konfirmasi Pembayaran Ekstra (Percepatan Pokok)"
              : "Konfirmasi Pembayaran Cicilan"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            {payItem?.isExtra
              ? "Pembayaran ekstra ini akan dipotong langsung dari saldo Uang Bebas / Tabungan."
              : "Pastikan rincian pembayaran cicilan ini sudah sesuai sebelum dicatat."}
          </DialogDescription>
        </DialogHeader>

        {payItem && (
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5 min-h-0 text-xs">
            {payItem.isExtra && (
              <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-foreground/85 leading-relaxed">
                <Sparkles className="size-4 text-primary shrink-0 mt-0.5" />
                <span>
                  Cicilan bulan ini sudah dibayar penuh. Pembayaran ekstra ini akan memotong saldo <strong>Uang Bebas / Tabungan</strong> dan mempercepat sisa pokok utang tanpa membuat pos cicilan overbudget.
                </span>
              </div>
            )}

            <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Kewajiban / Cicilan</span>
                <span className="font-bold text-foreground">{payItem.item.name}</span>
              </div>
              {payItem.isExtra && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Sumber Pemotongan</span>
                  <span className="font-semibold text-primary">Uang Bebas / Tabungan</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  {payItem.isExtra ? "Nominal Pembayaran Ekstra" : "Nominal Tagihan Bulan Ini"}
                </span>
                <span className="font-extrabold text-foreground tabular-nums text-sm">
                  {formatRupiah(payItem.amount)}
                </span>
              </div>
              {payItem.isExtra && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Sisa Uang Bebas Saat Ini</span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatRupiah(freeBudgetRemaining ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Sisa Uang Bebas Sesudah Bayar</span>
                    <span className="font-semibold text-success tabular-nums">
                      {formatRupiah(
                        Math.max(
                          0,
                          (freeBudgetRemaining ?? 0) - payItem.amount
                        )
                      )}
                    </span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between border-t border-border/40 pt-2">
                <span className="text-muted-foreground">Sisa Pokok Saat Ini</span>
                <span className="font-semibold text-muted-foreground tabular-nums">
                  {formatRupiah(payItem.item.remainingAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Sisa Pokok Sesudah Bayar</span>
                <span className="font-bold text-success tabular-nums">
                  {formatRupiah(
                    Math.max(
                      0,
                      payItem.item.remainingAmount - payItem.amount
                    )
                  )}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {payItem.isExtra
                ? "Transaksi akan tercatat pada rincian pos Uang Bebas / Tabungan dan memotong pokok utang secara atomik."
                : "Pembayaran akan dicatat pada pos anggaran bulan ini dan memotong pokok utang secara atomik."}
            </p>
          </div>
        )}

        <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPayItem(null)}
            className="rounded-xl cursor-pointer"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!payItem || payingId === payItem?.item.id}
            onClick={() => {
              if (payItem) {
                const { item: target, isExtra, amount } = payItem;
                setPayItem(null);
                handlePayInstallment(target, isExtra, amount);
              }
            }}
            className="rounded-xl gap-1.5 font-semibold cursor-pointer bg-success hover:bg-success/90 text-success-foreground shadow-xs"
          >
            {payingId === payItem?.item.id ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5" />
            )}
            <span>{payItem?.isExtra ? "Konfirmasi Bayar Ekstra" : "Konfirmasi Bayar"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
