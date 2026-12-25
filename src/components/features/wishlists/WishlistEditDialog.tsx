"use client";

/**
 * Dialog "Ubah Barang Impian" milik `WishlistCard` (dipindah apa adanya, SC-11, F7).
 * State form, foto (`useWishlistPhotoCompressor`), dan `handleUpdate` tetap di `WishlistCard`.
 */

import type * as React from "react";
import { Loader2, Sparkles } from "lucide-react";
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
} from "@/components/ui/dialog";
import { IconPicker } from "@/components/common/IconPicker";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import type { WishlistWithProgress } from "@/types/wishlist";
import { WishlistPhotoField, type WishlistPhotoState } from "./WishlistPhotoField";

interface WishlistEditDialogProps {
  wishlist: WishlistWithProgress;
  showEditModal: boolean;
  setShowEditModal: (open: boolean) => void;
  editName: string;
  setEditName: (value: string) => void;
  editTargetRaw: string;
  setEditTargetRaw: (value: string) => void;
  editIcon: string;
  setEditIcon: (value: string) => void;
  editFormError: string | null;
  setEditFormError: (value: string | null) => void;
  editPhoto: WishlistPhotoState;
  isMarking: boolean;
  handleUpdate: (e: React.FormEvent) => void;
}

export function WishlistEditDialog({
  wishlist,
  showEditModal,
  setShowEditModal,
  editName,
  setEditName,
  editTargetRaw,
  setEditTargetRaw,
  editIcon,
  setEditIcon,
  editFormError,
  setEditFormError,
  editPhoto,
  isMarking,
  handleUpdate,
}: WishlistEditDialogProps) {
  return (
    <Dialog
      open={showEditModal}
      onOpenChange={(open) => {
        if (!open) {
          setShowEditModal(false);
          setEditFormError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-foreground">
            Ubah Barang Impian
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Perbarui foto, nama barang, target harga, atau ikon barang impian Anda.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleUpdate}
          className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
          noValidate
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 min-h-0 text-xs">
            <WishlistPhotoField
              id="edit-wishlist-photo"
              label="Foto Barang Impian"
              photo={editPhoto}
            />

            <div className="space-y-1.5">
              <Label htmlFor="edit-wishlist-name" className="text-xs font-semibold">
                Nama Barang Impian
              </Label>
              <Input
                id="edit-wishlist-name"
                placeholder="Contoh: Laptop Kerja Baru"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  setEditFormError(null);
                }}
                className="h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="edit-wishlist-target" className="text-xs font-semibold">
                  Target Harga (Rp)
                </Label>
                {wishlist.savedAmount > 0 && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    Terkumpul: {formatRupiah(wishlist.savedAmount)}
                  </span>
                )}
              </div>
              <Input
                id="edit-wishlist-target"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={
                  parseRupiah(editTargetRaw) > 0
                    ? parseRupiah(editTargetRaw).toLocaleString("id-ID")
                    : ""
                }
                onChange={(e) => {
                  setEditTargetRaw(String(parseRupiah(e.target.value)));
                  setEditFormError(null);
                }}
                className="h-10 rounded-xl text-xs tabular-nums"
              />
            </div>

            <IconPicker
              value={editIcon}
              onChange={setEditIcon}
              fallbackGroup="kebutuhan"
              label="Pilih Ikon Barang Impian"
            />

            {editFormError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive leading-relaxed">
                {editFormError}
              </div>
            )}
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowEditModal(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isMarking || editPhoto.isCompressing}
              className="rounded-xl gap-1.5 font-semibold cursor-pointer shadow-xs"
            >
              {isMarking ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              <span>Simpan Perubahan</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
