/**
 * Uji isolasi antar-akun di lapisan kode aplikasi (audit No 12 bagian kode dan No 43).
 *
 * Hari ini policy RLS `incomes`, `transactions`, dan `wishlist_allocations` hanya memeriksa
 * `user_id = auth.uid()`, sehingga akun B bisa menyisipkan baris ber-`user_id` B yang
 * menunjuk bulan, pos, atau wishlist milik A lewat Data API. `db.insert` langsung di sini
 * meniru sisipan itu. Aplikasi (koneksi Drizzle tanpa RLS) wajib tetap menyaring
 * `user_id` = pemilik, sehingga total, daftar, dan sapuan milik A tidak berubah.
 *
 * Dilewati tanpa `TEST_DATABASE_URL`; lihat `helpers/integration-env.ts` untuk cara menjalankan.
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  TEST_DATABASE_URL,
  USER_A,
  USER_B,
  account,
  asOtherUser,
  expense,
  resetTestUsers,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

describe.skipIf(!TEST_DATABASE_URL)("Isolasi antar-akun (PostgreSQL)", () => {
  let db: typeof import("@/db").db;
  let t: typeof import("@/db/schema");
  let orm: typeof import("drizzle-orm");
  let monthQueries: typeof import("@/lib/queries/months");
  let analyticsQueries: typeof import("@/lib/queries/analytics");
  let monthActions: typeof import("../months");
  let txActions: typeof import("../transactions");
  let incomeActions: typeof import("../incomes");
  let wishlistActions: typeof import("../wishlists");
  let liabilityActions: typeof import("../liabilities");
  let categoryActions: typeof import("../categories");
  let exportActions: typeof import("../export");

  beforeAll(async () => {
    ({ db, t, orm } = await setupIntegrationDb());
    monthQueries = await import("@/lib/queries/months");
    analyticsQueries = await import("@/lib/queries/analytics");
    monthActions = await import("../months");
    txActions = await import("../transactions");
    incomeActions = await import("../incomes");
    wishlistActions = await import("../wishlists");
    liabilityActions = await import("../liabilities");
    categoryActions = await import("../categories");
    exportActions = await import("../export");
  });

  beforeEach(resetTestUsers);

  /** Sisipan ala Data API: baris milik B yang menunjuk induk milik A. */
  const injectIncome = (monthId: string) =>
    db
      .insert(t.incomes)
      .values({ monthId, userId: USER_B, source: "Sisipan B", amount: 5_000_000, date: "2026-01-05", isBaseSalary: false })
      .returning();
  const injectTransaction = (categoryId: string, extra: { amount?: number; isDeleted?: boolean; updatedAt?: Date } = {}) =>
    db
      .insert(t.transactions)
      .values({ userId: USER_B, categoryId, amount: 700_000, date: "2026-01-06", description: "Sisipan B", method: "qris" as const, ...extra })
      .returning();

  const category = async (id: string) =>
    (await db.select().from(t.budgetCategories).where(orm.eq(t.budgetCategories.id, id)))[0];

  /** Utang `userId` beserta pos cicilan terbuka bertarget 200 rb di `monthId`. */
  async function seedLinkedDebt(monthId: string, freeId: string) {
    const [debt] = await db
      .insert(t.liabilities)
      .values({ userId: USER_A, name: "HP", totalAmount: 1_000_000, paidAmount: 0, monthlyPayment: 200_000 })
      .returning();
    const [cat] = await db
      .insert(t.budgetCategories)
      .values({ monthId, liabilityId: debt.id, name: "HP", group: "pos_wajib", targetBudget: 200_000, isTemporary: true })
      .returning();
    // ZBB: kuota pos cicilan diambil dari Uang Bebas.
    await db.update(t.budgetCategories).set({ targetBudget: 1_800_000 }).where(orm.eq(t.budgetCategories.id, freeId));
    return { debt, cat };
  }

  describe("baris sisipan akun lain tidak ikut dihitung", () => {
    it("Dashboard: total pemasukan, belanja, dan daftar bulan A tetap", async () => {
      const { month, category: free } = await seedMonth();
      expect((await txActions.createTransaction(expense(free.id, 300_000))).success).toBe(true);
      await injectIncome(month.id);
      await injectTransaction(free.id);

      for (const res of [await monthQueries.getMonthDetailById(month.id, USER_A), await monthQueries.getActiveMonth()]) {
        if (!res.success || !res.data) throw new Error("detail bulan A gagal dimuat");
        expect(res.data.totalIncome).toBe(2_000_000);
        expect(res.data.incomes.map((i) => i.amount)).toEqual([2_000_000]);
        expect(res.data.totalSpent).toBe(300_000);
        const freeRow = res.data.categories.find((c) => c.id === free.id)!;
        // Pemasukan non-gaji B tidak boleh menggelembungkan Dynamic Freedom Buffer A.
        expect(freeRow.targetBudget).toBe(2_000_000);
        expect((freeRow.transactions ?? []).every((tx) => tx.userId === USER_A)).toBe(true);
      }
    });

    it("tutup buku: sapuan ke tabungan A hanya dari pemasukan dan belanja A", async () => {
      const { month, category: free } = await seedMonth();
      expect((await txActions.createTransaction(expense(free.id, 500_000))).success).toBe(true);
      await injectIncome(month.id);
      await injectTransaction(free.id);

      const closed = await monthActions.closeMonth({ monthId: month.id, surplusAction: "sweep_to_savings" });
      expect(closed.success).toBe(true);
      expect((await account(USER_A)).balance).toBe(1_000_000 + 1_500_000);
      expect((await account(USER_B)).balance).toBe(1_000_000);
    });

    it("wishlist: riwayat alokasi yang dikembalikan aksi hanya milik A", async () => {
      const created = await wishlistActions.createWishlist({ name: "Sepeda", targetAmount: 1_000_000, icon: "bike" });
      if (!created.success) throw new Error(created.error);
      const wishId = created.data.id;
      await db.insert(t.wishlistAllocations).values({ wishlistId: wishId, userId: USER_B, amount: 999_000, notes: "Sisipan B" });

      const onlyA = (rows: Array<{ userId: string }>) => rows.every((r) => r.userId === USER_A);

      const allocated = await wishlistActions.allocateSavings(wishId, 100_000);
      if (!allocated.success) throw new Error(allocated.error);
      expect(allocated.data.allocations).toHaveLength(1);
      expect(onlyA(allocated.data.allocations)).toBe(true);

      const withdrawn = await wishlistActions.withdrawFromWishlist(wishId, 50_000);
      if (!withdrawn.success) throw new Error(withdrawn.error);
      expect(withdrawn.data.allocations).toHaveLength(2);
      expect(onlyA(withdrawn.data.allocations)).toBe(true);

      const updated = await wishlistActions.updateWishlist({ wishlistId: wishId, name: "Sepeda Baru" });
      if (!updated.success) throw new Error(updated.error);
      expect(updated.data.allocations).toHaveLength(2);
      expect(onlyA(updated.data.allocations)).toBe(true);

      const list = await wishlistActions.getWishlists();
      if (!list.success) throw new Error(list.error);
      expect(list.data.items[0].allocations).toHaveLength(2);
      expect(list.data.totalAllocatedToWishlists).toBe(50_000);
    });

    it("lunasi utang: sisa kuota pos cicilan A kembali ke Uang Bebas walau ada transaksi B", async () => {
      const { month, category: free } = await seedMonth();
      const { debt, cat } = await seedLinkedDebt(month.id, free.id);
      await injectTransaction(cat.id, { amount: 200_000 });

      const settled = await liabilityActions.updateLiability({ liabilityId: debt.id, isSettled: true });
      if (!settled.success) throw new Error(settled.error);
      expect((await category(free.id)).targetBudget).toBe(2_000_000);
      expect((await category(cat.id)).targetBudget).toBe(0);
    });

    it("hapus utang: transaksi aktif B tidak menahan kuota pos cicilan A", async () => {
      const { month, category: free } = await seedMonth();
      const { debt, cat } = await seedLinkedDebt(month.id, free.id);
      await injectTransaction(cat.id, { amount: 200_000 });

      const removed = await liabilityActions.deleteLiability(debt.id);
      if (!removed.success) throw new Error(removed.error);
      expect((await category(free.id)).targetBudget).toBe(2_000_000);
      // Pos tetap ada (FK RESTRICT oleh baris B) tetapi lepas tautan dan bertarget 0.
      expect(await category(cat.id)).toMatchObject({ liabilityId: null, targetBudget: 0 });
    });

    it("hapus pos: riwayat B tidak memicu jendela undo atau jumlah pindahan A", async () => {
      const { month } = await seedMonth();
      const created = await categoryActions.addCustomCategory({ monthId: month.id, name: "Jajan", icon: "wallet", group: "kebutuhan", targetBudget: 100_000, isTemporary: false, sortOrder: 0 });
      if (!created.success) throw new Error(created.error);
      await injectTransaction(created.data.id, { isDeleted: true, updatedAt: new Date() });
      await injectTransaction(created.data.id);

      const readHistory = () => db.select().from(t.transactions)
        .where(orm.eq(t.transactions.categoryId, created.data.id)).orderBy(t.transactions.id);
      const before = await readHistory();
      const deleted = await categoryActions.deleteCategory({ categoryId: created.data.id, mode: "permanent_delete" });
      expect(deleted.success).toBe(false);
      const disabled = await categoryActions.deleteCategory({ categoryId: created.data.id, mode: "deactivate_next_month" });
      expect(disabled.success).toBe(true);
      expect(await readHistory()).toEqual(before);
    });

    it("bulan A tidak bisa dibaca atau dipakai B lewat ID kiriman klien", async () => {
      const { month } = await seedMonth();
      const [injected] = await injectIncome(month.id);

      const distribution = await asOtherUser(() => analyticsQueries.getCategoryExpenseDistribution(month.id));
      expect(distribution).toEqual({ success: true, data: [] });
      const own = await analyticsQueries.getCategoryExpenseDistribution(month.id);
      expect(own.success && own.data.length).toBe(1);

      // Pemasukan B di bulan A diperlakukan tidak ada, jadi cek defisit tidak membaca pos A.
      const edited = await asOtherUser(() => incomeActions.updateIncome({ incomeId: injected.id, amount: 1, allowDeficit: false }));
      expect(edited).toEqual({ success: false, error: "Catatan pemasukan tidak ditemukan atau bukan milik akun Anda." });
      const removed = await asOtherUser(() => incomeActions.deleteIncome(injected.id));
      expect(removed).toEqual({ success: false, error: "Catatan pemasukan tidak ditemukan." });
    });
  });

  describe("No 43: tautan pos ke utang", () => {
    it("menolak utang milik akun lain seperti ID yang tidak ada", async () => {
      const { month } = await seedMonth();
      const [foreignDebt] = await db
        .insert(t.liabilities)
        .values({ userId: USER_B, name: "Utang B", totalAmount: 1_000_000, monthlyPayment: 100_000 })
        .returning();
      const add = (liabilityId: string) =>
        categoryActions.addCustomCategory({ monthId: month.id, name: "Cicilan", icon: "wallet", group: "pos_wajib", targetBudget: 0, liabilityId, isTemporary: false, sortOrder: 0 });

      const foreign = await add(foreignDebt.id);
      const missing = await add(crypto.randomUUID());
      expect(foreign).toEqual({ success: false, error: "Utang/cicilan tidak ditemukan." });
      expect(missing).toEqual(foreign);
      const linked = await db.select().from(t.budgetCategories).where(orm.isNotNull(t.budgetCategories.liabilityId));
      expect(linked).toHaveLength(0);
    });

    it("tetap menautkan pos ke utang milik sendiri", async () => {
      const { month } = await seedMonth();
      const [ownDebt] = await db
        .insert(t.liabilities)
        .values({ userId: USER_A, name: "Utang A", totalAmount: 1_000_000, monthlyPayment: 100_000 })
        .returning();

      const res = await categoryActions.addCustomCategory({ monthId: month.id, name: "Cicilan", icon: "wallet", group: "pos_wajib", targetBudget: 0, liabilityId: ownDebt.id, isTemporary: false, sortOrder: 0 });
      if (!res.success) throw new Error(res.error);
      expect(res.data.liabilityId).toBe(ownDebt.id);
    });
  });

  describe("No 29: Cadangan Data (JSON) menyertakan snapshot dan transaksi terhapus milik sendiri saja", () => {
    it("mengekspor savingsSnapshots dan transaksi isDeleted milik akun aktif tanpa data akun lain", async () => {
      const { category: catA } = await seedMonth();
      const activeTx = await txActions.createTransaction({
        ...expense(catA.id, 45_000),
        description: "Aktif A",
      });
      if (!activeTx.success) throw new Error(activeTx.error);
      const deletedTx = await txActions.createTransaction({
        ...expense(catA.id, 15_000),
        description: "Terhapus A",
      });
      if (!deletedTx.success) throw new Error(deletedTx.error);
      await txActions.softDeleteTransaction(deletedTx.data.id);

      const [snapA] = await db
        .insert(t.savingsSnapshots)
        .values({
          userId: USER_A,
          snapshotDate: "2026-01-15",
          freeSavingsBalance: 1_000_000,
          emergencyFundBalance: 0,
          totalBalance: 1_000_000,
          deltaAmount: 100_000,
          sourceEvent: "top_up",
        })
        .returning();

      const [snapB] = await db
        .insert(t.savingsSnapshots)
        .values({
          userId: USER_B,
          snapshotDate: "2026-01-15",
          freeSavingsBalance: 9_000_000,
          emergencyFundBalance: 0,
          totalBalance: 9_000_000,
          deltaAmount: 900_000,
          sourceEvent: "top_up",
        })
        .returning();
      const [foreignDeletedTx] = await injectTransaction(catA.id, { isDeleted: true });

      const exported = await exportActions.exportFinancialData("json");
      if (!exported.success) throw new Error(exported.error);
      const json = JSON.parse(exported.data.content) as {
        profile: { id: string } | null;
        savingsSnapshots: Array<{ id: string; userId: string }>;
        transactions: Array<{ id: string; userId: string; isDeleted: boolean }>;
      };

      expect(json.profile?.id).toBe(USER_A);
      expect(json.savingsSnapshots.map((s) => s.id)).toContain(snapA.id);
      expect(json.savingsSnapshots.map((s) => s.id)).not.toContain(snapB.id);
      expect(json.savingsSnapshots.every((s) => s.userId === USER_A)).toBe(true);

      const exportedTxIds = json.transactions.map((row) => row.id);
      expect(exportedTxIds).toContain(activeTx.data.id);
      expect(exportedTxIds).toContain(deletedTx.data.id);
      expect(exportedTxIds).not.toContain(foreignDeletedTx.id);
      expect(json.transactions.every((row) => row.userId === USER_A)).toBe(true);
      expect(json.transactions.find((row) => row.id === deletedTx.data.id)?.isDeleted).toBe(true);
    });
  });
});
