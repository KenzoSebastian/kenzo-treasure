/**
 * Uji PLANAUDITKEAMANAN F6 terhadap PostgreSQL:
 * - No 49: membuat bulan yang sama bersamaan tidak membocorkan SQL atau ID ke klien.
 * - No 45: antrean offline akun lama tidak dicatat ke akun lain yang sedang login di tab lain.
 *
 * Kabar pindah siklus (U4) diuji di test No 25 pada `money-integrity.integration.test.ts`.
 * Dilewati tanpa `TEST_DATABASE_URL`; lihat `helpers/integration-env.ts` untuk cara menjalankan.
 */
import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  TEST_DATABASE_URL,
  USER_A,
  asOtherUser,
  expense,
  resetTestUsers,
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

describe.skipIf(!TEST_DATABASE_URL)("Pesan error & antrean lintas akun (PostgreSQL)", () => {
  let db: typeof import("@/db").db;
  let t: typeof import("@/db/schema");
  let orm: typeof import("drizzle-orm");
  let monthActions: typeof import("../months");
  let txActions: typeof import("../transactions");

  beforeAll(async () => {
    ({ db, t, orm } = await setupIntegrationDb());
    monthActions = await import("../months");
    txActions = await import("../transactions");
  });

  beforeEach(resetTestUsers);

  it("No 49: bulan sama yang dibuat bersamaan dibalas pesan ramah tanpa SQL atau ID", async () => {
    await seedMonth();
    // Ketiganya lolos cek "bulan sudah ada" sebelum ada yang menyimpan, sehingga yang kalah
    // ditolak constraint unik di database.
    const results = await runConcurrently(3, () =>
      monthActions.createMonthlyCycle({
        year: 2026,
        monthIndex: 2,
        baseSalary: 2_000_000,
        rolloverSavings: true,
        allowUnclosedPrevious: true,
      })
    );

    expect(results.filter((r) => r.success)).toHaveLength(1);
    const errors = results.flatMap((r) => (r.success ? [] : [r.error]));
    expect(errors).toEqual([
      "Siklus bulan untuk Februari 2026 sudah pernah dibuat.",
      "Siklus bulan untuk Februari 2026 sudah pernah dibuat.",
    ]);
    for (const error of errors) {
      expect(error).not.toContain(USER_A);
      expect(error.toLowerCase()).not.toContain("insert");
    }
  });

  it("No 45: transaksi antrean akun A tidak tercatat saat sesi browser milik akun B", async () => {
    const { category } = await seedMonth();
    // Perangkat mengirim pemilik antrean sebagai `explicitUserId` (lihat `use-offline-sync.ts`).
    const queued = { ...expense(category.id, 25_000), clientId: crypto.randomUUID() };

    const whileB = await asOtherUser(() => txActions.createTransaction(queued, USER_A));
    expect(whileB.success).toBe(false);
    // `retryable`: antrean membiarkannya menunggu, bukan menandainya ditolak.
    if (!whileB.success) expect(whileB.retryable).toBe(true);
    const [{ total }] = await db.select({ total: orm.count() }).from(t.transactions);
    expect(total).toBe(0);

    // Setelah akun A login lagi, transaksi yang sama terkirim normal.
    const whileA = await txActions.createTransaction(queued, USER_A);
    expect(whileA.success).toBe(true);
  });
});
