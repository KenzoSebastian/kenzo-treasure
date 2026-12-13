import { beforeEach, describe, expect, it } from "bun:test";
import {
  AI_REVIEW_DAILY_LIMIT,
  AI_REVIEW_DAILY_PROVIDER_ATTEMPTS,
  consumeAiProviderAttempt,
  describeTimeUntilQuotaReset,
  providerAttemptLimitMessage,
  quotaExceededMessage,
  resetAiProviderAttempts,
} from "@/lib/ai/review-quota";

beforeEach(() => {
  resetAiProviderAttempts();
});

/**
 * Audit No 30 / Keputusan K3: jatah evaluasi AI direset tiap tengah malam WIB (UTC+7),
 * bukan tengah malam UTC atau zona waktu server.
 */
describe("describeTimeUntilQuotaReset", () => {
  it("counts down to the next WIB midnight", () => {
    // 10:30 WIB → sisa 13 jam 30 menit.
    expect(describeTimeUntilQuotaReset(new Date("2026-12-13T03:30:00Z"))).toBe("13 jam 30 menit");
  });

  it("uses WIB midnight, not UTC midnight", () => {
    // 23:00 WIB (16:00 UTC) → sisa 1 jam, walau di UTC masih 8 jam lagi.
    expect(describeTimeUntilQuotaReset(new Date("2026-12-13T16:00:00Z"))).toBe("1 jam");
  });

  it("rounds leftover seconds up so it never says 0 menit", () => {
    // 23:59:30 WIB → sisa 30 detik, ditulis 1 menit.
    expect(describeTimeUntilQuotaReset(new Date("2026-12-13T16:59:30Z"))).toBe("1 menit");
  });

  it("drops the minutes part on a whole hour and the hours part under an hour", () => {
    expect(describeTimeUntilQuotaReset(new Date("2026-12-13T14:00:00Z"))).toBe("3 jam");
    expect(describeTimeUntilQuotaReset(new Date("2026-12-13T16:15:00Z"))).toBe("45 menit");
  });
});

describe("quotaExceededMessage", () => {
  it("states the daily limit and the time left", () => {
    const message = quotaExceededMessage(new Date("2026-12-13T16:00:00Z"));
    expect(message).toContain(`${AI_REVIEW_DAILY_LIMIT} kali`);
    expect(message).toContain("Coba lagi dalam 1 jam.");
  });
});

describe("consumeAiProviderAttempt", () => {
  it("mengizinkan sampai AI_REVIEW_DAILY_PROVIDER_ATTEMPTS dan menolak panggilan berikutnya", () => {
    for (let i = 0; i < AI_REVIEW_DAILY_PROVIDER_ATTEMPTS; i++) {
      expect(consumeAiProviderAttempt("user-1", "2026-12-13")).toBe(true);
    }
    expect(consumeAiProviderAttempt("user-1", "2026-12-13")).toBe(false);
    // Akun lain atau hari WIB baru tetap bisa mencoba.
    expect(consumeAiProviderAttempt("user-2", "2026-12-13")).toBe(true);
    expect(consumeAiProviderAttempt("user-1", "2026-12-14")).toBe(true);
  });

  it("menyertakan sisa waktu sampai tengah malam WIB pada pesan batas percobaan", () => {
    const message = providerAttemptLimitMessage(new Date("2026-12-13T16:00:00Z"));
    expect(message).toContain("Terlalu banyak percobaan Evaluasi AI yang gagal hari ini.");
    expect(message).toContain("Coba lagi dalam 1 jam.");
  });
});
