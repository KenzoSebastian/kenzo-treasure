"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Network Status & Offline Sync Banner (Fase F18 + R1)
 * ==============================================================================
 *
 * Menampilkan banner konektivitas real-time di bagian atas aplikasi:
 * - Membedakan transaksi yang baru tersimpan di perangkat dari yang sudah terkirim.
 * - Menampilkan transaksi yang ditolak server agar tidak hilang diam-diam; pengguna
 *   dapat mengirim ulang atau menghapusnya setelah konfirmasi.
 */

import * as React from "react";
import { AlertCircle, CloudUpload, RefreshCw, WifiOff } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { formatRupiah } from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";

export interface NetworkStatusBannerProps {
  userId?: string;
}

export function NetworkStatusBanner({ userId }: NetworkStatusBannerProps) {
  const {
    isOnline,
    isSyncing,
    pendingCount,
    pendingCancelCount,
    failedItems,
    retryAll,
    discardFailed,
  } = useOfflineSync(userId);

  const failedCount = failedItems.length;
  if (
    isOnline &&
    !isSyncing &&
    pendingCount + pendingCancelCount + failedCount === 0
  ) {
    return null;
  }

  const hasFailed = isOnline && !isSyncing && failedCount > 0;
  const canRetry = isOnline && !isSyncing;

  const pendingParts: string[] = [];
  if (pendingCount > 0) {
    pendingParts.push(
      isOnline
        ? `${pendingCount} transaksi tersimpan di perangkat, belum terkirim`
        : `${pendingCount} transaksi tersimpan di perangkat`
    );
  }
  if (pendingCancelCount > 0) {
    pendingParts.push(`${pendingCancelCount} pembatalan menunggu server`);
  }

  let Icon = CloudUpload;
  let message = pendingParts.join(", ");
  if (!isOnline) {
    Icon = WifiOff;
    message =
      pendingParts.length > 0
        ? `Sedang offline: ${pendingParts.join(", ")}`
        : "Sedang offline: pengeluaran baru disimpan di perangkat";
  } else if (isSyncing) {
    Icon = RefreshCw;
    message = "Menyinkronkan data ke server...";
  } else if (hasFailed) {
    Icon = AlertCircle;
    const cancelSuffix =
      pendingCancelCount > 0
        ? ` (${pendingCancelCount} pembatalan menunggu server)`
        : "";
    message = `${failedCount} transaksi offline ditolak server: ${failedItems[0].error ?? "penyebab tidak diketahui"}${cancelSuffix}`;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "w-full border-b px-4 py-2 text-xs font-semibold text-foreground",
        hasFailed
          ? "border-destructive/30 bg-destructive/10"
          : "border-warning/30 bg-warning/15"
      )}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2">
        <Icon
          className={cn(
            "size-3.5 shrink-0",
            hasFailed ? "text-destructive" : "text-foreground",
            isSyncing && isOnline && "animate-spin"
          )}
          aria-hidden="true"
        />
        <span className="tabular-nums">{message}</span>

        {canRetry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void retryAll()}
            className="min-h-9 rounded-lg px-3 text-xs cursor-pointer"
          >
            Kirim ulang
          </Button>
        )}

        {hasFailed && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 rounded-lg px-3 text-xs text-destructive hover:text-destructive cursor-pointer"
              >
                Hapus
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Hapus {failedCount} transaksi yang ditolak?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Transaksi ini belum tercatat di server dan tidak bisa
                  dikembalikan setelah dihapus.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <ul className="max-h-48 space-y-2 overflow-y-auto text-xs">
                {failedItems.map((item) => (
                  <li key={item.payload.clientId} className="space-y-0.5">
                    <p className="font-medium text-foreground tabular-nums wrap-anywhere">
                      {item.payload.description} ({formatRupiah(item.payload.amount)})
                    </p>
                    <p className="text-muted-foreground tabular-nums wrap-anywhere">
                      {item.payload.date} - {item.error ?? "penyebab tidak diketahui"}
                    </p>
                  </li>
                ))}
              </ul>
              <AlertDialogFooter>
                <AlertDialogCancel>Batal</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={discardFailed}
                >
                  Hapus
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </div>
  );
}
