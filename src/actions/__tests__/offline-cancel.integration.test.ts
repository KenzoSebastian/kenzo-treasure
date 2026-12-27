/**
 * Uji integrasi PostgreSQL untuk pembatalan antrean offline & anti-dobel transaksi
 * (PLANINTEGRITASUANG F2: B1, B2, R1, R2).
 *
 * Dilewati secara default tanpa `TEST_DATABASE_URL` (harus menunjuk `kenzo_test`).
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  enqueueTransaction,
  flushQueue,
  type QueuedTransactionInput,
} from "@/lib/offline-transaction-queue";
import {
  TEST_DATABASE_URL,
  USER_A,
  USER_B,
  asOtherUser,
  asUser,
  expense,
  resetTestUsers,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe.skipIf(!TEST_DATABASE_URL)("Antrean offline & cancelClientTransaction (PostgreSQL)", () => {
  let db: typeof import("@/db").db;
  let t: typeof import("@/db/schema");
  let orm: typeof import("drizzle-orm");
  let txActions: typeof import("../transactions");
  let monthActions: typeof import("../months");

  beforeAll(async () => {
    ({ db, t, orm } = await setupIntegrationDb());
    txActions = await import("../transactions");
    monthActions = await import("../months");
  });

  beforeEach(resetTestUsers);

  async function seedLiabilityCategory(totalAmount = 600_000, paidAmount = 0) {
    const { month } = await seedMonth(4_000_000);
    const [liability] = await db
      .insert(t.liabilities)
      .values({
        userId: USER_A,
        name: "Cicilan Laptop",
        totalAmount,
        paidAmount,
        monthlyPayment: 200_000,
        totalMonths: 3,
      })
      .returning();
    const [category] = await db
      .insert(t.budgetCategories)
      .values({
        monthId: month.id,
        name: "Cicilan Laptop",
        group: "pos_wajib",
        targetBudget: 200_000,
        liabilityId: liability.id,
      })
      .returning();
    return { month, liability, category };
  }

  it("R1: dua tab mengirim antrean yang sama ke PostgreSQL, transaksi tetap ada dan aktif di kedua urutan selesai", async () => {
    const { category } = await seedMonth();

    for (const order of ["tab1-first", "tab2-first"] as const) {
      const storage = memoryStorage();
      const payload: QueuedTransactionInput = {
        ...expense(category.id, 30_000),
        description: `Kopi ${order}`,
        clientId: crypto.randomUUID(),
      };
      enqueueTransaction(USER_A, payload, storage, { neverSent: true });

      const gate1 = deferred<void>();
      const gate2 = deferred<void>();
      let cancelCalls = 0;

      const sendWithGate =
        (gate: Promise<void>) => async (p: QueuedTransactionInput) => {
          const res = await txActions.createTransaction(p, USER_A);
          await gate;
          return res;
        };

      const cancelSpy = async (p: QueuedTransactionInput) => {
        cancelCalls++;
        return txActions.cancelClientTransaction(p, USER_A);
      };

      const tab1 = flushQueue(USER_A, sendWithGate(gate1.promise), {
        storage,
        cancel: cancelSpy,
      });
      const tab2 = flushQueue(USER_A, sendWithGate(gate2.promise), {
        storage,
        cancel: cancelSpy,
      });

      if (order === "tab1-first") {
        gate1.resolve();
        await tab1;
        gate2.resolve();
        await tab2;
      } else {
        gate2.resolve();
        await tab2;
        gate1.resolve();
        await tab1;
      }

      expect(cancelCalls).toBe(0);
      const rows = await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.id, payload.clientId));
      expect(rows).toHaveLength(1);
      expect(rows[0].isDeleted).toBe(false);
    }
  });

  it("R2: Batal tiba lebih dulu sebelum kiriman pertama yang terlambat; transaksi tetap batal dan cicilan tidak berubah", async () => {
    const { liability, category } = await seedLiabilityCategory(600_000, 0);
    const payload: QueuedTransactionInput = {
      ...expense(category.id, 200_000),
      description: "Cicilan terlambat",
      clientId: crypto.randomUUID(),
    };

    // Pembatalan tiba duluan -> menulis tombstone `isDeleted = true` tanpa menyentuh cicilan.
    const cancelRes = await txActions.cancelClientTransaction(payload, USER_A);
    expect(cancelRes).toEqual({ success: true, data: { outcome: "never_saved" } });

    const [afterCancelLiability] = await db
      .select()
      .from(t.liabilities)
      .where(orm.eq(t.liabilities.id, liability.id));
    expect(afterCancelLiability.paidAmount).toBe(0);

    // Kiriman pertama yang terlambat baru tiba -> menemukan ID yang sama dan tidak mencatat apa pun.
    const lateCreate = await txActions.createTransaction(payload, USER_A);
    expect(lateCreate.success).toBe(true);
    if (lateCreate.success) {
      expect(lateCreate.isReplay).toBe(true);
      expect(lateCreate.data.isDeleted).toBe(true);
    }

    const rows = await db
      .select()
      .from(t.transactions)
      .where(orm.eq(t.transactions.id, payload.clientId));
    expect(rows).toHaveLength(1);
    expect(rows[0].isDeleted).toBe(true);

    const [finalLiability] = await db
      .select()
      .from(t.liabilities)
      .where(orm.eq(t.liabilities.id, liability.id));
    expect(finalLiability.paidAmount).toBe(0);
    expect(finalLiability.isSettled).toBe(false);
  });

  it("R2 konkuren: createTransaction dan cancelClientTransaction tiba bersamaan berakhir batal dengan cicilan utuh", async () => {
    const { liability, category } = await seedLiabilityCategory(600_000, 0);
    const payload: QueuedTransactionInput = {
      ...expense(category.id, 200_000),
      description: "Cicilan balapan",
      clientId: crypto.randomUUID(),
    };

    const [createRes, cancelRes] = await Promise.all([
      txActions.createTransaction(payload, USER_A),
      txActions.cancelClientTransaction(payload, USER_A),
    ]);

    expect(createRes.success).toBe(true);
    expect(cancelRes.success).toBe(true);

    const rows = await db
      .select()
      .from(t.transactions)
      .where(orm.eq(t.transactions.id, payload.clientId));
    expect(rows).toHaveLength(1);
    expect(rows[0].isDeleted).toBe(true);

    const [finalLiability] = await db
      .select()
      .from(t.liabilities)
      .where(orm.eq(t.liabilities.id, liability.id));
    expect(finalLiability.paidAmount).toBe(0);
    expect(finalLiability.isSettled).toBe(false);
  });

  it("Batal transaksi pos cicilan yang sudah tersimpan mengembalikan paidAmount dan status lunas seperti semula", async () => {
    const { liability, category } = await seedLiabilityCategory(600_000, 400_000);
    const payload: QueuedTransactionInput = {
      ...expense(category.id, 200_000),
      description: "Pelunasan",
      clientId: crypto.randomUUID(),
    };

    const created = await txActions.createTransaction(payload, USER_A);
    expect(created.success).toBe(true);

    const [settled] = await db
      .select()
      .from(t.liabilities)
      .where(orm.eq(t.liabilities.id, liability.id));
    expect(settled.paidAmount).toBe(600_000);
    expect(settled.isSettled).toBe(true);

    const cancelled = await txActions.cancelClientTransaction(payload, USER_A);
    expect(cancelled).toEqual({ success: true, data: { outcome: "deleted" } });

    const [reverted] = await db
      .select()
      .from(t.liabilities)
      .where(orm.eq(t.liabilities.id, liability.id));
    expect(reverted.paidAmount).toBe(400_000);
    expect(reverted.isSettled).toBe(false);

    // Panggilan Batal kedua bersifat idempoten dan tidak mengurangi paidAmount lagi.
    const cancelAgain = await txActions.cancelClientTransaction(payload, USER_A);
    expect(cancelAgain).toEqual({ success: true, data: { outcome: "deleted" } });
    const [afterRetry] = await db
      .select()
      .from(t.liabilities)
      .where(orm.eq(t.liabilities.id, liability.id));
    expect(afterRetry.paidAmount).toBe(400_000);
  });

  it("Batal di bulan tertutup menolak penghapusan transaksi aktif dan menjawab never_saved bila belum pernah tercatat", async () => {
    const { month, category } = await seedMonth();
    const savedPayload: QueuedTransactionInput = {
      ...expense(category.id, 50_000),
      description: "Sudah masuk sebelum tutup buku",
      clientId: crypto.randomUUID(),
    };
    const unsavedPayload: QueuedTransactionInput = {
      ...expense(category.id, 40_000),
      description: "Tidak pernah masuk",
      clientId: crypto.randomUUID(),
    };

    expect((await txActions.createTransaction(savedPayload, USER_A)).success).toBe(true);
    expect((await monthActions.closeMonth(month.id)).success).toBe(true);

    const rejectSaved = await txActions.cancelClientTransaction(savedPayload, USER_A);
    expect(rejectSaved.success).toBe(false);
    if (!rejectSaved.success) {
      expect(rejectSaved.retryable).toBeUndefined();
      expect(rejectSaved.error).toContain("ditutup");
    }

    const [stillActive] = await db
      .select()
      .from(t.transactions)
      .where(orm.eq(t.transactions.id, savedPayload.clientId));
    expect(stillActive.isDeleted).toBe(false);

    const unsavedCancel = await txActions.cancelClientTransaction(unsavedPayload, USER_A);
    expect(unsavedCancel).toEqual({
      success: true,
      data: { outcome: "never_saved" },
    });
    const unsavedRows = await db
      .select()
      .from(t.transactions)
      .where(orm.eq(t.transactions.id, unsavedPayload.clientId));
    expect(unsavedRows).toHaveLength(0);
  });

  it("menolak clientId milik akun lain dan menjawab never_saved untuk pos asing atau terhapus tanpa menulis apa pun", async () => {
    const { category: catA } = await seedMonth(2_000_000, USER_A);
    const { category: catB } = await seedMonth(2_000_000, USER_B);

    const payloadA: QueuedTransactionInput = {
      ...expense(catA.id, 75_000),
      description: "Transaksi A",
      clientId: crypto.randomUUID(),
    };
    expect((await txActions.createTransaction(payloadA, USER_A)).success).toBe(true);

    // Akun B mencoba memakai clientId milik A (meski memakai pos milik B sendiri) -> ditolak.
    const hijackCancel = await asOtherUser(() =>
      txActions.cancelClientTransaction(
        { ...payloadA, categoryId: catB.id },
        USER_B
      )
    );
    expect(hijackCancel.success).toBe(false);

    const hijackCreate = await asOtherUser(() =>
      txActions.createTransaction({ ...payloadA, categoryId: catB.id }, USER_B)
    );
    expect(hijackCreate.success).toBe(false);

    const [rowA] = await db
      .select()
      .from(t.transactions)
      .where(orm.eq(t.transactions.id, payloadA.clientId));
    expect(rowA.isDeleted).toBe(false);

    // Pos milik akun lain / tidak ada dengan clientId baru -> never_saved tanpa menulis baris.
    const foreignCatPayload: QueuedTransactionInput = {
      ...expense(catA.id, 15_000),
      description: "Pos asing",
      clientId: crypto.randomUUID(),
    };
    const foreignRes = await asOtherUser(() =>
      txActions.cancelClientTransaction(foreignCatPayload, USER_B)
    );
    expect(foreignRes).toEqual({
      success: true,
      data: { outcome: "never_saved" },
    });
    expect(
      await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.id, foreignCatPayload.clientId))
    ).toHaveLength(0);

    // Sesi berbeda (audit No 45) -> retryable agar pembatalan tetap menunggu akun pemiliknya.
    const wrongSession = await asOtherUser(() =>
      txActions.cancelClientTransaction(payloadA, USER_A)
    );
    expect(wrongSession.success).toBe(false);
    if (!wrongSession.success) expect(wrongSession.retryable).toBe(true);

    // Tanpa sesi -> retryable juga.
    const noSession = await asUser(null, () =>
      txActions.cancelClientTransaction(payloadA, USER_A)
    );
    expect(noSession.success).toBe(false);
    if (!noSession.success) expect(noSession.retryable).toBe(true);
  });
});
