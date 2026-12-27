"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelClientTransaction, createTransaction } from "@/actions/transactions";
import {
  OFFLINE_QUEUE_EVENT,
  OFFLINE_TOAST_ID,
  describeRelocatedTransactions,
  flushQueue,
  readQueue,
  removeQueuedTransactions,
  type QueuedTransaction,
} from "@/lib/offline-transaction-queue";

/** Jeda kirim ulang otomatis; nilai terakhir dipakai terus selama antrean belum kosong. */
const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 60_000];

/** Field opsional ditulis eksplisit karena Sonner mewarisi isi lama pada ID yang sama. */
const OFFLINE_TOAST = {
  id: OFFLINE_TOAST_ID,
  description: undefined,
  action: undefined,
  icon: undefined,
};

export interface OfflineSyncState {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: Date | null;
  pendingCount: number;
  pendingCancelCount: number;
  failedItems: QueuedTransaction[];
  /** Mengirim ulang seluruh antrean, termasuk yang pernah ditolak server. */
  retryAll: () => Promise<void>;
  discardFailed: () => void;
}

/**
 * Hook pemantau status jaringan dan antrean transaksi offline (Fase F18):
 * - Mendeteksi perubahan `window.ononline` & `window.onoffline`.
 * - Mendaftarkan Service Worker `/sw.js` untuk kapabilitas PWA.
 * - Mengirim antrean `offline-transaction-queue` saat halaman dibuka dan begitu koneksi
 *   pulih, mencobanya lagi secara berkala bila server belum siap, lalu me-refresh data Server Components (`router.refresh()`).
 */
export function useOfflineSync(userId?: string): OfflineSyncState {
  const router = useRouter();
  const [isOnline, setIsOnline] = React.useState<boolean>(true);
  const [isSyncing, setIsSyncing] = React.useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date | null>(null);
  const [queue, setQueue] = React.useState<QueuedTransaction[]>([]);
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const isFlushingRef = React.useRef(false);
  const pendingCount = queue.filter((item) => item.status === "pending").length;
  const pendingCancelCount = queue.filter(
    (item) => item.status === "cancelled"
  ).length;

  const flush = React.useCallback(
    async (includeFailed = false) => {
      if (!userId || isFlushingRef.current) return null;
      isFlushingRef.current = true;
      try {
        const failedBefore = new Set(
          readQueue(userId)
            .filter((item) => item.status === "failed")
            .map((item) => item.payload.clientId)
        );
        const result = await flushQueue(
          userId,
          // Audit No 45: sertakan pemilik antrean. Bila sesi browser sudah berganti akun di
          // tab lain, server membalas `retryable`, sehingga transaksi akun lama tetap menunggu
          // akunnya login lagi, bukan ditandai ditolak. Identitas tetap diambil dari sesi.
          (payload) => createTransaction(payload, userId),
          {
            includeFailed,
            cancel: (payload) => cancelClientTransaction(payload, userId),
          }
        );
        const relocationNote = describeRelocatedTransactions(
          result.relocatedMonths
        );
        if (result.failed > 0) {
          const sentInfo = result.sent > 0 ? `, ${result.sent} terkirim` : "";
          // Sebut alasan penolakan (audit No 25), misalnya tanggal di luar siklus yang masih
          // terbuka. Rincian per transaksi tetap ada di daftar banner offline.
          const failedNow = readQueue(userId).filter(
            (item) => item.status === "failed" && item.error
          );
          // Utamakan penolakan dari pengiriman ini, bukan sisa penolakan lama di antrean.
          const reason = (
            failedNow.find((item) => !failedBefore.has(item.payload.clientId)) ??
            failedNow[0]
          )?.error;
          toast.error(
            `${result.failed} transaksi offline ditolak server${sentInfo}`,
            {
              ...OFFLINE_TOAST,
              description:
                [reason, relocationNote].filter(Boolean).join(" ") || undefined,
            }
          );
        } else if (result.sent > 0) {
          // Audit U4: sebut bulan tujuan bila server memindahkan transaksi ke siklus lain.
          toast.success(`${result.sent} transaksi offline berhasil dikirim`, {
            ...OFFLINE_TOAST,
            description: relocationNote,
          });
        }
        if (result.cancelFailed > 0) {
          toast.error(
            result.cancelFailed === 1
              ? "Pembatalan pengeluaran ditolak server"
              : `${result.cancelFailed} pembatalan pengeluaran ditolak server`,
            {
              description: result.cancelFailureReasons[0] || undefined,
            }
          );
        } else if (
          result.cancelled > 0 &&
          result.sent === 0 &&
          result.failed === 0
        ) {
          toast.info(
            result.cancelled === 1
              ? "1 pembatalan pengeluaran selesai diproses"
              : `${result.cancelled} pembatalan pengeluaran selesai diproses`,
            OFFLINE_TOAST
          );
        }
        if (result.sent > 0) router.refresh();
        else if (result.cancelled > 0) router.refresh();
        return result;
      } finally {
        isFlushingRef.current = false;
      }
    },
    [router, userId]
  );

  React.useEffect(() => {
    if (!userId) return;
    const syncQueueState = () => setQueue(readQueue(userId));
    syncQueueState();
    window.addEventListener(OFFLINE_QUEUE_EVENT, syncQueueState);
    window.addEventListener("storage", syncQueueState);
    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, syncQueueState);
      window.removeEventListener("storage", syncQueueState);
    };
  }, [userId]);

  React.useEffect(() => {
    setIsOnline(navigator.onLine);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Abaikan jika SW gagal diregistrasi pada lingkungan dev tertentu
      });
    }

    if (navigator.onLine) void flush();

    const handleOffline = () => {
      setIsOnline(false);
      setRetryAttempt(0);
    };

    const handleOnline = async () => {
      setIsOnline(true);
      setIsSyncing(true);
      try {
        const result = await flush();
        // Server belum siap: refresh sekarang justru membaca sesi kosong dan
        // mengalihkan pengguna ke halaman login.
        if (result?.interrupted) return;
        router.refresh();
        setLastSyncedAt(new Date());
        // `null` berarti pengiriman lain masih berjalan dan akan memberi kabar sendiri.
        if (
          result &&
          result.sent + result.failed + result.cancelled + result.cancelFailed === 0
        ) {
          toast.success("Koneksi pulih — Data diperbarui", OFFLINE_TOAST);
        }
      } finally {
        setIsSyncing(false);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [flush, router]);

  React.useEffect(() => {
    if (!isOnline || pendingCount + pendingCancelCount === 0) return;
    const delay =
      RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
    const timer = setTimeout(async () => {
      const result = await flush();
      setRetryAttempt((attempt) =>
        result && !result.interrupted ? 0 : attempt + 1
      );
    }, delay);
    return () => clearTimeout(timer);
  }, [flush, isOnline, pendingCancelCount, pendingCount, retryAttempt]);

  const retryAll = React.useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await flush(true);
      if (result?.interrupted) {
        toast.error(
          "Server belum terjangkau. Antrean tetap tersimpan di perangkat.",
          OFFLINE_TOAST
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [flush]);

  const failedItems = React.useMemo(
    () => queue.filter((item) => item.status === "failed"),
    [queue]
  );

  const discardFailed = React.useCallback(() => {
    if (!userId) return;
    removeQueuedTransactions(
      userId,
      failedItems.map((item) => item.payload.clientId)
    );
  }, [failedItems, userId]);

  return {
    isOnline,
    isSyncing,
    lastSyncedAt,
    pendingCount,
    pendingCancelCount,
    failedItems,
    retryAll,
    discardFailed,
  };
}
