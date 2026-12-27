/**
 * Uji integrasi PostgreSQL untuk idempotensi Dana Darurat & Tabungan Bebas
 * serta penghapusan baca ulang setelah commit (PLANINTEGRITASUANG F3: B4, B5, B8, R4).
 *
 * Dilewati secara default tanpa `TEST_DATABASE_URL` (harus menunjuk `kenzo_test`).
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  TEST_DATABASE_URL,
  USER_A,
  USER_B,
  account,
  asOtherUser,
  resetTestUsers,
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

describe.skipIf(!TEST_DATABASE_URL)(
  "Idempotensi Dana Darurat, Tabungan Bebas & Pengaturan (PostgreSQL)",
  () => {
    let db: typeof import("@/db").db;
    let t: typeof import("@/db/schema");
    let orm: typeof import("drizzle-orm");
    let savingsActions: typeof import("../savings");
    let settingsActions: typeof import("../settings");

    beforeAll(async () => {
      ({ db, t, orm } = await setupIntegrationDb());
      savingsActions = await import("../savings");
      settingsActions = await import("../settings");
    });

    beforeEach(resetTestUsers);

    async function seedFixedExpenseMonth() {
      const { month } = await seedMonth(4_000_000, USER_A);
      await db.insert(t.budgetCategories).values([
        {
          monthId: month.id,
          name: "Listrik & Tagihan",
          group: "pos_wajib",
          targetBudget: 1_500_000,
        },
        {
          monthId: month.id,
          name: "Makan & Bensin",
          group: "kebutuhan",
          targetBudget: 1_000_000,
        },
      ]);
      return month;
    }

    it("transferToEmergencyFund berurutan & bersamaan (R4) memindahkan uang tepat sekali, mengembalikan isReplay dan ringkasan identik", async () => {
      await seedFixedExpenseMonth();

      // 1. Kirim ulang berurutan dengan requestId yang sama
      const seqRequestId = crypto.randomUUID();
      const first = await savingsActions.transferToEmergencyFund({
        amount: 250_000,
        requestId: seqRequestId,
      });
      expect(first.success).toBe(true);
      if (!first.success) throw new Error(first.error);
      expect(first.isReplay).toBeUndefined();
      expect(first.data.freeSavingsBalance).toBe(750_000);
      expect(first.data.emergencyFundBalance).toBe(250_000);
      expect(first.data.totalVaultBalance).toBe(1_000_000);
      expect(first.data.monthlyFixedExpense).toBe(2_500_000);
      expect(first.data.safetyMonths).toBe(0.1);

      const second = await savingsActions.transferToEmergencyFund({
        amount: 250_000,
        requestId: seqRequestId,
      });
      expect(second.success).toBe(true);
      if (!second.success) throw new Error(second.error);
      expect(second.isReplay).toBe(true);
      expect(second.data.freeSavingsBalance).toBe(750_000);
      expect(second.data.emergencyFundBalance).toBe(250_000);
      expect(second.data.monthlyFixedExpense).toBe(2_500_000);
      expect(second.data.safetyMonths).toBe(0.1);

      // Verifikasi B4: hasil dalam transaksi 100% identik dengan getSavingsAccount
      const queried = await savingsActions.getSavingsAccount(USER_A);
      expect(queried.success).toBe(true);
      if (queried.success) {
        expect(first.data).toEqual(queried.data);
        expect(second.data).toEqual(queried.data);
      }

      // 2. Kirim ulang bersamaan (R4) dengan requestId yang sama
      const concurrentRequestId = crypto.randomUUID();
      const concurrentResults = await runConcurrently(5, () =>
        savingsActions.transferToEmergencyFund({
          amount: 300_000,
          requestId: concurrentRequestId,
        })
      );
      expect(concurrentResults.every((r) => r.success)).toBe(true);

      const replayCount = concurrentResults.filter(
        (r) => r.success && r.isReplay === true
      ).length;
      const freshCount = concurrentResults.filter(
        (r) => r.success && r.isReplay !== true
      ).length;
      expect(freshCount).toBe(1);
      expect(replayCount).toBe(4);

      for (const res of concurrentResults) {
        if (!res.success) continue;
        expect(res.data.freeSavingsBalance).toBe(450_000);
        expect(res.data.emergencyFundBalance).toBe(550_000);
      }

      const acc = await account(USER_A);
      expect(acc.balance).toBe(450_000);
      expect(acc.emergencyFundBalance).toBe(550_000);

      const snapshots = await db
        .select()
        .from(t.savingsSnapshots)
        .where(orm.eq(t.savingsSnapshots.id, concurrentRequestId));
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].sourceEvent).toBe("emergency_transfer");
      expect(snapshots[0].deltaAmount).toBe(0);
    });

    it("withdrawFromEmergencyFund berurutan & bersamaan (R4) memindahkan uang tepat sekali dan mengembalikan isReplay", async () => {
      await seedFixedExpenseMonth();

      // Isi dana darurat Rp 600.000 lebih dulu
      const seeded = await savingsActions.transferToEmergencyFund({
        amount: 600_000,
        requestId: crypto.randomUUID(),
      });
      expect(seeded.success).toBe(true);

      // 1. Kirim ulang berurutan
      const seqWithdrawId = crypto.randomUUID();
      const first = await savingsActions.withdrawFromEmergencyFund({
        amount: 200_000,
        requestId: seqWithdrawId,
      });
      expect(first.success).toBe(true);
      if (!first.success) throw new Error(first.error);
      expect(first.isReplay).toBeUndefined();
      expect(first.data.freeSavingsBalance).toBe(600_000);
      expect(first.data.emergencyFundBalance).toBe(400_000);
      expect(first.data.monthlyFixedExpense).toBe(2_500_000);

      const second = await savingsActions.withdrawFromEmergencyFund({
        amount: 200_000,
        requestId: seqWithdrawId,
      });
      expect(second.success).toBe(true);
      if (!second.success) throw new Error(second.error);
      expect(second.isReplay).toBe(true);
      expect(second.data.freeSavingsBalance).toBe(600_000);
      expect(second.data.emergencyFundBalance).toBe(400_000);

      const queried = await savingsActions.getSavingsAccount(USER_A);
      expect(queried.success).toBe(true);
      if (queried.success) {
        expect(first.data).toEqual(queried.data);
        expect(second.data).toEqual(queried.data);
      }

      // 2. Kirim ulang bersamaan (R4)
      const concurrentWithdrawId = crypto.randomUUID();
      const concurrentResults = await runConcurrently(5, () =>
        savingsActions.withdrawFromEmergencyFund({
          amount: 150_000,
          requestId: concurrentWithdrawId,
        })
      );
      expect(concurrentResults.every((r) => r.success)).toBe(true);

      expect(
        concurrentResults.filter((r) => r.success && r.isReplay !== true)
      ).toHaveLength(1);
      expect(
        concurrentResults.filter((r) => r.success && r.isReplay === true)
      ).toHaveLength(4);

      const acc = await account(USER_A);
      expect(acc.balance).toBe(750_000);
      expect(acc.emergencyFundBalance).toBe(250_000);

      const snapshots = await db
        .select()
        .from(t.savingsSnapshots)
        .where(orm.eq(t.savingsSnapshots.id, concurrentWithdrawId));
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].sourceEvent).toBe("emergency_withdraw");
      expect(snapshots[0].deltaAmount).toBe(0);
    });

    it("topUpFreeSavings berurutan & bersamaan (R4) mengembalikan isReplay: true dan saldo tepat sekali", async () => {
      await seedFixedExpenseMonth();

      const seqTopUpId = crypto.randomUUID();
      const first = await savingsActions.topUpFreeSavings(
        250_000,
        undefined,
        seqTopUpId
      );
      expect(first.success).toBe(true);
      if (!first.success) throw new Error(first.error);
      expect(first.isReplay).toBeUndefined();
      expect(first.data.freeSavingsBalance).toBe(1_250_000);
      expect(first.data.monthlyFixedExpense).toBe(2_500_000);

      const second = await savingsActions.topUpFreeSavings(
        250_000,
        undefined,
        seqTopUpId
      );
      expect(second.success).toBe(true);
      if (!second.success) throw new Error(second.error);
      expect(second.isReplay).toBe(true);
      expect(second.data.freeSavingsBalance).toBe(1_250_000);

      const queried = await savingsActions.getSavingsAccount(USER_A);
      expect(queried.success).toBe(true);
      if (queried.success) {
        expect(first.data).toEqual(queried.data);
        expect(second.data).toEqual(queried.data);
      }

      const concurrentTopUpId = crypto.randomUUID();
      const concurrentResults = await runConcurrently(5, () =>
        savingsActions.topUpFreeSavings(100_000, undefined, concurrentTopUpId)
      );
      expect(concurrentResults.every((r) => r.success)).toBe(true);
      expect(
        concurrentResults.filter((r) => r.success && r.isReplay !== true)
      ).toHaveLength(1);
      expect(
        concurrentResults.filter((r) => r.success && r.isReplay === true)
      ).toHaveLength(4);

      const acc = await account(USER_A);
      expect(acc.balance).toBe(1_350_000);
    });

    it("kirim ulang transferToEmergencyFund tetap isReplay: true walau saldo bebas sudah 0 atau target sudah 100% tercapai", async () => {
      // Set target tepat Rp 1.000.000 (sama dengan seluruh saldo bebas awal USER_A)
      await db
        .update(t.savingsAccount)
        .set({ emergencyFundTarget: 1_000_000 })
        .where(orm.eq(t.savingsAccount.userId, USER_A));

      const requestId = crypto.randomUUID();
      const first = await savingsActions.transferToEmergencyFund({
        amount: 1_000_000,
        allowOverTarget: false,
        requestId,
      });
      expect(first.success).toBe(true);
      if (!first.success) throw new Error(first.error);
      expect(first.isReplay).toBeUndefined();
      expect(first.data.freeSavingsBalance).toBe(0);
      expect(first.data.emergencyFundBalance).toBe(1_000_000);
      expect(first.data.isTargetReached).toBe(true);

      // Kirim ulang saat saldo bebas = 0 DAN target sudah 100% tercapai:
      // dicek sebelum validasi target/saldo sehingga tetap sukses dengan isReplay: true.
      const replay = await savingsActions.transferToEmergencyFund({
        amount: 1_000_000,
        allowOverTarget: false,
        requestId,
      });
      expect(replay.success).toBe(true);
      if (!replay.success) throw new Error(replay.error);
      expect(replay.isReplay).toBe(true);
      expect(replay.data.freeSavingsBalance).toBe(0);
      expect(replay.data.emergencyFundBalance).toBe(1_000_000);

      const acc = await account(USER_A);
      expect(acc.balance).toBe(0);
      expect(acc.emergencyFundBalance).toBe(1_000_000);
    });

    it("kirim ulang withdrawFromEmergencyFund tetap isReplay: true walau saldo dana darurat sudah 0", async () => {
      const seedRes = await savingsActions.transferToEmergencyFund({
        amount: 500_000,
        requestId: crypto.randomUUID(),
      });
      expect(seedRes.success).toBe(true);

      const withdrawId = crypto.randomUUID();
      const first = await savingsActions.withdrawFromEmergencyFund({
        amount: 500_000,
        requestId: withdrawId,
      });
      expect(first.success).toBe(true);
      if (!first.success) throw new Error(first.error);
      expect(first.isReplay).toBeUndefined();
      expect(first.data.emergencyFundBalance).toBe(0);
      expect(first.data.freeSavingsBalance).toBe(1_000_000);

      // Kirim ulang saat saldo dana darurat sudah 0
      const replay = await savingsActions.withdrawFromEmergencyFund({
        amount: 500_000,
        requestId: withdrawId,
      });
      expect(replay.success).toBe(true);
      if (!replay.success) throw new Error(replay.error);
      expect(replay.isReplay).toBe(true);
      expect(replay.data.emergencyFundBalance).toBe(0);
      expect(replay.data.freeSavingsBalance).toBe(1_000_000);

      const acc = await account(USER_A);
      expect(acc.balance).toBe(1_000_000);
      expect(acc.emergencyFundBalance).toBe(0);
    });

    it("menolak requestId milik akun lain, jenis aksi lain, nominal berbeda (topUp), atau UUID tidak valid tanpa mengubah saldo", async () => {
      // Siapkan 3 snapshot dengan jenis aksi berbeda untuk USER_A
      const transferId = crypto.randomUUID();
      const withdrawId = crypto.randomUUID();
      const topUpId = crypto.randomUUID();

      // Pastikan USER_B juga punya target dana darurat > 0 agar penolakan benar-benar dari konflik ID, bukan TARGET_ZERO
      await db
        .update(t.savingsAccount)
        .set({ emergencyFundTarget: 9_000_000, emergencyFundBalance: 300_000 })
        .where(orm.eq(t.savingsAccount.userId, USER_B));

      expect(
        (
          await savingsActions.transferToEmergencyFund({
            amount: 400_000,
            requestId: transferId,
          })
        ).success
      ).toBe(true);
      expect(
        (
          await savingsActions.withdrawFromEmergencyFund({
            amount: 100_000,
            requestId: withdrawId,
          })
        ).success
      ).toBe(true);
      expect(
        (await savingsActions.topUpFreeSavings(200_000, undefined, topUpId))
          .success
      ).toBe(true);

      // Saldo USER_A sekarang: free = 900_000, emergency = 300_000
      // Saldo USER_B sekarang: free = 1_000_000, emergency = 300_000

      // 1. Akun lain (USER_B) mencoba memakai requestId milik USER_A
      const crossUserTransfer = await asOtherUser(() =>
        savingsActions.transferToEmergencyFund({
          amount: 400_000,
          requestId: transferId,
        })
      );
      expect(crossUserTransfer.success).toBe(false);

      const crossUserWithdraw = await asOtherUser(() =>
        savingsActions.withdrawFromEmergencyFund({
          amount: 100_000,
          requestId: withdrawId,
        })
      );
      expect(crossUserWithdraw.success).toBe(false);

      const crossUserTopUp = await asOtherUser(() =>
        savingsActions.topUpFreeSavings(200_000, undefined, topUpId)
      );
      expect(crossUserTopUp.success).toBe(false);

      // 2. Jenis aksi lain (sourceEvent berbeda) oleh pemilik yang sama
      expect(
        (
          await savingsActions.withdrawFromEmergencyFund({
            amount: 100_000,
            requestId: transferId,
          })
        ).success
      ).toBe(false);
      expect(
        (await savingsActions.topUpFreeSavings(400_000, undefined, transferId))
          .success
      ).toBe(false);

      expect(
        (
          await savingsActions.transferToEmergencyFund({
            amount: 100_000,
            requestId: withdrawId,
          })
        ).success
      ).toBe(false);
      expect(
        (await savingsActions.topUpFreeSavings(100_000, undefined, withdrawId))
          .success
      ).toBe(false);

      expect(
        (
          await savingsActions.transferToEmergencyFund({
            amount: 200_000,
            requestId: topUpId,
          })
        ).success
      ).toBe(false);
      expect(
        (
          await savingsActions.withdrawFromEmergencyFund({
            amount: 200_000,
            requestId: topUpId,
          })
        ).success
      ).toBe(false);

      // 3. Nominal berbeda (deltaAmount berbeda) pada topUpFreeSavings
      const diffAmountTopUp = await savingsActions.topUpFreeSavings(
        350_000,
        undefined,
        topUpId
      );
      expect(diffAmountTopUp.success).toBe(false);

      // 4. Format requestId bukan UUID
      expect(
        (
          await savingsActions.transferToEmergencyFund({
            amount: 50_000,
            requestId: "bukan-uuid",
          })
        ).success
      ).toBe(false);
      expect(
        (
          await savingsActions.withdrawFromEmergencyFund({
            amount: 50_000,
            requestId: "bukan-uuid",
          })
        ).success
      ).toBe(false);

      // Pastikan seluruh saldo USER_A dan USER_B tetap utuh tidak berubah
      const accA = await account(USER_A);
      expect(accA.balance).toBe(900_000);
      expect(accA.emergencyFundBalance).toBe(300_000);

      const accB = await account(USER_B);
      expect(accB.balance).toBe(1_000_000);
      expect(accB.emergencyFundBalance).toBe(300_000);
    });

    it("B8: updateFinanceDefaults mengembalikan nilai terbaru secara akurat dari dalam transaksi termasuk saat baris tabungan belum ada", async () => {
      const updated = await settingsActions.updateFinanceDefaults({
        defaultBaseSalary: 6_500_000,
        emergencyFundTarget: 24_000_000,
        payday: 25,
      });
      expect(updated).toEqual({
        success: true,
        data: {
          defaultBaseSalary: 6_500_000,
          emergencyFundTarget: 24_000_000,
        },
      });

      const [userRow] = await db
        .select({
          defaultBaseSalary: t.users.defaultBaseSalary,
          payday: t.users.payday,
        })
        .from(t.users)
        .where(orm.eq(t.users.id, USER_A));
      expect(userRow).toEqual({ defaultBaseSalary: 6_500_000, payday: 25 });
      expect((await account(USER_A)).emergencyFundTarget).toBe(24_000_000);

      // Edge case: defaultBaseSalary null dan emergencyFundTarget 0
      const cleared = await settingsActions.updateFinanceDefaults({
        defaultBaseSalary: null,
        emergencyFundTarget: 0,
      });
      expect(cleared).toEqual({
        success: true,
        data: {
          defaultBaseSalary: null,
          emergencyFundTarget: 0,
        },
      });

      // Edge case: baris savings_account belum ada (jalur INSERT onConflictDoUpdate)
      await db
        .delete(t.savingsAccount)
        .where(orm.eq(t.savingsAccount.userId, USER_B));

      const createdForB = await asOtherUser(() =>
        settingsActions.updateFinanceDefaults({
          defaultBaseSalary: 4_200_000,
          emergencyFundTarget: 12_600_000,
          payday: 1,
        })
      );
      expect(createdForB).toEqual({
        success: true,
        data: {
          defaultBaseSalary: 4_200_000,
          emergencyFundTarget: 12_600_000,
        },
      });
      expect((await account(USER_B)).emergencyFundTarget).toBe(12_600_000);
    });

    it("cabang posisional transferToEmergencyFund meneruskan allowOverTarget", async () => {
      await db
        .update(t.savingsAccount)
        .set({
          balance: 500_000,
          emergencyFundTarget: 1_000_000,
          emergencyFundBalance: 1_000_000,
        })
        .where(orm.eq(t.savingsAccount.userId, USER_A));

      const requestId = crypto.randomUUID();
      const res = await savingsActions.transferToEmergencyFund(
        200_000,
        undefined,
        true,
        requestId
      );
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.emergencyFundBalance).toBe(1_200_000);
      }
    });
  }
);
