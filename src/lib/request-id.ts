/**
 * ==============================================================================
 * Kenzo Treasury — Pengelola ID Pengiriman Anti-Dobel (PLANINTEGRITASUANG)
 * ==============================================================================
 *
 * Menjaga agar satu isian form yang dikirim ulang setelah koneksi terputus selalu
 * membawa ID yang sama, sehingga server dapat mengenali kiriman ulang dan tidak
 * mencatat atau memindahkan uang dua kali.
 *
 * Memakai ulang `createClientTransactionId` karena `crypto.randomUUID` tidak
 * tersedia saat aplikasi dibuka lewat alamat IP LAN di perangkat mobile.
 */

import { createClientTransactionId } from "@/lib/offline-transaction-queue";

export interface RequestIdKeeper {
  /** Isian sama → ID sama; isian berubah → ID baru. */
  idFor(signature: string): string;
  /** Dipanggil setelah jawaban sukses diterima; isian berikutnya selalu memakai ID baru. */
  confirm(): void;
}

/**
 * Menyimpan satu ID selama isian yang sama belum mendapat jawaban pasti.
 */
export function createRequestIdKeeper(
  generateId: () => string = createClientTransactionId
): RequestIdKeeper {
  let currentSignature: string | null = null;
  let currentId: string | null = null;

  return {
    idFor(signature: string): string {
      if (currentId !== null && currentSignature === signature) {
        return currentId;
      }
      currentSignature = signature;
      currentId = generateId();
      return currentId;
    },
    confirm(): void {
      currentSignature = null;
      currentId = null;
    },
  };
}
