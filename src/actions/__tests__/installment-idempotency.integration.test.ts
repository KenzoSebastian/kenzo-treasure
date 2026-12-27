/**
 * Uji integrasi PostgreSQL untuk idempotensi pembayaran cicilan & Bayar Ekstra
 * (PLANINTEGRITASUANG F4: B6, R3, R4).
 *
 * Dilewati secara default tanpa `TEST_DATABASE_URL` (harus menunjuk `kenzo_test`).
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { ActionResponse } from "@/types";
import {
  TEST_DATABASE_URL,
  USER_A,
  USER_B,
  asOtherUser,
  expense,
  resetTestUsers,
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
  type IntegrationEnv,
} from "./helpers/integration-env";

function unwrap<T>(result: ActionResponse<T>): T {
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe.skipIf(!TEST_DATABASE_URL)(
  "F4 — idempotensi bayar cicilan & Bayar Ekstra (PostgreSQL)",
  () => {
    let db: IntegrationEnv["db"];
    let t: IntegrationEnv["t"];
    let orm: IntegrationEnv["orm"];
    let liabilityActions: typeof import("../liabilities");
    let txActions: typeof import("../transactions");

    beforeAll(async () => {
      const env = await setupIntegrationDb();
      ({ db, t, orm } = env);
      liabilityActions = await import("../liabilities");
      txActions = await import("../transactions");
    });

    beforeEach(resetTestUsers);

    async function createDebt(params: {
      monthId: string;
      name: string;
      totalAmount: number;
      monthlyPayment: number;
      paidAmount?: number;
      allocate?: boolean;
      userId?: string;
    }) {
      return unwrap(
        await liabilityActions.createLiability(
          {
            monthId: params.monthId,
            name: params.name,
            icon: "credit-card",
            totalAmount: params.totalAmount,
            monthlyPayment: params.monthlyPayment,
            paidAmount: params.paidAmount ?? 0,
            addToCurrentMonthBudget: params.allocate ?? true,
          },
          params.userId
        )
      );
    }

    const debtRow = async (id: string) =>
      (
        await db
          .select()
          .from(t.liabilities)
          .where(orm.eq(t.liabilities.id, id))
      )[0];

    const categoryRow = async (id: string) =>
      (
        await db
          .select()
          .from(t.budgetCategories)
          .where(orm.eq(t.budgetCategories.id, id))
      )[0];

    const linkedCategories = (liabilityId: string) =>
      db
        .select()
        .from(t.budgetCategories)
        .where(orm.eq(t.budgetCategories.liabilityId, liabilityId));

    const activeTransactionsForCategory = (categoryId: string) =>
      db
        .select()
        .from(t.transactions)
        .where(
          orm.and(
            orm.eq(t.transactions.categoryId, categoryId),
            orm.eq(t.transactions.isDeleted, false)
          )
        );

    it("kirim ulang dengan clientId sama untuk bayar reguler penuh, bayar sebagian, dan Bayar Ekstra hanya mencatat sekali dan menandai isReplay", async () => {
      const { month, category: free } = await seedMonth(2_000_000);

      // 1. Bayar reguler penuh (pos sudah ada)
      const debtFull = await createDebt({
        monthId: month.id,
        name: "Laptop Kerja",
        totalAmount: 600_000,
        monthlyPayment: 200_000,
      });
      const [fullCat] = await linkedCategories(debtFull.id);
      const fullClientId = crypto.randomUUID();

      const firstFull = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtFull.id,
        monthId: month.id,
        amount: 200_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: fullClientId,
      });
      expect(firstFull.success).toBe(true);
      if (firstFull.success) {
        expect(firstFull.isReplay).toBeUndefined();
        expect(firstFull.data.paidAmount).toBe(200_000);
        expect(firstFull.data.remainingAmount).toBe(400_000);
      }

      // Kirim ulang bayar reguler penuh: harus dijawab isReplay, bukan "sudah dibayar penuh"
      const replayFull = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtFull.id,
        monthId: month.id,
        amount: 200_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: fullClientId,
      });
      expect(replayFull.success).toBe(true);
      if (replayFull.success) {
        expect(replayFull.isReplay).toBe(true);
        expect(replayFull.data.paidAmount).toBe(200_000);
        expect(replayFull.data.remainingAmount).toBe(400_000);
      }

      const fullTxs = await activeTransactionsForCategory(fullCat.id);
      expect(fullTxs).toHaveLength(1);
      expect(fullTxs[0].id).toBe(fullClientId);
      expect((await debtRow(debtFull.id)).paidAmount).toBe(200_000);

      // 2. Bayar sebagian (termasuk auto-create pos cicilan) + cicilan lanjutan dengan clientId baru
      const debtPartial = await createDebt({
        monthId: month.id,
        name: "Tablet",
        totalAmount: 600_000,
        monthlyPayment: 200_000,
        allocate: false,
      });
      const partialClientId = crypto.randomUUID();

      const firstPartial = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtPartial.id,
        monthId: month.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-01-11",
        isExtraPayment: false,
        clientId: partialClientId,
      });
      expect(firstPartial.success).toBe(true);
      if (firstPartial.success) {
        expect(firstPartial.isReplay).toBeUndefined();
        expect(firstPartial.data.paidAmount).toBe(80_000);
      }

      const replayPartial = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtPartial.id,
        monthId: month.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-01-11",
        isExtraPayment: false,
        clientId: partialClientId,
      });
      expect(replayPartial.success).toBe(true);
      if (replayPartial.success) {
        expect(replayPartial.isReplay).toBe(true);
        expect(replayPartial.data.paidAmount).toBe(80_000);
      }

      const partialCats = await linkedCategories(debtPartial.id);
      expect(partialCats).toHaveLength(1);
      expect(await activeTransactionsForCategory(partialCats[0].id)).toHaveLength(1);
      // Uang Bebas: 2.000.000 - 200.000 (Laptop) - 200.000 (Tablet auto-create) = 1.600.000
      expect((await categoryRow(free.id)).targetBudget).toBe(1_600_000);

      // Pembayaran sebagian kedua dengan clientId baru tetap tercatat sah
      const secondPartialId = crypto.randomUUID();
      const secondPartial = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtPartial.id,
        monthId: month.id,
        amount: 120_000,
        method: "transfer",
        date: "2026-01-12",
        isExtraPayment: false,
        clientId: secondPartialId,
      });
      expect(secondPartial.success).toBe(true);
      if (secondPartial.success) {
        expect(secondPartial.isReplay).toBeUndefined();
        expect(secondPartial.data.paidAmount).toBe(200_000);
      }
      expect(await activeTransactionsForCategory(partialCats[0].id)).toHaveLength(2);

      // 3. Bayar Ekstra dengan clientId sama hanya memotong utang & Uang Bebas tepat sekali
      const extraClientId = crypto.randomUUID();
      const firstExtra = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtFull.id,
        monthId: month.id,
        amount: 150_000,
        method: "transfer",
        date: "2026-01-13",
        isExtraPayment: true,
        clientId: extraClientId,
      });
      expect(firstExtra.success).toBe(true);
      if (firstExtra.success) {
        expect(firstExtra.isReplay).toBeUndefined();
        expect(firstExtra.data.paidAmount).toBe(350_000);
      }

      const replayExtra = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtFull.id,
        monthId: month.id,
        amount: 150_000,
        method: "transfer",
        date: "2026-01-13",
        isExtraPayment: true,
        clientId: extraClientId,
      });
      expect(replayExtra.success).toBe(true);
      if (replayExtra.success) {
        expect(replayExtra.isReplay).toBe(true);
        expect(replayExtra.data.paidAmount).toBe(350_000);
        expect(replayExtra.data.remainingAmount).toBe(250_000);
      }

      const freeTxs = await activeTransactionsForCategory(free.id);
      expect(freeTxs).toHaveLength(1);
      expect(freeTxs[0].id).toBe(extraClientId);
      expect(freeTxs[0].amount).toBe(150_000);
      expect((await debtRow(debtFull.id)).paidAmount).toBe(350_000);

      // Bayar Ekstra kedua dengan clientId berbeda tetap dicatat sah
      const secondExtraId = crypto.randomUUID();
      const secondExtra = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtFull.id,
        monthId: month.id,
        amount: 100_000,
        method: "transfer",
        date: "2026-01-14",
        isExtraPayment: true,
        clientId: secondExtraId,
      });
      expect(secondExtra.success).toBe(true);
      if (secondExtra.success) {
        expect(secondExtra.isReplay).toBeUndefined();
        expect(secondExtra.data.paidAmount).toBe(450_000);
      }
      expect(await activeTransactionsForCategory(free.id)).toHaveLength(2);
    });

    it("R3: kirim ulang bayar reguler maupun Bayar Ekstra yang sudah melunasi utang tetap menjawab success & isReplay", async () => {
      // Skenario R3a: bayar reguler melunasi utang
      const { month, category: free } = await seedMonth(600_000);
      const debtRegular = await createDebt({
        monthId: month.id,
        name: "Printer",
        totalAmount: 200_000,
        monthlyPayment: 200_000,
      });
      const [regCat] = await linkedCategories(debtRegular.id);
      const regClientId = crypto.randomUUID();

      const payReg = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtRegular.id,
        monthId: month.id,
        amount: 200_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: regClientId,
      });
      expect(payReg.success).toBe(true);
      if (payReg.success) {
        expect(payReg.isReplay).toBeUndefined();
        expect(payReg.data.isSettled).toBe(true);
        expect(payReg.data.paidAmount).toBe(200_000);
        expect(payReg.data.remainingAmount).toBe(0);
      }

      const replayReg = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtRegular.id,
        monthId: month.id,
        amount: 200_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: regClientId,
      });
      expect(replayReg.success).toBe(true);
      if (replayReg.success) {
        expect(replayReg.isReplay).toBe(true);
        expect(replayReg.data.isSettled).toBe(true);
        expect(replayReg.data.paidAmount).toBe(200_000);
        expect(replayReg.data.remainingAmount).toBe(0);
      }
      expect(await activeTransactionsForCategory(regCat.id)).toHaveLength(1);
      expect(await debtRow(debtRegular.id)).toMatchObject({
        paidAmount: 200_000,
        isSettled: true,
      });

      // Skenario R3b: Bayar Ekstra melunasi utang sekaligus menghabiskan seluruh sisa Uang Bebas
      // Uang Bebas saat ini 400.000 (600.000 - 200.000 Printer). Buat utang baru 400.000 dengan
      // allocate: false sehingga Uang Bebas tepat 400.000; Bayar Ekstra 400.000 langsung melunasi
      // utang dan mengosongkan Uang Bebas menjadi 0.
      const debtExtra = await createDebt({
        monthId: month.id,
        name: "Monitor",
        totalAmount: 400_000,
        monthlyPayment: 200_000,
        allocate: false,
      });
      const extraClientId = crypto.randomUUID();

      const payExtra = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtExtra.id,
        monthId: month.id,
        amount: 400_000,
        method: "transfer",
        date: "2026-01-11",
        isExtraPayment: true,
        clientId: extraClientId,
      });
      expect(payExtra.success).toBe(true);
      if (payExtra.success) {
        expect(payExtra.isReplay).toBeUndefined();
        expect(payExtra.data.isSettled).toBe(true);
        expect(payExtra.data.paidAmount).toBe(400_000);
        expect(payExtra.data.remainingAmount).toBe(0);
      }

      // Kirim ulang: tidak boleh ditolak "sudah lunas" maupun "Uang Bebas tidak mencukupi"
      const replayExtra = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtExtra.id,
        monthId: month.id,
        amount: 400_000,
        method: "transfer",
        date: "2026-01-11",
        isExtraPayment: true,
        clientId: extraClientId,
      });
      expect(replayExtra.success).toBe(true);
      if (replayExtra.success) {
        expect(replayExtra.isReplay).toBe(true);
        expect(replayExtra.data.isSettled).toBe(true);
        expect(replayExtra.data.paidAmount).toBe(400_000);
        expect(replayExtra.data.remainingAmount).toBe(0);
      }

      const freeTxs = await activeTransactionsForCategory(free.id);
      expect(freeTxs).toHaveLength(1);
      expect(freeTxs[0].id).toBe(extraClientId);
      expect(await debtRow(debtExtra.id)).toMatchObject({
        paidAmount: 400_000,
        isSettled: true,
      });
    });

    it("R4: permintaan bayar reguler, auto-create pos, dan Bayar Ekstra bersamaan dengan clientId sama tercatat tepat sekali", async () => {
      const { month, category: free } = await seedMonth(2_000_000);

      // 1. Bayar reguler sebagian bersamaan (pos sudah ada)
      const debtReg = await createDebt({
        monthId: month.id,
        name: "Sepeda",
        totalAmount: 600_000,
        monthlyPayment: 200_000,
      });
      const [regCat] = await linkedCategories(debtReg.id);
      const regClientId = crypto.randomUUID();

      const regResults = await runConcurrently(4, () =>
        liabilityActions.recordInstallmentPayment({
          liabilityId: debtReg.id,
          monthId: month.id,
          amount: 80_000,
          method: "transfer",
          date: "2026-01-10",
          isExtraPayment: false,
          clientId: regClientId,
        })
      );

      for (const res of regResults) {
        expect(res.success).toBe(true);
        if (res.success) {
          expect(res.data.paidAmount).toBe(80_000);
        }
      }
      expect(regResults.filter((r) => r.success && r.isReplay === true)).toHaveLength(3);
      expect(regResults.filter((r) => r.success && !r.isReplay)).toHaveLength(1);
      expect(await activeTransactionsForCategory(regCat.id)).toHaveLength(1);
      expect((await debtRow(debtReg.id)).paidAmount).toBe(80_000);

      // 2. Bayar reguler auto-create pos + langsung melunasi utang (R3 + R4 bersamaan)
      const debtAuto = await createDebt({
        monthId: month.id,
        name: "Headphone",
        totalAmount: 200_000,
        monthlyPayment: 200_000,
        allocate: false,
      });
      const autoClientId = crypto.randomUUID();

      const autoResults = await runConcurrently(3, () =>
        liabilityActions.recordInstallmentPayment({
          liabilityId: debtAuto.id,
          monthId: month.id,
          amount: 200_000,
          method: "transfer",
          date: "2026-01-11",
          isExtraPayment: false,
          clientId: autoClientId,
        })
      );

      for (const res of autoResults) {
        expect(res.success).toBe(true);
        if (res.success) {
          expect(res.data.isSettled).toBe(true);
          expect(res.data.paidAmount).toBe(200_000);
        }
      }
      expect(autoResults.filter((r) => r.success && r.isReplay === true)).toHaveLength(2);
      expect(autoResults.filter((r) => r.success && !r.isReplay)).toHaveLength(1);
      const autoCats = await linkedCategories(debtAuto.id);
      expect(autoCats).toHaveLength(1);
      expect(await activeTransactionsForCategory(autoCats[0].id)).toHaveLength(1);
      expect((await categoryRow(free.id)).targetBudget).toBe(1_600_000);

      // 3. Bayar Ekstra bersamaan (melunasi sisa utang secara serentak)
      const debtExtra = await createDebt({
        monthId: month.id,
        name: "Keyboard",
        totalAmount: 250_000,
        monthlyPayment: 250_000,
        allocate: false,
      });
      const extraClientId = crypto.randomUUID();

      const extraResults = await runConcurrently(4, () =>
        liabilityActions.recordInstallmentPayment({
          liabilityId: debtExtra.id,
          monthId: month.id,
          amount: 250_000,
          method: "transfer",
          date: "2026-01-12",
          isExtraPayment: true,
          clientId: extraClientId,
        })
      );

      for (const res of extraResults) {
        expect(res.success).toBe(true);
        if (res.success) {
          expect(res.data.isSettled).toBe(true);
          expect(res.data.paidAmount).toBe(250_000);
        }
      }
      expect(extraResults.filter((r) => r.success && r.isReplay === true)).toHaveLength(3);
      expect(extraResults.filter((r) => r.success && !r.isReplay)).toHaveLength(1);
      const freeTxs = await activeTransactionsForCategory(free.id);
      expect(freeTxs).toHaveLength(1);
      expect(freeTxs[0].id).toBe(extraClientId);
      expect(await debtRow(debtExtra.id)).toMatchObject({
        paidAmount: 250_000,
        isSettled: true,
      });
    });

    it("menolak clientId milik akun lain, utang lain, nominal/mode berbeda, transaksi non-cicilan, atau sudah dihapus", async () => {
      const { month: monthA, category: freeA } = await seedMonth(2_000_000, USER_A);
      const { month: monthB } = await seedMonth(2_000_000, USER_B);

      const debtA1 = await createDebt({
        monthId: monthA.id,
        name: "Cicilan A1",
        totalAmount: 600_000,
        monthlyPayment: 200_000,
      });
      const debtA2 = await createDebt({
        monthId: monthA.id,
        name: "Cicilan A2",
        totalAmount: 600_000,
        monthlyPayment: 200_000,
      });
      const debtB = await asOtherUser(() =>
        createDebt({
          monthId: monthB.id,
          name: "Cicilan B",
          totalAmount: 600_000,
          monthlyPayment: 200_000,
          userId: USER_B,
        })
      );

      // Catat bayar sebagian pada A1
      const regClientId = crypto.randomUUID();
      unwrap(
        await liabilityActions.recordInstallmentPayment({
          liabilityId: debtA1.id,
          monthId: monthA.id,
          amount: 80_000,
          method: "transfer",
          date: "2026-01-10",
          isExtraPayment: false,
          clientId: regClientId,
        })
      );

      // 1. Akun lain (USER_B) memakai clientId milik USER_A -> ditolak
      const otherUserRes = await asOtherUser(() =>
        liabilityActions.recordInstallmentPayment(
          {
            liabilityId: debtB.id,
            monthId: monthB.id,
            amount: 80_000,
            method: "transfer",
            date: "2026-01-10",
            isExtraPayment: false,
            clientId: regClientId,
          },
          undefined,
          undefined,
          USER_B
        )
      );
      expect(otherUserRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtB.id)).paidAmount).toBe(0);

      // 2. Utang lain milik akun yang sama -> ditolak
      const otherDebtRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA2.id,
        monthId: monthA.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: regClientId,
      });
      expect(otherDebtRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtA2.id)).paidAmount).toBe(0);

      // 3. Nominal berbeda -> ditolak
      const diffAmountRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA1.id,
        monthId: monthA.id,
        amount: 100_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: regClientId,
      });
      expect(diffAmountRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtA1.id)).paidAmount).toBe(80_000);

      // 4. Mode pembayaran berbeda (reguler vs ekstra) -> ditolak
      const diffModeRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA1.id,
        monthId: monthA.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: true,
        clientId: regClientId,
      });
      expect(diffModeRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtA1.id)).paidAmount).toBe(80_000);

      // 4b. Bulan berbeda dengan clientId sama -> ditolak
      const [monthA2] = await db
        .insert(t.months)
        .values({ userId: USER_A, name: "Februari 2026", year: 2026, monthIndex: 2 })
        .returning();
      await db.insert(t.budgetCategories).values({
        monthId: monthA2.id,
        name: "Uang Bebas / Tabungan",
        group: "uang_bebas_tabungan",
        targetBudget: 2_000_000,
      });
      const diffMonthRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA1.id,
        monthId: monthA2.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-02-10",
        isExtraPayment: false,
        clientId: regClientId,
      });
      expect(diffMonthRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtA1.id)).paidAmount).toBe(80_000);

      // 5. clientId milik transaksi belanja biasa (bukan cicilan) -> ditolak
      const normalTxId = crypto.randomUUID();
      unwrap(
        await txActions.createTransaction({
          ...expense(freeA.id, 80_000),
          clientId: normalTxId,
        })
      );
      const nonInstallmentRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA1.id,
        monthId: monthA.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: true,
        clientId: normalTxId,
      });
      expect(nonInstallmentRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtA1.id)).paidAmount).toBe(80_000);

      // 6. Transaksi ber-clientId sudah di-soft-delete (isDeleted = true) -> ditolak
      unwrap(await txActions.softDeleteTransaction(regClientId));
      expect((await debtRow(debtA1.id)).paidAmount).toBe(0);

      const deletedReplayRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA1.id,
        monthId: monthA.id,
        amount: 80_000,
        method: "transfer",
        date: "2026-01-10",
        isExtraPayment: false,
        clientId: regClientId,
      });
      expect(deletedReplayRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });
      expect((await debtRow(debtA1.id)).paidAmount).toBe(0);
      const [stillDeleted] = await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.id, regClientId));
      expect(stillDeleted.isDeleted).toBe(true);

      // 7. Bayar Ekstra untuk A1, lalu utangnya dihapus -> kirim ulang ditolak minta muat ulang
      const extraClientId = crypto.randomUUID();
      unwrap(
        await liabilityActions.recordInstallmentPayment({
          liabilityId: debtA1.id,
          monthId: monthA.id,
          amount: 100_000,
          method: "transfer",
          date: "2026-01-11",
          isExtraPayment: true,
          clientId: extraClientId,
        })
      );
      // Utang lain tidak boleh mengklaim clientId Bayar Ekstra milik A1
      const otherDebtExtraRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA2.id,
        monthId: monthA.id,
        amount: 100_000,
        method: "transfer",
        date: "2026-01-11",
        isExtraPayment: true,
        clientId: extraClientId,
      });
      expect(otherDebtExtraRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });

      unwrap(await liabilityActions.deleteLiability(debtA1.id));
      const deletedDebtReplay = await liabilityActions.recordInstallmentPayment({
        liabilityId: debtA1.id,
        monthId: monthA.id,
        amount: 100_000,
        method: "transfer",
        date: "2026-01-11",
        isExtraPayment: true,
        clientId: extraClientId,
      });
      expect(deletedDebtReplay).toMatchObject({
        success: false,
        error: expect.stringContaining("Muat ulang"),
      });

      // 8. Konflik konkuren lintas akun dengan clientId sama: tepat 1 menang, 1 ditolak ramah
      const racingClientId = crypto.randomUUID();
      const [raceA, raceB] = await Promise.all([
        liabilityActions.recordInstallmentPayment({
          liabilityId: debtA2.id,
          monthId: monthA.id,
          amount: 50_000,
          method: "transfer",
          date: "2026-01-12",
          isExtraPayment: true,
          clientId: racingClientId,
        }),
        asOtherUser(() =>
          liabilityActions.recordInstallmentPayment(
            {
              liabilityId: debtB.id,
              monthId: monthB.id,
              amount: 50_000,
              method: "transfer",
              date: "2026-01-12",
              isExtraPayment: true,
              clientId: racingClientId,
            },
            undefined,
            undefined,
            USER_B
          )
        ),
      ]);
      const successes = [raceA, raceB].filter((r) => r.success);
      const failures = [raceA, raceB].filter((r) => !r.success);
      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      if (!failures[0].success) {
        expect(failures[0].error).toContain("Muat ulang");
        expect(failures[0].error).not.toContain("23505");
        expect(failures[0].error).not.toContain(racingClientId);
      }
    });

    it("mengabaikan kolom lama transactionId (tidak menentukan ID transaksi dan tidak membuka celah tanpa bulan)", async () => {
      const { month } = await seedMonth(2_000_000);
      const debt = await createDebt({
        monthId: month.id,
        name: "Handphone",
        totalAmount: 600_000,
        monthlyPayment: 200_000,
      });
      const [linkedCat] = await linkedCategories(debt.id);

      // 1. Tanpa monthId + transactionId lama tetap ditolak
      const noMonthRes = await liabilityActions.recordInstallmentPayment({
        liabilityId: debt.id,
        amount: 200_000,
        method: "transfer",
        isExtraPayment: false,
        transactionId: crypto.randomUUID(),
      });
      expect(noMonthRes).toMatchObject({
        success: false,
        error: expect.stringContaining("Buat bulan dulu"),
      });

      // 2. Dengan transactionId lama saja (tanpa clientId): ID transaksi di DB tetap acak
      const ignoredLegacyId = crypto.randomUUID();
      unwrap(
        await liabilityActions.recordInstallmentPayment({
          liabilityId: debt.id,
          monthId: month.id,
          amount: 100_000,
          method: "transfer",
          date: "2026-01-10",
          isExtraPayment: false,
          transactionId: ignoredLegacyId,
        })
      );

      const legacyLookup = await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.id, ignoredLegacyId));
      expect(legacyLookup).toHaveLength(0);

      const catTxs = await activeTransactionsForCategory(linkedCat.id);
      expect(catTxs).toHaveLength(1);
      expect(catTxs[0].id).not.toBe(ignoredLegacyId);

      // 3. Dengan transactionId lama + clientId baru: ID transaksi memakai clientId
      const ignoredLegacyId2 = crypto.randomUUID();
      const realClientId = crypto.randomUUID();
      unwrap(
        await liabilityActions.recordInstallmentPayment({
          liabilityId: debt.id,
          monthId: month.id,
          amount: 100_000,
          method: "transfer",
          date: "2026-01-11",
          isExtraPayment: false,
          transactionId: ignoredLegacyId2,
          clientId: realClientId,
        })
      );

      const byClientId = await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.id, realClientId));
      expect(byClientId).toHaveLength(1);

      const byIgnoredId2 = await db
        .select()
        .from(t.transactions)
        .where(orm.eq(t.transactions.id, ignoredLegacyId2));
      expect(byIgnoredId2).toHaveLength(0);
    });
  }
);
