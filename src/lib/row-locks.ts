/**
 * ==============================================================================
 * Kenzo Treasury — Helper Penguncian Baris untuk Mutasi Uang
 * ==============================================================================
 *
 * Saldo dihitung dengan pola baca → hitung → tulis. Tanpa penguncian, dua permintaan
 * bersamaan membaca saldo yang sama lalu saling menimpa, sehingga uang hilang atau
 * tercipta. Seluruh helper di sini wajib dipanggil di dalam `db.transaction`.
 *
 * Urutan penguncian untuk mencegah deadlock:
 * - Alur tabungan/wishlist: `users` (`lockUserBudget` / onboarding) → `months` → `wishlists` → `savings_account`.
 *   `savings_account` selalu dikunci paling akhir.
 * - Jalur pos & cicilan (audit No 23): `users` → `months` → `budget_categories` → `liabilities`.
 *   - Bulan selalu dikunci pertama (sesudah `users` bila mengunci pengguna). Aksi yang menyentuh
 *     beberapa bulan mengunci bulan-bulan itu urut ID (`lockOpenMonthsForUpdate`), sehingga dua aksi
 *     multi-bulan tidak saling silang.
 *   - Pos dikunci sebelum utang. `createTransaction` ke pos cicilan mengunci pos lalu utang;
 *     bila Bayar Cicilan mengunci utang lebih dulu, keduanya saling menunggu (deadlock 40P01).
 *   - Beberapa pos dalam satu langkah dikunci urut ID.
 */

import { and, asc, eq, inArray, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  budgetCategories,
  months,
  savingsAccount,
  users,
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

/**
 * Mengunci SEMUA bulan terbuka milik pengguna secara eksklusif (`FOR UPDATE`), urut ID.
 *
 * Dipakai aksi utang (`updateLiability`, `deleteLiability`) yang bisa mengubah pos cicilan dan
 * pos Uang Bebas di lebih dari satu bulan. Kenapa semua bulan terbuka, bukan hanya bulan yang
 * punya pos utang itu: daftar pos tertaut baru bisa dibaca dengan benar setelah bulan dikunci
 * (Bayar Cicilan bisa membuat pos baru di bulan lain tepat sebelumnya). Mengunci bulan tambahan
 * setelah kunci pertama didapat akan melanggar urutan ID dan membuka peluang deadlock. Pengguna
 * biasanya hanya punya 1–2 bulan terbuka, jadi biayanya kecil.
 *
 * Kunci `FOR UPDATE` menahan `createTransaction`, Bayar Cicilan, Undo/Hapus transaksi
 * (`FOR SHARE`), `deleteCategory`, dan `closeMonth` di bulan-bulan itu, sehingga pos dan utang
 * yang dikunci sesudahnya tidak bisa direbut dengan urutan berbeda. PostgreSQL mengunci baris
 * setelah `ORDER BY`, jadi urutan kuncinya mengikuti ID. Bulan yang ditutup sebelum kunci
 * didapat tidak ikut dikembalikan (kondisi `is_closed` dicek ulang pada versi baris terbaru).
 */
export async function lockOpenMonthsForUpdate(
  tx: DatabaseTransaction,
  userId: string
): Promise<Month[]> {
  return tx
    .select()
    .from(months)
    .where(and(eq(months.userId, userId), eq(months.isClosed, false)))
    .orderBy(asc(months.id))
    .for("update");
}

/**
 * Mengunci pos `categoryIds` beserta SEMUA pos milik pengguna yang tertaut ke `liabilityId`
 * (lintas bulan, termasuk arsip), urut ID, dengan `FOR UPDATE`. Panggil sesudah kunci bulan dan
 * SEBELUM mengunci baris `liabilities`.
 *
 * Kenapa semua pos utang itu, bukan hanya pos yang dicatat: saat pembayaran melunasi utang,
 * `isTemporary` seluruh pos utang itu ikut diubah. Tanpa kunci di depan, pembayaran di bulan A
 * memegang utang lalu menunggu pos bulan B, sementara pencatatan di bulan B memegang pos B lalu
 * menunggu utang (deadlock). Dengan semua pos dikunci urut ID sebelum utang, aksi-aksi itu antre
 * di pos dengan urutan yang sama.
 *
 * Hanya pos di bulan milik `userId` yang dikunci, supaya `liabilityId` kiriman klien tidak bisa
 * dipakai menahan baris akun lain. Mengembalikan `[]` bila tidak ada yang perlu dikunci.
 */
export async function lockCategoriesWithLiability(
  tx: Pick<DatabaseTransaction, "select">,
  userId: string,
  categoryIds: string[],
  liabilityId: string | null
): Promise<{ id: string; liabilityId: string | null }[]> {
  const targets: SQL[] = [];
  if (categoryIds.length > 0) targets.push(inArray(budgetCategories.id, categoryIds));
  if (liabilityId) targets.push(eq(budgetCategories.liabilityId, liabilityId));
  if (targets.length === 0) return [];

  return tx
    .select({ id: budgetCategories.id, liabilityId: budgetCategories.liabilityId })
    .from(budgetCategories)
    .innerJoin(months, eq(budgetCategories.monthId, months.id))
    .where(and(eq(months.userId, userId), or(...targets)))
    .orderBy(asc(budgetCategories.id))
    .for("update", { of: budgetCategories });
}


/** Menyelaraskan pembuatan siklus dan perubahan anggaran cicilan sebelum daftar bulan dibaca. */
export async function lockUserBudget(tx: DatabaseTransaction, userId: string) {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
}
