"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Emergency Fund Vault & Safety Months Meter (Fase F14, R1, R3, R6)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Menampilkan kartu Brankas Dana Darurat yang terpisah dari Tabungan Bebas:
 * - Visual brankas dengan indikator kunci keamanan (`Lock`) tanpa emoji literal.
 * - Nominal Saldo Dana Darurat terkumpul vs Target Ideal pengguna.
 * - Meter *Safety Months* (`Bertahan Aman selama X,X Bulan Biaya Hidup`).
 * - Modal `Setor / Tarik Dana Darurat` dengan `SlidingSegmentedControl` dan
 *   **proteksi konfirmasi ganda** ketika pengguna menarik dana dari brankas darurat.
 */

import * as React from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  Wallet,
  Target,
  ArrowUpRight,
  ArrowDownLeft,
  AlertTriangle,
  Plus,
  Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, touchHitAreaClassName } from "@/components/ui/button";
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
import { SlidingSegmentedControl } from "@/components/common/SlidingSegmentedControl";
import { runWithActionToast } from "@/lib/action-toast";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import {
  transferToEmergencyFund,
  withdrawFromEmergencyFund,
  topUpFreeSavings,
} from "@/actions/savings";
import { createRequestIdKeeper } from "@/lib/request-id";
import { cn } from "@/lib/utils";
import type { SavingsVaultSummary } from "@/types/savings";

interface EmergencyVaultCardProps {
  vault: SavingsVaultSummary;
}

type VaultMutationMode =
  | "deposit_emergency"
  | "withdraw_emergency"
  | "topup_free";

const VAULT_MODE_OPTIONS: Array<{
  value: VaultMutationMode;
  label: React.ReactNode;
}> = [
  {
    value: "deposit_emergency",
    label: (
      <>
        <span className="sm:hidden">Darurat</span>
        <span className="hidden sm:inline">Setor Darurat</span>
      </>
    ),
  },
  {
    value: "withdraw_emergency",
    label: (
      <>
        <span className="sm:hidden">Tarik</span>
        <span className="hidden sm:inline">Tarik Darurat</span>
      </>
    ),
  },
  {
    value: "topup_free",
    label: (
      <>
        <span className="sm:hidden">Bebas</span>
        <span className="hidden sm:inline">Setor Bebas</span>
      </>
    ),
  },
];

export function EmergencyVaultCard({ vault }: EmergencyVaultCardProps) {
  const [openModal, setOpenModal] = React.useState(false);
  const [mode, setMode] =
    React.useState<VaultMutationMode>("deposit_emergency");
  const [amountRaw, setAmountRaw] = React.useState("");
  const [doubleConfirmed, setDoubleConfirmed] = React.useState(false);
  const [allowOverTarget, setAllowOverTarget] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const requestIdKeeperRef = React.useRef(createRequestIdKeeper());
  const isSubmittingRef = React.useRef(false);
  const [isPending, startTransition] = React.useTransition();

  const safetyMonthsLabel = vault.safetyMonths.toLocaleString("id-ID", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || isSubmittingRef.current) return;
    const numericAmount = parseRupiah(amountRaw);
    if (numericAmount <= 0) {
      setErrorMsg("Nominal harus lebih besar dari Rp 0");
      return;
    }

    if (mode === "withdraw_emergency" && !doubleConfirmed) {
      setErrorMsg(
        "Wajib centang konfirmasi keamanan ganda sebelum mencairkan Dana Darurat."
      );
      return;
    }

    if (mode === "deposit_emergency") {
      if (vault.emergencyFundTarget <= 0) {
        setErrorMsg(
          "Target Dana Darurat belum ditentukan (Rp 0). Tentukan target nominal dana darurat Anda terlebih dahulu."
        );
        return;
      }

      if (
        vault.emergencyFundBalance >= vault.emergencyFundTarget &&
        !allowOverTarget
      ) {
        setErrorMsg(
          "Target Dana Darurat sudah tercapai 100%. Centang konfirmasi untuk tetap menambahkan cadangan ekstra."
        );
        return;
      }
    }

    isSubmittingRef.current = true;
    setErrorMsg(null);
    startTransition(async () => {
      try {
        // ID dipertahankan selama mode + nominal yang sama belum mendapat jawaban pasti,
        // sehingga kirim ulang atau mengetik ulang nominal yang sama setelah koneksi putus
        // tidak memindahkan atau menambah saldo dua kali (B5).
        const requestId = requestIdKeeperRef.current.idFor(
          `${mode}:${numericAmount}`
        );

        if (mode === "deposit_emergency") {
          const res = await runWithActionToast({
            loading: "Memindahkan ke Dana Darurat…",
            run: () =>
              transferToEmergencyFund({
                amount: numericAmount,
                allowOverTarget,
                requestId,
              }),
            success: () => ({
              type: "success",
              title: `${formatRupiah(numericAmount)} dipindahkan ke Brankas Dana Darurat`,
            }),
            failure: "Dana Darurat belum bertambah",
          });
          if (!res.success) {
            setErrorMsg(res.error);
            return;
          }
        } else if (mode === "withdraw_emergency") {
          const res = await runWithActionToast({
            loading: "Menarik Dana Darurat…",
            run: () =>
              withdrawFromEmergencyFund({
                amount: numericAmount,
                requestId,
              }),
            success: () => ({
              type: "success",
              title: `${formatRupiah(numericAmount)} ditarik dari Dana Darurat ke Tabungan Bebas`,
            }),
            failure: "Dana Darurat belum ditarik",
          });
          if (!res.success) {
            setErrorMsg(res.error);
            return;
          }
        } else {
          const res = await runWithActionToast({
            loading: "Menambah Tabungan Bebas…",
            run: () => topUpFreeSavings(numericAmount, undefined, requestId),
            success: () => ({
              type: "success",
              title: `+${formatRupiah(numericAmount)} ditambahkan ke Saldo Tabungan Bebas`,
            }),
            failure: "Tabungan Bebas belum bertambah",
          });
          if (!res.success) {
            setErrorMsg(res.error);
            return;
          }
        }

        requestIdKeeperRef.current.confirm();
        setAmountRaw("");
        setDoubleConfirmed(false);
        setAllowOverTarget(false);
        setOpenModal(false);
      } finally {
        isSubmittingRef.current = false;
      }
    });
  };

  return (
    <Card className="rounded-2xl bg-card p-5 sm:p-6 space-y-5 relative overflow-hidden">
      {/* Header Brankas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-success/10 text-success border border-success/20 shrink-0">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-foreground">
              Ringkasan Simpanan
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Dana darurat terpisah dari tabungan bebas dan belanja harian.
            </p>
          </div>
        </div>

        {/* Tombol Modal Setor / Tarik Dana Darurat */}
        <Dialog
          open={openModal}
          onOpenChange={(val) => {
            setOpenModal(val);
            if (!val) {
              setErrorMsg(null);
              setDoubleConfirmed(false);
              setAllowOverTarget(false);
              setAmountRaw("");
            }
          }}
        >
          <DialogTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3.5 rounded-xl gap-1.5 text-xs font-semibold self-start sm:self-auto"
            >
              <Lock className="size-3.5 text-success" />
              <span>Setor / Tarik Dana Darurat</span>
            </Button>
          </DialogTrigger>

          <DialogContent className="sm:max-w-md max-h-[90dvh]">
            <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
              <DialogTitle className="text-base font-bold text-foreground">
                Kelola Brankas Dana Darurat & Tabungan
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                Pindahkan dana antara Saldo Tabungan Bebas dan Brankas Dana
                Darurat.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col flex-1 min-h-0 w-full m-0 p-0"
              noValidate
            >
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">

              {/* Mode Selector */}
              <SlidingSegmentedControl
                options={VAULT_MODE_OPTIONS}
                value={mode}
                onValueChange={(next) => {
                  setMode(next);
                  setErrorMsg(null);
                }}
                role="tablist"
                ariaLabel="Mode mutasi brankas"
                fullWidth
                size="sm"
                recalculateTrigger={openModal}
              />

              {/* Info Saldo */}
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs tabular-nums">
                <div>
                  <span className="text-[10px] text-muted-foreground block">
                    Brankas Dana Darurat
                  </span>
                  <span className="font-bold text-success">
                    {formatRupiah(vault.emergencyFundBalance)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-muted-foreground block">
                    Saldo Tabungan Bebas
                  </span>
                  <span className="font-bold text-foreground">
                    {formatRupiah(vault.freeSavingsBalance)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vault-amount" className="text-xs font-semibold">
                  Nominal Mutasi (Rp)
                </Label>
                <Input
                  id="vault-amount"
                  type="text"
                  inputMode="numeric"
                  aria-invalid={Boolean(errorMsg) || undefined}
                  placeholder="250.000"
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
                    "h-10 rounded-xl text-sm font-bold tabular-nums",
                    errorMsg && "border-destructive"
                  )}
                />
              </div>

              {/* SC-15: Proteksi jika target sudah tercapai atau masih 0 */}
              {mode === "deposit_emergency" && vault.emergencyFundTarget <= 0 && (
                <div className="rounded-xl border border-warning/40 bg-warning/15 p-3 text-xs text-foreground flex items-start gap-2">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5 text-warning" />
                  <p className="leading-relaxed">
                    Tentukan target dana darurat di{" "}
                    <Link
                      href="/dashboard/settings"
                      className="font-semibold underline underline-offset-4"
                    >
                      Pengaturan
                    </Link>{" "}
                    terlebih dahulu agar progres ketahanan bisa dihitung.
                  </p>
                </div>
              )}

              {mode === "deposit_emergency" &&
                vault.emergencyFundTarget > 0 &&
                vault.emergencyFundBalance >= vault.emergencyFundTarget && (
                  <div className="space-y-2 rounded-xl border border-success/30 bg-success/10 p-3.5 text-xs">
                    <div className="flex items-start gap-2 text-success">
                      <ShieldCheck className="size-4 shrink-0 mt-0.5 text-success" />
                      <p className="leading-relaxed">
                        Brankas Dana Darurat sudah memenuhi target ideal (
                        {formatRupiah(vault.emergencyFundTarget)}).
                      </p>
                    </div>
                    <label className="flex items-center gap-2 pt-1 cursor-pointer select-none font-semibold text-foreground">
                      <input
                        type="checkbox"
                        checked={allowOverTarget}
                        onChange={(e) => {
                          setAllowOverTarget(e.target.checked);
                          setErrorMsg(null);
                        }}
                        className="size-4 rounded accent-success"
                      />
                      <span>
                        Saya ingin tetap menambah cadangan ekstra di atas 100%
                      </span>
                    </label>
                  </div>
                )}

              {/* Proteksi Konfirmasi Ganda saat Penarikan Dana Darurat */}
              {mode === "withdraw_emergency" && (
                <div className="space-y-2.5 rounded-xl border border-warning/40 bg-warning/15 p-3.5 text-xs text-foreground">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5 text-warning" />
                    <p className="leading-relaxed">
                      Dana darurat sebaiknya hanya dicairkan untuk kebutuhan
                      mendesak, seperti biaya medis, kehilangan pendapatan, atau
                      perbaikan darurat.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 pt-1 cursor-pointer select-none font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={doubleConfirmed}
                      onChange={(e) => {
                        setDoubleConfirmed(e.target.checked);
                        setErrorMsg(null);
                      }}
                      className="size-4 rounded accent-destructive"
                    />
                    <span>
                      Saya mengonfirmasi penarikan ini untuk kebutuhan darurat
                    </span>
                  </label>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-medium text-destructive">
                  {errorMsg}
                </p>
              )}

              </div>

              <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOpenModal(false)}
                  className="rounded-xl cursor-pointer"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isPending}
                  className="rounded-xl gap-1.5 font-semibold cursor-pointer"
                >
                  {isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : mode === "withdraw_emergency" ? (
                    <ArrowDownLeft className="size-3.5" />
                  ) : mode === "deposit_emergency" ? (
                    <ArrowUpRight className="size-3.5" />
                  ) : (
                    <Plus className="size-3.5" />
                  )}
                  <span>Konfirmasi Mutasi</span>
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Ringkasan Total Simpanan 3 Kantong (selaras dengan WealthHeroCard di Dashboard) */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-muted/35 px-4 py-3">
        <div className="space-y-0.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
            Total Simpanan (3 Kantong)
          </span>
          <span className="text-xs text-muted-foreground">
            Tabungan bebas, dana darurat &amp; dana impian aktif
          </span>
        </div>
        <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground tabular-nums">
          {formatRupiah(vault.totalVaultBalance)}
        </div>
      </div>

      {/* 4 Pilar Angka Brankas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="min-w-0 rounded-xl bg-muted/35 p-4 space-y-1">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
            <Lock className="size-3.5 text-success shrink-0" />
            <span>Saldo Dana Darurat</span>
          </span>
          <div className="text-lg sm:text-xl font-extrabold text-success tabular-nums wrap-break-word">
            {formatRupiah(vault.emergencyFundBalance)}
          </div>
          {vault.emergencyFundTarget > 0 ? (
            <span className="text-[11px] text-muted-foreground tabular-nums block">
              Target Ideal: {formatRupiah(vault.emergencyFundTarget)}
            </span>
          ) : (
            <Link
              href="/dashboard/settings"
              className={cn(
                "relative text-[11px] font-medium text-primary underline underline-offset-4 hover:text-primary/80 inline-block",
                touchHitAreaClassName
              )}
            >
              Atur target di Pengaturan
            </Link>
          )}
        </div>

        <div className="min-w-0 rounded-xl bg-muted/35 p-4 space-y-1">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
            <Wallet className="size-3.5 text-primary shrink-0" />
            <span>Saldo Tabungan Bebas</span>
          </span>
          <div className="text-lg sm:text-xl font-extrabold text-foreground tabular-nums wrap-break-word">
            {formatRupiah(vault.freeSavingsBalance)}
          </div>
          <span className="text-[11px] text-muted-foreground block">
            Siap dialokasikan ke Wishlist
          </span>
        </div>

        <div className="min-w-0 rounded-xl bg-muted/35 p-4 space-y-1">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
            <Target className="size-3.5 text-chart-2 shrink-0" />
            <span>Saldo Dana Impian</span>
          </span>
          <div className="text-lg sm:text-xl font-extrabold text-foreground tabular-nums wrap-break-word">
            {formatRupiah(vault.wishlistSavingsBalance)}
          </div>
          <span className="text-[11px] text-muted-foreground block">
            Tersimpan di Wishlist aktif
          </span>
        </div>

        <div className="min-w-0 rounded-xl bg-success/10 p-4 space-y-1">
          <span className="flex items-center gap-1.5 text-xs text-success font-semibold">
            <ShieldCheck className="size-3.5 shrink-0" />
            <span>Ketahanan Dana Darurat</span>
          </span>
          <div className="text-lg sm:text-xl font-extrabold text-foreground tabular-nums wrap-break-word">
            {`${safetyMonthsLabel} Bulan`}
          </div>
          <span className="text-[11px] text-muted-foreground block">
            Estimasi biaya hidup rutin yang tertutup
          </span>
        </div>
      </div>

      {/* Progress Bar Menuju Target Ideal */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between text-xs tabular-nums">
          <span className="text-muted-foreground font-medium">
            Progres Dana Darurat Ideal:
          </span>
          <span className="font-bold text-foreground">
            {vault.percentageOfTarget}%
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-success transition-[width] duration-200 motion-reduce:transition-none"
            style={{
              width: `${Math.min(100, vault.percentageOfTarget)}%`,
            }}
          />
        </div>
      </div>
    </Card>
  );
}
