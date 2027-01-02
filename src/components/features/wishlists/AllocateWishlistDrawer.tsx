"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Allocate Wishlist Sinking Fund Drawer (Fase F13, R1, R6)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Menyediakan Drawer/Modal alokasi dana Sinking Fund ke barang impian:
 * 1. Menampilkan sisa `Saldo Tabungan Bebas` yang tersedia (`tabular-nums`).
 * 2. Input nominal alokasi dengan quick pill shortcut (`10%`, `25%`, `50%`,
 *    `Semua Saldo`).
 * 3. Opsi tarik balik dana dari wishlist ke tabungan bebas (`withdrawFromWishlist`)
 *    menggunakan `SlidingSegmentedControl`.
 * 4. Efek selebrasi Confetti (`canvas-confetti`) hanya saat setoran MELEWATI 50%
 *    atau mencapai 100% (Keputusan K8, `getWishlistMilestoneCrossing`).
 * 5. Tabel log riwayat mutasi alokasi di dalam detail wishlist.
 */

import * as React from "react";
import confetti from "canvas-confetti";
import {
  PiggyBank,
  ArrowUpRight,
  ArrowDownLeft,
  Loader2,
  History,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SlidingSegmentedControl } from "@/components/common/SlidingSegmentedControl";
import { runWithActionToast } from "@/lib/action-toast";
import { createRequestIdKeeper } from "@/lib/request-id";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import { getWishlistMilestoneCrossing } from "@/lib/wishlist-milestone";
import { allocateSavings, withdrawFromWishlist } from "@/actions/wishlists";
import { cn } from "@/lib/utils";
import type { WishlistWithProgress } from "@/types/wishlist";

interface AllocateWishlistDrawerProps {
  wishlist: WishlistWithProgress;
  freeSavingsBalance: number;
  trigger?: React.ReactNode;
}

const WISHLIST_MODE_OPTIONS: Array<{
  value: "allocate" | "withdraw";
  label: string;
  icon: React.ReactNode;
}> = [
  {
    value: "allocate",
    label: "Setor ke Wishlist",
    icon: <ArrowUpRight className="size-3.5 text-success" />,
  },
  {
    value: "withdraw",
    label: "Tarik ke Tabungan",
    icon: <ArrowDownLeft className="size-3.5 text-warning" />,
  },
];

export function AllocateWishlistDrawer({
  wishlist,
  freeSavingsBalance,
  trigger,
}: AllocateWishlistDrawerProps) {
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<"allocate" | "withdraw">("allocate");
  const [amountRaw, setAmountRaw] = React.useState("");
  const [note, setNote] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const requestIdKeeperRef = React.useRef(createRequestIdKeeper());
  const isSubmittingRef = React.useRef(false);

  const remainingNeeded = Math.max(
    0,
    wishlist.targetAmount - wishlist.savedAmount
  );
  const maxAllocate = Math.min(
    freeSavingsBalance,
    remainingNeeded > 0 ? remainingNeeded : freeSavingsBalance
  );

  const fireCelebrationConfetti = () => {
    try {
      if (
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        return;
      }
      confetti({
        particleCount: 85,
        spread: 70,
        origin: { y: 0.6 },
        disableForReducedMotion: true,
      });
    } catch {
      // Abaikan jika dijalankan pada environment non-canvas (SSR/test)
    }
  };

  const handleShortcutPercent = (ratio: number) => {
    setErrorMsg(null);
    if (mode === "allocate") {
      const base = maxAllocate;
      const calculated = Math.round(base * ratio);
      setAmountRaw(String(Math.max(0, calculated)));
    } else {
      const calculated = Math.round(wishlist.savedAmount * ratio);
      setAmountRaw(String(Math.max(0, calculated)));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || isSubmittingRef.current) return;
    if (wishlist.id.startsWith("preview-")) {
      setErrorMsg(
        "Buat wishlist terlebih dahulu untuk mulai mengalokasikan dana."
      );
      return;
    }

    const numericAmount = parseRupiah(amountRaw);
    if (numericAmount <= 0) {
      setErrorMsg("Nominal harus lebih besar dari Rp 0");
      return;
    }

    if (mode === "allocate" && numericAmount > freeSavingsBalance) {
      setErrorMsg(
        `Nominal melebihi Saldo Tabungan Bebas (${formatRupiah(freeSavingsBalance)})`
      );
      return;
    }

    if (mode === "allocate" && remainingNeeded > 0 && numericAmount > remainingNeeded) {
      setErrorMsg(
        `Nominal melebihi sisa target wishlist ini (${formatRupiah(remainingNeeded)})`
      );
      return;
    }

    if (mode === "withdraw" && numericAmount > wishlist.savedAmount) {
      setErrorMsg(
        `Nominal tarik melebihi dana terkumpul (${formatRupiah(wishlist.savedAmount)})`
      );
      return;
    }

    const trimmedNote = note.trim();
    const signature = JSON.stringify([
      mode,
      wishlist.id,
      numericAmount,
      trimmedNote,
    ]);
    const requestId = requestIdKeeperRef.current.idFor(signature);

    isSubmittingRef.current = true;
    setErrorMsg(null);
    startTransition(async () => {
      try {
        if (mode === "allocate") {
          // Saldo sebelum dihitung dari hasil server dikurangi setoran ini, bukan dari props
          // kartu yang bisa basi bila dua setoran beruntun terjadi sebelum refresh selesai.
          const resolveMilestone = (data: {
            targetAmount: number;
            savedAmount: number;
          }) =>
            getWishlistMilestoneCrossing({
              targetAmount: data.targetAmount,
              savedBefore: data.savedAmount - numericAmount,
              savedAfter: data.savedAmount,
            });

          const res = await runWithActionToast({
            loading: "Mengalokasikan dana…",
            run: () =>
              allocateSavings({
                requestId,
                wishlistId: wishlist.id,
                amount: numericAmount,
                direction: "deposit",
                notes: trimmedNote || "Alokasi Dana Impian",
              }),
            success: (data) => {
              const milestone = resolveMilestone(data);
              if (!milestone) {
                return {
                  type: "success",
                  title: `Dana dialokasikan ke "${wishlist.name}"`,
                  description: `+${formatRupiah(numericAmount)} dari Tabungan Bebas`,
                };
              }
              return {
                type: "success",
                title:
                  milestone === "completed"
                    ? `"${wishlist.name}" siap dibeli`
                    : `50% terkumpul untuk "${wishlist.name}"`,
                description: `Terkumpul ${formatRupiah(
                  data.savedAmount
                )} dari ${formatRupiah(data.targetAmount)}`,
              };
            },
            failure: "Dana belum dialokasikan",
          });

          if (!res.success) {
            setErrorMsg(res.error);
            return;
          }

          if (!res.isReplay && resolveMilestone(res.data)) {
            fireCelebrationConfetti();
          }
        } else {
          const res = await runWithActionToast({
            loading: "Mengembalikan dana…",
            run: () =>
              withdrawFromWishlist({
                requestId,
                wishlistId: wishlist.id,
                amount: numericAmount,
                notes: trimmedNote || "Tarik balik ke Tabungan Bebas",
              }),
            success: () => ({
              type: "success",
              title: "Dana dikembalikan ke Tabungan Bebas",
              description: `${formatRupiah(numericAmount)} dari "${wishlist.name}"`,
            }),
            failure: "Dana belum dikembalikan",
          });

          if (!res.success) {
            setErrorMsg(res.error);
            return;
          }
        }

        requestIdKeeperRef.current.confirm();
        setAmountRaw("");
        setNote("");
        setOpen(false);
      } finally {
        isSubmittingRef.current = false;
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setAmountRaw("");
          setNote("");
          setErrorMsg(null);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger || (
          <Button
            size="sm"
            variant="default"
            className="h-9 px-3.5 rounded-xl gap-1.5 text-xs font-semibold flex-1 min-w-fit"
          >
            <PiggyBank className="size-3.5" />
            <span>Alokasi / Tarik Dana</span>
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg max-h-[90dvh]">
        <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
          <DialogTitle className="text-lg font-bold text-foreground">
            {wishlist.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Terkumpul{" "}
            <strong className="text-foreground tabular-nums">
              {formatRupiah(wishlist.savedAmount)}
            </strong>{" "}
            dari target{" "}
            <strong className="text-foreground tabular-nums">
              {formatRupiah(wishlist.targetAmount)}
            </strong>{" "}
            ({wishlist.progress.percentage}%).
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
          noValidate
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">

          {/* Info Saldo Tabungan Bebas */}
          <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs">
            <div>
              <span className="text-muted-foreground block text-[11px]">
                Saldo Tabungan Bebas Tersedia
              </span>
              <span className="text-sm font-extrabold text-success tabular-nums">
                {formatRupiah(freeSavingsBalance)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground block text-[11px]">
                Sisa Target
              </span>
              <span className="text-sm font-bold text-foreground tabular-nums">
                {formatRupiah(remainingNeeded)}
              </span>
            </div>
          </div>

          {/* Toggle Mode: Alokasi vs Tarik Balik (SlidingSegmentedControl) */}
          <SlidingSegmentedControl
            options={WISHLIST_MODE_OPTIONS}
            value={mode}
            onValueChange={(next) => {
              setMode(next);
              setErrorMsg(null);
            }}
            role="tablist"
            ariaLabel="Mode mutasi wishlist"
            fullWidth
            size="sm"
            recalculateTrigger={open}
          />

          {/* Input Nominal & Quick Pills (10%, 25%, 50%, Semua Saldo) */}
          <div className="space-y-2">
            <Label htmlFor="alloc-amount" className="text-xs font-semibold">
              {mode === "allocate"
                ? "Nominal Alokasi (Rp)"
                : "Nominal Penarikan (Rp)"}
            </Label>
            <Input
              id="alloc-amount"
              type="text"
              inputMode="numeric"
              aria-invalid={Boolean(errorMsg) || undefined}
              placeholder="0"
              value={
                parseRupiah(amountRaw) > 0
                  ? parseRupiah(amountRaw).toLocaleString("id-ID")
                  : ""
              }
              onChange={(e) => {
                setAmountRaw(String(parseRupiah(e.target.value)));
                setErrorMsg(null);
              }}
              className={cn(
                "h-11 rounded-xl text-base font-bold tabular-nums",
                errorMsg && "border-destructive"
              )}
            />

            {/* Quick Pill Shortcuts */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {[
                { label: "10%", ratio: 0.1 },
                { label: "25%", ratio: 0.25 },
                { label: "50%", ratio: 0.5 },
                { label: "Semua Saldo", ratio: 1 },
              ].map((pill) => {
                const isDisabled =
                  mode === "allocate"
                    ? maxAllocate <= 0
                    : wishlist.savedAmount <= 0;
                return (
                  <button
                    key={pill.label}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleShortcutPercent(pill.ratio)}
                    className="min-h-9 pointer-coarse:min-h-11 rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-xs font-semibold text-foreground/85 hover:bg-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {pill.label}
                  </button>
                );
              })}
              {mode === "allocate" &&
                remainingNeeded > 0 &&
                freeSavingsBalance >= remainingNeeded && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setAmountRaw(String(remainingNeeded));
                    }}
                    className="min-h-9 pointer-coarse:min-h-11 rounded-full border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success hover:bg-success/20 transition-colors cursor-pointer tabular-nums"
                  >
                    Genapkan ({formatRupiah(remainingNeeded)})
                  </button>
                )}
            </div>

            {errorMsg && (
              <p className="text-xs font-medium text-destructive">{errorMsg}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="alloc-note" className="text-xs font-medium">
              Catatan Mutasi (Opsional)
            </Label>
            <Input
              id="alloc-note"
              placeholder="Contoh: Sisihan bonus freelance bulan ini"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-9 rounded-xl text-xs"
            />
          </div>

          {/* Tabel Log Riwayat Mutasi Alokasi (Fase F13) */}
          <div className="space-y-2 pt-2 border-t border-border/50">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <History className="size-3.5" />
                <span>Riwayat Mutasi</span>
              </span>
              <span className="tabular-nums">
                {wishlist.allocations.length} Catatan
              </span>
            </div>

            {wishlist.allocations.length === 0 ? (
              <p className="text-[11px] text-muted-foreground py-2 text-center rounded-xl border border-dashed border-border/60">
                Belum ada riwayat mutasi alokasi pada wishlist ini.
              </p>
            ) : (
              <div className="max-h-36 overflow-y-auto rounded-xl border border-border/60 divide-y divide-border/50">
                {wishlist.allocations.map((alloc) => {
                  const isPositive = alloc.amount >= 0;
                  return (
                    <div
                      key={alloc.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground truncate">
                          {alloc.notes ||
                            (isPositive ? "Setoran Alokasi" : "Penarikan Dana")}
                        </p>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {new Date(alloc.createdAt).toLocaleDateString(
                            "id-ID",
                            {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            }
                          )}
                        </span>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "tabular-nums text-[11px] font-bold shrink-0",
                          isPositive
                            ? "border-success/30 bg-success/10 text-success"
                            : "border-warning/40 bg-warning/15 text-foreground"
                        )}
                      >
                        {isPositive
                          ? `+${formatRupiah(alloc.amount)}`
                          : formatRupiah(alloc.amount)}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              className="rounded-xl cursor-pointer"
            >
              Tutup
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isPending}
              className="rounded-xl gap-1.5 font-semibold cursor-pointer"
            >
              {isPending && <Loader2 className="size-3.5 animate-spin" />}
              <span>
                {mode === "allocate"
                  ? "Simpan Alokasi"
                  : "Konfirmasi Penarikan"}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
