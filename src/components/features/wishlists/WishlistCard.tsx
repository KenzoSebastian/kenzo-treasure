"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Gamified Dream Wishlist Card & Grid (Fase F12, R1, R3)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Menampilkan katalog kartu barang impian (Sinking Fund):
 * - Foto barang dengan rasio proporsional & loading skeleton.
 * - Progress bar pengumpulan dana & milestone badges (`50%`, `75%`, `90%`,
 *   `95%`, `100% Tercapai!`) dengan ikon Lucide semantik.
 * - Drawer alokasi dana (`AllocateWishlistDrawer`) & tombol `Tandai Terbeli`
 *   (`markWishlistAsPurchased`).
 * - Modal `Tambah Barang Impian Baru` dengan `IconPicker`, drag-and-drop image
 *   preview & kompresi WebP otomatis `<200KB` (`compressImageToWebP`).
 * - Modal `Ubah Barang Impian` bisa mengganti foto lewat field & kompresor yang
 *   sama (`WishlistPhotoField` + `useWishlistPhotoCompressor`, audit UI No 55).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Trophy,
  Pencil,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, touchHitAreaClassName } from "@/components/ui/button";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { getWishlistMilestoneIconComponent } from "@/lib/category-icons";
import { runWithActionToast } from "@/lib/action-toast";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import {
  createWishlist,
  markWishlistAsPurchased,
  updateWishlist,
  deleteWishlist,
} from "@/actions/wishlists";
import { AllocateWishlistDrawer } from "./AllocateWishlistDrawer";
import { useWishlistPhotoCompressor } from "./WishlistPhotoField";
import { WishlistPurchaseDialog } from "./WishlistPurchaseDialog";
import { WishlistEditDialog } from "./WishlistEditDialog";
import { WishlistDeleteDialog } from "./WishlistDeleteDialog";
import { WishlistAddDialog } from "./WishlistAddDialog";
import { cn } from "@/lib/utils";
import type { WishlistWithProgress } from "@/types/wishlist";

interface WishlistCardProps {
  wishlist: WishlistWithProgress;
  freeSavingsBalance: number;
}

export function WishlistCard({
  wishlist,
  freeSavingsBalance,
}: WishlistCardProps) {
  const router = useRouter();
  const [isMarking, startTransition] = React.useTransition();
  const [showPurchaseConfirm, setShowPurchaseConfirm] = React.useState(false);

  // SC-11: State Modal Edit & Hapus Wishlist
  const [showEditModal, setShowEditModal] = React.useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
  const [editName, setEditName] = React.useState("");
  const [editTargetRaw, setEditTargetRaw] = React.useState("");
  const [editIcon, setEditIcon] = React.useState("target");
  const [editFormError, setEditFormError] = React.useState<string | null>(null);
  const editPhoto = useWishlistPhotoCompressor(setEditFormError);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const progressPct = wishlist.progress.percentage;
  const remainingAmt = wishlist.progress.remainingAmount;
  const MilestoneIcon = getWishlistMilestoneIconComponent(
    wishlist.isPurchased ? "trophy" : wishlist.progress.milestoneIconKey
  );

  const handleMarkPurchased = () => {
    if (wishlist.id.startsWith("preview-")) return;
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menandai terbeli…",
        run: () => markWishlistAsPurchased(wishlist.id),
        success: () => ({
          type: "success",
          title: `Selamat! "${wishlist.name}" ditandai Terbeli!`,
        }),
        failure: (failed) => ({
          type: "error",
          title: "Barang impian belum ditandai",
          description: failed.error,
        }),
      });
      if (!res.success) return;
      router.refresh();
    });
  };

  const handleOpenEdit = () => {
    setEditName(wishlist.name);
    setEditTargetRaw(String(wishlist.targetAmount));
    setEditIcon(wishlist.icon ?? "target");
    editPhoto.reset(wishlist.imageUrl);
    setEditFormError(null);
    setShowEditModal(true);
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = editName.trim();
    const targetAmount = parseRupiah(editTargetRaw);

    if (trimmedName.length < 2) {
      setEditFormError("Nama barang impian minimal 2 karakter");
      return;
    }
    if (targetAmount <= 0) {
      setEditFormError("Target harga harus lebih besar dari Rp 0");
      return;
    }
    if (targetAmount < wishlist.savedAmount) {
      setEditFormError(
        `Target harga tidak boleh lebih kecil dari dana yang sudah terkumpul (${formatRupiah(
          wishlist.savedAmount
        )})`
      );
      return;
    }

    setEditFormError(null);
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menyimpan perubahan…",
        run: () =>
          updateWishlist({
            wishlistId: wishlist.id,
            name: trimmedName,
            targetAmount,
            icon: editIcon,
            // Foto (DataURL WebP ~200 KB) hanya dikirim bila diganti; `undefined` = biarkan
            // nilai di database, jadi edit nama/target tidak mengunggah ulang foto lama.
            imageUrl:
              editPhoto.photoUrl !== wishlist.imageUrl
                ? editPhoto.photoUrl
                : undefined,
          }),
        success: (data) => ({
          type: "success",
          title: `Barang impian "${data.name}" berhasil diperbarui`,
        }),
        failure: "Perubahan belum tersimpan",
      });

      if (!res.success) {
        setEditFormError(res.error);
        return;
      }

      setShowEditModal(false);
      router.refresh();
    });
  };

  const handleDelete = () => {
    setDeleteError(null);
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menghapus barang impian…",
        run: () => deleteWishlist(wishlist.id),
        success: (data) => ({
          type: "success",
          title:
            data.refundedAmount > 0
              ? `Barang impian dihapus. ${formatRupiah(
                  data.refundedAmount
                )} otomatis dikembalikan ke Tabungan Bebas!`
              : `Barang impian "${wishlist.name}" berhasil dihapus`,
        }),
        failure: "Barang impian belum terhapus",
      });
      if (!res.success) {
        setDeleteError(res.error);
        return;
      }

      setShowDeleteConfirm(false);
      router.refresh();
    });
  };

  // Milestone Badge (50%, 75%, 90%, 95%, 100%)
  let milestoneText = `${progressPct}% Terkumpul`;
  let milestoneStyle = "bg-muted text-muted-foreground border-border/60";

  if (wishlist.isPurchased) {
    milestoneText = "Sudah Terbeli";
    milestoneStyle = "bg-success text-success-foreground border-success";
  } else if (progressPct >= 100) {
    milestoneText = "100% Tercapai!";
    milestoneStyle =
      "bg-success/15 text-success border-success/30";
  } else if (progressPct >= 95) {
    milestoneText = "95% Hampir Lunas!";
    milestoneStyle =
      "bg-warning/15 text-warning border-warning/30";
  } else if (progressPct >= 90) {
    milestoneText = "Milestone 90%";
    milestoneStyle =
      "bg-warning/15 text-warning border-warning/30";
  } else if (progressPct >= 75) {
    milestoneText = "Milestone 75%";
    milestoneStyle =
      "bg-primary/15 text-primary border-primary/30";
  } else if (progressPct >= 50) {
    milestoneText = "Milestone 50%";
    milestoneStyle = "bg-primary/10 text-primary border-primary/30";
  }

  return (
    <Card className="brutal-card-interactive pt-0 rounded-2xl bg-card overflow-hidden flex flex-col justify-between">
      <div>
        {/* Area Foto Barang Impian */}
        <div className="relative h-44 w-full bg-muted/40 border-b border-border/60 overflow-hidden flex items-center justify-center">
          {wishlist.imageUrl ? (
            <img
              src={wishlist.imageUrl}
              alt={wishlist.name}
              loading="lazy"
              className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:hover:scale-105"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <AppCategoryIcon iconKey={wishlist.icon} size="lg" />
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                <ImageIcon className="size-3.5 opacity-60" />
                <span>Tabungan Impian</span>
              </span>
            </div>
          )}

          {/* Action buttons (Edit & Delete - SC-11).
              Layar sentuh: jarak 16 px agar area sentuh 44 px kedua tombol 28 px tidak menumpuk. */}
          {!wishlist.isPurchased && !wishlist.id.startsWith("preview-") && (
            <div className="absolute top-3 left-3 flex items-center gap-1.5 pointer-coarse:gap-4 z-10">
              <button
                type="button"
                onClick={handleOpenEdit}
                className={cn(
                  "relative inline-flex items-center justify-center size-7 rounded-full bg-background/85 backdrop-blur-md text-muted-foreground hover:text-foreground hover:bg-background transition-colors cursor-pointer border border-border/60 shadow-xs",
                  touchHitAreaClassName
                )}
                title={`Ubah ${wishlist.name}`}
                aria-label={`Ubah ${wishlist.name}`}
              >
                <Pencil className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setShowDeleteConfirm(true);
                }}
                className={cn(
                  "relative inline-flex items-center justify-center size-7 rounded-full bg-background/85 backdrop-blur-md text-muted-foreground hover:text-destructive hover:bg-background transition-colors cursor-pointer border border-border/60 shadow-xs",
                  touchHitAreaClassName
                )}
                title={`Hapus ${wishlist.name}`}
                aria-label={`Hapus ${wishlist.name}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          )}

          <div className="absolute top-3 right-3">
            <Badge
              variant="outline"
              className={cn(
                "rounded-full text-[10px] font-bold gap-1 px-2.5 py-0.5 backdrop-blur-md shadow-xs tabular-nums",
                milestoneStyle
              )}
            >
              <MilestoneIcon className="size-3 shrink-0" />
              <span>{milestoneText}</span>
            </Badge>
          </div>
        </div>

        {/* Konten Detail */}
        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start gap-2.5">
            <AppCategoryIcon iconKey={wishlist.icon} size="sm" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground leading-snug truncate">
                {wishlist.name}
              </h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                Target Harga: {formatRupiah(wishlist.targetAmount)}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500 motion-reduce:transition-none",
                  progressPct >= 100 ? "bg-success" : "bg-warning"
                )}
                style={{
                  width: `${Math.min(100, progressPct)}%`,
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-muted-foreground">
                Terkumpul:{" "}
                <strong className="text-foreground">
                  {formatRupiah(wishlist.savedAmount)}
                </strong>
              </span>
              <span className="text-muted-foreground">
                Kurang:{" "}
                <strong className="text-foreground">
                  {formatRupiah(remainingAmt)}
                </strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-4 pb-4 sm:px-5 sm:pb-5 pt-2 border-t border-border/40 flex items-center gap-2">
        {!wishlist.isPurchased ? (
          <>
            <AllocateWishlistDrawer
              wishlist={wishlist}
              freeSavingsBalance={freeSavingsBalance}
            />
            {progressPct >= 100 && !wishlist.id.startsWith("preview-") && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isMarking}
                onClick={() => setShowPurchaseConfirm(true)}
                aria-label={`Tandai terbeli ${wishlist.name}`}
                className="h-9 px-3 rounded-xl gap-1 text-xs font-semibold border-success/40 text-success hover:bg-success/10 cursor-pointer"
              >
                {isMarking ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
                <span>Tandai Terbeli</span>
              </Button>
            )}
          </>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-success py-1">
            <Trophy className="size-4" />
            <span>Barang impian ini telah tercapai & dibeli</span>
          </div>
        )}
      </div>

      {/* Modal Dialog Konfirmasi Tandai Terbeli */}
      <WishlistPurchaseDialog
        wishlist={wishlist}
        showPurchaseConfirm={showPurchaseConfirm}
        setShowPurchaseConfirm={setShowPurchaseConfirm}
        isMarking={isMarking}
        handleMarkPurchased={handleMarkPurchased}
      />

      {/* Modal Dialog Edit Barang Impian (SC-11) */}
      <WishlistEditDialog
        wishlist={wishlist}
        showEditModal={showEditModal}
        setShowEditModal={setShowEditModal}
        editName={editName}
        setEditName={setEditName}
        editTargetRaw={editTargetRaw}
        setEditTargetRaw={setEditTargetRaw}
        editIcon={editIcon}
        setEditIcon={setEditIcon}
        editFormError={editFormError}
        setEditFormError={setEditFormError}
        editPhoto={editPhoto}
        isMarking={isMarking}
        handleUpdate={handleUpdate}
      />

      {/* Modal Dialog Hapus Wishlist & Auto-Refund (SC-11) */}
      <WishlistDeleteDialog
        wishlist={wishlist}
        progressPct={progressPct}
        showDeleteConfirm={showDeleteConfirm}
        setShowDeleteConfirm={setShowDeleteConfirm}
        deleteError={deleteError}
        setDeleteError={setDeleteError}
        isMarking={isMarking}
        handleDelete={handleDelete}
      />
    </Card>
  );
}


interface WishlistGridProps {
  wishlists: WishlistWithProgress[];
  freeSavingsBalance: number;
}

export function WishlistGrid({
  wishlists,
  freeSavingsBalance,
}: WishlistGridProps) {
  const router = useRouter();
  const [openAddModal, setOpenAddModal] = React.useState(false);
  const [itemName, setItemName] = React.useState("");
  const [icon, setIcon] = React.useState("target");
  const [targetRaw, setTargetRaw] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const photo = useWishlistPhotoCompressor(setFormError);
  const [isPending, startTransition] = React.useTransition();

  const handleCreateWishlist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = itemName.trim();
    const targetAmount = parseRupiah(targetRaw);

    if (trimmedName.length < 2) {
      setFormError("Nama barang impian minimal 2 karakter");
      return;
    }
    if (targetAmount <= 0) {
      setFormError("Target harga barang harus lebih besar dari Rp 0");
      return;
    }

    setFormError(null);
    startTransition(async () => {
      const res = await runWithActionToast({
        loading: "Menyimpan barang impian…",
        run: () =>
          createWishlist({
            name: trimmedName,
            targetAmount,
            icon: icon.trim() || "target",
            imageUrl: photo.photoUrl || null,
          }),
        success: (data) => ({
          type: "success",
          title: `Barang impian "${data.name}" ditambahkan!`,
        }),
        failure: "Barang impian belum tersimpan",
      });

      if (!res.success) {
        setFormError(res.error);
        return;
      }

      setItemName("");
      setIcon("target");
      setTargetRaw("");
      photo.reset(null);
      setOpenAddModal(false);
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      {/* Banner Ringkasan Sinking Fund & Tombol Tambah */}
      <div className="brutal-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-card p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-warning">
            <Sparkles className="size-4" />
            <span>Saldo Tabungan Bebas Siap Alokasi</span>
          </div>
          <div className="text-2xl font-extrabold text-foreground tabular-nums">
            {formatRupiah(freeSavingsBalance)}
          </div>
          <p className="text-xs text-muted-foreground">
            Sisihkan sebagian tabungan bebas ke barang impian tanpa menyentuh
            Brankas Dana Darurat.
          </p>
        </div>

        <WishlistAddDialog
          openAddModal={openAddModal}
          setOpenAddModal={setOpenAddModal}
          itemName={itemName}
          setItemName={setItemName}
          targetRaw={targetRaw}
          setTargetRaw={setTargetRaw}
          icon={icon}
          setIcon={setIcon}
          formError={formError}
          setFormError={setFormError}
          photo={photo}
          isPending={isPending}
          handleCreateWishlist={handleCreateWishlist}
        />
      </div>

      {/* Grid Kartu Barang Impian */}
      {wishlists.length === 0 ? (
        <Card className="rounded-2xl border border-dashed border-border/70 bg-muted/15 p-8 text-center space-y-2">
          <p className="text-sm font-bold text-foreground">
            Belum ada barang impian di katalog Anda
          </p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Tambahkan target pembelian barang impian dan kumpulkan dananya secara
            bertahap dari Saldo Tabungan Bebas tanpa mengganggu kas bulanan.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {wishlists.map((w) => (
            <WishlistCard
              key={w.id}
              wishlist={w}
              freeSavingsBalance={freeSavingsBalance}
            />
          ))}
        </div>
      )}
    </div>
  );
}
