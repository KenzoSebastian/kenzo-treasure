/**
 * Lingkungan bersama integration test PostgreSQL (database khusus uji `kenzo_test`).
 *
 * ── Kenapa berkas ini ada ─────────────────────────────────────────────────────
 * Tiap fase audit menulis integration test di berkasnya sendiri
 * (`src/actions/__tests__/<topik>.integration.test.ts`) agar fase berbeda tidak
 * berebut satu berkas besar. `bun test` menjalankan semua berkas dalam SATU proses
 * dengan registri modul bersama, jadi setup berat (cek database, mock modul, migrasi)
 * hanya boleh berjalan sekali. `setupIntegrationDb()` menyimpan Promise-nya; panggilan
 * berikutnya memakai hasil yang sama. Klien database juga dipakai bersama dan tidak
 * ditutup per berkas, karena klien postgres-js yang sudah `end()` tidak bisa dipakai lagi.
 *
 * ── Batas keamanan (jangan dilonggarkan) ─────────────────────────────────────
 * Setup menghapus skema `public` dan mengganti `auth.uid()`. Bun otomatis memuat
 * `.env.local` yang berisi koneksi DB asli, jadi setup hanya mau berjalan bila URL DAN
 * `current_database()` sama-sama `kenzo_test`, dicek sebelum menulis apa pun. Data asli
 * ada di database `postgres` dan tidak terjangkau dari koneksi ke `kenzo_test`.
 * Perintah tingkat cluster (`CREATE/ALTER/DROP ROLE`, `ALTER SYSTEM`) tetap kena prod,
 * jadi tidak boleh ditambahkan ke sini tanpa izin Ken.
 *
 * ── Identitas sesi ───────────────────────────────────────────────────────────
 * Aksi server membaca pengguna lewat `getCachedUserId()` yang di-mock. Nilai bawaannya
 * `session.userId`. `asUser()` menimpanya untuk satu rantai async saja lewat
 * AsyncLocalStorage, sehingga aksi milik beberapa akun bisa berjalan bersamaan tanpa
 * saling menimpa identitas (mengubah `session.userId` di tengah `Promise.all` tidak aman).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { mock } from "bun:test";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const USER_A = "00000000-0000-4000-8000-00000000000a";
export const USER_B = "00000000-0000-4000-8000-00000000000b";

/** Pengguna sesi untuk aksi yang tidak dibungkus `asUser()`. `null` berarti tanpa sesi. */
export const session: { userId: string | null } = { userId: USER_A };

const scopedUser = new AsyncLocalStorage<string | null>();

export type IntegrationEnv = {
  db: typeof import("@/db").db;
  t: typeof import("@/db/schema");
  orm: typeof import("drizzle-orm");
};

let ready: Promise<IntegrationEnv> | null = null;

/**
 * Menyiapkan database uji sekali per proses. Bila cek keamanan gagal, Promise yang
 * ditolak ikut disimpan sehingga semua berkas berikutnya juga gagal (fail closed).
 */
export function setupIntegrationDb(): Promise<IntegrationEnv> {
  ready ??= prepare();
  return ready;
}

async function prepare(): Promise<IntegrationEnv> {
  if (!TEST_DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL belum diisi.");
  }
  const testUrl = new URL(TEST_DATABASE_URL);
  if (testUrl.pathname !== "/kenzo_test") {
    throw new Error(
      `TEST_DATABASE_URL wajib menunjuk database "kenzo_test", bukan "${testUrl.pathname.slice(1)}".`
    );
  }
  // Harus sebelum `@/db` diimpor: klien dibuat dari DATABASE_URL saat modul dimuat.
  process.env.DATABASE_URL = TEST_DATABASE_URL;

  mock.module("next/cache", () => ({ revalidatePath: () => {} }));
  mock.module("@/lib/queries/auth", () => ({
    getCachedUserId: async () => {
      const scoped = scopedUser.getStore();
      return scoped === undefined ? session.userId : scoped;
    },
  }));

  const orm = await import("drizzle-orm");
  const t = await import("@/db/schema");
  const { db } = await import("@/db");

  const [row] = await db.execute(orm.sql`select current_database() as name`);
  if (row?.name !== "kenzo_test") {
    throw new Error(`Database uji harus "kenzo_test", bukan "${row?.name}".`);
  }
  const [roles] = await db.execute(orm.sql`select to_regrole('anon') is not null
    and to_regrole('authenticated') is not null as ready`);
  if (!roles?.ready) {
    throw new Error("Peran anon dan authenticated harus tersedia sebelum menyiapkan database uji.");
  }

  // Tiruan minimal objek bawaan Supabase yang dirujuk migrasi RLS.
  await db.execute(orm.sql`drop schema if exists public cascade`);
  await db.execute(orm.sql`drop schema if exists drizzle cascade`);
  await db.execute(orm.sql`create schema public`);
  await db.execute(orm.sql`create schema if not exists auth`);
  await db.execute(orm.sql`create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$`);
  await db.execute(orm.sql`grant usage on schema auth to authenticated`);

  // Tiruan hak bawaan Supabase di DB asli (dicek read-only 2026-12-13): objek baru buatan
  // `postgres` di skema `public` otomatis memberi hak penuh ke `anon` dan `authenticated`.
  // Dipasang SEBELUM migrasi agar tabel 0000–0006 mendapat hak itu seperti di DB asli, lalu
  // migrasi 0007 harus mencabutnya. Jangan memberi hak tabel lagi setelah migrasi: itu
  // menutupi pencabutan yang sedang diuji. Pemberian default ini hanya berlaku di database
  // `kenzo_test` (tersimpan per database), bukan perintah tingkat cluster.
  await db.execute(orm.sql`grant usage on schema public to anon, authenticated`);
  await db.execute(orm.sql`alter default privileges for role postgres in schema public grant all on tables to anon, authenticated`);
  await db.execute(orm.sql`alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated`);
  await db.execute(orm.sql`alter default privileges for role postgres in schema public grant all on functions to anon, authenticated`);

  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  await migrate(db, { migrationsFolder: "src/db/migrations" });

  return { db, t, orm };
}

/**
 * Mengosongkan data lalu membuat ulang akun A dan B, masing-masing dengan Uang Bebas
 * Rp 1.000.000. Baris lain (bulan, pos, utang, wishlist, dst.) ikut terhapus lewat
 * cascade dari `users`; transaksi dihapus lebih dulu karena relasinya ke pos tidak cascade.
 */
export async function resetTestUsers(): Promise<void> {
  const { db, t } = await setupIntegrationDb();
  session.userId = USER_A;
  await db.delete(t.transactions);
  await db.delete(t.users);
  await db.insert(t.users).values([
    { id: USER_A, email: "a@test.local" },
    { id: USER_B, email: "b@test.local" },
  ]);
  await db.insert(t.savingsAccount).values([
    { userId: USER_A, balance: 1_000_000, emergencyFundTarget: 9_000_000 },
    { userId: USER_B, balance: 1_000_000 },
  ]);
}

/** Baris rekening tabungan milik `userId`. */
export async function account(userId: string = USER_A) {
  const { db, t, orm } = await setupIntegrationDb();
  return (await db.select().from(t.savingsAccount).where(orm.eq(t.savingsAccount.userId, userId)))[0];
}

/**
 * Bulan "Januari 2026" milik `userId` dengan gaji pokok 1 Januari dan satu pos
 * Uang Bebas / Tabungan bertarget sebesar gaji.
 */
export async function seedMonth(income = 2_000_000, userId: string = USER_A) {
  const { db, t } = await setupIntegrationDb();
  const [month] = await db
    .insert(t.months)
    .values({ userId, name: "Januari 2026", year: 2026, monthIndex: 1 })
    .returning();
  await db.insert(t.incomes).values({
    monthId: month.id,
    userId,
    source: "Gaji Pokok",
    amount: income,
    date: "2026-01-01",
    isBaseSalary: true,
  });
  const [category] = await db
    .insert(t.budgetCategories)
    .values({
      monthId: month.id,
      name: "Uang Bebas / Tabungan",
      group: "uang_bebas_tabungan",
      targetBudget: income,
    })
    .returning();
  return { month, category };
}

/** Input pengeluaran QRIS tanggal 10 Januari 2026 untuk `createTransaction`. */
export const expense = (categoryId: string, amount: number) => ({
  categoryId,
  amount,
  date: "2026-01-10",
  description: "Belanja",
  method: "qris" as const,
});

/**
 * Menjalankan `fn` sebagai pengguna `userId` (atau tanpa sesi bila `null`) hanya untuk
 * rantai async ini. Aman dipakai bersamaan untuk akun berbeda.
 */
export function asUser<T>(userId: string | null, fn: () => Promise<T>): Promise<T> {
  return scopedUser.run(userId, fn);
}

/** Menjalankan `fn` sebagai akun B, untuk test isolasi antar-akun. */
export function asOtherUser<T>(fn: () => Promise<T>): Promise<T> {
  return asUser(USER_B, fn);
}

/**
 * Menjalankan `n` panggilan sekaligus: semuanya dimulai sebelum ada yang ditunggu,
 * sehingga benar-benar berebut baris yang sama. Pool postgres-js bawaan berisi 10
 * koneksi, jadi `n` ≤ 10 benar-benar paralel di database. Error yang dilempar tidak
 * ditelan: test gagal dengan error aslinya.
 */
export function runConcurrently<T>(n: number, fn: (index: number) => Promise<T>): Promise<T[]> {
  if (!Number.isInteger(n) || n < 1) {
    throw new Error("Jumlah panggilan bersamaan harus bilangan bulat minimal 1.");
  }
  return Promise.all(Array.from({ length: n }, (_, index) => fn(index)));
}
