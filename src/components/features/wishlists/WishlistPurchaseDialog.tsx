"use client";

/**
 * Dialog konfirmasi "Tandai Terbeli" milik `WishlistCard` (dipindah apa adanya, F7).
 * State dan `handleMarkPurchased` tetap di `WishlistCard`.
 */

import { CheckCircle2, Loader2 } from "lucide-react";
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
import type { WishlistWithProgress } from "@/types/wishlist";

interface WishlistPurchaseDialogProps {
  wishlist: WishlistWithProgress;
  showPurchaseConfirm: boolean;
  setShowPurchaseConfirm: (open: boolean) => void;
  isMarking: boolean;
  handleMarkPurchased: () => void;
}

export function WishlistPurchaseDialog({
  wishlist,
  showPurchaseConfirm,
  setShowPurchaseConfirm,
  isMarking,
  handleMarkPurchased,
}: WishlistPurchaseDialogProps) {
  return (
    <Dialog
      open={showPurchaseConfirm}
      onOpenChange={setShowPurchaseConfirm}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-foreground">
            Konfirmasi Pembelian Barang Impian
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Tandai barang impian ini sebagai sudah dibeli setelah tabungan mencukupi 100%.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 min-h-0 text-xs">
          <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Barang Impian</span>
              <span className="font-bold text-foreground">{wishlist.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Target Dana</span>
              <span className="font-extrabold text-foreground tabular-nums text-sm">
                {formatRupiah(wishlist.targetAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Dana Terkumpul</span>
              <span className="font-bold text-success tabular-nums">
                {formatRupiah(wishlist.savedAmount)} (100%)
              </span>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Setelah ditandai terbeli, dana sebesar{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {formatRupiah(wishlist.savedAmount)}
            </span>{" "}
            akan dicatat sebagai pengeluaran pembelian sehingga Total Simpanan dan grafik tren berkurang secara permanen, serta barang ini mendapatkan lencana &ldquo;Sudah Terbeli&rdquo;.
          </p>
        </div>

        <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowPurchaseConfirm(false)}
            className="rounded-xl cursor-pointer"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isMarking}
            onClick={() => {
              setShowPurchaseConfirm(false);
              handleMarkPurchased();
            }}
            className="rounded-xl gap-1.5 font-semibold cursor-pointer bg-success hover:bg-success/90 text-success-foreground shadow-xs"
          >
            {isMarking ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5" />
            )}
            <span>Konfirmasi Terbeli</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
