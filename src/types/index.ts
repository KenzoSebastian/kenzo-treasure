/**
 * ==============================================================================
 * Kenzo Treasury — Shared Global Types & Contracts
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Berkas ini mendefinisikan tipe dan kontrak bersama tingkat aplikasi, khususnya
 * discriminated union `ActionResponse<T>` untuk seluruh Server Actions sesuai
 * panduan `.agents/rules/database-access.md`.
 */

/**
 * Kontrak standar respons Server Actions.
 * Menggunakan discriminated union agar pemanggil (UI / Mutation Hooks)
 * dapat melakukan type-narrowing dengan aman berdasarkan properti `success`.
 */
export type ActionResponse<T = void> =
  | { success: true; data: T; isReplay?: boolean }
  | {
      success: false;
      error: string;
      fieldErrors?: Record<string, string[] | undefined>;
      /** Datanya tidak ditolak; permintaan yang sama boleh dikirim ulang nanti. */
      retryable?: boolean;
    };

export * from "./month";
export * from "./income";
export * from "./liability";
export * from "./category";
export * from "./transaction";
export * from "./wishlist";
export * from "./savings";
export * from "./analytics";
export * from "./ai-review";
export * from "./savings-snapshots";
