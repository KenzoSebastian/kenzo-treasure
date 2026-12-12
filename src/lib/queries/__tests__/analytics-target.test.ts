/// <reference types="bun-types" />
import { describe, expect, it, mock } from "bun:test";

// Sesi tidak dipakai oleh helper murni; cegah klien Supabase server ikut termuat.
mock.module("@/lib/queries/auth", () => ({ getCachedUserId: async () => null }));

const { resolveAnalyticsCategoryTarget } = await import("../analytics");

describe("resolveAnalyticsCategoryTarget (audit No 21)", () => {
  it("menyamakan persen Uang Bebas dengan Dashboard: 1 jt + bonus 3 jt, terpakai 2 jt = 50%", () => {
    const target = resolveAnalyticsCategoryTarget("uang_bebas_tabungan", 1_000_000, 3_000_000);
    expect(target).toBe(4_000_000);
    expect(Math.round((2_000_000 / target) * 100)).toBe(50);
  });

  it("tidak menambah bonus ke pos selain Uang Bebas", () => {
    expect(resolveAnalyticsCategoryTarget("pos_wajib", 600_000, 3_000_000)).toBe(600_000);
    expect(resolveAnalyticsCategoryTarget("kebutuhan", 1_500_000, 3_000_000)).toBe(1_500_000);
  });

  it("membiarkan target mentah apa adanya saat tidak ada bonus", () => {
    expect(resolveAnalyticsCategoryTarget("uang_bebas_tabungan", 1_000_000, 0)).toBe(1_000_000);
  });
});
