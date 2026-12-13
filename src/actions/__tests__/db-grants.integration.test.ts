/**
 * Uji hak akses Data API Supabase dan policy RLS cadangan (PLANAUDITKEAMANAN F2, audit No 12).
 *
 * Setup di `helpers/integration-env.ts` meniru hak bawaan DB asli sebelum migrasi: objek baru
 * buatan `postgres` di skema `public` otomatis memberi hak penuh ke `anon` dan `authenticated`.
 * Migrasi 0007 harus mencabut hak itu, sehingga kunci publik Supabase tidak bisa membaca atau
 * menulis tabel apa pun. Policy RLS tetap diuji sebagai lapis cadangan bila suatu saat hak
 * tabel diberikan lagi. Pemberian hak sementara itu selalu di-rollback.
 *
 * Dilewati tanpa `TEST_DATABASE_URL`; lihat `helpers/integration-env.ts` untuk cara menjalankan.
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  TEST_DATABASE_URL,
  USER_A,
  USER_B,
  resetTestUsers,
  seedMonth,
  setupIntegrationDb,
  type IntegrationEnv,
} from "./helpers/integration-env";

type Tx = Parameters<Parameters<IntegrationEnv["db"]["transaction"]>[0]>[0];

const ROLLBACK = new Error("rollback uji hak akses");

/** Kode SQLSTATE dari error postgres-js, juga bila dibungkus error Drizzle. */
function pgError(error: unknown): { code?: string; message: string } {
  const candidate = error as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  return {
    code: candidate?.code ?? candidate?.cause?.code,
    message: `${candidate?.message ?? ""} ${candidate?.cause?.message ?? ""}`,
  };
}

describe.skipIf(!TEST_DATABASE_URL)("Hak akses Data API & RLS (PostgreSQL)", () => {
  let db: IntegrationEnv["db"];
  let t: IntegrationEnv["t"];
  let orm: IntegrationEnv["orm"];

  beforeAll(async () => {
    ({ db, t, orm } = await setupIntegrationDb());
  });

  beforeEach(resetTestUsers);

  /**
   * Menjalankan `fn` seperti permintaan Data API: peran `role` dengan JWT `userId`. Opsional
   * memberi hak tabel sementara untuk menguji policy cadangan. Semua perubahan, termasuk
   * GRANT, selalu di-rollback. Mengembalikan error dari `fn`, atau `null` bila berhasil.
   */
  async function attemptAsDataApi(
    role: "anon" | "authenticated",
    userId: string | null,
    fn: (tx: Tx) => Promise<unknown>,
    options: { temporaryGrant?: boolean } = {}
  ): Promise<unknown> {
    let outcome: unknown = null;
    try {
      await db.transaction(async (tx) => {
        if (options.temporaryGrant) {
          await tx.execute(orm.sql`grant select, insert, update, delete on all tables in schema public to authenticated`);
        }
        if (userId) {
          await tx.execute(orm.sql`select set_config('request.jwt.claim.sub', ${userId}, true)`);
        }
        await tx.execute(orm.sql.raw(`set local role ${role}`));
        try {
          await fn(tx);
        } catch (error) {
          outcome = error;
        }
        throw ROLLBACK;
      });
    } catch (error) {
      if (error !== ROLLBACK) throw error;
    }
    return outcome;
  }

  it("RLS aktif di seluruh tabel publik", async () => {
    const rows = await db.execute(
      orm.sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("anon dan authenticated tidak punya hak apa pun di tabel publik", async () => {
    const granted = await db.execute(orm.sql`
      select c.relname, r.rolname, p.priv
      from pg_class c
      cross join (values ('anon'), ('authenticated')) as r(rolname)
      cross join (values ('select'), ('insert'), ('update'), ('delete'), ('truncate'),
                         ('references'), ('trigger'), ('maintain')) as p(priv)
      where c.relnamespace = 'public'::regnamespace
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and has_table_privilege(r.rolname, c.oid, p.priv)
    `);
    const [{ total }] = await db.execute(
      orm.sql`select count(*)::int as total from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`
    );

    expect(Array.from(granted)).toEqual([]);
    expect(total).toBe(11);
  });

  it("tabel dan sequence baru buatan postgres tidak otomatis memberi hak ke anon/authenticated", async () => {
    let probe: Record<string, unknown> | undefined;
    try {
      await db.transaction(async (tx) => {
        await tx.execute(orm.sql`create table public.__grant_probe (id int)`);
        await tx.execute(orm.sql`create sequence public.__grant_probe_seq`);
        [probe] = await tx.execute(orm.sql`
          select
            has_table_privilege('anon', 'public.__grant_probe', 'select') as anon_table,
            has_table_privilege('authenticated', 'public.__grant_probe', 'insert') as auth_table,
            has_sequence_privilege('anon', 'public.__grant_probe_seq', 'usage') as anon_seq,
            has_sequence_privilege('authenticated', 'public.__grant_probe_seq', 'usage') as auth_seq
        `);
        throw ROLLBACK;
      });
    } catch (error) {
      if (error !== ROLLBACK) throw error;
    }

    expect(probe).toEqual({ anon_table: false, auth_table: false, anon_seq: false, auth_seq: false });
  });

  it("kunci publik ditolak saat membaca atau menulis, termasuk sisipan ke bulan akun lain", async () => {
    const { month } = await seedMonth();

    for (const role of ["anon", "authenticated"] as const) {
      const insert = await attemptAsDataApi(role, USER_B, (tx) =>
        tx.insert(t.incomes).values({
          monthId: month.id,
          userId: USER_B,
          source: "Sisipan B",
          amount: 5_000_000,
          date: "2026-01-05",
        })
      );
      const read = await attemptAsDataApi(role, USER_A, (tx) => tx.select().from(t.savingsAccount));

      for (const error of [insert, read]) {
        expect(pgError(error).code).toBe("42501");
        expect(pgError(error).message).toContain("permission denied");
      }
    }

    const incomes = await db.select().from(t.incomes).where(orm.eq(t.incomes.monthId, month.id));
    expect(incomes.map((row) => row.userId)).toEqual([USER_A]);
  });

  describe("policy cadangan bila hak tabel diberikan lagi", () => {
    async function seedParents() {
      const { month, category } = await seedMonth();
      const [wish] = await db
        .insert(t.wishlists)
        .values({ userId: USER_A, name: "Laptop", targetAmount: 900_000 })
        .returning();
      return { month, category, wish };
    }

    const childInserts = (
      userId: string,
      parents: Awaited<ReturnType<typeof seedParents>>
    ): Record<string, (tx: Tx) => Promise<unknown>> => ({
      incomes: (tx) =>
        tx.insert(t.incomes).values({
          monthId: parents.month.id,
          userId,
          source: "Bonus",
          amount: 1,
          date: "2026-01-05",
        }),
      transactions: (tx) =>
        tx.insert(t.transactions).values({
          categoryId: parents.category.id,
          userId,
          amount: 1,
          date: "2026-01-06",
          description: "Belanja",
          method: "qris",
        }),
      wishlist_allocations: (tx) =>
        tx.insert(t.wishlistAllocations).values({ wishlistId: parents.wish.id, userId, amount: 1 }),
    });

    it("menolak baris anak milik B yang menunjuk bulan, pos, atau wishlist milik A", async () => {
      const parents = await seedParents();

      for (const [table, insert] of Object.entries(childInserts(USER_B, parents))) {
        const error = await attemptAsDataApi("authenticated", USER_B, insert, { temporaryGrant: true });
        expect({ table, code: pgError(error).code }).toEqual({ table, code: "42501" });
        expect(pgError(error).message).toContain("row-level security");
      }
    });

    it("tetap mengizinkan pemilik menulis baris anak di induknya sendiri", async () => {
      const parents = await seedParents();

      for (const [table, insert] of Object.entries(childInserts(USER_A, parents))) {
        const error = await attemptAsDataApi("authenticated", USER_A, insert, { temporaryGrant: true });
        expect({ table, error }).toEqual({ table, error: null });
      }
    });

    it("hanya memperlihatkan baris milik pengguna JWT", async () => {
      let visible: Array<{ userId: string }> = [];
      const error = await attemptAsDataApi(
        "authenticated",
        USER_A,
        async (tx) => {
          visible = await tx.select().from(t.savingsAccount);
        },
        { temporaryGrant: true }
      );

      expect(error).toBeNull();
      expect(visible.map((row) => row.userId)).toEqual([USER_A]);
    });
  });
});
