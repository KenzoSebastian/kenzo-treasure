import { describe, expect, it } from "bun:test";
import {
  AI_DISCLOSED_DATA_ITEMS,
  AI_NOT_SENT_SUMMARY,
  grantAiReviewConsent,
  hasAiReviewConsent,
  revokeAiReviewConsent,
} from "@/lib/ai/review-consent";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe("ai-review-consent (audit No 14)", () => {
  it("memisahkan persetujuan per akun di localStorage dan mendukung pencabutan", () => {
    const storage = memoryStorage();
    expect(hasAiReviewConsent("user-a", storage)).toBe(false);
    expect(grantAiReviewConsent("user-a", storage)).toBe(true);
    expect(hasAiReviewConsent("user-a", storage)).toBe(true);
    expect(hasAiReviewConsent("user-b", storage)).toBe(false);

    revokeAiReviewConsent("user-a", storage);
    expect(hasAiReviewConsent("user-a", storage)).toBe(false);
  });

  it("mengabaikan penyimpanan saat userId kosong atau storage diblokir", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(hasAiReviewConsent(undefined, blocked)).toBe(false);
    expect(grantAiReviewConsent("user-a", blocked)).toBe(false);
    expect(grantAiReviewConsent(undefined, memoryStorage())).toBe(false);
    expect(() => revokeAiReviewConsent("user-a", blocked)).not.toThrow();
  });

  it("mencantumkan ringkasan data yang dikirim ke Google Gemini secara eksplisit", () => {
    expect(AI_DISCLOSED_DATA_ITEMS.length).toBeGreaterThanOrEqual(3);
    expect(AI_DISCLOSED_DATA_ITEMS.join(" ")).toContain("pemasukan");
    expect(AI_DISCLOSED_DATA_ITEMS.join(" ")).toContain("pengeluaran");
    expect(AI_NOT_SENT_SUMMARY).toContain("Google Gemini");
  });
});
