"use client";

/**
 * Dialog "Tambah Barang Impian Baru" milik `WishlistGrid` (dipindah apa adanya, F7).
 * State form, foto (`useWishlistPhotoCompressor`), dan `handleCreateWishlist` tetap di `WishlistGrid`.
 */

import type * as React from "react";
import { Loader2, Plus } from "lucide-react";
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
import { IconPicker } from "@/components/common/IconPicker";
import { parseRupiah } from "@/lib/financial-calculations";
import { WishlistPhotoField, type WishlistPhotoState } from "./WishlistPhotoField";

interface WishlistAddDialogProps {
  openAddModal: boolean;
  setOpenAddModal: (open: boolean) => void;
  itemName: string;
  setItemName: (value: string) => void;
  targetRaw: string;
  setTargetRaw: (value: string) => void;
  icon: string;
  setIcon: (value: string) => void;
  formError: string | null;
  setFormError: (value: string | null) => void;
  photo: WishlistPhotoState;
  isPending: boolean;
  handleCreateWishlist: (e: React.FormEvent) => void;
}

export function WishlistAddDialog({
  openAddModal,
  setOpenAddModal,
  itemName,
  setItemName,
  targetRaw,
  setTargetRaw,
  icon,
  setIcon,
  formError,
  setFormError,
  photo,
  isPending,
  handleCreateWishlist,
}: WishlistAddDialogProps) {
  return (
    <Dialog open={openAddModal} onOpenChange={setOpenAddModal}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          className="h-10 px-4 rounded-xl gap-2 text-xs font-semibold self-start sm:self-auto"
        >
          <Plus className="size-4" />
          <span>Tambah Barang Impian Baru</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-foreground">
            Tambah Barang Impian Baru
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Unggah foto barang (otomatis dikompres ke WebP &lt;200KB) dan
            tentukan target harganya.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleCreateWishlist}
          className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
          noValidate
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
            {/* Drag & Drop / Upload Image Preview (WebP Compressor) */}
            <WishlistPhotoField
              id="wishlist-photo"
              label="Foto Barang Impian (WebP Auto-Compress <200KB)"
              photo={photo}
            />

            <div className="space-y-1">
              <Label htmlFor="wishlist-name" className="text-xs">
                Nama Barang Impian
              </Label>
              <Input
                id="wishlist-name"
                placeholder="Contoh: Laptop Kerja / Sepeda Lipat"
                value={itemName}
                onChange={(e) => {
                  setItemName(e.target.value);
                  setFormError(null);
                }}
                className="h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="wishlist-price" className="text-xs">
                Target Harga (Rp)
              </Label>
              <Input
                id="wishlist-price"
                type="text"
                inputMode="numeric"
                placeholder="8.500.000"
                value={
                  parseRupiah(targetRaw) > 0
                    ? parseRupiah(targetRaw).toLocaleString("id-ID")
                    : ""
                }
                onChange={(e) => {
                  setTargetRaw(String(parseRupiah(e.target.value)));
                  setFormError(null);
                }}
                className="h-10 rounded-xl text-xs tabular-nums"
              />
            </div>

            <IconPicker
              value={icon}
              onChange={setIcon}
              label="Pilih Ikon Wishlist"
            />

            {formError && (
              <p className="text-xs font-medium text-destructive">
                {formError}
              </p>
            )}
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpenAddModal(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isPending || photo.isCompressing}
              className="rounded-xl gap-1.5 cursor-pointer font-semibold shadow-xs"
            >
              {isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              <span>Simpan Wishlist</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
