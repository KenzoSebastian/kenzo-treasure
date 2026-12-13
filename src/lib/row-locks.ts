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
  return lockMonthIfOpen(tx, monthId, userId, "share");
}

/**
 * Sama seperti `lockOpenMonth`, tetapi mengunci baris bulan secara eksklusif (`FOR UPDATE`).
 *
 * Kapan memakai yang mana:
 * - `lockOpenMonth` (`FOR SHARE`): mutasi yang boleh berjalan berdampingan dengan mutasi
 *   sejenis di bulan yang sama dan cukup dijaga dari tutup buku, misalnya mencatat belanja
 *   atau Bayar Ekstra. Kuncinya tidak saling menahan.
 * - `lockOpenMonthForUpdate` (`FOR UPDATE`): pola "cek lalu tulis" yang tidak boleh
 *   dijalankan dua permintaan sekaligus, misalnya cek "sudah ada gaji pokok", cek defisit saat
 *   pemasukan dihapus, atau perubahan struktur/kuota pos anggaran. Kunci ini menahan semua
 *   pemegang `lockOpenMonth`, `closeMonth`, dan pemegang `lockOpenMonthForUpdate` lain, sehingga
 *   aksi-aksi itu antre di level bulan dan tidak pernah saling mengunci di level pos.
 *
 * Tetap mengikuti urutan `months` → `wishlists` → `savings_account`: panggil sebelum mengunci
 * baris lain. Melempar `MONTH_NOT_FOUND` atau `MONTH_CLOSED`.
 */
export async function lockOpenMonthForUpdate(
  tx: DatabaseTransaction,
  monthId: string,
  userId: string
): Promise<Month> {
  return lockMonthIfOpen(tx, monthId, userId, "update");
}

async function lockMonthIfOpen(
  tx: DatabaseTransaction,
  monthId: string,
  userId: string,
  strength: "share" | "update"
): Promise<Month> {
  const [month] = await tx
    .select()
    .from(months)
    .where(and(eq(months.id, monthId), eq(months.userId, userId)))
    .for(strength);

  if (!month) throw new Error("MONTH_NOT_FOUND");
  if (month.isClosed) throw new Error("MONTH_CLOSED");
  return month;
}
