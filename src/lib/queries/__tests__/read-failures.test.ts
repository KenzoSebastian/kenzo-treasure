/// <reference types="bun-types" />
import { describe, expect, it, mock } from "bun:test";

/**
 * Audit No 8 & 48: query baca tidak boleh menyamarkan kegagalan database sebagai data kosong
 * (Rp 0, gaji 0, template kosong), dan tidak boleh menulis baris baru ke database.
 *
 * `db` palsu: setiap rantai `select()` berakhir pada `dbState.result`, yang bisa diatur gagal.
 */
const dbState = { fail: false, rows: [] as unknown[], insertCalls: 0 };

function chain(): unknown {
  const target = {
    then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
      return dbState.fail
        ? Promise.reject(new Error("koneksi database putus")).then(resolve, reject)
        : Promise.resolve(dbState.rows).then(resolve, reject);
    },
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop === "then") return obj.then;
      return () => chain();
    },
  });
}

mock.module("@/db", () => ({
  db: {
    select: () => chain(),
    insert: () => {
      dbState.insertCalls += 1;
      return chain();
    },
  },
}));
mock.module("@/lib/queries/auth", () => ({ getCachedUserId: async () => "user-1" }));

const { getUserFinanceSetup, getUserBudgetTemplates } = await import("../settings");
const { getSavingsAccount } = await import("../savings");
const { assertLoaded } = await import("../assert-loaded");

describe("query Pengaturan saat database gagal (audit No 8)", () => {
  it("getUserFinanceSetup melempar error, bukan mengembalikan gaji 0", async () => {
    dbState.fail = true;
    await expect(getUserFinanceSetup("user-1")).rejects.toThrow("koneksi database putus");
  });

  it("getUserBudgetTemplates melempar error, bukan daftar kosong", async () => {
    dbState.fail = true;
    await expect(getUserBudgetTemplates("user-1")).rejects.toThrow("koneksi database putus");
  });

  it("nilai default tetap dipakai bila baris memang belum ada", async () => {
    dbState.fail = false;
    dbState.rows = [];
    const setup = await getUserFinanceSetup("user-1");
    expect(setup?.defaultBaseSalary).toBeNull();
    expect(setup?.templatesCount).toBe(0);
  });
});

describe("getSavingsAccount (audit No 8 & 48)", () => {
  it("gagal baca dilaporkan sebagai gagal, dan assertLoaded melemparnya", async () => {
    dbState.fail = true;
    const res = await getSavingsAccount("user-1");
    expect(res.success).toBe(false);
    expect(() => assertLoaded(res)).toThrow();
  });

  it("brankas yang belum ada dibaca kosong tanpa insert ke database", async () => {
    dbState.fail = false;
    dbState.rows = [];
    dbState.insertCalls = 0;
    const res = await getSavingsAccount("user-1");
    expect(res.success).toBe(true);
    expect(dbState.insertCalls).toBe(0);
    expect(() => assertLoaded(res)).not.toThrow();
  });
});
