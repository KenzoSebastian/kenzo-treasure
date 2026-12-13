/**
 * Uji alat bantu integration test (PLANAUDITKEAMANAN F0): identitas sesi per rantai async
 * dan panggilan bersamaan. Fase berikutnya bergantung pada keduanya untuk membuktikan
 * isolasi antar-akun dan penguncian baris, jadi alatnya sendiri harus terbukti benar.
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
  asUser,
  resetTestUsers,
  runConcurrently,
  session,
  setupIntegrationDb,
} from "./helpers/integration-env";

describe.skipIf(!TEST_DATABASE_URL)("Alat uji integration (PostgreSQL)", () => {
  let savings: typeof import("../savings");

  beforeAll(async () => {
    await setupIntegrationDb();
    savings = await import("../savings");
  });

  beforeEach(resetTestUsers);

  it("asUser memisahkan identitas sesi saat aksi dua akun berjalan bersamaan", async () => {
    const results = await runConcurrently(6, (index) =>
      asUser(index % 2 === 0 ? USER_A : USER_B, () => savings.topUpFreeSavings(100_000))
    );

    expect(results.every((result) => result.success)).toBe(true);
    expect((await account(USER_A)).balance).toBe(1_300_000);
    expect((await account(USER_B)).balance).toBe(1_300_000);
  });

  it("asOtherUser memakai akun B tanpa mengubah sesi bawaan", async () => {
    const result = await asOtherUser(() => savings.topUpFreeSavings(50_000));

    expect(result.success).toBe(true);
    expect(session.userId).toBe(USER_A);
    expect((await account(USER_B)).balance).toBe(1_050_000);
    expect((await account(USER_A)).balance).toBe(1_000_000);
  });

  it("asUser(null) menjalankan aksi tanpa sesi", async () => {
    const result = await asUser(null, () => savings.topUpFreeSavings(50_000));

    expect(result.success).toBe(false);
    expect((await account(USER_A)).balance).toBe(1_000_000);
  });

  it("runConcurrently memulai semua panggilan sebelum ada yang selesai", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    await runConcurrently(5, async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Bun.sleep(20);
      inFlight -= 1;
    });

    expect(maxInFlight).toBe(5);
    expect(() => runConcurrently(0, async () => null)).toThrow();
  });
});
