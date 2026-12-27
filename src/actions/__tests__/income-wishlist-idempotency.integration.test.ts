/**
 * Uji integrasi PostgreSQL & kontrak skema untuk idempotensi pemasukan dan barang impian
 * (PLANINTEGRITASUANG F5: B7, sebagian B8, R4).
 *
 * Bagian PostgreSQL dilewati secara default tanpa `TEST_DATABASE_URL` (harus menunjuk `kenzo_test`).
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { createIncomeSchema } from "@/schemas/income.schema";
import { allocateWishlistSchema } from "@/schemas/wishlist.schema";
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

type Db = typeof import("@/db").db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

describe("Skema idempotensi pemasukan & barang impian (F5)", () => {
  const validMonthId = "11111111-1111-4111-8111-111111111111";
  const validWishlistId = "22222222-2222-4222-8222-222222222222";
  const validUuid = "33333333-3333-4333-8333-333333333333";

  it("createIncomeSchema menerima clientId UUID opsional dan menolak format bukan UUID", () => {
    const valid = createIncomeSchema.safeParse({
      clientId: validUuid,
      monthId: validMonthId,
      source: "Freelance",
      amount: 500_000,
      date: "2026-01-15",
      isBaseSalary: false,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.clientId).toBe(validUuid);
    }

    const invalid = createIncomeSchema.safeParse({
      clientId: "bukan-uuid",
      monthId: validMonthId,
      source: "Freelance",
      amount: 500_000,
      date: "2026-01-15",
      isBaseSalary: false,
    });
    expect(invalid.success).toBe(false);
  });

  it("allocateWishlistSchema menerima requestId UUID opsional untuk setor maupun tarik dan menolak format bukan UUID", () => {
    const deposit = allocateWishlistSchema.safeParse({
      requestId: validUuid,
      wishlistId: validWishlistId,
      amount: 250_000,
      direction: "deposit",
    });
    expect(deposit.success).toBe(true);
    if (deposit.success) {
      expect(deposit.data.requestId).toBe(validUuid);
    }

    const withdraw = allocateWishlistSchema.safeParse({
      requestId: validUuid,
      wishlistId: validWishlistId,
      amount: 250_000,
      direction: "withdraw",
    });
    expect(withdraw.success).toBe(true);
    if (withdraw.success) {
      expect(withdraw.data.requestId).toBe(validUuid);
    }

    const invalid = allocateWishlistSchema.safeParse({
      requestId: "bukan-uuid",
      wishlistId: validWishlistId,
      amount: 250_000,
      direction: "deposit",
    });
    expect(invalid.success).toBe(false);
  });
});

describe.skipIf(!TEST_DATABASE_URL)(
  "Idempotensi pemasukan & barang impian (PostgreSQL)",
  () => {
    let db: Db;
    let t: typeof import("@/db/schema");
    let orm: typeof import("drizzle-orm");
    let incomeActions: typeof import("../incomes");
    let wishlistActions: typeof import("../wishlists");
    let monthActions: typeof import("../months");

    beforeAll(async () => {
      ({ db, t, orm } = await setupIntegrationDb());
      incomeActions = await import("../incomes");
      wishlistActions = await import("../wishlists");
      monthActions = await import("../months");
    });

    beforeEach(resetTestUsers);

    /**
     * Memegang kunci baris di transaksi terpisah agar beberapa permintaan benar-benar
     * antre dan berebut baris yang sama secara serentak saat gerbang dilepas (R4).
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

    async function waitForLockWaiters(n: number, timeoutMs = 3_000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const [row] = await db.execute(
          orm.sql`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
        );
        if (Number(row?.waiting) >= n) return;
        await Bun.sleep(25);
      }
    }

    async function seedMonthWithoutBaseSalary(userId: string = USER_A) {
      const { month } = await seedMonth(2_000_000, userId);
      await db.delete(t.incomes).where(orm.eq(t.incomes.monthId, month.id));
      return month;
    }

    async function seedWishlist(params?: {
      userId?: string;
      name?: string;
      targetAmount?: number;
      savedAmount?: number;
    }) {
      const [wish] = await db
        .insert(t.wishlists)
        .values({
          userId: params?.userId ?? USER_A,
          name: params?.name ?? "Headphone Studio",
          targetAmount: params?.targetAmount ?? 500_000,
          savedAmount: params?.savedAmount ?? 0,
        })
        .returning();
      return wish;
    }

    const lockMonthRow = (monthId: string) => (tx: Tx) =>
      tx
        .select()
        .from(t.months)
        .where(orm.eq(t.months.id, monthId))
        .for("update");

    const lockWishlistRow = (wishlistId: string) => (tx: Tx) =>
      tx
        .select()
        .from(t.wishlists)
        .where(orm.eq(t.wishlists.id, wishlistId))
        .for("update");

    describe("addIncome — idempotensi clientId (B7, R4)", () => {
      it("kirim ulang pemasukan tambahan dengan clientId sama (berurutan) mencatat sekali dan menandai isReplay", async () => {
        const { month } = await seedMonth();
        const clientId = crypto.randomUUID();
        const payload = {
          clientId,
          monthId: month.id,
          source: "Proyek Freelance",
          amount: 750_000,
          date: "2026-01-12",
          isBaseSalary: false,
        };

        const first = await incomeActions.addIncome(payload);
        expect(first.success).toBe(true);
        if (first.success) {
          expect(first.data.id).toBe(clientId);
          expect(first.isReplay).toBeUndefined();
        }

        const replay = await incomeActions.addIncome(payload);
        expect(replay.success).toBe(true);
        if (replay.success) {
          expect(replay.data.id).toBe(clientId);
          expect(replay.isReplay).toBe(true);
        }

        const rows = await db
          .select()
          .from(t.incomes)
          .where(
            orm.and(
              orm.eq(t.incomes.monthId, month.id),
              orm.eq(t.incomes.isBaseSalary, false)
            )
          );
        expect(rows).toHaveLength(1);
        expect(rows[0].amount).toBe(750_000);
      });

      it("R4: 4× addIncome bersamaan dengan clientId sama mencatat sekali dan semua menjawab sukses", async () => {
        const { month } = await seedMonth();
        const clientId = crypto.randomUUID();
        const payload = {
          clientId,
          monthId: month.id,
          source: "Bonus Proyek",
          amount: 600_000,
          date: "2026-01-14",
          isBaseSalary: false,
        };

        const release = await holdLock(lockMonthRow(month.id));
        const pending = runConcurrently(4, () =>
          incomeActions.addIncome(payload)
        );
        await waitForLockWaiters(4);
        await release();
        const results = await pending;

        expect(results.every((r) => r.success)).toBe(true);
        const replays = results.filter((r) => r.success && r.isReplay);
        const originals = results.filter((r) => r.success && !r.isReplay);
        expect(originals).toHaveLength(1);
        expect(replays).toHaveLength(3);

        const rows = await db
          .select()
          .from(t.incomes)
          .where(orm.eq(t.incomes.id, clientId));
        expect(rows).toHaveLength(1);
      });

      it("kirim ulang gaji pokok (isBaseSalary: true) dengan clientId sama (berurutan & R4) mengembalikan isReplay tanpa ditolak duplikat gaji pokok", async () => {
        const month = await seedMonthWithoutBaseSalary();
        const clientId = crypto.randomUUID();
        const payload = {
          clientId,
          monthId: month.id,
          source: "Gaji Pokok",
          amount: 4_000_000,
          date: "2026-01-01",
          isBaseSalary: true,
        };

        const release = await holdLock(lockMonthRow(month.id));
        const pending = runConcurrently(3, () =>
          incomeActions.addIncome(payload)
        );
        await waitForLockWaiters(3);
        await release();
        const concurrentResults = await pending;

        expect(concurrentResults.every((r) => r.success)).toBe(true);
        expect(
          concurrentResults.filter((r) => r.success && !r.isReplay)
        ).toHaveLength(1);
        expect(
          concurrentResults.filter((r) => r.success && r.isReplay)
        ).toHaveLength(2);

        const sequentialReplay = await incomeActions.addIncome(payload);
        expect(sequentialReplay.success).toBe(true);
        if (sequentialReplay.success) {
          expect(sequentialReplay.isReplay).toBe(true);
          expect(sequentialReplay.data.id).toBe(clientId);
        }

        const baseRows = await db
          .select()
          .from(t.incomes)
          .where(
            orm.and(
              orm.eq(t.incomes.monthId, month.id),
              orm.eq(t.incomes.isBaseSalary, true)
            )
          );
        expect(baseRows).toHaveLength(1);
      });

      it("menolak clientId milik akun lain, bulan berbeda, nominal berbeda, isBaseSalary berbeda, atau sumber/tanggal berbeda", async () => {
        const monthA1 = await seedMonthWithoutBaseSalary(USER_A);
        const [monthA2] = await db
          .insert(t.months)
          .values({
            userId: USER_A,
            name: "Februari 2026",
            year: 2026,
            monthIndex: 2,
          })
          .returning();
        const { month: monthB } = await seedMonth(2_000_000, USER_B);

        const clientId = crypto.randomUUID();
        const created = await incomeActions.addIncome({
          clientId,
          monthId: monthA1.id,
          source: "Freelance Desain",
          amount: 500_000,
          date: "2026-01-10",
          isBaseSalary: false,
        });
        expect(created.success).toBe(true);

        // Akun lain memakai clientId milik A pada bulannya sendiri
        const hijackOtherUser = await asOtherUser(() =>
          incomeActions.addIncome({
            clientId,
            monthId: monthB.id,
            source: "Freelance Desain",
            amount: 500_000,
            date: "2026-01-10",
            isBaseSalary: false,
          })
        );
        expect(hijackOtherUser.success).toBe(false);

        // Bulan berbeda milik akun yang sama
        const diffMonth = await incomeActions.addIncome({
          clientId,
          monthId: monthA2.id,
          source: "Freelance Desain",
          amount: 500_000,
          date: "2026-02-10",
          isBaseSalary: false,
        });
        expect(diffMonth.success).toBe(false);

        // Nominal berbeda
        const diffAmount = await incomeActions.addIncome({
          clientId,
          monthId: monthA1.id,
          source: "Freelance Desain",
          amount: 750_000,
          date: "2026-01-10",
          isBaseSalary: false,
        });
        expect(diffAmount.success).toBe(false);

        // isBaseSalary berbeda
        const diffType = await incomeActions.addIncome({
          clientId,
          monthId: monthA1.id,
          source: "Freelance Desain",
          amount: 500_000,
          date: "2026-01-10",
          isBaseSalary: true,
        });
        expect(diffType.success).toBe(false);

        // Sumber berbeda
        const diffSource = await incomeActions.addIncome({
          clientId,
          monthId: monthA1.id,
          source: "Bonus Lain",
          amount: 500_000,
          date: "2026-01-10",
          isBaseSalary: false,
        });
        expect(diffSource.success).toBe(false);

        // Tanggal berbeda
        const diffDate = await incomeActions.addIncome({
          clientId,
          monthId: monthA1.id,
          source: "Freelance Desain",
          amount: 500_000,
          date: "2026-01-11",
          isBaseSalary: false,
        });
        expect(diffDate.success).toBe(false);

        // Data asli A tetap utuh dan bulan A2 serta B tidak ketambahan baris.
        const allWithId = await db
          .select()
          .from(t.incomes)
          .where(orm.eq(t.incomes.id, clientId));
        expect(allWithId).toHaveLength(1);
        expect(allWithId[0].userId).toBe(USER_A);
        expect(allWithId[0].amount).toBe(500_000);

        const monthA2Rows = await db
          .select()
          .from(t.incomes)
          .where(orm.eq(t.incomes.monthId, monthA2.id));
        expect(monthA2Rows).toHaveLength(0);
      });

      it("R4 konflik lintas-akun bersamaan memakai clientId sama: tepat satu sukses dan satu ditolak ramah", async () => {
        const { month: monthA } = await seedMonth(2_000_000, USER_A);
        const { month: monthB } = await seedMonth(2_000_000, USER_B);
        const sharedId = crypto.randomUUID();

        const [resA, resB] = await Promise.all([
          incomeActions.addIncome({
            clientId: sharedId,
            monthId: monthA.id,
            source: "Bonus A",
            amount: 300_000,
            date: "2026-01-10",
            isBaseSalary: false,
          }),
          asOtherUser(() =>
            incomeActions.addIncome({
              clientId: sharedId,
              monthId: monthB.id,
              source: "Bonus B",
              amount: 300_000,
              date: "2026-01-10",
              isBaseSalary: false,
            })
          ),
        ]);

        const results = [resA, resB];
        expect(results.filter((r) => r.success)).toHaveLength(1);
        const failed = results.find((r) => !r.success);
        expect(failed).toBeDefined();
        if (failed && !failed.success) {
          expect(failed.error).not.toContain("internal");
        }

        const rows = await db
          .select()
          .from(t.incomes)
          .where(orm.eq(t.incomes.id, sharedId));
        expect(rows).toHaveLength(1);
      });

      it("replay addIncome tetap mengembalikan isReplay setelah bulan ditutup dan menerima UUID huruf besar", async () => {
        const { month } = await seedMonth(2_000_000, USER_A);
        const clientId = crypto.randomUUID().toUpperCase();
        const payload = {
          clientId,
          monthId: month.id.toUpperCase(),
          source: "Bonus Akhir Bulan",
          amount: 400_000,
          date: "2026-01-15",
          isBaseSalary: false,
        };

        const first = await incomeActions.addIncome(payload);
        expect(first.success).toBe(true);
        if (!first.success) throw new Error(first.error);

        const closed = await monthActions.closeMonth(month.id);
        expect(closed.success).toBe(true);

        const replayAfterClose = await incomeActions.addIncome(payload);
        expect(replayAfterClose.success).toBe(true);
        if (replayAfterClose.success) {
          expect(replayAfterClose.isReplay).toBe(true);
          expect(replayAfterClose.data.id).toBe(first.data.id);
        }
      });
    });

    describe("allocateSavings — idempotensi requestId & kasus batas (B7, R4)", () => {
      it("kirim ulang allocateSavings dengan requestId sama (berurutan & R4) hanya memindahkan saldo sekali", async () => {
        const wish = await seedWishlist({ targetAmount: 800_000 });
        const requestId = crypto.randomUUID();
        const payload = {
          requestId,
          wishlistId: wish.id,
          amount: 300_000,
          direction: "deposit" as const,
          notes: "Sisihan bulan ini",
        };

        const release = await holdLock(lockWishlistRow(wish.id));
        const pending = runConcurrently(4, () =>
          wishlistActions.allocateSavings(payload)
        );
        await waitForLockWaiters(4);
        await release();
        const results = await pending;

        expect(results.every((r) => r.success)).toBe(true);
        expect(results.filter((r) => r.success && !r.isReplay)).toHaveLength(1);
        expect(results.filter((r) => r.success && r.isReplay)).toHaveLength(3);

        // Kiriman ulang berurutan setelahnya juga replay
        const replay = await wishlistActions.allocateSavings(payload);
        expect(replay.success).toBe(true);
        if (replay.success) {
          expect(replay.isReplay).toBe(true);
          expect(replay.data.savedAmount).toBe(300_000);
        }

        expect((await account()).balance).toBe(700_000);
        const [wishRow] = await db
          .select()
          .from(t.wishlists)
          .where(orm.eq(t.wishlists.id, wish.id));
        expect(wishRow.savedAmount).toBe(300_000);

        const allocs = await db
          .select()
          .from(t.wishlistAllocations)
          .where(orm.eq(t.wishlistAllocations.wishlistId, wish.id));
        expect(allocs).toHaveLength(1);
        expect(allocs[0].id).toBe(requestId);
        expect(allocs[0].amount).toBe(300_000);

        const snaps = await db
          .select()
          .from(t.savingsSnapshots)
          .where(
            orm.and(
              orm.eq(t.savingsSnapshots.userId, USER_A),
              orm.eq(t.savingsSnapshots.sourceEvent, "wishlist_allocate")
            )
          );
        expect(snaps).toHaveLength(1);
      });

      it("kasus batas: alokasi pertama tepat memenuhi target lalu dikirim ulang tetap isReplay (bukan ditolak sudah terpenuhi), termasuk sesudah markWishlistAsPurchased", async () => {
        const wish = await seedWishlist({ targetAmount: 500_000 });
        const requestId = crypto.randomUUID();
        const payload = {
          requestId,
          wishlistId: wish.id,
          amount: 500_000,
          direction: "deposit" as const,
          notes: "Pelunasan target wishlist",
        };

        const first = await wishlistActions.allocateSavings(payload);
        expect(first.success).toBe(true);
        if (first.success) {
          expect(first.isReplay).toBeUndefined();
          expect(first.data.savedAmount).toBe(500_000);
        }

        // Kiriman ulang tepat ketika savedAmount === targetAmount
        const replayWhenFulfilled =
          await wishlistActions.allocateSavings(payload);
        expect(replayWhenFulfilled.success).toBe(true);
        if (replayWhenFulfilled.success) {
          expect(replayWhenFulfilled.isReplay).toBe(true);
          expect(replayWhenFulfilled.data.savedAmount).toBe(500_000);
        }
        expect((await account()).balance).toBe(500_000);

        // Tandai terbeli, lalu kiriman ulang dengan requestId yang sama masih datang terlambat
        const purchased = await wishlistActions.markWishlistAsPurchased(
          wish.id
        );
        expect(purchased.success).toBe(true);

        const replayAfterPurchased =
          await wishlistActions.allocateSavings(payload);
        expect(replayAfterPurchased.success).toBe(true);
        if (replayAfterPurchased.success) {
          expect(replayAfterPurchased.isReplay).toBe(true);
          expect(replayAfterPurchased.data.isPurchased).toBe(true);
          expect(replayAfterPurchased.data.savedAmount).toBe(500_000);
        }
        expect((await account()).balance).toBe(500_000);

        // Kiriman baru (requestId berbeda) pada barang yang sudah terbeli tetap ditolak
        const newAttempt = await wishlistActions.allocateSavings({
          requestId: crypto.randomUUID(),
          wishlistId: wish.id,
          amount: 100_000,
          direction: "deposit",
        });
        expect(newAttempt.success).toBe(false);
      });

      it("kasus batas: alokasi mengosongkan saldo tabungan bebas jadi 0, lalu kiriman ulang tetap isReplay (bukan ditolak saldo kurang)", async () => {
        const wish = await seedWishlist({ targetAmount: 2_000_000 });
        const requestId = crypto.randomUUID();
        const payload = {
          requestId,
          wishlistId: wish.id,
          amount: 1_000_000,
          direction: "deposit" as const,
        };

        const first = await wishlistActions.allocateSavings(payload);
        expect(first.success).toBe(true);
        expect((await account()).balance).toBe(0);

        const replay = await wishlistActions.allocateSavings(payload);
        expect(replay.success).toBe(true);
        if (replay.success) {
          expect(replay.isReplay).toBe(true);
          expect(replay.data.savedAmount).toBe(1_000_000);
        }
        expect((await account()).balance).toBe(0);
      });

      it("menolak requestId alokasi milik akun lain, wishlist lain, arah berbeda, atau nominal berbeda", async () => {
        const wishA1 = await seedWishlist({
          userId: USER_A,
          name: "Barang A1",
          targetAmount: 800_000,
        });
        const wishA2 = await seedWishlist({
          userId: USER_A,
          name: "Barang A2",
          targetAmount: 800_000,
        });
        const wishB = await seedWishlist({
          userId: USER_B,
          name: "Barang B",
          targetAmount: 800_000,
        });

        const requestId = crypto.randomUUID();
        const first = await wishlistActions.allocateSavings({
          requestId,
          wishlistId: wishA1.id,
          amount: 250_000,
          direction: "deposit",
        });
        expect(first.success).toBe(true);

        // Akun lain memakai requestId milik A
        const hijackOtherUser = await asOtherUser(() =>
          wishlistActions.allocateSavings({
            requestId,
            wishlistId: wishB.id,
            amount: 250_000,
            direction: "deposit",
          })
        );
        expect(hijackOtherUser.success).toBe(false);

        // Wishlist berbeda milik akun yang sama
        const diffWishlist = await wishlistActions.allocateSavings({
          requestId,
          wishlistId: wishA2.id,
          amount: 250_000,
          direction: "deposit",
        });
        expect(diffWishlist.success).toBe(false);

        // Arah berbeda (tarik memakai requestId milik setor)
        const diffDirection = await wishlistActions.withdrawFromWishlist({
          requestId,
          wishlistId: wishA1.id,
          amount: 250_000,
        });
        expect(diffDirection.success).toBe(false);

        // Nominal berbeda
        const diffAmount = await wishlistActions.allocateSavings({
          requestId,
          wishlistId: wishA1.id,
          amount: 300_000,
          direction: "deposit",
        });
        expect(diffAmount.success).toBe(false);

        // Saldo kedua akun dan kedua wishlist tetap utuh
        expect((await account(USER_A)).balance).toBe(750_000);
        expect((await account(USER_B)).balance).toBe(1_000_000);
        const [rowA1] = await db
          .select()
          .from(t.wishlists)
          .where(orm.eq(t.wishlists.id, wishA1.id));
        const [rowA2] = await db
          .select()
          .from(t.wishlists)
          .where(orm.eq(t.wishlists.id, wishA2.id));
        expect(rowA1.savedAmount).toBe(250_000);
        expect(rowA2.savedAmount).toBe(0);
      });

      it("R4 konflik lintas-akun bersamaan memakai requestId sama: satu sukses dan saldo akun gagal tetap utuh", async () => {
        const wishA = await seedWishlist({
          userId: USER_A,
          name: "A",
          targetAmount: 800_000,
        });
        const wishB = await seedWishlist({
          userId: USER_B,
          name: "B",
          targetAmount: 800_000,
        });
        const sharedId = crypto.randomUUID();

        const [resA, resB] = await Promise.all([
          wishlistActions.allocateSavings({
            requestId: sharedId,
            wishlistId: wishA.id,
            amount: 200_000,
            direction: "deposit",
          }),
          asOtherUser(() =>
            wishlistActions.allocateSavings({
              requestId: sharedId,
              wishlistId: wishB.id,
              amount: 200_000,
              direction: "deposit",
            })
          ),
        ]);

        expect([resA, resB].filter((r) => r.success)).toHaveLength(1);
        const accA = await account(USER_A);
        const accB = await account(USER_B);
        expect(accA.balance + accB.balance).toBe(1_800_000);
        expect(resA.success ? accA.balance : accB.balance).toBe(800_000);
        expect(resA.success ? accB.balance : accA.balance).toBe(1_000_000);
      });
    });

    describe("withdrawFromWishlist — idempotensi requestId (B7, R4)", () => {
      it("kirim ulang withdrawFromWishlist dengan requestId sama (berurutan & R4) termasuk saat savedAmount menjadi 0 hanya mengembalikan dana sekali", async () => {
        const wish = await seedWishlist({
          targetAmount: 800_000,
          savedAmount: 300_000,
        });
        const requestId = crypto.randomUUID();

        const release = await holdLock(lockWishlistRow(wish.id));
        const pending = runConcurrently(4, () =>
          wishlistActions.withdrawFromWishlist({
            requestId,
            wishlistId: wish.id,
            amount: 300_000,
            notes: "Tarik semua",
          })
        );
        await waitForLockWaiters(4);
        await release();
        const results = await pending;

        expect(results.every((r) => r.success)).toBe(true);
        expect(results.filter((r) => r.success && !r.isReplay)).toHaveLength(1);
        expect(results.filter((r) => r.success && r.isReplay)).toHaveLength(3);

        // Kiriman ulang berurutan ketika savedAmount sudah 0 tetap isReplay
        const replayAtZero = await wishlistActions.withdrawFromWishlist({
          requestId,
          wishlistId: wish.id,
          amount: 300_000,
          notes: "Tarik semua",
        });
        expect(replayAtZero.success).toBe(true);
        if (replayAtZero.success) {
          expect(replayAtZero.isReplay).toBe(true);
          expect(replayAtZero.data.savedAmount).toBe(0);
        }

        // Jalur delegasi via allocateSavings({ direction: "withdraw" }) juga meneruskan requestId
        const delegatedReplay = await wishlistActions.allocateSavings({
          requestId,
          wishlistId: wish.id,
          amount: 300_000,
          direction: "withdraw",
          notes: "Tarik semua",
        });
        expect(delegatedReplay.success).toBe(true);
        if (delegatedReplay.success) {
          expect(delegatedReplay.isReplay).toBe(true);
        }

        expect((await account()).balance).toBe(1_300_000);
        const [wishRow] = await db
          .select()
          .from(t.wishlists)
          .where(orm.eq(t.wishlists.id, wish.id));
        expect(wishRow.savedAmount).toBe(0);

        const allocs = await db
          .select()
          .from(t.wishlistAllocations)
          .where(orm.eq(t.wishlistAllocations.wishlistId, wish.id));
        expect(allocs).toHaveLength(1);
        expect(allocs[0].id).toBe(requestId);
        expect(allocs[0].amount).toBe(-300_000);

        const snaps = await db
          .select()
          .from(t.savingsSnapshots)
          .where(
            orm.and(
              orm.eq(t.savingsSnapshots.userId, USER_A),
              orm.eq(t.savingsSnapshots.sourceEvent, "wishlist_withdraw")
            )
          );
        expect(snaps).toHaveLength(1);
      });

      it("menolak requestId penarikan milik akun lain, wishlist lain, arah berbeda, atau nominal berbeda", async () => {
        const wishA1 = await seedWishlist({
          userId: USER_A,
          name: "Barang A1",
          targetAmount: 800_000,
          savedAmount: 500_000,
        });
        const wishA2 = await seedWishlist({
          userId: USER_A,
          name: "Barang A2",
          targetAmount: 800_000,
          savedAmount: 500_000,
        });
        const wishB = await seedWishlist({
          userId: USER_B,
          name: "Barang B",
          targetAmount: 800_000,
          savedAmount: 500_000,
        });

        const requestId = crypto.randomUUID();
        const first = await wishlistActions.withdrawFromWishlist({
          requestId,
          wishlistId: wishA1.id,
          amount: 200_000,
        });
        expect(first.success).toBe(true);

        // Akun lain
        const otherUser = await asOtherUser(() =>
          wishlistActions.withdrawFromWishlist({
            requestId,
            wishlistId: wishB.id,
            amount: 200_000,
          })
        );
        expect(otherUser.success).toBe(false);

        // Wishlist lain
        const diffWishlist = await wishlistActions.withdrawFromWishlist({
          requestId,
          wishlistId: wishA2.id,
          amount: 200_000,
        });
        expect(diffWishlist.success).toBe(false);

        // Arah berbeda (setor memakai requestId milik tarik)
        const diffDirection = await wishlistActions.allocateSavings({
          requestId,
          wishlistId: wishA1.id,
          amount: 200_000,
          direction: "deposit",
        });
        expect(diffDirection.success).toBe(false);

        // Nominal berbeda
        const diffAmount = await wishlistActions.withdrawFromWishlist({
          requestId,
          wishlistId: wishA1.id,
          amount: 150_000,
        });
        expect(diffAmount.success).toBe(false);

        expect((await account(USER_A)).balance).toBe(1_200_000);
        expect((await account(USER_B)).balance).toBe(1_000_000);
      });
    });

    describe("markWishlistAsPurchased — riwayat alokasi di dalam transaksi (B8)", () => {
      it("mengembalikan status terbeli beserta seluruh riwayat alokasi yang benar", async () => {
        const wish = await seedWishlist({ targetAmount: 400_000 });
        const alloc1 = crypto.randomUUID();
        const withdraw1 = crypto.randomUUID();
        const alloc2 = crypto.randomUUID();

        expect(
          (
            await wishlistActions.allocateSavings({
              requestId: alloc1,
              wishlistId: wish.id,
              amount: 250_000,
              direction: "deposit",
              notes: "Setoran 1",
            })
          ).success
        ).toBe(true);

        expect(
          (
            await wishlistActions.withdrawFromWishlist({
              requestId: withdraw1,
              wishlistId: wish.id,
              amount: 50_000,
              notes: "Tarik sebagian",
            })
          ).success
        ).toBe(true);

        expect(
          (
            await wishlistActions.allocateSavings({
              requestId: alloc2,
              wishlistId: wish.id,
              amount: 200_000,
              direction: "deposit",
              notes: "Pelunasan",
            })
          ).success
        ).toBe(true);

        const purchased = await wishlistActions.markWishlistAsPurchased(
          wish.id
        );
        expect(purchased.success).toBe(true);
        if (purchased.success) {
          expect(purchased.data.isPurchased).toBe(true);
          expect(purchased.data.savedAmount).toBe(400_000);
          expect(purchased.data.allocations).toHaveLength(3);
          const byId = new Map(
            purchased.data.allocations.map((a) => [a.id, a.amount])
          );
          expect(byId.get(alloc1)).toBe(250_000);
          expect(byId.get(withdraw1)).toBe(-50_000);
          expect(byId.get(alloc2)).toBe(200_000);
        }
      });
    });
  }
);
