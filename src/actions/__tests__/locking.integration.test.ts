/**
 * Uji penguncian baris untuk aksi sejenis yang dikirim bersamaan (klik ganda, beberapa tab):
 * audit No 10, 11, 19, 26, dan hapus pemasukan vs Bayar Ekstra.
 *
 * ── Kenapa memakai "gerbang" kunci ────────────────────────────────────────────
 * Race hanya muncul bila langkah dua permintaan saling menyelip dengan urutan tertentu.
 * Sekadar `runConcurrently` bisa lolos kebetulan. Tiap test memegang satu kunci baris di
 * transaksi terpisah (`holdLock`), menunggu sampai permintaan benar-benar antre di
 * PostgreSQL (`waitForLockWaiters`, membaca `pg_stat_activity`), lalu melepasnya. Dengan
 * begitu semua permintaan sudah melewati cek-tanpa-kunci versi lama sebelum ada yang
 * menulis, sehingga test pasti gagal tanpa perbaikan dan pasti lulus dengannya.
 *
 * Dilewati tanpa `TEST_DATABASE_URL`; lihat `helpers/integration-env.ts` untuk cara menjalankan.
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  TEST_DATABASE_URL,
  USER_A,
  expense,
  resetTestUsers,
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

type Db = typeof import("@/db").db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

describe.skipIf(!TEST_DATABASE_URL)("Penguncian aksi bersamaan (PostgreSQL)", () => {
  let db: Db;
  let t: typeof import("@/db/schema");
  let orm: typeof import("drizzle-orm");
  let categoryActions: typeof import("../categories");
  let incomeActions: typeof import("../incomes");
  let onboardingActions: typeof import("../onboarding");
  let monthActions: typeof import("../months");
  let txActions: typeof import("../transactions");
  let liabilityActions: typeof import("../liabilities");

  beforeAll(async () => {
    ({ db, t, orm } = await setupIntegrationDb());
    categoryActions = await import("../categories");
    incomeActions = await import("../incomes");
    onboardingActions = await import("../onboarding");
    monthActions = await import("../months");
    txActions = await import("../transactions");
    liabilityActions = await import("../liabilities");
  });

  beforeEach(resetTestUsers);

  /**
   * Memegang kunci baris dari `lock` di transaksi terpisah. Mengembalikan fungsi pelepas
   * yang menunggu transaksi gerbang selesai.
   */
  async function holdLock(lock: (tx: Tx) => Promise<unknown>) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let onLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      onLocked = resolve;
    });
    const done = db.transaction(async (tx) => {
      await lock(tx);
      onLocked();
      await released;
    });
    await Promise.race([locked, done]);
    return async () => {
      release();
      await done;
    };
  }

  /**
   * Menunggu sampai minimal `n` sesi menunggu kunci, `stop()` bernilai true, atau batas
   * waktu habis. Tidak melempar saat habis waktu: versi kode tanpa kunci memang tidak antre.
   */
  async function waitForLockWaiters(n: number, stop?: () => boolean, timeoutMs = 3_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (stop?.()) return;
      const [row] = await db.execute(
        orm.sql`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
      );
      if (Number(row?.waiting) >= n) return;
      await Bun.sleep(25);
    }
  }

  const categoriesOf = (monthId: string) =>
    db
      .select({
        id: t.budgetCategories.id,
        targetBudget: t.budgetCategories.targetBudget,
        sortOrder: t.budgetCategories.sortOrder,
        isTemporary: t.budgetCategories.isTemporary,
      })
      .from(t.budgetCategories)
      .where(orm.eq(t.budgetCategories.monthId, monthId))
      .orderBy(t.budgetCategories.id);

  const totalBudget = async (monthId: string) =>
    (await categoriesOf(monthId)).reduce((sum, c) => sum + c.targetBudget, 0);

  /** Bulan 2 jt dengan pos "Makan" 500 rb (dipotong dari Uang Bebas) yang sudah bertransaksi. */
  async function seedSpentCategory() {
    const { month, category: free } = await seedMonth(2_000_000);
    const created = await categoryActions.addCustomCategory({
      monthId: month.id,
      name: "Makan",
      icon: "wallet",
      group: "kebutuhan",
      targetBudget: 500_000,
      isTemporary: false,
      sortOrder: 0,
    });
    if (!created.success) throw new Error(created.error);
    const spent = await txActions.createTransaction(expense(created.data.id, 100_000));
    if (!spent.success) throw new Error(spent.error);
    return { month, free, category: created.data };
  }

  const lockCategoryRow = (categoryId: string) => (tx: Tx) =>
    tx.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.id, categoryId)).for("update");

  describe("No 10: hapus/nonaktif pos bertransaksi", () => {
    it("3× nonaktif bersamaan mengembalikan kuota ke Uang Bebas hanya sekali", async () => {
      const { month, free, category } = await seedSpentCategory();
      expect(await totalBudget(month.id)).toBe(2_000_000);

      const release = await holdLock(lockCategoryRow(category.id));
      const pending = runConcurrently(3, () =>
        categoryActions.deleteCategory({ categoryId: category.id, mode: "deactivate_next_month" })
      );
      await waitForLockWaiters(3);
      await release();
      const results = await pending;

      expect(results.every((r) => r.success)).toBe(true);
      const reallocated = results.map((r) => (r.success ? r.data.reallocatedBudget : -1));
      expect(reallocated.reduce((a, b) => a + b, 0)).toBe(500_000);
      expect(await totalBudget(month.id)).toBe(2_000_000);
      const rows = await categoriesOf(month.id);
      expect(rows.find((c) => c.id === free.id)?.targetBudget).toBe(2_000_000);
      expect(rows.find((c) => c.id === category.id)).toMatchObject({ targetBudget: 0, isTemporary: true });
    });

    it("3× hapus permanen bersamaan memindahkan kuota sekali dan semuanya sukses", async () => {
      const { month, free, category } = await seedSpentCategory();

      const release = await holdLock(lockCategoryRow(category.id));
      const pending = runConcurrently(3, () =>
        categoryActions.deleteCategory({ categoryId: category.id, mode: "permanent_delete" })
      );
      await waitForLockWaiters(3);
      await release();
      const results = await pending;

      expect(results.every((r) => r.success)).toBe(true);
      expect(await totalBudget(month.id)).toBe(2_000_000);
      const rows = await categoriesOf(month.id);
      expect(rows.map((c) => c.id)).toEqual([free.id]);
      const moved = await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.categoryId, free.id));
      expect(moved).toHaveLength(1);
    });
  });

  describe("No 11: completeOnboarding dari dua tab", () => {
    it("2× bersamaan hanya mencatat utang awal sekali", async () => {
      const payload = {
        defaultBaseSalary: 5_000_000,
        payday: 1,
        emergencyFundTarget: 0,
        initialFreeSavings: 0,
        initialEmergencyFund: 0,
        budgetTemplates: [],
        liabilities: [{ name: "Cicilan HP", icon: "credit-card", totalAmount: 3_000_000, paidAmount: 0, monthlyPayment: 500_000 }],
        createInitialMonth: false,
      };

      const release = await holdLock((tx) =>
        tx.select().from(t.users).where(orm.eq(t.users.id, USER_A)).for("no key update")
      );
      const pending = runConcurrently(2, () => onboardingActions.completeOnboarding(payload));
      await waitForLockWaiters(2);
      await release();
      const results = await pending;

      expect(results.every((r) => r.success)).toBe(true);
      const completedAt = results.map((r) => (r.success ? r.data.completedAt : null));
      expect(completedAt[0]).toBe(completedAt[1]);
      const debts = await db.select().from(t.liabilities).where(orm.eq(t.liabilities.userId, USER_A));
      expect(debts).toHaveLength(1);
    });
  });

  describe("No 19: satu gaji pokok per bulan", () => {
    /** Bulan tanpa gaji pokok, supaya dua permintaan sama-sama mengira slotnya kosong. */
    async function seedMonthWithoutBaseSalary() {
      const { month } = await seedMonth(2_000_000);
      await db.delete(t.incomes).where(orm.eq(t.incomes.monthId, month.id));
      return month;
    }

    const baseSalaries = (monthId: string) =>
      db
        .select()
        .from(t.incomes)
        .where(orm.and(orm.eq(t.incomes.monthId, monthId), orm.eq(t.incomes.isBaseSalary, true)));

    const lockMonthRow = (monthId: string) => (tx: Tx) =>
      tx.select().from(t.months).where(orm.eq(t.months.id, monthId)).for("update");

    it("2× tambah gaji pokok bersamaan hanya menyimpan satu", async () => {
      const month = await seedMonthWithoutBaseSalary();

      const release = await holdLock(lockMonthRow(month.id));
      const pending = runConcurrently(2, (i) =>
        incomeActions.addIncome({
          monthId: month.id,
          source: `Gaji Pokok ${i}`,
          amount: 2_000_000,
          date: "2026-01-01",
          isBaseSalary: true,
        })
      );
      await waitForLockWaiters(2);
      await release();
      const results = await pending;

      expect(results.filter((r) => r.success)).toHaveLength(1);
      expect(await baseSalaries(month.id)).toHaveLength(1);
    });

    it("tambah gaji pokok bersamaan dengan edit bonus menjadi gaji pokok hanya menyimpan satu", async () => {
      const month = await seedMonthWithoutBaseSalary();
      const [bonus] = await db
        .insert(t.incomes)
        .values({ monthId: month.id, userId: USER_A, source: "Bonus", amount: 500_000, date: "2026-01-05", isBaseSalary: false })
        .returning();

      const release = await holdLock(lockMonthRow(month.id));
      const pending = runConcurrently(2, async (i) =>
        i === 0
          ? (
              await incomeActions.addIncome({
                monthId: month.id,
                source: "Gaji Pokok",
                amount: 2_000_000,
                date: "2026-01-01",
                isBaseSalary: true,
              })
            ).success
          : (await incomeActions.updateIncome({ incomeId: bonus.id, isBaseSalary: true, allowDeficit: false })).success
      );
      await waitForLockWaiters(2);
      await release();
      const results = await pending;

      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await baseSalaries(month.id)).toHaveLength(1);
    });

    it("mengubah bonus menjadi gaji pokok memicu konfirmasi SHOCK_DEFICIT saat Uang Bebas menjadi defisit", async () => {
      const { month, category: free } = await seedMonth(2_000_000);
      await db.delete(t.incomes).where(orm.eq(t.incomes.monthId, month.id));
      const [bonus] = await db
        .insert(t.incomes)
        .values({ monthId: month.id, userId: USER_A, source: "Bonus", amount: 3_000_000, date: "2026-01-05", isBaseSalary: false })
        .returning();

      const spent = await txActions.createTransaction(expense(free.id, 2_500_000));
      if (!spent.success) throw new Error(spent.error);

      const blocked = await incomeActions.updateIncome({ incomeId: bonus.id, isBaseSalary: true, allowDeficit: false });
      expect(blocked.success).toBe(false);
      if (!blocked.success) {
        expect(blocked.fieldErrors?.allowDeficit?.[0]).toBe("SHOCK_DEFICIT:500000");
      }

      const confirmed = await incomeActions.updateIncome({ incomeId: bonus.id, isBaseSalary: true, allowDeficit: true });
      expect(confirmed.success).toBe(true);
      if (confirmed.success) {
        expect(confirmed.data.isBaseSalary).toBe(true);
      }
    });
  });

  describe("No 26: edit/tambah pos bersamaan dengan tutup buku", () => {
    /**
     * Edit dimulai lebih dulu dan tertahan di kunci pos, lalu `closeMonth` dijalankan.
     * Arsip yang dibaca tepat setelah tutup buku selesai wajib sama dengan arsip akhir:
     * edit boleh masuk sebelum tutup buku, tetapi tidak boleh menulis sesudahnya.
     */
    async function raceWithClose(
      edit: (ids: { free: string; category: string; monthId: string }) => Promise<unknown>,
      gateOn: "category" | "free" = "category"
    ) {
      const { month, free, category } = await seedSpentCategory();

      const release = await holdLock(lockCategoryRow(gateOn === "free" ? free.id : category.id));
      const editing = edit({ free: free.id, category: category.id, monthId: month.id });
      await waitForLockWaiters(1);

      let closeSettled = false;
      const closing = monthActions.closeMonth(month.id).then(async (result) => {
        const archiveAtClose = await categoriesOf(month.id);
        closeSettled = true;
        return { result, archiveAtClose };
      });
      await waitForLockWaiters(2, () => closeSettled);
      await release();
      const [, closed] = await Promise.all([editing, closing]);

      expect(closed.result.success).toBe(true);
      expect(await categoriesOf(month.id)).toEqual(closed.archiveAtClose);
      return { month, free, category, archive: closed.archiveAtClose };
    }

    it("ubah target pos tidak mengubah arsip setelah tutup buku", async () => {
      const { category, archive, month } = await raceWithClose(({ category }) =>
        categoryActions.updateCategoryTarget(category, 400_000)
      );

      const late = await categoryActions.updateCategoryTarget(category.id, 300_000);
      expect(late.success).toBe(false);
      if (!late.success) expect(late.error).toContain("ditutup");
      expect(await categoriesOf(month.id)).toEqual(archive);
    });

    it("susun ulang pos tidak mengubah arsip setelah tutup buku", async () => {
      const { free, category, archive, month } = await raceWithClose(({ free, category }) =>
        categoryActions.reorderCategories([category, free])
      );

      const late = await categoryActions.reorderCategories([free.id, category.id]);
      expect(late.success).toBe(false);
      if (!late.success) expect(late.error).toContain("ditutup");
      expect(await categoriesOf(month.id)).toEqual(archive);
    });

    it("tambah pos bersamaan dengan tutup buku tidak menambah pos ke arsip", async () => {
      // Gerbang di pos Uang Bebas: tambah pos (target > 0) tertahan saat memotong kuota.
      const { month, archive } = await raceWithClose(
        ({ monthId }) =>
          categoryActions.addCustomCategory({
            monthId,
            name: "Transport",
            icon: "wallet",
            group: "kebutuhan",
            targetBudget: 200_000,
            isTemporary: false,
            sortOrder: 0,
          }),
        "free"
      );

      const late = await categoryActions.addCustomCategory({
        monthId: month.id,
        name: "Hiburan",
        icon: "wallet",
        group: "kebutuhan",
        targetBudget: 0,
        isTemporary: false,
        sortOrder: 0,
      });
      expect(late.success).toBe(false);
      if (!late.success) expect(late.error).toContain("ditutup");
      expect(await categoriesOf(month.id)).toEqual(archive);
    });
  });

  describe("addCustomCategory", () => {
    it("2× tambah pos Uang Bebas bersamaan hanya menyimpan satu", async () => {
      const { month, category: seededFree } = await seedMonth(2_000_000);
      await db.delete(t.budgetCategories).where(orm.eq(t.budgetCategories.id, seededFree.id));

      const release = await holdLock((tx) =>
        tx.select().from(t.months).where(orm.eq(t.months.id, month.id)).for("update")
      );
      const pending = runConcurrently(2, () =>
        categoryActions.addCustomCategory({
          monthId: month.id,
          name: "Uang Bebas / Tabungan",
          icon: "wallet",
          group: "uang_bebas_tabungan",
          targetBudget: 2_000_000,
          isTemporary: false,
          sortOrder: 0,
        })
      );
      await waitForLockWaiters(2);
      await release();
      const results = await pending;

      expect(results.filter((r) => r.success)).toHaveLength(1);
      const freeRows = (await categoriesOf(month.id)).filter((c) => c.targetBudget === 2_000_000);
      expect(freeRows).toHaveLength(1);
    });
  });

  describe("aksi pos campuran di bulan yang sama", () => {
    it("ubah target + hapus + susun ulang bersamaan selesai tanpa deadlock dan total tetap", async () => {
      const { month, category: free } = await seedMonth(2_000_000);
      const add = async (name: string, targetBudget: number) => {
        const created = await categoryActions.addCustomCategory({
          monthId: month.id,
          name,
          icon: "wallet",
          group: "kebutuhan",
          targetBudget,
          isTemporary: false,
          sortOrder: 0,
        });
        if (!created.success) throw new Error(created.error);
        return created.data;
      };
      const a = await add("Makan", 500_000);
      const b = await add("Transport", 300_000);
      expect(await totalBudget(month.id)).toBe(2_000_000);

      // Urutan terburuk untuk penguncian per pos: hapus B mengunci pos urut `sortOrder`
      // (Uang Bebas dulu, lalu A), ubah target A mengunci A lalu Uang Bebas. Gerbang di Uang
      // Bebas membuat hapus antre lebih dulu, lalu ubah target memegang A sebelum hapus sampai
      // ke A. Tanpa kunci bulan bersama keduanya saling tunggu (40P01).
      const release = await holdLock(lockCategoryRow(free.id));
      let started = 0;
      const pending = runConcurrently(3, async (i) => {
        await waitForLockWaiters(i);
        started += 1;
        if (i === 0) return categoryActions.deleteCategory({ categoryId: b.id, mode: "permanent_delete" });
        if (i === 1) return categoryActions.updateCategoryTarget(a.id, 400_000);
        return categoryActions.reorderCategories([free.id, a.id, b.id]);
      });
      await waitForLockWaiters(3, undefined, 5_000);
      expect(started).toBe(3);
      await release();
      const results = await pending;

      for (const r of results) {
        if (!r.success) throw new Error(r.error);
      }
      const rows = await categoriesOf(month.id);
      expect(rows.map((c) => c.id).sort()).toEqual([free.id, a.id].sort());
      expect(rows.find((c) => c.id === a.id)?.targetBudget).toBe(400_000);
      expect(await totalBudget(month.id)).toBe(2_000_000);
    });
  });

  describe("hapus bonus vs Bayar Ekstra", () => {
    it("Uang Bebas tidak pernah minus saat keduanya dikirim bersamaan", async () => {
      // Target Uang Bebas 1 jt sudah habis dibelanjakan; sisa efektif hanya dari bonus 3 jt.
      const { month, category: free } = await seedMonth(1_000_000);
      const spent = await txActions.createTransaction(expense(free.id, 1_000_000));
      if (!spent.success) throw new Error(spent.error);
      const [bonus] = await db
        .insert(t.incomes)
        .values({ monthId: month.id, userId: USER_A, source: "Bonus", amount: 3_000_000, date: "2026-01-05", isBaseSalary: false })
        .returning();
      const [debt] = await db
        .insert(t.liabilities)
        .values({ userId: USER_A, name: "HP", totalAmount: 5_000_000, monthlyPayment: 200_000, totalMonths: 25 })
        .returning();

      const freeRemaining = async () => {
        const [cat] = await db.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.id, free.id));
        const monthIncomes = await db.select().from(t.incomes).where(orm.eq(t.incomes.monthId, month.id));
        const freeTx = await db
          .select()
          .from(t.transactions)
          .where(orm.and(orm.eq(t.transactions.categoryId, free.id), orm.eq(t.transactions.isDeleted, false)));
        const bonuses = monthIncomes.filter((i) => !i.isBaseSalary).reduce((s, i) => s + i.amount, 0);
        return cat.targetBudget + bonuses - freeTx.reduce((s, x) => s + x.amount, 0);
      };

      // Gerbang pada baris bonus: hapus lolos cek defisit lalu tertahan tepat sebelum DELETE,
      // dan Bayar Ekstra baru dikirim setelah itu (urutan terburuk untuk versi lama).
      const release = await holdLock((tx) =>
        tx.select().from(t.incomes).where(orm.eq(t.incomes.id, bonus.id)).for("update")
      );
      let extraSettled = false;
      const pending = runConcurrently(2, async (i) => {
        if (i === 0) return (await incomeActions.deleteIncome(bonus.id)).success;
        await waitForLockWaiters(1);
        const paid = await liabilityActions.recordInstallmentPayment({
          liabilityId: debt.id,
          amount: 2_000_000,
          monthId: month.id,
          date: "2026-01-10",
          method: "transfer",
          isExtraPayment: true,
        });
        extraSettled = true;
        return paid.success;
      });
      await waitForLockWaiters(2, () => extraSettled);
      await release();
      const [deleted, paid] = await pending;

      expect(await freeRemaining()).toBeGreaterThanOrEqual(0);
      expect([deleted, paid].filter(Boolean)).toHaveLength(1);
      const [debtRow] = await db.select().from(t.liabilities).where(orm.eq(t.liabilities.id, debt.id));
      expect(debtRow.paidAmount).toBe(paid ? 2_000_000 : 0);
    });

    it("2× hapus bonus yang sama bersamaan: keduanya sukses, bonus hilang sekali", async () => {
      const { month } = await seedMonth(2_000_000);
      const [bonus] = await db
        .insert(t.incomes)
        .values({ monthId: month.id, userId: USER_A, source: "Bonus", amount: 500_000, date: "2026-01-05", isBaseSalary: false })
        .returning();

      const release = await holdLock((tx) =>
        tx.select().from(t.incomes).where(orm.eq(t.incomes.id, bonus.id)).for("update")
      );
      const pending = runConcurrently(2, () => incomeActions.deleteIncome(bonus.id));
      await waitForLockWaiters(2);
      await release();
      const results = await pending;

      expect(results).toEqual([
        { success: true, data: { id: bonus.id } },
        { success: true, data: { id: bonus.id } },
      ]);
      const remaining = await db.select().from(t.incomes).where(orm.eq(t.incomes.monthId, month.id));
      expect(remaining.map((i) => i.isBaseSalary)).toEqual([true]);
    });
  });

  describe("saveOnboardingVaultAndLiability", () => {
    it("2× bersamaan hanya mencatat utang awal sekali", async () => {
      const input = {
        currentBalance: 1_000_000,
        emergencyFundTarget: 0,
        initialLiability: { name: "Cicilan Motor", icon: "credit-card", totalAmount: 6_000_000, paidAmount: 0, monthlyPayment: 500_000 },
      };

      const release = await holdLock((tx) =>
        tx.select().from(t.users).where(orm.eq(t.users.id, USER_A)).for("no key update")
      );
      const pending = runConcurrently(2, () => onboardingActions.saveOnboardingVaultAndLiability(input));
      await waitForLockWaiters(2);
      await release();
      const results = await pending;

      expect(results.every((r) => r.success)).toBe(true);
      expect(results.filter((r) => r.success && r.data.liabilityCreated)).toHaveLength(1);
      const debts = await db.select().from(t.liabilities).where(orm.eq(t.liabilities.userId, USER_A));
      expect(debts).toHaveLength(1);
    });
  });
});
