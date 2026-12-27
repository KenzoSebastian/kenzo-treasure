/**
 * ==============================================================================
 * Kenzo Treasury — Toast Status Aksi (PLANTOASTLOADING)
 * ==============================================================================
 *
 * Satu pintu untuk semua aksi simpan/hapus/bayar: toast "Menyimpan…" langsung muncul,
 * lalu toast yang SAMA berubah jadi berhasil atau gagal.
 *
 * Kenapa tidak memanggil `toast.loading` langsung (sonner 2.0.8):
 * - Toast loading tidak hilang sendiri, tidak punya tombol tutup, dan tidak bisa digeser.
 *   Satu jalur yang lupa menyelesaikannya membuat spinner menempel sampai halaman dimuat ulang.
 * - Update dengan ID yang sama mewarisi isi lama, termasuk durasi `Infinity`, sehingga toast
 *   sukses pun tidak pernah hilang bila isinya tidak ditulis ulang secara eksplisit.
 *
 * Setelah aksi sukses, JANGAN panggil `router.refresh()`. Aksi memanggil
 * `revalidateDashboardRoutes()`, dan Next mengirim data halaman terbaru di respons yang sama,
 * termasuk bila pengguna pindah halaman saat menunggu. Refresh tambahan hanya menyusun
 * halaman dan membaca database dua kali. Penjaganya: `action-feedback-guard.test.ts`.
 */

import type { MouseEvent, ReactNode } from "react";
import { toast } from "sonner";
import type { ActionResponse } from "@/types";

export interface ToastAction {
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}

export interface ToastContent {
  type: "success" | "info" | "warning" | "error" | "message";
  title: string;
  description?: string;
  /** Milidetik. Tanpa nilai ini, durasi bawaan `<Toaster>` yang dipakai. */
  duration?: number;
  action?: ToastAction;
  icon?: ReactNode;
  /**
   * Toast ini menawarkan Batal/Undo. Hanya satu yang aktif: hasil baru menutup tawaran
   * lama, supaya pengguna tidak salah membatalkan transaksi sebelumnya. Tombolnya hanya
   * jalan sekali, dan toast-nya tetap terbuka untuk menampilkan status pembatalan.
   */
  isUndo?: boolean;
}

export interface ActionToast {
  loading: (title: string, description?: string) => void;
  settle: (content: ToastContent) => void;
  dismiss: () => void;
}

export type ActionFailure = Extract<ActionResponse<unknown>, { success: false }>;

const CONNECTION_LOST_TOAST: ToastContent = {
  type: "error",
  title: "Koneksi terputus",
  description:
    "Muat ulang untuk mengecek apakah datanya sudah masuk sebelum mencoba lagi.",
  duration: 10_000,
  action: { label: "Muat ulang", onClick: () => window.location.reload() },
};

const CONNECTION_LOST_RETRY_TOAST: ToastContent = {
  type: "error",
  title: "Koneksi terputus",
  description: "Periksa internet, lalu coba lagi.",
};

const REPLAY_ALREADY_RECORDED_TOAST: ToastContent = {
  type: "info",
  title: "Sudah tercatat sebelumnya",
  description:
    "Kiriman sebelumnya ternyata sudah masuk, jadi tidak dicatat dua kali.",
};

/** Pesan yang sama untuk ditampilkan di dalam form (di luar toast). */
export const CONNECTION_LOST_ERROR = `${CONNECTION_LOST_TOAST.title}. ${CONNECTION_LOST_TOAST.description}`;
export const CONNECTION_LOST_RETRY_ERROR = `${CONNECTION_LOST_RETRY_TOAST.title}. ${CONNECTION_LOST_RETRY_TOAST.description}`;

let toastCounter = 0;
let activeUndoToastId: string | null = null;

/**
 * Pegangan untuk satu toast. ID-nya unik per aksi, jadi dua aksi yang berjalan bersamaan
 * (dua drawer, atau simpan sambil hapus) tidak saling menimpa hasilnya.
 *
 * Pegangan yang sama boleh dipakai lagi untuk langkah lanjutan di toast itu, misalnya
 * "Pengeluaran tersimpan" → Batal → "Membatalkan…" → "Pengeluaran dibatalkan".
 */
export function createActionToast(): ActionToast {
  const id = `action-${++toastCounter}`;
  const releaseUndo = () => {
    if (activeUndoToastId === id) activeUndoToastId = null;
  };

  return {
    loading(title, description) {
      releaseUndo();
      toast.loading(title, {
        id,
        description,
        action: undefined,
        icon: undefined,
        // Durasi hasil nanti berbeda dari `Infinity`, sehingga sonner memulai hitungan dari nol.
        duration: Infinity,
      });
    },
    settle({ type, title, description, duration, action, icon, isUndo }) {
      let guardedAction = action;
      if (isUndo) {
        if (activeUndoToastId && activeUndoToastId !== id) {
          toast.dismiss(activeUndoToastId);
        }
        activeUndoToastId = id;
        guardedAction = action && {
          ...action,
          onClick: (event) => {
            // Tahan sonner agar tidak menutup toast yang dipakai untuk status pembatalan.
            event.preventDefault();
            // Tombol lama masih bisa ditekan selama toast-nya memudar, dan ketukan ganda bisa
            // tiba sebelum tombolnya hilang. `loading()` langsung melepas tawaran ini.
            if (activeUndoToastId === id) action.onClick(event);
          },
        };
      } else {
        releaseUndo();
      }
      // Semua field ditulis walau kosong, agar isi toast loading tidak terbawa.
      toast[type](title, { id, description, duration, action: guardedAction, icon });
    },
    dismiss() {
      releaseUndo();
      toast.dismiss(id);
    },
  };
}

export interface RunWithActionToastOptions<T> {
  /** Lanjutkan toast yang sudah ada (misal tombol Batal). Tanpa nilai ini, dibuat toast baru. */
  toast?: ActionToast;
  /** `null` bila hasilnya sudah pasti seketika (misal perangkat jelas offline). */
  loading: string | null;
  loadingDescription?: string;
  run: () => Promise<ActionResponse<T>>;
  success: (data: T, actionToast: ActionToast) => ToastContent;
  /**
   * - Teks: judul singkat, untuk form yang sudah menampilkan rinciannya di bawah kolom.
   * - Fungsi: isi toast lengkap, atau `null` untuk menutup toast tanpa pesan karena layar
   *   sudah menampilkan langkah berikutnya (misal dialog konfirmasi).
   */
  failure: string | ((failure: ActionFailure) => ToastContent | null);
  /**
   * Mengulang aksi ini aman (login, logout, ekspor), jadi saat koneksi putus pengguna cukup
   * diminta mencoba lagi. Onboarding dan daftar sengaja tidak termasuk: bila yang pertama
   * sudah tersimpan, isian baru pada pengulangan tidak dipakai.
   */
  isSafeToRetry?: boolean;
}

/**
 * Menjalankan satu Server Action dengan toast loading → berhasil/gagal.
 *
 * Tidak pernah melempar error. Bila jawaban server tidak pernah tiba, hasilnya
 * `success: false` berisi `CONNECTION_LOST_ERROR`: server bisa saja sudah menyimpan
 * datanya, jadi pengguna diminta mengecek dulu, bukan langsung mengulang. Aksi yang aman
 * diulang memakai `isSafeToRetry`.
 */
export async function runWithActionToast<T>({
  toast: actionToast = createActionToast(),
  loading,
  loadingDescription,
  run,
  success,
  failure,
  isSafeToRetry = false,
}: RunWithActionToastOptions<T>): Promise<ActionResponse<T>> {
  if (loading) actionToast.loading(loading, loadingDescription);

  let response: ActionResponse<T>;
  try {
    response = await run();
  } catch (err) {
    console.error("Jawaban server tidak diterima:", err);
    actionToast.settle(isSafeToRetry ? CONNECTION_LOST_RETRY_TOAST : CONNECTION_LOST_TOAST);
    return {
      success: false,
      error: isSafeToRetry ? CONNECTION_LOST_RETRY_ERROR : CONNECTION_LOST_ERROR,
    };
  }

  let content: ToastContent | null = null;
  try {
    if (response.success) {
      content = response.isReplay
        ? REPLAY_ALREADY_RECORDED_TOAST
        : success(response.data, actionToast);
    } else if (typeof failure === "string") {
      content = { type: "error", title: failure };
    } else {
      content = failure(response);
    }
  } catch (err) {
    // Hasil aksinya sudah pasti; hanya pesannya yang gagal disusun. Jangan tahan spinner.
    console.error("Gagal menyusun pesan toast:", err);
  }

  if (content) actionToast.settle(content);
  else actionToast.dismiss();
  return response;
}
