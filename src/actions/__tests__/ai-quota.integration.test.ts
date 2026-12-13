/**
 * Uji PLANAUDITKEAMANAN F5 (audit No 30, Keputusan K3) terhadap PostgreSQL: jatah evaluasi
 * AI 5 kali per hari WIB per akun, dipakai secara atomik dan dikembalikan bila Gemini gagal
 * atau jawabannya tidak lolos skema.
 *
 * Gemini diganti klien tiruan, jadi test ini tidak pernah memanggil jaringan atau mengirim
 * data ke Google. Dilewati tanpa `TEST_DATABASE_URL`; lihat `helpers/integration-env.ts`.
 */
import { beforeAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { getJakartaToday } from "@/lib/month-cycle";
import {
  AI_REVIEW_DAILY_PROVIDER_ATTEMPTS,
  resetAiProviderAttempts,
} from "@/lib/ai/review-quota";
import {
  TEST_DATABASE_URL,
  USER_A,
  USER_B,
  resetTestUsers,
  runConcurrently,
  seedMonth,
  setupIntegrationDb,
} from "./helpers/integration-env";

type GeminiAnswer = { text: string | undefined };

const validAnswer = JSON.stringify({
  executiveSummary: "Pengeluaran bulan ini terkendali.",
  tacticalRecommendations: ["Kurangi jajan harian"],
  nextMonthAllocationAdvice: ["Naikkan setoran tabungan"],
});

/** Perilaku klien Gemini tiruan; diatur ulang sebelum tiap test. */
const gemini = {
  enabled: true,
  calls: 0,
  respond: async (): Promise<GeminiAnswer> => ({ text: validAnswer }),
};

const fakeClient = {
  models: {
    generateContent: async (): Promise<GeminiAnswer> => {
      gemini.calls += 1;
      return gemini.respond();
    },
  },
};

describe.skipIf(!TEST_DATABASE_URL)("Kuota evaluasi AI (PostgreSQL)", () => {
  let db: typeof import("@/db").db;
  let t: typeof import("@/db/schema");
  let orm: typeof import("drizzle-orm");
  let reviewActions: typeof import("../ai-review");

  /** Hitungan kuota tersimpan milik `userId`. */
  async function quota(userId: string = USER_A) {
    const [row] = await db
      .select({ count: t.users.aiReviewCount, windowStart: t.users.aiReviewWindowStart })
      .from(t.users)
      .where(orm.eq(t.users.id, userId));
    return row;
  }

  beforeAll(async () => {
    ({ db, t, orm } = await setupIntegrationDb());
    // Pengaman: bila tiruan di bawah gagal terpasang, klien asli tidak punya kunci API
    // sehingga test gagal alih-alih memanggil Gemini sungguhan.
    delete process.env.GEMINI_API_KEY;
    const realGemini = await import("@/lib/ai/gemini");
    mock.module("@/lib/ai/gemini", () => ({
      ...realGemini,
      getGeminiClient: () => (gemini.enabled ? fakeClient : null),
    }));
    reviewActions = await import("../ai-review");
  });

  beforeEach(async () => {
    await resetTestUsers();
    resetAiProviderAttempts();
    gemini.enabled = true;
    gemini.calls = 0;
    gemini.respond = async () => ({ text: validAnswer });
  });

  it("6 permintaan bersamaan: tepat 5 lolos, 1 ditolak dengan sisa waktu", async () => {
    const { month } = await seedMonth();
    gemini.respond = async () => {
      // Jeda kecil agar keenam permintaan benar-benar tumpang tindih.
      await Bun.sleep(20);
      return { text: validAnswer };
    };

    const results = await runConcurrently(6, () => reviewActions.generateMonthlyReview(month.id));

    const succeeded = results.filter((r) => r.success);
    expect(succeeded).toHaveLength(5);
    for (const r of succeeded) {
      if (r.success) expect(r.data.generatedBy).toBe("gemini");
    }
    const errors = results.flatMap((r) => (r.success ? [] : [r.error]));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Batas evaluasi AI hari ini sudah tercapai (5 kali)");
    expect(errors[0]).toMatch(/Coba lagi dalam \d/);
    // Permintaan yang ditolak tidak sampai ke Gemini.
    expect(gemini.calls).toBe(5);
    expect(await quota()).toEqual({ count: 5, windowStart: getJakartaToday() });
    // Kuota dihitung per akun.
    expect((await quota(USER_B)).count).toBe(0);
  });

  it("jawaban rusak, field kosong, dan error Gemini tidak menghabiskan jatah", async () => {
    const { month } = await seedMonth();
    const failures: Array<() => Promise<GeminiAnswer>> = [
      async () => ({ text: "Maaf, saya tidak bisa membantu." }),
      async () => ({ text: undefined }),
      async () => ({
        text: JSON.stringify({
          executiveSummary: "",
          tacticalRecommendations: [],
          nextMonthAllocationAdvice: [],
        }),
      }),
      async () => {
        throw new Error("503 Service Unavailable");
      },
    ];

    for (const respond of failures) {
      gemini.respond = respond;
      const res = await reviewActions.generateMonthlyReview(month.id);
      expect(res).toEqual({
        success: false,
        error: "Evaluasi AI gagal dibuat. Jatah hari ini tidak berkurang; silakan coba lagi.",
      });
      expect((await quota()).count).toBe(0);
    }

    gemini.respond = async () => ({ text: validAnswer });
    const ok = await reviewActions.generateMonthlyReview(month.id);
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.executiveSummary).toBe("Pengeluaran bulan ini terkendali.");
      expect(ok.data.generatedBy).toBe("gemini");
    }
    expect((await quota()).count).toBe(1);
  });

  it("gagal sebelum sampai ke Gemini tidak menghabiskan jatah", async () => {
    const { month } = await seedMonth();

    const missing = await reviewActions.generateMonthlyReview(crypto.randomUUID());
    expect(missing.success).toBe(false);

    gemini.enabled = false;
    const deterministic = await reviewActions.generateMonthlyReview(month.id);
    expect(deterministic.success).toBe(true);
    if (deterministic.success) expect(deterministic.data.generatedBy).toBe("deterministic-engine");

    expect(gemini.calls).toBe(0);
    expect(await quota()).toEqual({ count: 0, windowStart: null });
  });

  it("hari WIB baru memulai hitungan dari awal", async () => {
    const { month } = await seedMonth();
    await db
      .update(t.users)
      .set({ aiReviewCount: 5, aiReviewWindowStart: "2020-01-01" })
      .where(orm.eq(t.users.id, USER_A));

    const res = await reviewActions.generateMonthlyReview(month.id);

    expect(res.success).toBe(true);
    expect(await quota()).toEqual({ count: 1, windowStart: getJakartaToday() });
  });

  it("pengembalian jatah tidak mengurangi hitungan hari berikutnya", async () => {
    const { month } = await seedMonth();
    gemini.respond = async () => {
      // Hari WIB berganti saat menunggu Gemini dan hitungan hari baru sudah berjalan.
      await db
        .update(t.users)
        .set({ aiReviewCount: 3, aiReviewWindowStart: "2099-01-01" })
        .where(orm.eq(t.users.id, USER_A));
      return { text: "bukan json" };
    };

    const res = await reviewActions.generateMonthlyReview(month.id);

    expect(res.success).toBe(false);
    expect(await quota()).toEqual({ count: 3, windowStart: "2099-01-01" });
  });

  it("permintaan hari sebelumnya yang terlambat tidak memundurkan tanggal kuota", async () => {
    const { month } = await seedMonth();
    await db.update(t.users)
      .set({ aiReviewCount: 2, aiReviewWindowStart: "2099-01-01" })
      .where(orm.eq(t.users.id, USER_A));

    const result = await reviewActions.generateMonthlyReview(month.id);
    expect(result.success).toBe(false);
    expect(gemini.calls).toBe(0);
    expect(await quota()).toEqual({ count: 2, windowStart: "2099-01-01" });
  });

  it("plafon percobaan provider membatasi retry jawaban invalid sambil menjaga refund K3", async () => {
    const { month } = await seedMonth();
    gemini.respond = async () => ({ text: "bukan json" });

    for (let i = 0; i < AI_REVIEW_DAILY_PROVIDER_ATTEMPTS; i++) {
      const failed = await reviewActions.generateMonthlyReview(month.id);
      expect(failed.success).toBe(false);
    }

    expect(gemini.calls).toBe(AI_REVIEW_DAILY_PROVIDER_ATTEMPTS);
    expect((await quota()).count).toBe(0);

    const blocked = await reviewActions.generateMonthlyReview(month.id);
    expect(blocked.success).toBe(false);
    if (!blocked.success) {
      expect(blocked.error).toContain("Terlalu banyak percobaan Evaluasi AI");
    }
    expect(gemini.calls).toBe(AI_REVIEW_DAILY_PROVIDER_ATTEMPTS);
    expect((await quota()).count).toBe(0);
  });
});
