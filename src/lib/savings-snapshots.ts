/**
 * ==============================================================================
 * Kenzo Treasury — Centralized Savings Snapshot & Audit Ledger Helper
 * ==============================================================================
 *
 * Mencatat rekaman time-series perubahan saldo simpanan 3 kantong
 * (`Tabungan Bebas + Dana Darurat + Dana Wishlist Aktif`) di tabel `savings_snapshots`:
 * - Top-up tabungan bebas (`top_up`)
 * - Penutupan buku siklus bulanan (`month_sweep`)
 * - Pembukaan kembali buku siklus (`month_reopen`)
 * - Transfer tabungan bebas ke dana darurat (`emergency_transfer`, delta = 0)
 * - Penarikan dana darurat ke tabungan bebas (`emergency_withdraw`, delta = 0)
 * - Alokasi tabungan bebas ke wishlist sinking fund (`wishlist_allocate`, delta = 0)
 * - Pengembalian dana wishlist ke tabungan bebas (`wishlist_withdraw`, delta = 0)
 * - Realisasi pembelian barang impian (`wishlist_purchased`, delta = -savedAmount)
 *
 * Tanpa kolom baru di `savings_snapshots`: `totalBalance` menyimpan jumlah 3 kantong
 * (`freeSavingsBalance + emergencyFundBalance + wishlistSavingsBalance`), sehingga
 * porsi dana impian di titik historis dapat diturunkan deterministik sebagai
 * `Math.max(0, totalBalance - freeSavingsBalance - emergencyFundBalance)`.
 */

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { savingsSnapshots, wishlists } from "@/db/schema";
import { getJakartaToday } from "@/lib/month-cycle";

export type SnapshotSourceEvent =
  | "initial"
  | "top_up"
  | "month_sweep"
  | "month_reopen"
  | "emergency_transfer"
  | "emergency_withdraw"
  | "wishlist_allocate"
  | "wishlist_withdraw"
  | "wishlist_purchased";

export interface RecordSavingsSnapshotParams {
  /** ID baris dari klien; dipakai top up / transfer / withdraw sebagai kunci idempoten. */
  id?: string;
  userId: string;
  freeSavingsBalance: number;
  emergencyFundBalance: number;
  /**
   * Total saldo wishlist aktif (`is_purchased = false`). Bila tidak diberikan, dihitung
   * otomatis dari tabel `wishlists` di dalam transaksi `txOrDb` yang sama.
   */
  wishlistSavingsBalance?: number;
  deltaAmount?: number;
  sourceEvent: SnapshotSourceEvent;
  snapshotDate?: string; // Format YYYY-MM-DD
}

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Menghitung total dana yang sedang disisihkan di seluruh wishlist aktif (`is_purchased = false`)
 * milik `userId`. Wajib dipanggil di bawah `lockSavingsAccount` saat dipakai untuk menulis snapshot
 * agar konsisten terhadap mutasi wishlist paralel.
 */
export async function getActiveWishlistSavingsSum(
  txOrDb: DatabaseTransaction | typeof db,
  userId: string
): Promise<number> {
  const [row] = await txOrDb
    .select({
      total: sql<string>`coalesce(sum(${wishlists.savedAmount}), 0)`,
    })
    .from(wishlists)
    .where(and(eq(wishlists.userId, userId), eq(wishlists.isPurchased, false)));

  const parsed = Number(row?.total ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
}

/**
 * Mencatat snapshot baru ke tabel `savings_snapshots`.
 * Aman dijalankan di dalam transaksi Drizzle (`tx`) maupun koneksi database umum (`db`).
 */
export async function recordSavingsSnapshot(
  txOrDb: DatabaseTransaction | typeof db,
  params: RecordSavingsSnapshotParams
) {
  const freeSavings = Math.max(0, Math.round(params.freeSavingsBalance));
  const emergencyFund = Math.max(0, Math.round(params.emergencyFundBalance));
  const wishlistSavings =
    params.wishlistSavingsBalance !== undefined
      ? Math.max(0, Math.round(params.wishlistSavingsBalance))
      : await getActiveWishlistSavingsSum(txOrDb, params.userId);
  const totalBalance = freeSavings + emergencyFund + wishlistSavings;
  const snapshotDate = params.snapshotDate || getJakartaToday();

  // Pakai `clock_timestamp()` (bukan `DEFAULT now()`/`transaction_timestamp()`) agar urutan
  // `created_at` selalu mengikuti waktu eksekusi INSERT di bawah `lockSavingsAccount`,
  // bukan waktu `BEGIN` transaksi yang bisa terbalik saat dua mutasi paralel antre kunci.
  const [inserted] = await txOrDb
    .insert(savingsSnapshots)
    .values({
      ...(params.id ? { id: params.id } : {}),
      userId: params.userId,
      snapshotDate,
      freeSavingsBalance: freeSavings,
      emergencyFundBalance: emergencyFund,
      totalBalance,
      deltaAmount: params.deltaAmount ?? 0,
      sourceEvent: params.sourceEvent,
      createdAt: sql`clock_timestamp()`,
    })
    .returning();

  return inserted;
}
