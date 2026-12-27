/**
 * Uji integrasi PostgreSQL untuk kekayaan 3-kantong & mutasi wishlist
 * (PLANWISHLISTWEALTH F2: R1, R2, R3, R4, serta isolasi antar-akun).
 *
 * Dilewati secara default tanpa `TEST_DATABASE_URL` (harus menunjuk `kenzo_test`).
 *   TEST_DATABASE_URL=<URL database kenzo_test> bun test --timeout 120000 wishlist-wealth.integration.test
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
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

describe.skipIf(!TEST_DATABASE_URL)(
  "Dana wishlist pada total simpanan & snapshot (PostgreSQL — F2)",
  () => {
    let db: typeof import("@/db").db;
    let t: typeof import("@/db/schema");
    let orm: typeof import("drizzle-orm");
    let wishlistActions: typeof import("../wishlists");
    let savingsActions: typeof import("../savings");
    let monthActions: typeof import("../months");
    let txActions: typeof import("../transactions");
    let savingsQueries: typeof import("@/lib/queries/savings");
    let snapshotQueries: typeof import("@/lib/queries/savings-snapshots");

    beforeAll(async () => {
      ({ db, t, orm } = await setupIntegrationDb());
      wishlistActions = await import("../wishlists");
      savingsActions = await import("../savings");
      monthActions = await import("../months");
      txActions = await import("../transactions");
      savingsQueries = await import("@/lib/queries/savings");
      snapshotQueries = await import("@/lib/queries/savings-snapshots");
    });

    beforeEach(resetTestUsers);

    const listSnapshots = async (userId: string = USER_A) =>
      db
        .select()
        .from(t.savingsSnapshots)
        .where(orm.eq(t.savingsSnapshots.userId, userId))
        .orderBy(orm.asc(t.savingsSnapshots.createdAt));

    const seedWishlist = async (opts: {
      userId?: string;
      name?: string;
      targetAmount: number;
      savedAmount?: number;
      isPurchased?: boolean;
    }) => {
      const [row] = await db
        .insert(t.wishlists)
        .values({
          userId: opts.userId ?? USER_A,
          name: opts.name ?? "Laptop Impian",
          targetAmount: opts.targetAmount,
          savedAmount: opts.savedAmount ?? 0,
          isPurchased: opts.isPurchased ?? false,
        })
        .returning();
      return row;
    };

    describe("R1: alokasi, tarik sebagian, dan hapus wishlist belum dibeli menjaga total simpanan konstan", () => {
      it("menjaga totalVaultBalance dan totalBalance snapshot tetap Rp 1.000.000 dengan deltaAmount 0", async () => {
        const created = await wishlistActions.createWishlist({
          name: "Monitor 4K",
          targetAmount: 800_000,
          icon: "target",
        });
        if (!created.success) throw new Error(created.error);
        const wishlistId = created.data.id;

        // 1. Alokasi Rp 400.000 dari Tabungan Bebas ke Dana Impian
        const allocated = await wishlistActions.allocateSavings({
          wishlistId,
          amount: 400_000,
          direction: "deposit",
          notes: "Alokasi awal",
        });
        expect(allocated.success).toBe(true);

        const vaultAfterAllocate = await savingsQueries.getSavingsAccount();
        if (!vaultAfterAllocate.success) {
          throw new Error(vaultAfterAllocate.error);
        }
        expect(vaultAfterAllocate.data).toMatchObject({
          freeSavingsBalance: 600_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 400_000,
          totalVaultBalance: 1_000_000,
        });

        let snaps = await listSnapshots();
        expect(snaps).toHaveLength(1);
        expect(snaps[0]).toMatchObject({
          freeSavingsBalance: 600_000,
          emergencyFundBalance: 0,
          totalBalance: 1_000_000,
          deltaAmount: 0,
          sourceEvent: "wishlist_allocate",
        });

        // 2. Tarik sebagian Rp 150.000 kembali ke Tabungan Bebas
        const withdrawn = await wishlistActions.withdrawFromWishlist({
          wishlistId,
          amount: 150_000,
          notes: "Tarik sebagian",
        });
        expect(withdrawn.success).toBe(true);

        const vaultAfterWithdraw = await savingsQueries.getSavingsAccount();
        if (!vaultAfterWithdraw.success) {
          throw new Error(vaultAfterWithdraw.error);
        }
        expect(vaultAfterWithdraw.data).toMatchObject({
          freeSavingsBalance: 750_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 250_000,
          totalVaultBalance: 1_000_000,
        });

        snaps = await listSnapshots();
        expect(snaps).toHaveLength(2);
        expect(snaps[1]).toMatchObject({
          freeSavingsBalance: 750_000,
          emergencyFundBalance: 0,
          totalBalance: 1_000_000,
          deltaAmount: 0,
          sourceEvent: "wishlist_withdraw",
        });

        // 3. Hapus wishlist belum dibeli (auto-refund Rp 250.000 ke Tabungan Bebas)
        const deleted = await wishlistActions.deleteWishlist(wishlistId);
        if (!deleted.success) throw new Error(deleted.error);
        expect(deleted.data.refundedAmount).toBe(250_000);

        const vaultAfterDelete = await savingsQueries.getSavingsAccount();
        if (!vaultAfterDelete.success) throw new Error(vaultAfterDelete.error);
        expect(vaultAfterDelete.data).toMatchObject({
          freeSavingsBalance: 1_000_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 0,
          totalVaultBalance: 1_000_000,
        });

        snaps = await listSnapshots();
        expect(snaps).toHaveLength(3);
        expect(snaps[2]).toMatchObject({
          freeSavingsBalance: 1_000_000,
          emergencyFundBalance: 0,
          totalBalance: 1_000_000,
          deltaAmount: 0,
          sourceEvent: "wishlist_withdraw",
        });
        expect(snaps.every((s) => s.totalBalance === 1_000_000)).toBe(true);
        expect(snaps.every((s) => s.deltaAmount === 0)).toBe(true);
      });

      it("hapus wishlist kosong atau sudah terbeli tidak menyentuh saldo maupun mencatat snapshot", async () => {
        const emptyWish = await seedWishlist({
          name: "Wishlist Kosong",
          targetAmount: 300_000,
          savedAmount: 0,
          isPurchased: false,
        });
        const purchasedWish = await seedWishlist({
          name: "Wishlist Sudah Dibeli",
          targetAmount: 200_000,
          savedAmount: 200_000,
          isPurchased: true,
        });

        const delEmpty = await wishlistActions.deleteWishlist(emptyWish.id);
        const delPurchased = await wishlistActions.deleteWishlist(
          purchasedWish.id
        );

        expect(delEmpty.success).toBe(true);
        if (delEmpty.success) expect(delEmpty.data.refundedAmount).toBe(0);
        expect(delPurchased.success).toBe(true);
        if (delPurchased.success) {
          expect(delPurchased.data.refundedAmount).toBe(0);
        }

        expect((await account()).balance).toBe(1_000_000);
        expect(await listSnapshots()).toHaveLength(0);
      });
    });

    describe("R2: markWishlistAsPurchased menurunkan total kekayaan sekali dan idempoten", () => {
      it("mencatat tepat 1 snapshot wishlist_purchased dengan deltaAmount negatif saat dipanggil berurutan", async () => {
        const wish = await seedWishlist({
          name: "Keyboard Mekanikal",
          targetAmount: 400_000,
        });
        const alloc = await wishlistActions.allocateSavings({
          wishlistId: wish.id,
          amount: 400_000,
          direction: "deposit",
        });
        expect(alloc.success).toBe(true);

        // Sebelum terbeli: total kekayaan masih Rp 1.000.000 (Rp 600.000 bebas + Rp 400.000 impian)
        const vaultBefore = await savingsQueries.getSavingsAccount();
        if (!vaultBefore.success) throw new Error(vaultBefore.error);
        expect(vaultBefore.data.totalVaultBalance).toBe(1_000_000);

        // Panggilan pertama: menandai terbeli dan menurunkan kekayaan Rp 400.000
        const firstPurchase = await wishlistActions.markWishlistAsPurchased(
          wish.id
        );
        if (!firstPurchase.success) throw new Error(firstPurchase.error);
        expect(firstPurchase.data.isPurchased).toBe(true);
        expect(firstPurchase.data.allocations).toHaveLength(1);

        const vaultAfter = await savingsQueries.getSavingsAccount();
        if (!vaultAfter.success) throw new Error(vaultAfter.error);
        expect(vaultAfter.data).toMatchObject({
          freeSavingsBalance: 600_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 0,
          totalVaultBalance: 600_000,
        });

        // Panggilan ulang berurutan: idempoten tanpa snapshot kedua
        const secondPurchase = await wishlistActions.markWishlistAsPurchased(
          wish.id
        );
        if (!secondPurchase.success) throw new Error(secondPurchase.error);
        expect(secondPurchase.data.isPurchased).toBe(true);
        expect(secondPurchase.data.allocations).toHaveLength(1);

        const purchasedSnaps = (await listSnapshots()).filter(
          (s) => s.sourceEvent === "wishlist_purchased"
        );
        expect(purchasedSnaps).toHaveLength(1);
        expect(purchasedSnaps[0]).toMatchObject({
          freeSavingsBalance: 600_000,
          emergencyFundBalance: 0,
          totalBalance: 600_000,
          deltaAmount: -400_000,
          sourceEvent: "wishlist_purchased",
        });
      });

      it("panggilan paralel via runConcurrently hanya menulis tepat 1 snapshot wishlist_purchased", async () => {
        const wish = await seedWishlist({
          name: "Headphone Studio",
          targetAmount: 350_000,
        });
        const alloc = await wishlistActions.allocateSavings({
          wishlistId: wish.id,
          amount: 350_000,
          direction: "deposit",
        });
        expect(alloc.success).toBe(true);

        const results = await runConcurrently(5, () =>
          wishlistActions.markWishlistAsPurchased(wish.id)
        );
        expect(results.every((r) => r.success)).toBe(true);
        for (const r of results) {
          if (r.success) {
            expect(r.data.isPurchased).toBe(true);
            expect(r.data.savedAmount).toBe(350_000);
          }
        }

        const vault = await savingsQueries.getSavingsAccount();
        if (!vault.success) throw new Error(vault.error);
        expect(vault.data).toMatchObject({
          freeSavingsBalance: 650_000,
          wishlistSavingsBalance: 0,
          totalVaultBalance: 650_000,
        });

        const purchasedSnaps = (await listSnapshots()).filter(
          (s) => s.sourceEvent === "wishlist_purchased"
        );
        expect(purchasedSnaps).toHaveLength(1);
        expect(purchasedSnaps[0]).toMatchObject({
          freeSavingsBalance: 650_000,
          emergencyFundBalance: 0,
          totalBalance: 650_000,
          deltaAmount: -350_000,
          sourceEvent: "wishlist_purchased",
        });
      });

      it("menolak markWishlistAsPurchased saat dana belum mencapai target tanpa menulis snapshot", async () => {
        const wish = await seedWishlist({
          name: "Tas Kerja",
          targetAmount: 600_000,
          savedAmount: 250_000,
        });

        const attempt = await wishlistActions.markWishlistAsPurchased(wish.id);
        expect(attempt.success).toBe(false);
        expect(await listSnapshots()).toHaveLength(0);
      });
    });

    describe("R3: aksi non-wishlist tetap menyertakan saldo wishlist aktif di total & grafik", () => {
      it("topUpFreeSavings, transferToEmergencyFund, dan closeMonth mempertahankan dana wishlist Rp 400.000", async () => {
        const wish = await seedWishlist({
          name: "Sepeda Lipat",
          targetAmount: 600_000,
        });
        const allocated = await wishlistActions.allocateSavings({
          wishlistId: wish.id,
          amount: 400_000,
          direction: "deposit",
        });
        expect(allocated.success).toBe(true);
        // Kondisi sekarang: free = 600.000, emergency = 0, wishlist = 400.000, total = 1.000.000

        // 1. Top up tabungan bebas Rp 200.000 → free = 800.000, total = 1.200.000
        const topUp = await savingsActions.topUpFreeSavings(200_000);
        if (!topUp.success) throw new Error(topUp.error);
        expect(topUp.data).toMatchObject({
          freeSavingsBalance: 800_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 400_000,
          totalVaultBalance: 1_200_000,
        });

        // 2. Transfer ke dana darurat Rp 300.000 → free = 500.000, emergency = 300.000, total = 1.200.000
        const emergency =
          await savingsActions.transferToEmergencyFund(300_000);
        if (!emergency.success) throw new Error(emergency.error);
        expect(emergency.data).toMatchObject({
          freeSavingsBalance: 500_000,
          emergencyFundBalance: 300_000,
          wishlistSavingsBalance: 400_000,
          totalVaultBalance: 1_200_000,
        });

        // 3. Tutup buku bulan (surplus Rp 600.000 disapu ke Tabungan Bebas)
        //    → free = 1.100.000, emergency = 300.000, wishlist = 400.000, total = 1.800.000
        const { month, category } = await seedMonth(1_000_000);
        const spent = await txActions.createTransaction(
          expense(category.id, 400_000)
        );
        expect(spent.success).toBe(true);

        const closed = await monthActions.closeMonth({
          monthId: month.id,
          surplusAction: "sweep_to_savings",
        });
        if (!closed.success) throw new Error(closed.error);
        expect(closed.data.sweptAmount).toBe(600_000);

        const vaultFinal = await savingsQueries.getSavingsAccount();
        if (!vaultFinal.success) throw new Error(vaultFinal.error);
        expect(vaultFinal.data).toMatchObject({
          freeSavingsBalance: 1_100_000,
          emergencyFundBalance: 300_000,
          wishlistSavingsBalance: 400_000,
          totalVaultBalance: 1_800_000,
        });

        const snaps = await listSnapshots();
        const topUpSnap = snaps.find((s) => s.sourceEvent === "top_up");
        const emergencySnap = snaps.find(
          (s) => s.sourceEvent === "emergency_transfer"
        );
        const sweepSnap = snaps.find((s) => s.sourceEvent === "month_sweep");

        expect(topUpSnap).toMatchObject({
          freeSavingsBalance: 800_000,
          emergencyFundBalance: 0,
          totalBalance: 1_200_000,
          deltaAmount: 200_000,
        });
        expect(emergencySnap).toMatchObject({
          freeSavingsBalance: 500_000,
          emergencyFundBalance: 300_000,
          totalBalance: 1_200_000,
          deltaAmount: 0,
        });
        expect(sweepSnap).toMatchObject({
          freeSavingsBalance: 1_100_000,
          emergencyFundBalance: 300_000,
          totalBalance: 1_800_000,
          deltaAmount: 600_000,
        });

        // Grafik seluruh timeframe mengembalikan wishlistSavings: 400.000 di titik terbaru
        const charts = await snapshotQueries.getAllTimeframeSnapshots(USER_A);
        const expectedLatestPoint = {
          freeSavings: 1_100_000,
          emergencyFund: 300_000,
          wishlistSavings: 400_000,
          totalWealth: 1_800_000,
        };
        expect(charts.daily.at(-1)).toMatchObject(expectedLatestPoint);
        expect(charts.weekly.at(-1)).toMatchObject(expectedLatestPoint);
        expect(charts.monthly.at(-1)).toMatchObject(expectedLatestPoint);
        expect(charts.yearly.at(-1)).toMatchObject(expectedLatestPoint);
      });
    });

    describe("R4: mutasi paralel pada 2 wishlist berbeda terserialisasi tanpa deadlock", () => {
      it("allocateSavings(W1) dan markWishlistAsPurchased(W2) paralel menghasilkan totalBalance snapshot konsisten", async () => {
        // Kondisi awal: free = 1.000.000, W1 = 0, W2 = 300.000 (siap dibeli) → total = 1.300.000
        const w1 = await seedWishlist({
          name: "Wishlist Satu",
          targetAmount: 500_000,
          savedAmount: 0,
        });
        const w2 = await seedWishlist({
          name: "Wishlist Dua",
          targetAmount: 300_000,
          savedAmount: 300_000,
        });

        const [allocResult, purchaseResult] = await Promise.all([
          wishlistActions.allocateSavings({
            wishlistId: w1.id,
            amount: 200_000,
            direction: "deposit",
          }),
          wishlistActions.markWishlistAsPurchased(w2.id),
        ]);

        expect(allocResult.success).toBe(true);
        expect(purchaseResult.success).toBe(true);

        // Kondisi akhir: free = 800.000, W1 = 200.000 (aktif), W2 = 300.000 (terbeli) → total = 1.000.000
        const vault = await savingsQueries.getSavingsAccount();
        if (!vault.success) throw new Error(vault.error);
        expect(vault.data).toMatchObject({
          freeSavingsBalance: 800_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 200_000,
          totalVaultBalance: 1_000_000,
        });

        const snaps = await listSnapshots();
        expect(snaps).toHaveLength(2);
        expect(snaps.map((s) => s.sourceEvent).toSorted()).toEqual([
          "wishlist_allocate",
          "wishlist_purchased",
        ]);
        expect(snaps.at(-1)?.totalBalance).toBe(vault.data.totalVaultBalance);
      });
    });

    describe("Isolasi akun: wishlist akun lain tidak ikut terhitung", () => {
      it("wishlist aktif milik USER_B tidak memengaruhi saldo maupun snapshot milik USER_A", async () => {
        const wishB = await seedWishlist({
          userId: USER_B,
          name: "Barang Milik B",
          targetAmount: 700_000,
        });
        const allocB = await asOtherUser(() =>
          wishlistActions.allocateSavings({
            wishlistId: wishB.id,
            amount: 500_000,
            direction: "deposit",
          })
        );
        expect(allocB.success).toBe(true);

        const wishA = await seedWishlist({
          userId: USER_A,
          name: "Barang Milik A",
          targetAmount: 300_000,
        });
        const allocA = await wishlistActions.allocateSavings({
          wishlistId: wishA.id,
          amount: 100_000,
          direction: "deposit",
        });
        expect(allocA.success).toBe(true);

        const vaultA = await savingsQueries.getSavingsAccount();
        if (!vaultA.success) throw new Error(vaultA.error);
        expect(vaultA.data).toMatchObject({
          freeSavingsBalance: 900_000,
          emergencyFundBalance: 0,
          wishlistSavingsBalance: 100_000,
          totalVaultBalance: 1_000_000,
        });

        const snapsA = await listSnapshots(USER_A);
        expect(snapsA).toHaveLength(1);
        expect(snapsA[0]).toMatchObject({
          freeSavingsBalance: 900_000,
          totalBalance: 1_000_000,
          deltaAmount: 0,
          sourceEvent: "wishlist_allocate",
        });

        // Aksi tabungan USER_A juga tidak bocor saldo wishlist USER_B
        const topUpA = await savingsActions.topUpFreeSavings(50_000);
        if (!topUpA.success) throw new Error(topUpA.error);
        expect(topUpA.data).toMatchObject({
          freeSavingsBalance: 950_000,
          wishlistSavingsBalance: 100_000,
          totalVaultBalance: 1_050_000,
        });

        // Akses silang: USER_A tidak bisa menandai terbeli wishlist milik USER_B
        const crossPurchase = await wishlistActions.markWishlistAsPurchased(
          wishB.id
        );
        expect(crossPurchase.success).toBe(false);

        const vaultB = await asOtherUser(() =>
          savingsQueries.getSavingsAccount()
        );
        if (!vaultB.success) throw new Error(vaultB.error);
        expect(vaultB.data).toMatchObject({
          freeSavingsBalance: 500_000,
          wishlistSavingsBalance: 500_000,
          totalVaultBalance: 1_000_000,
        });
      });
    });
  }
);
