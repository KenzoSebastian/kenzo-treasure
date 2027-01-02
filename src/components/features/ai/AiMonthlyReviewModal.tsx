"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — AI Monthly Financial Review Modal (Fase F16, R1, R3)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Menyediakan tombol trigger `[Evaluasi Bulan Ini dengan AI]` dan modal dialog
 * review cerdas di panel siklus/penutupan buku bulanan:
 * - Animasi loading shimmering saat AI sedang menganalisis data (`generateMonthlyReview`).
 * - Kartu evaluasi pos paling hemat vs pos overbudget dengan `AppCategoryIcon`.
 * - Kartu skor disiplin finansial (`0–100` dengan `tabular-nums`).
 * - Rekomendasi taktis penyesuaian alokasi untuk bulan berikutnya.
 * - Terintegrasi dengan aksi `closeMonth` (Automatic Savings Sweep) & `reopenMonth`.
 */

import * as React from "react";
import {
  Sparkles,
  Trophy,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Unlock,
  Loader2,
  ShieldAlert,
  Send,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button, touchHitAreaClassName } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { runWithActionToast } from "@/lib/action-toast";
import { cn } from "@/lib/utils";
import {
  BUDGET_WARNING_PERCENT,
  calculateMonthSweep,
  formatRupiah,
} from "@/lib/financial-calculations";
import { generateMonthlyReview } from "@/actions/ai-review";
import { closeMonth, reopenMonth } from "@/actions/months";
import {
  buildDeterministicMonthlyEvaluation,
  DEFAULT_GEMINI_MODEL,
} from "@/lib/ai/gemini";
import {
  AI_DISCLOSED_DATA_ITEMS,
  AI_NOT_SENT_SUMMARY,
  grantAiReviewConsent,
  hasAiReviewConsent,
  revokeAiReviewConsent,
} from "@/lib/ai/review-consent";
import type { MonthlyAiReview } from "@/types/ai-review";
import type { BudgetCategoryItem } from "@/components/features/categories/BudgetCategoryCard";

export interface AiMonthlyReviewModalProps {
  userId?: string;
  monthId?: string;
  monthName: string;
  isClosed?: boolean;
  sweptAmount?: number;
  totalIncome: number;
  totalSpent: number;
  categories: BudgetCategoryItem[];
  trigger?: React.ReactNode;
}

export function AiMonthlyReviewModal({
  userId,
  monthId,
  monthName,
  isClosed = false,
  sweptAmount = 0,
  totalIncome,
  totalSpent,
  categories,
  trigger,
}: AiMonthlyReviewModalProps) {
  const [open, setOpen] = React.useState(false);
  const [hasConsent, setHasConsent] = React.useState(false);
  const [showDisclosureDetails, setShowDisclosureDetails] =
    React.useState(false);
  const [isLoadingAi, setIsLoadingAi] = React.useState(false);
  const [reviewState, setReviewState] = React.useState<{
    monthId?: string;
    data: MonthlyAiReview | null;
    error: string | null;
  } | null>(null);
  const [isClosing, startCloseTransition] = React.useTransition();
  const [showCloseConfirm, setShowCloseConfirm] = React.useState(false);

  const reviewData =
    reviewState && reviewState.monthId === monthId ? reviewState.data : null;
  const aiError =
    reviewState && reviewState.monthId === monthId ? reviewState.error : null;

  const buildLocalFallback = React.useCallback((): MonthlyAiReview => {
    const fallback = buildDeterministicMonthlyEvaluation({
      id: monthId ?? "preview-month",
      userId: userId ?? "preview-user",
      name: monthName,
      year: new Date().getFullYear(),
      monthIndex: new Date().getMonth() + 1,
      isClosed,
      sweptAmount,
      createdAt: new Date(),
      updatedAt: new Date(),
      incomes: [],
      totalIncome,
      totalBudget: categories.reduce((acc, c) => acc + c.target, 0),
      totalSpent,
      netCashflow: totalIncome - totalSpent,
      categories: categories.map((c, idx) => ({
        id: c.id ?? `cat-${idx}`,
        monthId: monthId ?? "preview-month",
        liabilityId: c.liabilityId ?? null,
        name: c.name,
        icon: c.icon,
        group: c.group ?? "kebutuhan",
        targetBudget: c.target,
        spentAmount: c.spent,
        remainingBudget: c.remaining,
        status:
          c.spent > c.target
            ? "overbudget"
            : c.usagePercent >= BUDGET_WARNING_PERCENT
            ? "warning"
            : "healthy",
        isTemporary: false,
        sortOrder: idx,
      })),
    });

    return {
      ...fallback,
      generatedBy: "deterministic-engine",
      modelUsed: DEFAULT_GEMINI_MODEL,
      generatedAt: new Date().toISOString(),
    };
  }, [monthId, userId, monthName, isClosed, sweptAmount, totalIncome, totalSpent, categories]);

  const runEvaluation = React.useCallback(async () => {
    if (isLoadingAi) return;
    if (userId) {
      grantAiReviewConsent(userId);
    }
    setHasConsent(true);
    setShowDisclosureDetails(false);
    setReviewState((prev) =>
      prev && prev.monthId === monthId
        ? { monthId, data: prev.data, error: null }
        : null
    );
    setIsLoadingAi(true);
    try {
      let nextError: string | null = null;
      if (monthId) {
        const res = await generateMonthlyReview(monthId);
        if (res.success) {
          setReviewState({ monthId, data: res.data, error: null });
          return;
        }
        // Kuota harian habis atau jawaban Gemini tidak valid: tampilkan alasannya secara
        // persisten di dalam modal lalu tetap tampilkan evaluasi lokal.
        nextError = res.error;
        toast.error(res.error);
      }

      setReviewState({
        monthId,
        data: buildLocalFallback(),
        error: nextError,
      });
    } catch {
      const msg = "Gagal menghubungi layanan evaluasi AI.";
      toast.error(msg);
      setReviewState({
        monthId,
        data: buildLocalFallback(),
        error: msg,
      });
    } finally {
      setIsLoadingAi(false);
    }
  }, [isLoadingAi, userId, monthId, buildLocalFallback]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setHasConsent(hasAiReviewConsent(userId));
    }
  };

  const handleRevokeConsent = () => {
    revokeAiReviewConsent(userId);
    setHasConsent(false);
    setShowDisclosureDetails(false);
    setReviewState((prev) =>
      prev && prev.monthId === monthId ? null : prev
    );
    toast.info("Persetujuan kirim ke AI dicabut pada perangkat ini.");
  };

  const handleToggleMonthClose = () => {
    if (!monthId) return;

    startCloseTransition(async () => {
      if (!isClosed) {
        await runWithActionToast({
          loading: "Menutup buku…",
          run: () =>
            closeMonth({
              monthId,
              surplusAction: "sweep_to_savings",
            }),
          success: (data) => ({
            type: "success",
            title: `Tutup Buku "${monthName}" selesai`,
            description: `Sisa ${formatRupiah(
              data.sweptAmount
            )} dipindahkan ke Tabungan Bebas.`,
          }),
          failure: (failed) => ({
            type: "error",
            title: "Tidak bisa menutup buku",
            description: failed.error,
          }),
        });
      } else {
        await runWithActionToast({
          loading: "Membuka kembali siklus…",
          run: () => reopenMonth({ monthId }),
          success: (data) => ({
            type: "success",
            title: `Siklus "${monthName}" dibuka kembali`,
            description:
              data.reversedSweptAmount > 0
                ? `Saldo pindahan sebesar ${formatRupiah(
                    data.reversedSweptAmount
                  )} ditarik kembali dari Tabungan Bebas agar tidak terhitung ganda.`
                : undefined,
          }),
          failure: (failed) => ({
            type: "error",
            title: "Tidak bisa membuka kembali siklus",
            description: failed.error,
          }),
        });
      }
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 px-3 rounded-xl gap-1.5 text-xs font-semibold bg-warning/10 hover:bg-warning/15 text-foreground w-full justify-center"
          >
            <Sparkles className="size-3.5 text-warning shrink-0" />
            <span className="truncate">Evaluasi AI</span>
          </Button>
        )}
      </DialogTrigger>

        <DialogContent className="sm:max-w-xl max-h-[90dvh]">
          <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Sparkles className="size-3.5 text-warning shrink-0" />
                <span>Evaluasi Keuangan AI</span>
              </div>
              {reviewData && (
                <Badge variant="outline" className="text-[10px] rounded-full">
                  {reviewData.generatedBy === "gemini"
                    ? "Analisis Gemini"
                    : "Ringkasan Lokal"}
                </Badge>
              )}
            </div>
            <DialogTitle className="text-lg font-bold text-foreground">
              Evaluasi Finansial Siklus {monthName}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Evaluasi kepatuhan pos anggaran, rasio tabungan, dan saran untuk
              bulan berikutnya.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 min-h-0">
            {aiError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive"
              >
                <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold">Evaluasi Gemini tidak berjalan</p>
                  <p className="leading-relaxed text-destructive/90">{aiError}</p>
                </div>
              </div>
            )}

            {isLoadingAi ? (
              /* Skeleton loading saat AI menganalisis */
              <div className="space-y-4 py-2" aria-live="polite">
                <Skeleton className="h-20 w-full rounded-2xl" />
                <div className="grid grid-cols-2 gap-3">
                  <Skeleton className="h-24 w-full rounded-xl" />
                  <Skeleton className="h-24 w-full rounded-xl" />
                </div>
                <Skeleton className="h-28 w-full rounded-xl" />
                <p className="text-center text-xs text-muted-foreground">
                  Mengirim ringkasan siklus {monthName} ke Google Gemini...
                </p>
              </div>
            ) : !reviewData ? (
              !hasConsent ? (
                /* Layar Persetujuan Eksplisit sebelum data dikirim ke Google Gemini */
                <div className="space-y-4 py-1">
                  <div className="rounded-2xl bg-muted/30 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Info className="size-4 shrink-0 mt-0.5 text-warning" />
                      <div className="space-y-1">
                        <h4 className="text-xs font-bold text-foreground">
                          Persetujuan Pengiriman Ringkasan ke Google Gemini
                        </h4>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Evaluasi AI bersifat opsional dan hanya mengirim data
                          ringkasan siklus{" "}
                          <strong className="text-foreground">{monthName}</strong>{" "}
                          ke layanan eksternal{" "}
                          <strong className="text-foreground">Google Gemini</strong>{" "}
                          setelah Anda menekan tombol{" "}
                          <strong className="text-foreground">Kirim ke AI</strong>.
                        </p>
                      </div>
                    </div>

                    <AiDisclosureBox userId={userId} />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-[11px] text-muted-foreground">
                        Batas pemakaian AI: maksimal 5 kali per hari WIB.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void runEvaluation()}
                        className="rounded-xl gap-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <Send className="size-3.5" />
                        <span>Kirim ke AI</span>
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Sudah pernah setuju di perangkat: tetap tidak mengirim otomatis saat dibuka */
                <div className="space-y-3 py-1">
                  <div className="rounded-2xl bg-muted/30 p-4 space-y-3">
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-foreground">
                        Siap Meminta Evaluasi AI untuk {monthName}
                      </h4>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Ringkasan anggaran baru dikirim ke{" "}
                        <strong className="text-foreground">Google Gemini</strong>{" "}
                        setelah Anda menekan tombol di bawah. Anda tetap bisa
                        menutup atau membuka buku siklus tanpa memanggil AI.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowDisclosureDetails((prev) => !prev)}
                        className={cn(
                          "relative inline-flex items-center min-h-9 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground cursor-pointer",
                          touchHitAreaClassName
                        )}
                      >
                        Data apa yang dikirim?
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void runEvaluation()}
                        className="rounded-xl gap-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <Send className="size-3.5" />
                        <span>Kirim ke AI</span>
                      </Button>
                    </div>
                    {showDisclosureDetails && (
                      <AiDisclosureBox
                        userId={userId}
                        onRevokeConsent={handleRevokeConsent}
                      />
                    )}
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-4 py-1">
              {/* 1. Kartu Skor Disiplin Finansial */}
              <div className="flex items-center justify-between gap-4 rounded-2xl bg-muted/30 p-4">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground block">
                    Skor Disiplin Finansial
                  </span>
                  <p className="text-xs text-foreground/90 leading-relaxed">
                    {reviewData.executiveSummary}
                  </p>
                </div>
                <div className="flex flex-col items-center justify-center size-18 shrink-0 rounded-2xl border border-success/30 bg-success/10 text-success tabular-nums">
                  <span className="text-2xl font-extrabold leading-none">
                    {reviewData.disciplineScore}
                  </span>
                  <span className="text-[10px] font-semibold mt-0.5">/ 100</span>
                </div>
              </div>

              {/* 2. Kartu Evaluasi Pos Paling Hemat vs Pos Lewat Batas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Pos Paling Hemat */}
                <div className="rounded-xl bg-success/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-success">
                    <Trophy className="size-3.5" />
                    <span>Pos Paling Hemat</span>
                  </div>
                  {reviewData.mostFrugalCategory ? (
                    <div className="text-xs space-y-0.5 tabular-nums">
                      <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
                        <AppCategoryIcon
                          iconKey={reviewData.mostFrugalCategory.icon}
                          size="xs"
                          variant="inline"
                        />
                        <span>{reviewData.mostFrugalCategory.name}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Terpakai{" "}
                        {formatRupiah(
                          reviewData.mostFrugalCategory.spentAmount
                        )}{" "}
                        dari{" "}
                        {formatRupiah(
                          reviewData.mostFrugalCategory.targetBudget
                        )}{" "}
                        ({reviewData.mostFrugalCategory.usagePercent}%)
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Belum ada data realisasi pos.
                    </p>
                  )}
                </div>

                {/* Pos Lewat Batas */}
                <div className="rounded-xl border border-warning/40 bg-card p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <AlertTriangle className="size-3.5 text-warning shrink-0" />
                    <span>Pos Lewat Batas</span>
                  </div>
                  {reviewData.mostOverspentCategory ? (
                    <div className="text-xs space-y-0.5 tabular-nums">
                      <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
                        <AppCategoryIcon
                          iconKey={reviewData.mostOverspentCategory.icon}
                          size="xs"
                          variant="inline"
                        />
                        <span>{reviewData.mostOverspentCategory.name}</span>
                      </p>
                      <p className="text-[11px] text-destructive font-medium">
                        Melebihi target sebesar{" "}
                        {formatRupiah(
                          Math.abs(reviewData.mostOverspentCategory.varianceAmount)
                        )}{" "}
                        ({reviewData.mostOverspentCategory.usagePercent}%)
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-success font-medium">
                      Tidak ada pos yang melewati target.
                    </p>
                  )}
                </div>
              </div>

              {/* 3. Saran Bulan Berikutnya */}
              <div className="rounded-xl bg-muted/30 p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Saran Bulan Berikutnya
                </h4>
                <ul className="space-y-2 text-xs text-foreground/90">
                  {reviewData.tacticalRecommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="size-3.5 shrink-0 mt-0.5 text-success" />
                      <span className="leading-relaxed">{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {hasConsent && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowDisclosureDetails((prev) => !prev)}
                    className={cn(
                      "relative inline-flex items-center min-h-9 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground cursor-pointer",
                      touchHitAreaClassName
                    )}
                  >
                    Data apa yang dikirim?
                  </button>
                  {showDisclosureDetails && (
                    <AiDisclosureBox
                      userId={userId}
                      onRevokeConsent={handleRevokeConsent}
                    />
                  )}
                </div>
              )}
            </div>
          )}
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0 mt-auto">
            {monthId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isClosing}
                onClick={() => setShowCloseConfirm(true)}
                className="rounded-xl gap-1.5 text-xs cursor-pointer h-auto min-h-9 py-1.5 whitespace-normal text-left"
              >
                {isClosing ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : isClosed ? (
                  <Unlock className="size-3.5" />
                ) : (
                  <Lock className="size-3.5" />
                )}
                <span>
                  {isClosed
                    ? "Buka Kembali Siklus"
                    : "Tutup Buku & Pindahkan Sisa ke Tabungan"}
                </span>
              </Button>
            )}

            <div className="flex items-center gap-2 self-end sm:self-auto">
              {reviewData && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isLoadingAi}
                  onClick={() => void runEvaluation()}
                  className="rounded-xl text-xs cursor-pointer"
                >
                  Kirim Ulang ke AI
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => setOpen(false)}
                className="rounded-xl text-xs cursor-pointer"
              >
                Selesai
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Dialog Konfirmasi Tutup Buku / Buka Kembali */}
      <Dialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
        <DialogContent className="sm:max-w-md max-h-[90dvh]">
          <DialogHeader className="px-6 pt-5 pb-3.5 border-b border-border/40 shrink-0 text-left pr-14">
            <DialogTitle className="text-base font-bold text-foreground">
              {isClosed
                ? "Konfirmasi Buka Kembali Siklus"
                : "Konfirmasi Tutup Buku & Pindahkan Sisa ke Tabungan"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {isClosed
                ? (sweptAmount ?? 0) > 0
                  ? `Apakah Anda yakin ingin membuka kembali siklus ${monthName}? Saldo yang dipindahkan sebesar ${formatRupiah(
                      sweptAmount ?? 0
                    )} akan ditarik kembali dari Tabungan Bebas agar tidak terhitung ganda saat ditutup ulang.`
                  : `Apakah Anda yakin ingin membuka kembali siklus ${monthName}? Catatan dan alokasi anggaran dapat diedit kembali.`
                : `Apakah Anda yakin ingin menutup buku siklus ${monthName}? Sisa kas bulan ini akan otomatis dipindahkan ke Tabungan Bebas.`}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 min-h-0 text-xs">
            <div className="rounded-xl bg-muted/30 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Siklus Bulan</span>
                <span className="font-bold text-foreground">{monthName}</span>
              </div>
              {/* Angka pindahan dihitung dari props halaman terbaru (diperbarui setelah setiap aksi simpan),
                  bukan dari hasil AI yang ter-cache, dengan rumus yang sama dengan server
                  `closeMonth` (Audit No 18). */}
              {!isClosed && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Sisa Dipindahkan ke Tabungan
                  </span>
                  <span className="font-bold text-success tabular-nums">
                    {formatRupiah(calculateMonthSweep(totalIncome, totalSpent))}
                  </span>
                </div>
              )}
              {isClosed && (sweptAmount ?? 0) > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Saldo Pindahan Ditarik Kembali
                  </span>
                  <span className="font-bold text-foreground tabular-nums">
                    -{formatRupiah(sweptAmount ?? 0)}
                  </span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {isClosed
                ? "Membuka kembali siklus memungkinkan pencatatan transaksi susulan pada bulan ini."
                : "Setelah ditutup, pos anggaran bulan ini terkunci dari transaksi baru hingga dibuka kembali."}
            </p>
          </div>

          <DialogFooter className="w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCloseConfirm(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isClosing}
              onClick={() => {
                setShowCloseConfirm(false);
                handleToggleMonthClose();
              }}
              className={cn(
                "rounded-xl gap-1.5 font-semibold cursor-pointer",
                isClosed
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-success hover:bg-success/90 text-success-foreground"
              )}
            >
              {isClosing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : isClosed ? (
                <Unlock className="size-3.5" />
              ) : (
                <Lock className="size-3.5" />
              )}
              <span>{isClosed ? "Buka Kembali" : "Tutup Buku Sekarang"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
    );
  }

function AiDisclosureBox({
  userId,
  onRevokeConsent,
}: {
  userId?: string;
  onRevokeConsent?: () => void;
}) {
  return (
    <div className="rounded-xl bg-background/80 p-3 space-y-2 text-xs">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Data yang dikirim ke Google Gemini:
      </p>
      <ul className="space-y-1.5 text-foreground/90">
        {AI_DISCLOSED_DATA_ITEMS.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <CheckCircle2 className="size-3.5 shrink-0 mt-0.5 text-success" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        {AI_NOT_SENT_SUMMARY}
      </p>
      {userId && onRevokeConsent && (
        <button
          type="button"
          onClick={onRevokeConsent}
          className={cn(
            "relative inline-flex items-center min-h-9 text-[11px] font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground cursor-pointer",
            touchHitAreaClassName
          )}
        >
          Ingatkan saya lagi sebelum mengirim
        </button>
      )}
    </div>
  );
}
