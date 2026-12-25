"use client";

/**
 * Dialog konfirmasi hapus cicilan milik `LiabilityTrackerCard` (dipindah apa adanya, F7).
 * State dan `handleDeleteLiability` tetap di `LiabilityTrackerCard`.
 */

import { Info, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { LiabilityWithProgress } from "@/types/liability";

interface LiabilityDeleteDialogProps {
  deletingItem: LiabilityWithProgress | null;
  setDeletingItem: (item: LiabilityWithProgress | null) => void;
  deleteError: string | null;
  setDeleteError: (value: string | null) => void;
  isPending: boolean;
  handleDeleteLiability: () => void;
}

export function LiabilityDeleteDialog({
  deletingItem,
  setDeletingItem,
  deleteError,
  setDeleteError,
  isPending,
  handleDeleteLiability,
}: LiabilityDeleteDialogProps) {
  return (
    <Dialog
      open={Boolean(deletingItem)}
      onOpenChange={(open) => {
        if (!open) {
          setDeletingItem(null);
          setDeleteError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-destructive">
            Hapus Tracking Cicilan
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Apakah Anda yakin ingin menghapus catatan cicilan &quot;{deletingItem?.name}&quot;? Tindakan ini tidak dapat dibatalkan.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          <div className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-foreground/85 leading-relaxed">
            <Info className="size-4 text-destructive shrink-0 mt-0.5" />
            <span>
              Jika pos cicilan ini di bulan berjalan belum memiliki transaksi riil,
              pos tersebut akan otomatis dihapus dan jatah anggarannya dikembalikan
              ke <strong>Uang Bebas / Tabungan</strong>.
            </span>
          </div>

          {deleteError && (
            <p className="text-xs font-medium text-destructive">
              {deleteError}
            </p>
          )}
        </div>

        <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDeletingItem(null);
              setDeleteError(null);
            }}
            className="rounded-xl cursor-pointer"
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isPending}
            onClick={handleDeleteLiability}
            className="rounded-xl gap-1.5 cursor-pointer font-semibold shadow-xs"
          >
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            <span>Hapus Cicilan</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
