/**
 * Uji integritas uang terhadap PostgreSQL sungguhan: identitas sesi, aksi bersamaan,
 * idempotensi, dan RLS. Unit test tidak bisa membuktikan perilaku penguncian baris.
 *
 * Dilewati secara default. Jalankan dengan database khusus uji bernama `kenzo_test`, baik
 * Postgres lokal maupun database terpisah di instance Supabase (data asli ada di database
 * `postgres`, yang tidak bisa disentuh dari koneksi ke `kenzo_test`):
 *   TEST_DATABASE_URL=postgres://test@127.0.0.1:5432/kenzo_test \
 *     bun test --timeout 120000 src/actions/__tests__/money-integrity.integration.test.ts
 *
 * Bun otomatis memuat `.env.local`, sehingga koneksi asli bisa ikut terbaca. Setup test
 * menghapus skema `public` dan mengganti `auth.uid()`, jadi test hanya mau berjalan bila
 * URL dan `current_database()` sama-sama menunjuk `kenzo_test`, dicek sebelum menulis apa pun.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from "bun:test";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

describe.skipIf(!TEST_DATABASE_URL)("Integritas uang (PostgreSQL)", () => {
  let sessionUserId: string | null = USER_A;
  let db: typeof import("@/db").db;
  let t: typeof import("@/db/schema");
  let orm: typeof import("drizzle-orm");
  let savings: typeof import("../savings");
  let wishlistActions: typeof import("../wishlists");
  let monthActions: typeof import("../months");
  let txActions: typeof import("../transactions");
  let incomeActions: typeof import("../incomes");
  let exportActions: typeof import("../export");
  let settingsActions: typeof import("../settings");
  let liabilityActions: typeof import("../liabilities");
  let onboardingActions: typeof import("../onboarding");

  beforeAll(async () => {
    const testUrl = new URL(TEST_DATABASE_URL!);
    if (testUrl.pathname !== "/kenzo_test") {
      throw new Error(
        `TEST_DATABASE_URL wajib menunjuk database "kenzo_test", bukan "${testUrl.pathname.slice(1)}".`
      );
    }
    process.env.DATABASE_URL = TEST_DATABASE_URL;

    mock.module("next/cache", () => ({ revalidatePath: () => {} }));
    mock.module("@/lib/queries/auth", () => ({
      getCachedUserId: async () => sessionUserId,
    }));

    orm = await import("drizzle-orm");
    t = await import("@/db/schema");
    ({ db } = await import("@/db"));

    const [row] = await db.execute(orm.sql`select current_database() as name`);
    if (row?.name !== "kenzo_test") {
      throw new Error(`Database uji harus "kenzo_test", bukan "${row?.name}".`);
    }

    // Tiruan minimal objek bawaan Supabase yang dirujuk migrasi RLS.
    await db.execute(orm.sql`drop schema if exists public cascade`);
    await db.execute(orm.sql`drop schema if exists drizzle cascade`);
    await db.execute(orm.sql`create schema public`);
    await db.execute(orm.sql`create schema if not exists auth`);
    await db.execute(orm.sql`do $$ begin create role authenticated; exception when duplicate_object then null; end $$`);
    await db.execute(orm.sql`create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$`);
    await db.execute(orm.sql`grant usage on schema auth to authenticated`);

    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db, { migrationsFolder: "src/db/migrations" });
    await db.execute(orm.sql`grant usage on schema public to authenticated`);
    await db.execute(orm.sql`grant select, insert, update, delete on all tables in schema public to authenticated`);

    savings = await import("../savings");
    wishlistActions = await import("../wishlists");
    monthActions = await import("../months");
    txActions = await import("../transactions");
    incomeActions = await import("../incomes");
    exportActions = await import("../export");
    settingsActions = await import("../settings");
    liabilityActions = await import("../liabilities");
    onboardingActions = await import("../onboarding");
  });

  beforeEach(async () => {
    sessionUserId = USER_A;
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
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  const account = async (userId = USER_A) =>
    (await db.select().from(t.savingsAccount).where(orm.eq(t.savingsAccount.userId, userId)))[0];

  async function seedMonth(income = 2_000_000) {
    const [month] = await db
      .insert(t.months)
      .values({ userId: USER_A, name: "Januari 2026", year: 2026, monthIndex: 1 })
      .returning();
    await db.insert(t.incomes).values({
      monthId: month.id,
      userId: USER_A,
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

  const expense = (categoryId: string, amount: number) => ({
    categoryId,
    amount,
    date: "2026-01-10",
    description: "Belanja",
    method: "qris" as const,
  });

  describe("siklus gajian tanggal 28", () => {
    const create = (input: { year: number; monthIndex: number; startDate?: string }) =>
      monthActions.createMonthlyCycle({
        ...input,
        baseSalary: 2_000_000,
        rolloverSavings: true,
        allowUnclosedPrevious: true,
      });
    const freeCategoryOf = async (monthId: string) =>
      (
        await db
          .select()
          .from(t.budgetCategories)
          .where(orm.eq(t.budgetCategories.monthId, monthId))
      ).find((c) => c.group === "uang_bebas_tabungan")!;

    it("mencatat belanja 29 Januari ke siklus Februari setelah gajian 28 Januari", async () => {
      const { category: januaryFree } = await seedMonth();
      const saved = await settingsActions.updateFinanceDefaults({
        defaultBaseSalary: 2_000_000,
        emergencyFundTarget: 0,
        payday: 28,
      });
      expect(saved.success).toBe(true);

      const february = await create({ year: 2026, monthIndex: 2 });
      if (!february.success) throw new Error(february.error);
      const [month] = await db
        .select()
        .from(t.months)
        .where(orm.eq(t.months.id, february.data.monthId));
      const [salary] = await db
        .select()
        .from(t.incomes)
        .where(orm.eq(t.incomes.monthId, month.id));
      expect([month.startDate, salary.date]).toEqual(["2026-01-28", "2026-01-28"]);

      const free = await freeCategoryOf(month.id);
      const on = (categoryId: string, date: string) =>
        txActions.createTransaction({ ...expense(categoryId, 10_000), date });
      expect((await on(free.id, "2026-01-29")).success).toBe(true);
      expect((await on(januaryFree.id, "2026-01-29")).success).toBe(false);
      expect((await on(januaryFree.id, "2026-01-28")).success).toBe(true);
      expect((await on(free.id, "2026-01-27")).success).toBe(false);

      const list = await monthActions.getAllMonths();
      if (!list.success) throw new Error(list.error);
      expect(list.data.map((m) => [m.cycle?.startDate, m.cycle?.endDate])).toEqual([
        ["2026-01-28", "2026-02-27"],
        ["2026-01-01", "2026-01-27"],
      ]);
      const active = await monthActions.getActiveMonth();
      expect(active.success && active.data?.cycle).toEqual(list.data[0].cycle!);
    });

    it("membuat siklus pertama onboarding sesuai tanggal gajian", async () => {
      const { getJakartaToday, resolveCurrentCycle } = await import("@/lib/month-cycle");
      const result = await onboardingActions.completeOnboarding({
        defaultBaseSalary: 5_000_000,
        payday: 28,
        emergencyFundTarget: 0,
        initialFreeSavings: 0,
        initialEmergencyFund: 0,
        budgetTemplates: [],
        liabilities: [],
        createInitialMonth: true,
      });
      expect(result.success).toBe(true);

      const expected = resolveCurrentCycle(getJakartaToday(), 28);
      const [user] = await db.select().from(t.users).where(orm.eq(t.users.id, USER_A));
      const userMonths = await db.select().from(t.months).where(orm.eq(t.months.userId, USER_A));
      const [salary] = await db.select().from(t.incomes).where(orm.eq(t.incomes.userId, USER_A));
      expect(user.payday).toBe(28);
      expect(userMonths).toHaveLength(1);
      expect(userMonths[0]).toMatchObject({
        year: expected.year,
        monthIndex: expected.monthIndex,
        startDate: expected.cycle.startDate,
      });
      expect(salary.date).toBe(expected.cycle.startDate);
    });

    it("memakai tanggal mulai pilihan pengguna dan menolak yang tidak wajar", async () => {
      await seedMonth();
      await db.update(t.users).set({ payday: 28 }).where(orm.eq(t.users.id, USER_A));
      expect((await create({ year: 2026, monthIndex: 2, startDate: "2026-03-20" })).success).toBe(false);
      const early = await create({ year: 2026, monthIndex: 2, startDate: "2026-01-26" });
      expect(early.success).toBe(true);
    });

    it("membayar cicilan dengan tanggal bawaan yang sah pada siklus gajian", async () => {
      await seedMonth();
      await db.update(t.users).set({ payday: 28 }).where(orm.eq(t.users.id, USER_A));
      const [liability] = await db
        .insert(t.liabilities)
        .values({ userId: USER_A, name: "HP", totalAmount: 600_000, monthlyPayment: 200_000, totalMonths: 3 })
        .returning();
      const february = await create({ year: 2026, monthIndex: 2 });
      if (!february.success) throw new Error(february.error);
      const paid = await liabilityActions.recordInstallmentPayment({
        liabilityId: liability.id,
        monthId: february.data.monthId,
        amount: 200_000,
        method: "transfer",
        isExtraPayment: false,
      });
      if (!paid.success) throw new Error(paid.error);
      const [tx] = await db.select().from(t.transactions);
      expect(tx.date).toBe("2026-01-28");
    });
  });

  describe("identitas sesi", () => {
    it("menolak userId milik orang lain pada aksi tulis dan ekspor", async () => {
      const results = await Promise.all([
        savings.topUpFreeSavings(500_000, USER_B),
        savings.transferToEmergencyFund(USER_B, 100_000),
        exportActions.exportFinancialData(USER_B, "json"),
        monthActions.getAllMonths(USER_B),
      ]);
      expect(results.map((r) => r.success)).toEqual([false, false, false, false]);
      expect((await account(USER_B)).balance).toBe(1_000_000);
    });

    it("menolak semua akses tanpa sesi walaupun userId dikirim", async () => {
      sessionUserId = null;
      const res = await exportActions.exportFinancialData(USER_A, "json");
      expect(res.success).toBe(false);
    });

    it("tetap melayani pemilik sesi", async () => {
      expect((await savings.topUpFreeSavings(1_000)).success).toBe(true);
      expect((await exportActions.exportFinancialData("json")).success).toBe(true);
    });
  });

  describe("aksi bersamaan", () => {
    it("menjumlahkan seluruh top up tanpa ada yang tertimpa", async () => {
      await Promise.all(
        Array.from({ length: 8 }, () => savings.topUpFreeSavings(100_000))
      );
      expect((await account()).balance).toBe(1_800_000);
    });

    it("tidak menciptakan uang saat top up, dana darurat, dan wishlist berbarengan", async () => {
      const [wish] = await db
        .insert(t.wishlists)
        .values({ userId: USER_A, name: "Laptop", targetAmount: 5_000_000 })
        .returning();
      await Promise.all([
        savings.topUpFreeSavings(500_000),
        savings.transferToEmergencyFund(200_000),
        wishlistActions.allocateSavings({
          wishlistId: wish.id,
          amount: 300_000,
          direction: "deposit",
        }),
      ]);
      const acc = await account();
      const [saved] = await db.select().from(t.wishlists);
      expect([acc.balance, acc.emergencyFundBalance, saved.savedAmount]).toEqual([
        1_000_000, 200_000, 300_000,
      ]);
    });

    it("menolak penarikan wishlist ganda yang melebihi dana terkumpul", async () => {
      const [wish] = await db
        .insert(t.wishlists)
        .values({ userId: USER_A, name: "Laptop", targetAmount: 900_000, savedAmount: 300_000 })
        .returning();
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          wishlistActions.withdrawFromWishlist(wish.id, 300_000)
        )
      );
      expect(results.filter((r) => r.success)).toHaveLength(1);
      expect((await account()).balance).toBe(1_300_000);
    });

    it("menyapu sisa kas tepat satu kali saat tutup buku terkirim ganda", async () => {
      const { month, category } = await seedMonth();
      await txActions.createTransaction(expense(category.id, 1_200_000));
      const results = await Promise.all(
        Array.from({ length: 5 }, () => monthActions.closeMonth({ monthId: month.id, surplusAction: "sweep_to_savings" }))
      );
      expect(results.filter((r) => r.success)).toHaveLength(1);
      expect((await account()).balance).toBe(1_800_000);
    });

    it("menarik kembali sweep tepat satu kali saat buka buku terkirim ganda", async () => {
      const { month } = await seedMonth();
      await monthActions.closeMonth(month.id);
      // Saldo dinaikkan agar guard saldo kurang tidak menutupi reversal ganda.
      await savings.topUpFreeSavings(20_000_000);
      expect((await account()).balance).toBe(23_000_000);
      const results = await Promise.all(
        Array.from({ length: 4 }, () => monthActions.reopenMonth(month.id))
      );
      expect(results.filter((r) => r.success)).toHaveLength(1);
      expect((await account()).balance).toBe(21_000_000);
    });

    it("selalu menyapu sesuai transaksi yang benar-benar tersimpan", async () => {
      const { month, category } = await seedMonth();
      await Promise.all([
        ...Array.from({ length: 6 }, () => txActions.createTransaction(expense(category.id, 100_000))),
        incomeActions.addIncome({
          monthId: month.id,
          source: "Freelance",
          amount: 250_000,
          date: "2026-01-12",
          isBaseSalary: false,
        }),
        monthActions.closeMonth(month.id),
      ]);
      const spent = (await db.select().from(t.transactions)).reduce((s, r) => s + r.amount, 0);
      const earned = (await db.select().from(t.incomes)).reduce((s, r) => s + r.amount, 0);
      expect((await account()).balance).toBe(1_000_000 + earned - spent);
    });

    it("mengurangi pembayaran cicilan satu kali saat hapus transaksi terkirim ganda", async () => {
      const { month } = await seedMonth();
      const [debt] = await db
        .insert(t.liabilities)
        .values({ userId: USER_A, name: "HP", totalAmount: 1_000_000, paidAmount: 500_000, monthlyPayment: 200_000 })
        .returning();
      const [cat] = await db
        .insert(t.budgetCategories)
        .values({ monthId: month.id, liabilityId: debt.id, name: "HP", group: "pos_wajib", targetBudget: 200_000 })
        .returning();
      const created = await txActions.createTransaction(expense(cat.id, 200_000));
      if (!created.success) throw new Error(created.error);
      const paid = async () => (await db.select().from(t.liabilities))[0].paidAmount;
      expect(await paid()).toBe(700_000);
      await Promise.all(Array.from({ length: 4 }, () => txActions.softDeleteTransaction(created.data.id)));
      expect(await paid()).toBe(500_000);
      await Promise.all(Array.from({ length: 4 }, () => txActions.restoreTransaction(created.data.id)));
      expect(await paid()).toBe(700_000);
    });
  });

  describe("idempotensi transaksi perangkat", () => {
    it("mencatat satu transaksi walau clientId yang sama dikirim berkali-kali", async () => {
      const { month, category } = await seedMonth();
      const payload = { ...expense(category.id, 25_000), clientId: crypto.randomUUID() };
      const results = await Promise.all(
        Array.from({ length: 5 }, () => txActions.createTransaction(payload))
      );
      expect(results.every((r) => r.success)).toBe(true);
      expect(await db.select().from(t.transactions)).toHaveLength(1);

      await monthActions.closeMonth(month.id);
      expect((await txActions.createTransaction(payload)).success).toBe(true);
      expect(await db.select().from(t.transactions)).toHaveLength(1);
    });

    it("tidak membocorkan transaksi orang lain lewat clientId", async () => {
      const { category } = await seedMonth();
      const payload = { ...expense(category.id, 25_000), clientId: crypto.randomUUID() };
      await txActions.createTransaction(payload);
      sessionUserId = USER_B;
      expect((await txActions.createTransaction(payload)).success).toBe(false);
    });
  });

  describe("gaji dan cicilan pada bulan baru", () => {
    it("membagi ulang gaji baru dan melaporkan kekurangan anggaran", async () => {
      const { month, category } = await seedMonth(4_000_000);
      await db.update(t.budgetCategories).set({ targetBudget: 1_000_000 }).where(orm.eq(t.budgetCategories.id, category.id));
      await db.insert(t.budgetCategories).values({ monthId: month.id, name: "Makan", group: "kebutuhan", targetBudget: 3_000_000 });
      const targets = async (monthId: string) =>
        (await db.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.monthId, monthId)))
          .map((c) => [c.name, c.targetBudget]);

      const naik = await monthActions.createMonthlyCycle({ year: 2026, monthIndex: 2, baseSalary: 5_000_000, rolloverSavings: true, allowUnclosedPrevious: true });
      if (!naik.success) throw new Error(naik.error);
      expect(naik.data.budgetShortfall).toBe(0);
      expect(await targets(naik.data.monthId)).toContainEqual(["Uang Bebas / Tabungan", 2_000_000]);

      const turun = await monthActions.createMonthlyCycle({ year: 2026, monthIndex: 3, baseSalary: 2_500_000, rolloverSavings: true, allowUnclosedPrevious: true });
      if (!turun.success) throw new Error(turun.error);
      expect(turun.data.budgetShortfall).toBe(500_000);
      expect(await targets(turun.data.monthId)).toContainEqual(["Uang Bebas / Tabungan", 0]);
    });
  });

  describe("cicilan (audit No 1–5)", () => {
    async function seedDebt(
      values: { totalAmount: number; monthlyPayment: number; paidAmount?: number },
      monthId?: string,
      targetBudget?: number
    ) {
      const [debt] = await db
        .insert(t.liabilities)
        .values({ userId: USER_A, name: "HP", ...values })
        .returning();
      if (!monthId) return { debt, cat: null };
      const [cat] = await db
        .insert(t.budgetCategories)
        .values({
          monthId,
          liabilityId: debt.id,
          name: "HP",
          group: "pos_wajib",
          targetBudget: targetBudget ?? values.monthlyPayment,
        })
        .returning();
      return { debt, cat };
    }
    const debtRow = async () => (await db.select().from(t.liabilities))[0];
    const pay = (liabilityId: string, amount: number, monthId?: string) =>
      liabilityActions.recordInstallmentPayment({
        liabilityId,
        amount,
        monthId,
        date: "2026-01-10",
        method: "transfer",
        isExtraPayment: false,
      });

    it("No 1: tombol bayar hanya menerima sisa cicilan setelah bayar sebagian", async () => {
      const { month } = await seedMonth();
      const { debt, cat } = await seedDebt({ totalAmount: 1_000_000, monthlyPayment: 200_000 }, month.id);
      expect((await txActions.createTransaction(expense(cat!.id, 100_000))).success).toBe(true);

      const full = await pay(debt.id, 200_000, month.id);
      expect(full.success).toBe(false);
      if (!full.success) expect(full.error).toContain("Bayar Ekstra");
      expect((await debtRow()).paidAmount).toBe(100_000);

      expect((await pay(debt.id, 100_000, month.id)).success).toBe(true);
      expect((await debtRow()).paidAmount).toBe(200_000);
      const spent = (await db.select().from(t.transactions)).reduce((s, r) => s + r.amount, 0);
      expect(spent).toBe(200_000);
      expect((await pay(debt.id, 1_000, month.id)).success).toBe(false);
    });

    it("No 2: ganti nama utang tidak mengubah target pos yang dibatasi sisa utang", async () => {
      const { month, category: free } = await seedMonth();
      await db.update(t.budgetCategories).set({ targetBudget: 1_950_000 }).where(orm.eq(t.budgetCategories.id, free.id));
      const { debt, cat } = await seedDebt(
        { totalAmount: 1_000_000, paidAmount: 950_000, monthlyPayment: 200_000 },
        month.id,
        50_000
      );
      const target = async (id: string) =>
        (await db.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.id, id)))[0];

      // Kartu selalu mengirim seluruh isian form, jadi angka lain ikut terkirim tanpa berubah.
      const renamed = await liabilityActions.updateLiability({
        liabilityId: debt.id,
        name: "HP Baru",
        totalAmount: 1_000_000,
        monthlyPayment: 200_000,
        totalMonths: 5,
        isSettled: false,
      });
      expect(renamed.success).toBe(true);
      expect(await target(cat!.id)).toMatchObject({ name: "HP Baru", targetBudget: 50_000 });
      expect((await target(free.id)).targetBudget).toBe(1_950_000);

      // Angka yang benar-benar berubah tetap dihitung ulang dengan rumus SC-05.
      expect((await liabilityActions.updateLiability({ liabilityId: debt.id, monthlyPayment: 30_000 })).success).toBe(true);
      expect((await target(cat!.id)).targetBudget).toBe(30_000);
      expect((await target(free.id)).targetBudget).toBe(1_970_000);
    });

    it("No 3: utang tetap bisa dihapus setelah transaksi pembayarannya dihapus", async () => {
      const { month } = await seedMonth();
      const { debt, cat } = await seedDebt({ totalAmount: 1_000_000, monthlyPayment: 200_000 }, month.id);
      const paid = await pay(debt.id, 200_000, month.id);
      if (!paid.success) throw new Error(paid.error);
      const [tx] = await db.select().from(t.transactions);
      expect((await txActions.softDeleteTransaction(tx.id)).success).toBe(true);
      const monthTotal = async () =>
        (await db.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.monthId, month.id)))
          .reduce((sum, c) => sum + c.targetBudget, 0);
      const totalBefore = await monthTotal();

      const removed = await liabilityActions.deleteLiability(debt.id);
      if (!removed.success) throw new Error(removed.error);
      expect(await db.select().from(t.liabilities)).toHaveLength(0);
      const [kept] = await db.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.id, cat!.id));
      // Tanpa transaksi aktif, kuota pos kembali ke Uang Bebas; total anggaran bulan tetap.
      expect(kept).toMatchObject({ liabilityId: null, isTemporary: true, targetBudget: 0 });
      expect(await monthTotal()).toBe(totalBefore);
      expect(await db.select().from(t.transactions)).toHaveLength(1);
    });

    it("No 4: bayar cicilan tanpa bulan ditolak tanpa menaikkan terbayar", async () => {
      const { debt } = await seedDebt({ totalAmount: 1_000_000, monthlyPayment: 200_000 });
      const res = await pay(debt.id, 200_000);
      expect(res.success).toBe(false);
      if (!res.success) expect(res.error).toBe("Buat bulan dulu sebelum mencatat pembayaran cicilan.");
      expect((await debtRow()).paidAmount).toBe(0);
      expect(await db.select().from(t.transactions)).toHaveLength(0);
    });

    it("No 5: memulihkan transaksi lama tidak membuat utang kelebihan bayar", async () => {
      const { month } = await seedMonth();
      const { debt } = await seedDebt({ totalAmount: 200_000, monthlyPayment: 200_000 }, month.id);
      const first = await pay(debt.id, 200_000, month.id);
      if (!first.success) throw new Error(first.error);
      const [firstTx] = await db.select().from(t.transactions);
      expect((await txActions.softDeleteTransaction(firstTx.id)).success).toBe(true);
      expect((await debtRow()).paidAmount).toBe(0);

      expect((await pay(debt.id, 200_000, month.id)).success).toBe(true);
      const undo = await txActions.restoreTransaction(firstTx.id);
      expect(undo.success).toBe(false);
      if (!undo.success) expect(undo.error).toContain("melebihi total utang");
      expect(await debtRow()).toMatchObject({ paidAmount: 200_000, isSettled: true });
      const [stillDeleted] = await db.select().from(t.transactions).where(orm.eq(t.transactions.id, firstTx.id));
      expect(stillDeleted.isDeleted).toBe(true);
    });

    it("No 21: Bayar Ekstra dan Analitik menghitung bonus seperti Dashboard", async () => {
      const { month, category: free } = await seedMonth(1_000_000);
      const { debt } = await seedDebt({ totalAmount: 5_000_000, monthlyPayment: 200_000 }, month.id);
      expect((await txActions.createTransaction(expense(free.id, 1_000_000))).success).toBe(true);
      await db.insert(t.incomes).values({
        monthId: month.id,
        userId: USER_A,
        source: "Bonus",
        amount: 3_000_000,
        date: "2026-01-05",
        isBaseSalary: false,
      });
      const extra = (amount: number) =>
        liabilityActions.recordInstallmentPayment({
          liabilityId: debt.id,
          amount,
          monthId: month.id,
          date: "2026-01-10",
          method: "transfer",
          isExtraPayment: true,
        });

      // Target dasar sudah habis; hanya bonus 3 jt yang menutup pembayaran ini.
      expect((await extra(1_000_000)).success).toBe(true);
      expect((await debtRow()).paidAmount).toBe(1_000_000);

      // Sisa efektif tinggal 2 jt, jadi 2,5 jt ditolak tanpa mengubah utang.
      expect((await extra(2_500_000)).success).toBe(false);
      expect((await debtRow()).paidAmount).toBe(1_000_000);

      const { getCategoryExpenseDistribution } = await import("@/lib/queries/analytics");
      const dist = await getCategoryExpenseDistribution(month.id, USER_A);
      if (!dist.success) throw new Error(dist.error);
      const freeItem = dist.data.find((item) => item.categoryId === free.id)!;
      expect(freeItem).toMatchObject({ amount: 2_000_000, target: 4_000_000 });
      expect(Math.round((freeItem.amount / freeItem.target) * 100)).toBe(50);
    });
  });

  describe("sisa kecil (PLANAUDITUANG F6)", () => {
    it("No 27: top up yang dikirim ulang dengan ID sama hanya menambah saldo sekali", async () => {
      const requestId = crypto.randomUUID();
      const results = await Promise.all(
        Array.from({ length: 3 }, () => savings.topUpFreeSavings(250_000, undefined, requestId))
      );
      expect(results.every((r) => r.success)).toBe(true);
      expect((await account()).balance).toBe(1_250_000);

      // ID milik pengguna lain tidak bisa dipakai ulang.
      sessionUserId = USER_B;
      expect((await savings.topUpFreeSavings(250_000, undefined, requestId)).success).toBe(false);
      expect((await account(USER_B)).balance).toBe(1_000_000);
    });

    it("No 44: hapus wishlist yang mengembalikan dana ikut mencatat snapshot hari ini", async () => {
      const [wish] = await db
        .insert(t.wishlists)
        .values({ userId: USER_A, name: "Laptop", targetAmount: 900_000, savedAmount: 300_000 })
        .returning();
      const removed = await wishlistActions.deleteWishlist(wish.id);
      if (!removed.success) throw new Error(removed.error);

      const snaps = await db
        .select()
        .from(t.savingsSnapshots)
        .where(orm.eq(t.savingsSnapshots.userId, USER_A));
      expect(snaps.at(-1)).toMatchObject({
        freeSavingsBalance: 1_300_000,
        deltaAmount: 300_000,
        sourceEvent: "wishlist_withdraw",
      });
    });

    it("No 46: tutup buku pilihan simpan melaporkan sapuan 0", async () => {
      const { month } = await seedMonth();
      const closed = await monthActions.closeMonth({ monthId: month.id, surplusAction: "keep" });
      if (!closed.success) throw new Error(closed.error);
      expect(closed.data.sweptAmount).toBe(0);
      expect((await account()).balance).toBe(1_000_000);
    });
  });

  describe("tanggal & siklus (PLANAUDITUANG F5)", () => {
    it("No 24: pemasukan di luar siklus ditolak saat dibuat dan diedit", async () => {
      const { month } = await seedMonth();
      const bonus = (date: string) =>
        incomeActions.addIncome({
          monthId: month.id,
          source: "Bonus",
          amount: 3_000_000,
          date,
          isBaseSalary: false,
        });

      expect((await bonus("2031-01-05")).success).toBe(false);
      expect((await bonus("2025-12-31")).success).toBe(false);
      const saved = await bonus("2026-01-01");
      if (!saved.success) throw new Error(saved.error);

      const moved = await incomeActions.updateIncome({ incomeId: saved.data.id, date: "2031-01-05", allowDeficit: false });
      expect(moved.success).toBe(false);
      const [row] = await db.select().from(t.incomes).where(orm.eq(t.incomes.id, saved.data.id));
      expect(row.date).toBe("2026-01-01");
    });

    it("No 25: transaksi offline yang siklusnya bergeser masuk ke pos bernama sama", async () => {
      const { month: january, category: januaryFree } = await seedMonth();
      const [february] = await db
        .insert(t.months)
        .values({ userId: USER_A, name: "Februari 2026", year: 2026, monthIndex: 2 })
        .returning();
      const [februaryFree] = await db
        .insert(t.budgetCategories)
        .values({
          monthId: february.id,
          name: januaryFree.name,
          group: "uang_bebas_tabungan",
          targetBudget: 2_000_000,
        })
        .returning();
      await monthActions.closeMonth(january.id);

      const offline = (date: string, clientId?: string) =>
        txActions.createTransaction({ ...expense(januaryFree.id, 25_000), date, clientId });

      // Tanpa clientId (bukan dari antrean perangkat) tetap ditolak seperti biasa.
      expect((await offline("2026-02-10")).success).toBe(false);

      const relocated = await offline("2026-02-10", crypto.randomUUID());
      if (!relocated.success) throw new Error(relocated.error);
      expect(relocated.data.categoryId).toBe(februaryFree.id);

      // Tidak ada siklus terbuka yang memuat tanggalnya: tetap gagal dengan pesan rentang.
      const orphan = await offline("2026-06-10", crypto.randomUUID());
      expect(orphan.success).toBe(false);
      if (!orphan.success) expect(orphan.error).toContain("Tanggal harus berada di siklus");
    });
  });

  describe("RLS dari migrasi ber-journal", () => {
    it("aktif di seluruh tabel publik", async () => {
      const rows = await db.execute(
        orm.sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`
      );
      expect(rows.map((r) => r.relname)).toEqual([]);
    });

    it("hanya memperlihatkan baris milik pengguna JWT", async () => {
      const visible = await db.transaction(async (tx) => {
        await tx.execute(orm.sql`select set_config('request.jwt.claim.sub', ${USER_A}, true)`);
        await tx.execute(orm.sql`set local role authenticated`);
        return tx.select().from(t.savingsAccount);
      });
      expect(visible.map((r) => r.userId)).toEqual([USER_A]);
    });
  });
});
