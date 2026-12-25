/**
 * ==============================================================================
 * Kenzo Treasury — Centralized Savings Snapshot & Audit Ledger Helper
 * ==============================================================================
 *
 * Mencatat rekaman time-series perubahan saldo tabungan bebas & dana darurat
 * (`savings_snapshots`) secara deterministik di setiap peristiwa mutasi finansial:
 * - Top-up tabungan bebas (`top_up`)
 * - Penutupan buku siklus bulanan (`month_sweep`)
 * - Pembukaan kembali buku siklus (`month_reopen`)
 * - Transfer tabungan bebas ke dana darurat (`emergency_transfer`)
 * - Penarikan dana darurat ke tabungan bebas (`emergency_withdraw`)
 * - Alokasi tabungan bebas ke wishlist sinking fund (`wishlist_allocate`)
 * - Pengembalian dana wishlist ke tabungan bebas (`wishlist_withdraw`)
 */

import { db } from "@/db";
import { savingsSnapshots } from "@/db/schema";
import { getJakartaToday } from "@/lib/month-cycle";

export type SnapshotSourceEvent =
  | "initial"
  | "top_up"
  | "month_sweep"
  | "month_reopen"
  | "emergency_transfer"
  | "emergency_withdraw"
  | "wishlist_allocate"
  | "wishlist_withdraw";

export interface RecordSavingsSnapshotParams {
  /** ID baris dari klien; dipakai top up sebagai kunci idempoten (audit No 27). */
  id?: string;
  userId: string;
  freeSavingsBalance: number;
  emergencyFundBalance: number;
  deltaAmount?: number;
  sourceEvent: SnapshotSourceEvent;
  snapshotDate?: string; // Format YYYY-MM-DD
}

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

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
  const totalBalance = freeSavings + emergencyFund;
  const snapshotDate = params.snapshotDate || getJakartaToday();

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
    })
    .returning();

  return inserted;
}

