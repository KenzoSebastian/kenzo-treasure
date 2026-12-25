"use client";

/**
 * Dialog "Ubah Cicilan" milik `LiabilityTrackerCard` (dipindah apa adanya, F7).
 * State form dan `handleUpdateLiability` tetap di `LiabilityTrackerCard`; isian nama, total,
 * tenor, cicilan, dan ikon memakai `LiabilityFormFields` yang sama dengan form tambah.
 */

import type * as React from "react";
import { Info, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { LiabilityWithProgress } from "@/types/liability";
import { LiabilityFormFields } from "./LiabilityFormFields";

interface LiabilityEditDialogProps {
  editingItem: LiabilityWithProgress | null;
  setEditingItem: (item: LiabilityWithProgress | null) => void;
  editName: string;
  setEditName: (value: string) => void;
  editIcon: string;
  setEditIcon: (value: string) => void;
  editTotalRaw: string;
  setEditTotalRaw: (value: string) => void;
  editMonthlyRaw: string;
  setEditMonthlyRaw: (value: string) => void;
  editTenorMonths: string;
  setEditTenorMonths: (value: string) => void;
  editIsSettled: boolean;
  setEditIsSettled: (value: boolean) => void;
  editFormError: string | null;
  setEditFormError: (value: string | null) => void;
  isPending: boolean;
  handleUpdateLiability: (e: React.FormEvent) => void;
}

export function LiabilityEditDialog({
  editingItem,
  setEditingItem,
  editName,
  setEditName,
  editIcon,
  setEditIcon,
  editTotalRaw,
  setEditTotalRaw,
  editMonthlyRaw,
  setEditMonthlyRaw,
  editTenorMonths,
  setEditTenorMonths,
  editIsSettled,
  setEditIsSettled,
  editFormError,
  setEditFormError,
  isPending,
  handleUpdateLiability,
}: LiabilityEditDialogProps) {
  return (
    <Dialog
      open={Boolean(editingItem)}
      onOpenChange={(open) => {
        if (!open) {
          setEditingItem(null);
          setEditFormError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-foreground">
            Ubah Tracking Cicilan / Utang
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Perbarui rincian utang pokok, tenor, cicilan per bulan, atau ikon.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleUpdateLiability}
          className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
          noValidate
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
            <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-foreground/85 leading-relaxed">
              <Info className="size-4 text-primary shrink-0 mt-0.5" />
              <span>
                Perubahan tagihan per bulan otomatis menyinkronkan pos anggaran
                siklus berjalan (jika ada) dan menyesuaikan alokasi Uang Bebas
                secara atomik.
              </span>
            </div>

            <LiabilityFormFields
              idPrefix="edit-liab"
              namePlaceholder="Contoh: Cicilan Kendaraan"
              name={editName}
              onNameChange={setEditName}
              totalRaw={editTotalRaw}
              onTotalRawChange={setEditTotalRaw}
              tenorMonths={editTenorMonths}
              onTenorMonthsChange={setEditTenorMonths}
              monthlyRaw={editMonthlyRaw}
              onMonthlyRawChange={setEditMonthlyRaw}
              icon={editIcon}
              onIconChange={setEditIcon}
              onFieldChange={() => setEditFormError(null)}
            />

            <div className="flex items-center gap-2 pt-1">
              <input
                id="edit-liab-settled"
                type="checkbox"
                checked={editIsSettled}
                onChange={(e) => setEditIsSettled(e.target.checked)}
                className="size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
              />
              <Label
                htmlFor="edit-liab-settled"
                className="text-xs font-semibold cursor-pointer text-foreground flex flex-col gap-0.5"
              >
                <span>Tandai cicilan ini lunas sekarang</span>
                <span className="text-[10px] text-muted-foreground font-normal">
                  Sisa kuota bulan berjalan akan otomatis kembali ke Uang Bebas
                </span>
              </Label>
            </div>

            {editFormError && (
              <p className="text-xs font-medium text-destructive">
                {editFormError}
              </p>
            )}
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingItem(null)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isPending}
              className="rounded-xl gap-1.5 cursor-pointer font-semibold shadow-xs"
            >
              {isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="size-3.5" />
              )}
              <span>Simpan Perubahan</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
