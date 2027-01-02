"use client";

/**
 * Dialog "Tambah Cicilan" milik `LiabilityTrackerCard` (dipindah apa adanya, F7).
 * State form dan `handleCreateLiability` tetap di `LiabilityTrackerCard`; komponen ini hanya
 * menampilkan dialog, isian bersama (`LiabilityFormFields`), dan opsi alokasi bulan berjalan.
 */

import type * as React from "react";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatRupiah } from "@/lib/financial-calculations";
import { LiabilityFormFields } from "./LiabilityFormFields";

interface LiabilityAddDialogProps {
  openAddModal: boolean;
  setOpenAddModal: (open: boolean) => void;
  name: string;
  setName: (value: string) => void;
  icon: string;
  setIcon: (value: string) => void;
  totalRaw: string;
  setTotalRaw: (value: string) => void;
  monthlyRaw: string;
  setMonthlyRaw: (value: string) => void;
  tenorMonths: string;
  setTenorMonths: (value: string) => void;
  allocateToCurrentMonth: boolean;
  setAllocateToCurrentMonth: (value: boolean) => void;
  formError: string | null;
  setFormError: (value: string | null) => void;
  monthId?: string;
  isClosed: boolean;
  freeBudgetRemaining?: number;
  isPending: boolean;
  handleCreateLiability: (e: React.FormEvent) => void;
}

export function LiabilityAddDialog({
  openAddModal,
  setOpenAddModal,
  name,
  setName,
  icon,
  setIcon,
  totalRaw,
  setTotalRaw,
  monthlyRaw,
  setMonthlyRaw,
  tenorMonths,
  setTenorMonths,
  allocateToCurrentMonth,
  setAllocateToCurrentMonth,
  formError,
  setFormError,
  monthId,
  isClosed,
  freeBudgetRemaining,
  isPending,
  handleCreateLiability,
}: LiabilityAddDialogProps) {
  return (
    <Dialog
      open={openAddModal}
      onOpenChange={(next) => {
        setOpenAddModal(next);
        if (!next) setFormError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 px-3.5 rounded-xl gap-1.5 text-xs font-medium self-start sm:self-auto"
        >
          <Plus className="size-3.5" />
          <span>Tambah Cicilan</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-base font-bold text-foreground">
            Tambah Cicilan
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Catat cicilan berjangka beserta target tenor pelunasannya.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleCreateLiability}
          className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
          noValidate
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
            <LiabilityFormFields
              idPrefix="liab"
              namePlaceholder="Contoh: Cicilan Kendaraan / Pinjaman Pendidikan"
              name={name}
              onNameChange={setName}
              totalRaw={totalRaw}
              onTotalRawChange={setTotalRaw}
              tenorMonths={tenorMonths}
              onTenorMonthsChange={setTenorMonths}
              monthlyRaw={monthlyRaw}
              onMonthlyRawChange={setMonthlyRaw}
              icon={icon}
              onIconChange={setIcon}
              onFieldChange={() => setFormError(null)}
            />

            {monthId && !isClosed && (
              <label className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allocateToCurrentMonth}
                  onChange={(e) =>
                    setAllocateToCurrentMonth(e.target.checked)
                  }
                  className="size-4 rounded accent-primary mt-0.5 shrink-0"
                />
                <span className="leading-relaxed text-foreground">
                  Alokasikan pos cicilan ke anggaran bulan berjalan
                  (otomatis memotong batas Uang Bebas
                  {typeof freeBudgetRemaining === "number"
                    ? `, sisa saat ini: ${formatRupiah(freeBudgetRemaining)}`
                    : ""}
                  )
                </span>
              </label>
            )}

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
              disabled={isPending}
              className="rounded-xl gap-1.5 cursor-pointer font-semibold"
            >
              {isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              <span>Simpan Cicilan</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
