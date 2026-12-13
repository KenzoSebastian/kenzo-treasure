import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { ActionResponse } from "@/types";
import {
  TEST_DATABASE_URL,
  USER_A,
  expense,
  resetTestUsers,
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
  type IntegrationEnv,
} from "./helpers/integration-env";

function data<T>(result: ActionResponse<T>): T {
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe.skipIf(!TEST_DATABASE_URL)("F4 — pembayaran cicilan dan alokasi pos", () => {
  let db: IntegrationEnv["db"];
  let t: IntegrationEnv["t"];
  let eq: IntegrationEnv["orm"]["eq"];
  let liability: typeof import("../liabilities");
  let transaction: typeof import("../transactions");
  let categories: typeof import("../categories");
  let months: typeof import("../months");

  beforeAll(async () => {
    const env = await setupIntegrationDb();
    ({ db, t } = env);
    ({ eq } = env.orm);
    liability = await import("../liabilities");
    transaction = await import("../transactions");
    categories = await import("../categories");
    months = await import("../months");
  });
  beforeEach(resetTestUsers);

  async function createDebt(monthId: string, name: string, monthlyPayment: number, allocate = true) {
    return data(await liability.createLiability({
      monthId, name, icon: "credit-card", totalAmount: 300_000, monthlyPayment,
      paidAmount: 0, addToCurrentMonthBudget: allocate,
    }));
  }

  const pay = (liabilityId: string, monthId: string, amount: number, extra = false) =>
    liability.recordInstallmentPayment({
      liabilityId, monthId, amount, isExtraPayment: extra, date: "2026-01-10",
      method: "transfer", description: "Setoran Januari",
    });
  const linkedCategories = (id: string) =>
    db.select().from(t.budgetCategories).where(eq(t.budgetCategories.liabilityId, id));
  const category = async (id: string) =>
    (await db.select().from(t.budgetCategories).where(eq(t.budgetCategories.id, id)))[0];
  const debtRow = async (id: string) =>
    (await db.select().from(t.liabilities).where(eq(t.liabilities.id, id)))[0];

  it("bayar reguler, bayar ekstra, dan pengeluaran pos serentak melunasi pokok tepat sekali", async () => {
    const { month, category: free } = await seedMonth();
    const debt = await createDebt(month.id, "Laptop", 200_000);
    const [linked] = await linkedCategories(debt.id);
    const results = await Promise.all([
      pay(debt.id, month.id, 80_000),
      pay(debt.id, month.id, 100_000, true),
      transaction.createTransaction(expense(linked.id, 120_000)),
    ]);
    for (const result of results) expect(result).toMatchObject({ success: true });

    expect(await debtRow(debt.id)).toMatchObject({ paidAmount: 300_000, isSettled: true });
    const postings = await db.select({ categoryId: t.transactions.categoryId, amount: t.transactions.amount })
      .from(t.transactions).where(eq(t.transactions.isDeleted, false)).orderBy(t.transactions.amount);
    expect(postings).toEqual([
      { categoryId: linked.id, amount: 80_000 },
      { categoryId: free.id, amount: 100_000 },
      { categoryId: linked.id, amount: 120_000 },
    ]);
    expect((await category(free.id)).targetBudget).toBe(1_800_000);
    expect((await category(linked.id)).targetBudget).toBe(200_000);
  });

  it("dua pembayaran pertama membuat satu pos dan mengalokasikan satu kuota bulanan", async () => {
    const { month, category: free } = await seedMonth();
    const debt = await createDebt(month.id, "Tablet", 200_000, false);
    const results = await runConcurrently(2, () => pay(debt.id, month.id, 50_000));
    for (const result of results) data(result);

    const linked = await linkedCategories(debt.id);
    expect(linked).toHaveLength(1);
    expect(linked[0].targetBudget).toBe(200_000);
    expect((await category(free.id)).targetBudget).toBe(1_800_000);
    expect((await debtRow(debt.id)).paidAmount).toBe(100_000);
    const payments = await db.select({ amount: t.transactions.amount })
      .from(t.transactions).where(eq(t.transactions.categoryId, linked[0].id));
    expect(payments).toEqual([{ amount: 50_000 }, { amount: 50_000 }]);
  });

  it("pembayaran pada dua bulan terbuka masuk ke pos masing-masing dan melunasi satu utang", async () => {
    const { month: jan, category: free } = await seedMonth();
    const debt = await createDebt(jan.id, "Laptop", 150_000);
    const [janCategory] = await linkedCategories(debt.id);
    const [feb] = await db.insert(t.months).values({
      userId: USER_A, name: "Februari 2026", year: 2026, monthIndex: 2,
    }).returning();
    const [febCategory] = await db.insert(t.budgetCategories).values({
      monthId: feb.id, liabilityId: debt.id, name: debt.name, group: "pos_wajib",
      targetBudget: 150_000, isTemporary: false,
    }).returning();

    const [regular, expenseInFeb] = await Promise.all([
      pay(debt.id, jan.id, 150_000),
      transaction.createTransaction({ ...expense(febCategory.id, 150_000), date: "2026-02-10" }),
    ]);
    data(regular);
    data(expenseInFeb);
    expect(await debtRow(debt.id)).toMatchObject({ paidAmount: 300_000, isSettled: true });
    for (const id of [janCategory.id, febCategory.id]) {
      expect(await category(id)).toMatchObject({ targetBudget: 150_000, isTemporary: true });
      const postings = await db.select({ amount: t.transactions.amount }).from(t.transactions)
        .where(eq(t.transactions.categoryId, id));
      expect(postings).toEqual([{ amount: 150_000 }]);
    }
    expect((await category(free.id)).targetBudget).toBe(1_850_000);
  });

  it("alokasi utang baru, edit dan hapus utang, serta hapus pos serentak menjaga anggaran bulan", async () => {
    const { month, category: free } = await seedMonth();
    const keep = await createDebt(month.id, "Laptop", 150_000);
    const remove = await createDebt(month.id, "Tablet", 125_000);
    const travel = data(await categories.addCustomCategory({
      monthId: month.id, name: "Transportasi", icon: "wallet", group: "kebutuhan",
      targetBudget: 100_000, isTemporary: false, sortOrder: 0,
    }));
    const [created, updated, deletedDebt, deletedCategory] = await Promise.all([
      createDebt(month.id, "Sepeda", 75_000),
      liability.updateLiability({ liabilityId: keep.id, monthlyPayment: 225_000 }),
      liability.deleteLiability(remove.id),
      categories.deleteCategory(travel.id),
    ]);
    expect(data(updated).monthlyPayment).toBe(225_000);
    expect(data(deletedDebt).reallocatedAmount).toBe(125_000);
    expect(data(deletedCategory).reallocatedBudget).toBe(100_000);
    expect(await debtRow(remove.id)).toBeUndefined();
    const budgets = await db.select({
      id: t.budgetCategories.id, debt: t.budgetCategories.liabilityId, target: t.budgetCategories.targetBudget,
    }).from(t.budgetCategories).where(eq(t.budgetCategories.monthId, month.id)).orderBy(t.budgetCategories.targetBudget);
    expect(budgets).toEqual([
      { id: expect.any(String), debt: created.id, target: 75_000 },
      { id: expect.any(String), debt: keep.id, target: 225_000 },
      { id: free.id, debt: null, target: 1_700_000 },
    ]);
  });

  for (const extra of [false, true]) {
    it(`Undo pembayaran ${extra ? "ekstra" : "reguler"} sesudah hapus utang menjaga kuota dan riwayat`, async () => {
      const { month, category: free } = await seedMonth();
      const debt = await createDebt(month.id, "Laptop", 200_000);
      const [linked] = await linkedCategories(debt.id);
      data(await pay(debt.id, month.id, 80_000, extra));
      const [payment] = await db.select().from(t.transactions);
      data(await transaction.softDeleteTransaction(payment.id));
      expect((await debtRow(debt.id)).paidAmount).toBe(0);
      expect(data(await liability.deleteLiability(debt.id)).reallocatedAmount).toBe(200_000);

      const undo = await transaction.restoreTransaction(payment.id);
      expect(undo).toMatchObject({ success: false, error: expect.stringContaining("sudah dihapus") });
      expect(await debtRow(debt.id)).toBeUndefined();
      expect((await category(free.id)).targetBudget).toBe(2_000_000);
      if (extra) expect(await category(linked.id)).toBeUndefined();
      else expect(await category(linked.id)).toMatchObject({ liabilityId: null, targetBudget: 0 });
      const rows = await db.select().from(t.transactions);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id: payment.id, isDeleted: true, amount: 80_000 });
    });
  }

  it("rename sesudah lunas lewat Bayar Ekstra mempertahankan kuota pos yang belum terpakai", async () => {
    const { month, category: free } = await seedMonth();
    const debt = await createDebt(month.id, "Laptop", 200_000);
    const [linked] = await linkedCategories(debt.id);
    data(await pay(debt.id, month.id, 50_000));
    data(await pay(debt.id, month.id, 250_000, true));
    expect(await debtRow(debt.id)).toMatchObject({ isSettled: true, paidAmount: 300_000 });

    data(await liability.updateLiability({
      liabilityId: debt.id, name: "Laptop kantor", isSettled: true,
      totalAmount: 300_000, monthlyPayment: 200_000,
    }));
    expect(await category(linked.id)).toMatchObject({ name: "Laptop kantor", targetBudget: 200_000 });
    expect((await category(free.id)).targetBudget).toBe(1_800_000);
    expect(await debtRow(debt.id)).toMatchObject({ name: "Laptop kantor", isSettled: true, paidAmount: 300_000 });
  });

  it("Undo Bayar Ekstra ditolak jika sisa Uang Bebas sudah tidak mencukupi", async () => {
    const { month, category: free } = await seedMonth();
    const debt = await createDebt(month.id, "Laptop", 200_000);
    data(await pay(debt.id, month.id, 200_000, true));
    const [payment] = await db.select().from(t.transactions);
    data(await transaction.softDeleteTransaction(payment.id));

    // Target Uang Bebas tinggal 1.800.000; habiskan 1.700.000 sehingga sisa 100.000 < 200.000.
    data(await transaction.createTransaction(expense(free.id, 1_700_000)));

    const undo = await transaction.restoreTransaction(payment.id);
    expect(undo).toMatchObject({ success: false, error: expect.stringContaining("Uang Bebas tidak cukup") });
    const [paymentAfter] = await db.select().from(t.transactions).where(eq(t.transactions.id, payment.id));
    expect(paymentAfter.isDeleted).toBe(true);
    expect((await debtRow(debt.id)).paidAmount).toBe(0);
  });

  it("createMonthlyCycle serentak dengan updateLiability memakai nominal cicilan konsisten di bulan baru", async () => {
    const { month: jan } = await seedMonth();
    const debt = data(await liability.createLiability({
      monthId: jan.id, name: "Laptop", icon: "credit-card",
      totalAmount: 1_000_000, monthlyPayment: 200_000, paidAmount: 0, addToCurrentMonthBudget: true,
    }));

    const [createdMonth, updatedDebt] = await Promise.all([
      months.createMonthlyCycle({
        year: 2026, monthIndex: 2, baseSalary: 2_000_000, rolloverSavings: true, allowUnclosedPrevious: true,
      }),
      liability.updateLiability({ liabilityId: debt.id, monthlyPayment: 350_000 }),
    ]);

    const feb = data(createdMonth);
    expect(data(updatedDebt).monthlyPayment).toBe(350_000);
    const febCats = await db.select({
      liabilityId: t.budgetCategories.liabilityId,
      group: t.budgetCategories.group,
      targetBudget: t.budgetCategories.targetBudget,
    }).from(t.budgetCategories).where(eq(t.budgetCategories.monthId, feb.monthId));

    expect(febCats.find((c) => c.liabilityId === debt.id)?.targetBudget).toBe(350_000);
    expect(febCats.find((c) => c.group === "uang_bebas_tabungan")?.targetBudget).toBe(1_650_000);
  });

  it("Undo belanja biasa pada pos sementara bertarget nol tetap berhasil setelah reorderCategories", async () => {
    const { month, category: free } = await seedMonth();
    const jajan = data(await categories.addCustomCategory({
      monthId: month.id, name: "Jajan", icon: "wallet", group: "kebutuhan",
      targetBudget: 100_000, isTemporary: false, sortOrder: 0,
    }));
    const spent = data(await transaction.createTransaction(expense(jajan.id, 40_000)));
    data(await categories.deleteCategory({ categoryId: jajan.id, mode: "deactivate_next_month" }));
    data(await transaction.softDeleteTransaction(spent.id));
    data(await categories.reorderCategories([jajan.id, free.id]));

    const restored = data(await transaction.restoreTransaction(spent.id));
    expect(restored.isDeleted).toBe(false);
  });

  it("tag [ref:liability:...] pada deskripsi transaksi biasa dihapus dan tidak mengubah saldo utang", async () => {
    const { month, category: free } = await seedMonth();
    const debt = await createDebt(month.id, "Laptop", 200_000);

    const saved = data(await transaction.createTransaction({
      ...expense(free.id, 50_000),
      description: `Kopi [ref:liability:${debt.id}]`,
    }));
    expect(saved.description).toBe("Kopi");

    data(await transaction.softDeleteTransaction(saved.id));
    expect((await debtRow(debt.id)).paidAmount).toBe(0);
    data(await transaction.restoreTransaction(saved.id));
    expect((await debtRow(debt.id)).paidAmount).toBe(0);
  });
});
