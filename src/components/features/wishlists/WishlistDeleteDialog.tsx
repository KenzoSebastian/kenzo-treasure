"use client";

/**
 * Dialog "Hapus Barang Impian" & auto-refund milik `WishlistCard` (dipindah apa adanya, SC-11, F7).
 * State dan `handleDelete` tetap di `WishlistCard`.
 */

import { Loader2, Trash2 } from "lucide-react";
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

interface WishlistDeleteDialogProps {
  wishlist: WishlistWithProgress;
  progressPct: number;
  showDeleteConfirm: boolean;
  setShowDeleteConfirm: (open: boolean) => void;
  deleteError: string | null;
  setDeleteError: (value: string | null) => void;
  isMarking: boolean;
  handleDelete: () => void;
}

export function WishlistDeleteDialog({
  wishlist,
  progressPct,
  showDeleteConfirm,
  setShowDeleteConfirm,
  deleteError,
  setDeleteError,
  isMarking,
  handleDelete,
}: WishlistDeleteDialogProps) {
  return (
    <Dialog
      open={showDeleteConfirm}
      onOpenChange={(open) => {
        if (!open) {
          setShowDeleteConfirm(false);
          setDeleteError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-destructive">
            Hapus Barang Impian
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Apakah Anda yakin ingin menghapus barang impian ini? Tindakan ini tidak dapat dibatalkan.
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
              <span className="font-bold text-foreground tabular-nums">
                {formatRupiah(wishlist.savedAmount)} ({progressPct}%)
              </span>
            </div>
          </div>

          {wishlist.savedAmount > 0 && !wishlist.isPurchased && (
            <div className="rounded-xl border border-success/30 bg-success/10 p-3 text-xs text-success leading-relaxed">
              <strong>Penyelamatan Dana Otomatis:</strong> Dana sebesar{" "}
              <span className="font-bold tabular-nums">
                {formatRupiah(wishlist.savedAmount)}
              </span>{" "}
              yang telah terkumpul akan langsung dikembalikan ke Saldo Tabungan Bebas Anda.
            </div>
          )}

          {deleteError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive leading-relaxed">
              {deleteError}
            </div>
          )}
        </div>

        <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowDeleteConfirm(false)}
            className="rounded-xl cursor-pointer"
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isMarking}
            onClick={handleDelete}
            className="rounded-xl gap-1.5 font-semibold cursor-pointer shadow-xs"
          >
            {isMarking ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            <span>Hapus Barang Impian</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
