"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Liability Tracker Card (Fase F11, R1, R3, R8)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Melacak utang & cicilan berjangka waktu hingga lunas:
 * - Ikon semantik Lucide (`AppCategoryIcon` & `IconPicker`) tanpa emoji literal.
 * - Progress bar pelunasan & persentase lunas (`tabular-nums`).
 * - Sisa bulan menuju lunas (`remainingMonths`).
 * - Badge `100% LUNAS` dengan ikon `Trophy` dan otomatis nonaktif/pensiun di
 *   bulan berikutnya.
 * - Sinkronisasi pembayaran cicilan (`recordInstallmentPayment`) dengan bulan
 *   berjalan (`monthId`) agar arus kas dan riwayat transaksi pos cicilan tercatat
 *   secara atomik.
 * - Opsi alokasi pos cicilan ke anggaran bulan berjalan saat menambah utang baru.
 */

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runWithActionToast } from "@/lib/action-toast";
import { createRequestIdKeeper } from "@/lib/request-id";
import {
  formatRupiah,
  parseRupiah,
} from "@/lib/financial-calculations";
import {
  parseTenorMonths,
  TENOR_MONTHS_ERROR,
} from "@/lib/numeric-input";
import {
  createLiability,
  updateLiability,
  deleteLiability,
  recordInstallmentPayment,
} from "@/actions/liabilities";
import type { LiabilityWithProgress } from "@/types/liability";
import { LiabilityAddDialog } from "./LiabilityAddDialog";
import { LiabilityEditDialog } from "./LiabilityEditDialog";
import { LiabilityDeleteDialog } from "./LiabilityDeleteDialog";
import {
  LiabilityPayDialog,
  type LiabilityPayRequest,
} from "./LiabilityPayDialog";
import { LiabilityItemCard } from "./LiabilityItemCard";

interface LiabilityTrackerCardProps {
  liabilities: LiabilityWithProgress[];
  monthId?: string;
  freeBudgetRemaining?: number;
  paidLiabilityIds?: string[];
  /**
   * Total yang sudah dibayar siklus ini per cicilan (jumlah transaksi aktif di pos cicilan
   * bulan berjalan). Dipakai agar tombol bayar hanya menagih sisa cicilan (audit No 1).
   * Sumbernya sama dengan `paidLiabilityIds`: `spent` pos yang punya `liabilityId`.
   */
  paidThisCycleByLiabilityId?: Record<string, number>;
  isClosed?: boolean;
}

export function LiabilityTrackerCard({
  liabilities,
  monthId,
  freeBudgetRemaining,
  paidLiabilityIds,
  paidThisCycleByLiabilityId,
  isClosed = false,
}: LiabilityTrackerCardProps) {
  const [openAddModal, setOpenAddModal] = React.useState(false);
  const [name, setName] = React.useState("");
  const [icon, setIcon] = React.useState("credit-card");
  const [totalRaw, setTotalRaw] = React.useState("");
  const [monthlyRaw, setMonthlyRaw] = React.useState("");
  const [tenorMonths, setTenorMonths] = React.useState("12");
  const [allocateToCurrentMonth, setAllocateToCurrentMonth] = React.useState(
    Boolean(monthId && !isClosed)
  );
  const [formError, setFormError] = React.useState<string | null>(null);

  // State Modal Edit Cicilan
  const [editingItem, setEditingItem] =
    React.useState<LiabilityWithProgress | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editIcon, setEditIcon] = React.useState("credit-card");
  const [editTotalRaw, setEditTotalRaw] = React.useState("");
  const [editMonthlyRaw, setEditMonthlyRaw] = React.useState("");
  const [editTenorMonths, setEditTenorMonths] = React.useState("12");
  const [editIsSettled, setEditIsSettled] = React.useState(false);
  const [editFormError, setEditFormError] = React.useState<string | null>(null);

  // State Modal Hapus Cicilan
  const [deletingItem, setDeletingItem] =
    React.useState<LiabilityWithProgress | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  // State Modal Konfirmasi Bayar Cicilan (Reguler / Ekstra)
  const [payItem, setPayItem] = React.useState<LiabilityPayRequest | null>(null);

  const [isPending, startTransition] = React.useTransition();
  const [payingId, setPayingId] = React.useState<string | null>(null);
  const payRequestIdKeeperRef = React.useRef(createRequestIdKeeper());
  const isPayingRef = React.useRef(false);

  React.useEffect(() => {
    setAllocateToCurrentMonth(Boolean(monthId && !isClosed));
  }, [monthId, isClosed]);

  const handleOpenEditModal = (item: LiabilityWithProgress) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditIcon(item.icon ?? "credit-card");
    setEditTotalRaw(String(item.totalAmount));
    setEditMonthlyRaw(String(item.monthlyPayment));
    const fallbackTenor = Math.max(
      1,
      Math.ceil(item.totalAmount / Math.max(1, item.monthlyPayment))
    );
    setEditTenorMonths(String(item.totalMonths ?? fallbackTenor));
    setEditIsSettled(Boolean(item.isSettled));
    setEditFormError(null);
  };

  const handlePayInstallment = (
    item: LiabilityWithProgress,
    isExtraPayment: boolean,
    amount: number
  ) => {
    // Audit No 4: pembayaran wajib tercatat sebagai transaksi di bulan terbuka.
    if (!monthId || isClosed || isPayingRef.current) return;
    if (item.isSettled || item.id.startsWith("preview-") || amount <= 0) return;
    isPayingRef.current = true;
    setPayingId(item.id);

    const paymentMode = isExtraPayment ? "extra" : "regular";
    const signature = JSON.stringify([item.id, amount, paymentMode, monthId]);
    const clientId = payRequestIdKeeperRef.current.idFor(signature);

    startTransition(async () => {
      try {
        const res = await runWithActionToast({
          loading: "Mencatat pembayaran…",
          run: () =>
            recordInstallmentPayment({
              liabilityId: item.id,
              amount,
              monthId,
              method: "transfer",
              isExtraPayment,
              clientId,
            }),
          success: (data) => {
            if (data.isSettled) {
              return {
                type: "success",
                title: `"${item.name}" telah lunas`,
                description:
                  "Pos cicilan ini otomatis berhenti di siklus bulan berikutnya.",
              };
            }
            if (isExtraPayment) {
              return {
                type: "success",
                title: `Pembayaran ekstra "${item.name}" tercatat`,
                description: `Dipotong dari Uang Bebas. Sisa pokok: ${formatRupiah(
                  data.remainingAmount
                )}`,
              };
            }
            return {
              type: "success",
              title: `Cicilan "${item.name}" tercatat`,
              description: `Sisa pokok: ${formatRupiah(data.remainingAmount)}`,
            };
          },
          failure: (failed) => ({
            type: "error",
            title: "Pembayaran belum tercatat",
            description: failed.error,
          }),
        });
        if (res.success) {
          payRequestIdKeeperRef.current.confirm();
        }
      } finally {
        isPayingRef.current = false;
        setPayingId(null);
      }
    });
  };

  const handleCreateLiability = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const totalAmount = parseRupiah(totalRaw);
    const monthlyPayment = parseRupiah(monthlyRaw);
    // Tenor disimpan sebagai teks selama diketik; baru diubah ke angka di sini (audit UI No 37).
    const totalTenorMonths = parseTenorMonths(tenorMonths);

    if (trimmedName.length < 2) {
      setFormError("Nama utang/cicilan minimal 2 karakter");
      return;
    }
    if (totalAmount <= 0) {
      setFormError("Total pokok utang harus lebih besar dari Rp 0");
      return;
    }
    if (monthlyPayment <= 0 || monthlyPayment > totalAmount) {
      setFormError(
        "Cicilan per bulan harus lebih dari Rp 0 dan tidak melebihi total utang"
      );
      return;
    }
    if (totalTenorMonths === null) {
      setFormError(TENOR_MONTHS_ERROR);
      return;
    }

    setFormError(null);
    startTransition(async () => {
      const shouldAllocate =
        Boolean(monthId && !isClosed) && allocateToCurrentMonth;
      const res = await runWithActionToast({
        loading: "Menyimpan cicilan…",
        run: () =>
          createLiability({
            name: trimmedName,
            icon: icon.trim() || "credit-card",
            totalAmount,
            paidAmount: 0,
            monthlyPayment,
            totalMonths: totalTenorMonths,
            addToCurrentMonthBudget: shouldAllocate,
            monthId: shouldAllocate ? monthId : undefined,
          }),
        success: (data) => ({
          type: "success",
          title: `Cicilan "${data.name}" ditambahkan`,
        }),
        failure: "Cicilan belum tersimpan",
      });

      if (!res.success) {
        setFormError(res.error);
        return;
      }

      setName("");
      setIcon("credit-card");
      setTotalRaw("");
      setMonthlyRaw("");
      setTenorMonths("12");
      setOpenAddModal(false);
    });
  };

  const handleUpdateLiability = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const trimmedName = editName.trim();
    const totalAmount = parseRupiah(editTotalRaw);
    const monthlyPayment = parseRupiah(editMonthlyRaw);
    const totalTenorMonths = parseTenorMonths(editTenorMonths);

    if (trimmedName.length < 2) {
      setEditFormError("Nama utang/cicilan minimal 2 karakter");
      return;
    }
    if (totalAmount <= 0) {
      setEditFormError("Total pokok utang harus lebih besar dari Rp 0");
      return;
    }
    if (totalAmount < editingItem.paidAmount) {
      setEditFormError(
        `Total pokok tidak boleh lebih kecil dari yang sudah dibayar (${formatRupiah(
          editingItem.paidAmount
        )})`
      );
      return;
    }
    if (monthlyPayment <= 0 || monthlyPayment > totalAmount) {
      setEditFormError(
        "Cicilan per bulan harus lebih dari Rp 0 dan tidak melebihi total utang"
      );
      return;
    }
    if (totalTenorMonths === null) {
      setEditFormError(TENOR_MONTHS_ERROR);
      return;
    }

    setEditFormError(null);
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menyimpan perubahan cicilan…",
        run: () =>
          updateLiability({
            liabilityId: editingItem.id,
            name: trimmedName,
            icon: editIcon.trim() || "credit-card",
            totalAmount,
            monthlyPayment,
            totalMonths: totalTenorMonths,
            isSettled: editIsSettled,
          }),
        success: (data) => ({
          type: "success",
          title: `Cicilan "${data.name}" berhasil diperbarui`,
          description: `Tagihan per bulan: ${formatRupiah(
            data.monthlyPayment
          )} (Tenor: ${totalTenorMonths} bulan)`,
        }),
        failure: "Perubahan cicilan belum tersimpan",
      });

      if (!res.success) {
        setEditFormError(res.error);
        return;
      }

      setEditingItem(null);
    });
  };

  const handleDeleteLiability = () => {
    if (!deletingItem) return;
    setDeleteError(null);

    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menghapus cicilan…",
        run: () => deleteLiability(deletingItem.id),
        success: (data) => ({
          type: "success",
          title: `Cicilan "${data.name}" berhasil dihapus`,
          description:
            data.reallocatedAmount > 0
              ? `Alokasi ${formatRupiah(
                  data.reallocatedAmount
                )} dikembalikan ke Uang Bebas`
              : undefined,
        }),
        failure: "Tidak bisa menghapus cicilan",
      });
      if (!res.success) {
        setDeleteError(res.error);
        return;
      }

      setDeletingItem(null);
    });
  };

  return (
    <section className="space-y-4 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            Cicilan &amp; Utang
          </h2>
          <p className="text-xs text-muted-foreground">
            Pantau progres pelunasan pokok utang. Setelah lunas, pos otomatis
            berhenti di anggaran bulan berikutnya.
          </p>
        </div>

        {!isClosed && (
          <LiabilityAddDialog
            openAddModal={openAddModal}
            setOpenAddModal={setOpenAddModal}
            name={name}
            setName={setName}
            icon={icon}
            setIcon={setIcon}
            totalRaw={totalRaw}
            setTotalRaw={setTotalRaw}
            monthlyRaw={monthlyRaw}
            setMonthlyRaw={setMonthlyRaw}
            tenorMonths={tenorMonths}
            setTenorMonths={setTenorMonths}
            allocateToCurrentMonth={allocateToCurrentMonth}
            setAllocateToCurrentMonth={setAllocateToCurrentMonth}
            formError={formError}
            setFormError={setFormError}
            monthId={monthId}
            isClosed={isClosed}
            freeBudgetRemaining={freeBudgetRemaining}
            isPending={isPending}
            handleCreateLiability={handleCreateLiability}
          />
        )}
      </div>

      {liabilities.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-muted/15 p-6 text-center space-y-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              Belum ada catatan cicilan atau utang aktif
            </p>
            <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
              Tambahkan cicilan berjangka waktu untuk memantau sisa pokok dan
              progres pelunasannya tiap bulan.
            </p>
          </div>
          {!isClosed && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpenAddModal(true)}
              className="h-9 px-3.5 rounded-xl gap-1.5 text-xs font-semibold"
            >
              <Plus className="size-3.5" />
              <span>Tambah Cicilan</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {liabilities.map((item) => (
            <LiabilityItemCard
              key={item.id}
              item={item}
              monthId={monthId}
              freeBudgetRemaining={freeBudgetRemaining}
              paidLiabilityIds={paidLiabilityIds}
              paidThisCycleByLiabilityId={paidThisCycleByLiabilityId}
              isClosed={isClosed}
              isPending={isPending}
              payingId={payingId}
              handleOpenEditModal={handleOpenEditModal}
              setDeletingItem={setDeletingItem}
              setDeleteError={setDeleteError}
              setPayItem={setPayItem}
            />
          ))}
        </div>
      )}

      {/* Modal Edit Cicilan */}
      <LiabilityEditDialog
        editingItem={editingItem}
        setEditingItem={setEditingItem}
        editName={editName}
        setEditName={setEditName}
        editIcon={editIcon}
        setEditIcon={setEditIcon}
        editTotalRaw={editTotalRaw}
        setEditTotalRaw={setEditTotalRaw}
        editMonthlyRaw={editMonthlyRaw}
        setEditMonthlyRaw={setEditMonthlyRaw}
        editTenorMonths={editTenorMonths}
        setEditTenorMonths={setEditTenorMonths}
        editIsSettled={editIsSettled}
        setEditIsSettled={setEditIsSettled}
        editFormError={editFormError}
        setEditFormError={setEditFormError}
        isPending={isPending}
        handleUpdateLiability={handleUpdateLiability}
      />

      {/* Modal Konfirmasi Hapus Cicilan */}
      <LiabilityDeleteDialog
        deletingItem={deletingItem}
        setDeletingItem={setDeletingItem}
        deleteError={deleteError}
        setDeleteError={setDeleteError}
        isPending={isPending}
        handleDeleteLiability={handleDeleteLiability}
      />

      {/* Modal Dialog Konfirmasi Bayar Cicilan (Reguler / Ekstra) */}
      <LiabilityPayDialog
        payItem={payItem}
        setPayItem={setPayItem}
        freeBudgetRemaining={freeBudgetRemaining}
        payingId={payingId}
        handlePayInstallment={handlePayInstallment}
      />
    </section>
  );
}
