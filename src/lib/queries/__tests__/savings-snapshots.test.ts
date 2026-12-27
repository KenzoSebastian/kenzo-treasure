/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test";
import {
  collapseSameDaySnapshots,
  buildDailyPoints,
  buildWeeklyPoints,
  buildMonthlyPoints,
  buildYearlyPoints,
  getJakartaReferenceDate,
} from "../savings-snapshots";

describe("Savings Snapshots Query & Time-Series Engine (Fase 3)", () => {
  it("collapses multiple same-day snapshots by picking the latest record of the day", () => {
    const raw = [
      {
        snapshotDate: "2026-11-20",
        freeSavingsBalance: 4_000_000,
        emergencyFundBalance: 1_000_000,
        totalBalance: 5_000_000,
        deltaAmount: 1_000_000,
        createdAt: new Date("2026-11-20T08:00:00Z"),
      },
      {
        snapshotDate: "2026-11-20",
        freeSavingsBalance: 4_500_000,
        emergencyFundBalance: 1_000_000,
        totalBalance: 5_500_000,
        deltaAmount: 500_000,
        createdAt: new Date("2026-11-20T14:30:00Z"),
      },
    ];

    const collapsed = collapseSameDaySnapshots(raw);
    expect(collapsed.size).toBe(1);
    const dayEntry = collapsed.get("2026-11-20");
    expect(dayEntry).toBeDefined();
    expect(dayEntry?.freeSavingsBalance).toBe(4_500_000);
    expect(dayEntry?.totalBalance).toBe(5_500_000);
  });

  it("forward-fills missing days across a 30-day window without dropping balance to 0", () => {
    const refDate = new Date("2026-11-24T12:00:00Z");
    const raw = [
      {
        snapshotDate: "2026-11-01",
        freeSavingsBalance: 5_000_000,
        emergencyFundBalance: 2_000_000,
        totalBalance: 7_000_000,
        deltaAmount: 7_000_000,
        createdAt: new Date("2026-11-01T10:00:00Z"),
      },
      {
        snapshotDate: "2026-11-15",
        freeSavingsBalance: 6_000_000,
        emergencyFundBalance: 2_000_000,
        totalBalance: 8_000_000,
        deltaAmount: 1_000_000,
        createdAt: new Date("2026-11-15T10:00:00Z"),
      },
    ];

    const dayMap = collapseSameDaySnapshots(raw);
    const points = buildDailyPoints(dayMap, raw, 6_000_000, 2_000_000, refDate);

    expect(points.length).toBe(30);

    // Titik tanggal 2026-11-10 (tidak ada mutasi) harus forward-fill dari saldo 1 Nov (7_000_000)
    const midPoint = points.find((p) => p.date === "2026-11-10");
    expect(midPoint).toBeDefined();
    expect(midPoint?.totalWealth).toBe(7_000_000);

    // Titik tanggal 2026-11-24 (hari ini, setelah mutasi 15 Nov) harus forward-fill dari saldo 15 Nov (8_000_000)
    const todayPoint = points.find((p) => p.date === "2026-11-24");
    expect(todayPoint).toBeDefined();
    expect(todayPoint?.totalWealth).toBe(8_000_000);
  });

  it("preserves fallback balance when user has zero historical snapshots (cold start)", () => {
    const refDate = new Date("2026-11-24T12:00:00Z");
    const dayMap = new Map();
    const points = buildDailyPoints(dayMap, [], 9_500_000, 0, refDate);

    expect(points.length).toBe(30);
    expect(points[0].totalWealth).toBe(9_500_000);
    expect(points[29].totalWealth).toBe(9_500_000);
  });

  it("generates 12 weekly and 12 monthly points reliably", () => {
    const refDate = new Date("2026-11-24T12:00:00Z");
    const dayMap = new Map();
    const weekly = buildWeeklyPoints(dayMap, [], 9_500_000, 500_000, refDate);
    const monthly = buildMonthlyPoints([], 9_500_000, 500_000, refDate);
    const yearly = buildYearlyPoints([], 9_500_000, 500_000, refDate);

    expect(weekly.length).toBe(12);
    expect(monthly.length).toBe(12);
    expect(yearly.length).toBe(3);

    for (const p of weekly) {
      expect(p.totalWealth).toBe(10_000_000);
      expect(Number.isNaN(p.totalWealth)).toBe(false);
    }

    for (const p of monthly) {
      expect(p.totalWealth).toBe(10_000_000);
      expect(Number.isNaN(p.totalWealth)).toBe(false);
    }
  });
});

describe("Tanggal acuan grafik memakai WIB (audit No 28)", () => {
  it("pukul 01.00 WIB sudah dihitung hari berikutnya walau jam UTC masih kemarin", () => {
    // 2026-12-13 18:00 UTC = 2026-12-14 01:00 WIB
    const reference = getJakartaReferenceDate(new Date("2026-12-13T18:00:00Z"));
    const points = buildDailyPoints(new Map(), [], 0, 0, reference);
    expect(points.at(-1)?.date).toBe("2026-12-14");
    expect(points).toHaveLength(30);
  });

  it("pukul 23.59 WIB masih hari yang sama", () => {
    const reference = getJakartaReferenceDate(new Date("2026-12-14T16:59:00Z"));
    expect(buildDailyPoints(new Map(), [], 0, 0, reference).at(-1)?.date).toBe("2026-12-14");
  });

  it("melewati 29 Februari pada tahun kabisat", () => {
    const reference = getJakartaReferenceDate(new Date("2028-03-01T00:00:00Z"));
    const dates = buildDailyPoints(new Map(), [], 0, 0, reference).map((p) => p.date);
    expect(dates).toContain("2028-02-29");
    expect(dates.at(-1)).toBe("2028-03-01");
  });
});

describe("R5: Dana Impian (wishlist) ikut diteruskan di seluruh 4 timeframe & cold start", () => {
  it("menurunkan wishlistSavings dari totalBalance dan meneruskannya saat forward-fill di 4 timeframe", () => {
    const refDate = new Date("2026-11-24T12:00:00Z");
    const raw = [
      {
        snapshotDate: "2026-11-01",
        freeSavingsBalance: 4_000_000,
        emergencyFundBalance: 2_000_000,
        totalBalance: 7_250_000, // wishlistSavings = 1_250_000
        deltaAmount: 0,
        createdAt: new Date("2026-11-01T10:00:00Z"),
      },
      {
        snapshotDate: "2026-11-15",
        freeSavingsBalance: 4_000_000,
        emergencyFundBalance: 2_000_000,
        totalBalance: 6_000_000, // wishlist Rp 1.250.000 ditandai terbeli
        deltaAmount: -1_250_000,
        createdAt: new Date("2026-11-15T10:00:00Z"),
      },
    ];

    const dayMap = collapseSameDaySnapshots(raw);
    const daily = buildDailyPoints(dayMap, raw, 4_000_000, 2_000_000, refDate, 0);
    const beforeBuy = daily.find((p) => p.date === "2026-11-10");
    expect(beforeBuy).toMatchObject({
      freeSavings: 4_000_000,
      emergencyFund: 2_000_000,
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
    });
    const afterBuy = daily.find((p) => p.date === "2026-11-24");
    expect(afterBuy).toMatchObject({
      freeSavings: 4_000_000,
      emergencyFund: 2_000_000,
      wishlistSavings: 0,
      totalWealth: 6_000_000,
    });

    // Weekly sebelum 15 Nov (misal minggu 2026-11-10) juga wajib membawa wishlistSavings = 1_250_000
    const weekly = buildWeeklyPoints(dayMap, raw, 4_000_000, 2_000_000, refDate, 0);
    const weekBeforeBuy = weekly.find((p) => p.date === "2026-11-10");
    expect(weekBeforeBuy).toMatchObject({
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
    });

    // Monthly & yearly dengan 1 snapshot ber-wishlist aktif (belum dibeli)
    const activeOnly = [raw[0]];
    const monthly = buildMonthlyPoints(activeOnly, 4_000_000, 2_000_000, refDate, 1_250_000);
    expect(monthly.at(-1)).toMatchObject({
      freeSavings: 4_000_000,
      emergencyFund: 2_000_000,
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
    });
    const yearly = buildYearlyPoints(activeOnly, 4_000_000, 2_000_000, refDate, 1_250_000);
    expect(yearly.at(-1)).toMatchObject({
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
    });
  });

  it("cold start tanpa snapshot tetap memasukkan fallbackWishlist ke semua 4 timeframe", () => {
    const refDate = new Date("2026-11-24T12:00:00Z");
    const emptyMap = new Map();
    const daily = buildDailyPoints(emptyMap, [], 3_000_000, 2_000_000, refDate, 1_250_000);
    const weekly = buildWeeklyPoints(emptyMap, [], 3_000_000, 2_000_000, refDate, 1_250_000);
    const monthly = buildMonthlyPoints([], 3_000_000, 2_000_000, refDate, 1_250_000);
    const yearly = buildYearlyPoints([], 3_000_000, 2_000_000, refDate, 1_250_000);

    for (const point of [daily[0], daily[29], weekly[11], monthly[11], yearly[2]]) {
      expect(point.wishlistSavings).toBe(1_250_000);
      expect(point.totalWealth).toBe(6_250_000);
    }
  });

  it("bucket sebelum snapshot pertama pada weekly, monthly, dan yearly memakai allSorted[0] bukan saldo live, serta bucket kosong pasca-mutasi ber-delta 0", () => {
    const refDate = new Date("2026-12-27T12:00:00Z");
    const raw = [
      {
        snapshotDate: "2026-11-01",
        freeSavingsBalance: 4_000_000,
        emergencyFundBalance: 2_000_000,
        totalBalance: 7_250_000, // wishlistSavings = 1_250_000
        deltaAmount: 0,
        createdAt: new Date("2026-11-01T10:00:00Z"),
      },
      {
        snapshotDate: "2026-11-15",
        freeSavingsBalance: 4_000_000,
        emergencyFundBalance: 2_000_000,
        totalBalance: 6_000_000, // wishlist dibeli
        deltaAmount: -1_250_000,
        createdAt: new Date("2026-11-15T10:00:00Z"),
      },
    ];
    const dayMap = collapseSameDaySnapshots(raw);

    // Saldo live terkini (setelah pembelian) = free 4jt, emergency 2jt, wishlist 0 (total 6jt)
    const weekly = buildWeeklyPoints(dayMap, raw, 4_000_000, 2_000_000, refDate, 0);
    const monthly = buildMonthlyPoints(raw, 4_000_000, 2_000_000, refDate, 0);
    const yearly = buildYearlyPoints(raw, 4_000_000, 2_000_000, refDate, 0);

    // 1. Bucket sebelum snapshot pertama (2026-11-01) wajib memakai baseline allSorted[0] (7.250.000), bukan 6.000.000
    expect(weekly[0]).toMatchObject({
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
      delta: 0,
    });
    const octMonth = monthly.find((p) => p.date.startsWith("2026-10"));
    expect(octMonth).toMatchObject({
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
      delta: 0,
    });
    const prevYear = yearly.find((p) => p.label === "2025");
    expect(prevYear).toMatchObject({
      wishlistSavings: 1_250_000,
      totalWealth: 7_250_000,
      delta: 0,
    });

    // 2. Bucket yang memuat snapshot 2026-11-15 menyimpan delta -1.250.000, sedangkan bucket kosong sesudahnya delta = 0
    const novMonth = monthly.find((p) => p.date.startsWith("2026-11"));
    const decMonth = monthly.find((p) => p.date.startsWith("2026-12"));
    expect(novMonth).toMatchObject({ totalWealth: 6_000_000, delta: -1_250_000 });
    expect(decMonth).toMatchObject({ totalWealth: 6_000_000, delta: 0 });
    expect(weekly.at(-1)).toMatchObject({ totalWealth: 6_000_000, delta: 0 });
  });
});
