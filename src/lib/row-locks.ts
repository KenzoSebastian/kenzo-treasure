/**
 * ==============================================================================
 * Kenzo Treasury — Helper Penguncian Baris untuk Mutasi Uang
 * ==============================================================================
 *
 * Saldo dihitung dengan pola baca → hitung → tulis. Tanpa penguncian, dua permintaan
 * bersamaan membaca saldo yang sama lalu saling menimpa, sehingga uang hilang atau
 * tercipta. Seluruh helper di sini wajib dipanggil di dalam `db.transaction`.
 *
 * Urutan penguncian untuk mencegah deadlock: `months` → `wishlists` → `savings_account`.
 * `savings_account` selalu dikunci paling akhir.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  months,
  savingsAccount,
  type Month,
  type SavingsAccount,
} from "@/db/schema";
import { DEFAULT_EMERGENCY_FUND_TARGET } from "@/lib/financial-calculations";

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Mengunci akun tabungan pengguna (`FOR UPDATE`) dan membuatnya bila belum ada.
 */
export async function lockSavingsAccount(
  tx: DatabaseTransaction,
  userId: string
): Promise<SavingsAccount> {
  const selectLocked = () =>
    tx
      .select()
      .from(savingsAccount)
      .where(eq(savingsAccount.userId, userId))
      .for("update");

  const [existing] = await selectLocked();
  if (existing) return existing;

  await tx
    .insert(savingsAccount)
    .values({
      userId,
      balance: 0,
      emergencyFundTarget: DEFAULT_EMERGENCY_FUND_TARGET,
      emergencyFundBalance: 0,
    })
    .onConflictDoNothing();

  const [created] = await selectLocked();
  return created;
}

/**
 * Memastikan bulan masih terbuka dan tetap terbuka sampai transaksi selesai.
 *
 * Memakai `FOR SHARE`: pencatatan transaksi/pemasukan boleh berjalan berdampingan,
 * tetapi `closeMonth` (`FOR UPDATE`) menunggu semuanya selesai sebelum menghitung sisa kas.
 * Melempar `MONTH_NOT_FOUND` atau `MONTH_CLOSED`.
 */
export async function lockOpenMonth(
  tx: DatabaseTransaction,
  monthId: string,
  userId: string
): Promise<Month> {
  const [month] = await tx
    .select()
    .from(months)
    .where(and(eq(months.id, monthId), eq(months.userId, userId)))
    .for("share");

  if (!month) throw new Error("MONTH_NOT_FOUND");
  if (month.isClosed) throw new Error("MONTH_CLOSED");
  return month;
}
