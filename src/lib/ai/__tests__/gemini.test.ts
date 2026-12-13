import { describe, expect, it } from "bun:test";
import { buildDeterministicMonthlyEvaluation, parseGeminiReview } from "@/lib/ai/gemini";
import type { CategoryDetailItem, MonthlyCycleDetail } from "@/types";

/**
 * Audit No 17: `mostOverspentCategory` hanya boleh terisi bila ada pos yang
 * terpakai > target. Sebelumnya pos 100 rb dari 600 rb (17%) ikut terpilih dan
 * modal menulis "Melebihi target sebesar Rp 0 (17%)".
 * Hanya menguji mesin deterministik murni; tidak memanggil jaringan/Gemini.
 */
function makeCategory(
  overrides: Partial<CategoryDetailItem> & Pick<CategoryDetailItem, "id" | "name" | "targetBudget" | "spentAmount">
): CategoryDetailItem {
  return {
    monthId: "month-1",
    liabilityId: null,
    icon: "wallet",
    group: "kebutuhan",
    remainingBudget: overrides.targetBudget - overrides.spentAmount,
    status: overrides.spentAmount > overrides.targetBudget ? "overbudget" : "healthy",
    isTemporary: false,
    sortOrder: 0,
    ...overrides,
  };
}

function makeDetail(categories: CategoryDetailItem[]): MonthlyCycleDetail {
  const totalSpent = categories.reduce((sum, c) => sum + c.spentAmount, 0);
  const now = new Date();
  return {
    id: "month-1",
    userId: "user-1",
    name: "Desember 2026",
    year: 2026,
    monthIndex: 12,
    isClosed: false,
    createdAt: now,
    updatedAt: now,
    incomes: [],
    categories,
    totalIncome: 4_000_000,
    totalBudget: categories.reduce((sum, c) => sum + c.targetBudget, 0),
    totalSpent,
    netCashflow: 4_000_000 - totalSpent,
  };
}

describe("buildDeterministicMonthlyEvaluation — mostOverspentCategory (Audit No 17)", () => {
  it("returns null when no category spent more than its target", () => {
    const review = buildDeterministicMonthlyEvaluation(
      makeDetail([
        makeCategory({ id: "c1", name: "Makan", targetBudget: 600_000, spentAmount: 100_000 }),
        makeCategory({ id: "c2", name: "Transport", targetBudget: 300_000, spentAmount: 300_000 }),
      ])
    );

    expect(review.mostOverspentCategory).toBeNull();
    const allText = [
      review.executiveSummary,
      ...review.tacticalRecommendations,
      ...review.nextMonthAllocationAdvice,
    ].join(" ");
    expect(allText.toLowerCase()).not.toContain("melebihi target");
  });

  it("picks only a category that is truly over target, with a positive variance", () => {
    const review = buildDeterministicMonthlyEvaluation(
      makeDetail([
        makeCategory({ id: "c1", name: "Makan", targetBudget: 600_000, spentAmount: 100_000 }),
        // Tepat 100% (tidak overbudget) harus kalah dari 100,4% walau persen bulatnya sama.
        makeCategory({ id: "c2", name: "Transport", targetBudget: 300_000, spentAmount: 300_000 }),
        makeCategory({ id: "c3", name: "Hiburan", targetBudget: 500_000, spentAmount: 502_000 }),
      ])
    );

    expect(review.mostOverspentCategory?.name).toBe("Hiburan");
    expect(review.mostOverspentCategory?.varianceAmount).toBe(2_000);
  });
});

/**
 * Audit No 30: jawaban Gemini hanya dipakai bila lolos skema. Jawaban yang ditolak
 * membuat server mengembalikan jatah dan menampilkan pesan gagal.
 */
describe("parseGeminiReview", () => {
  const valid = {
    executiveSummary: "  Pengeluaran terkendali.  ",
    tacticalRecommendations: ["Kurangi jajan"],
    nextMonthAllocationAdvice: ["Naikkan tabungan"],
  };

  it("accepts a valid answer and trims the text", () => {
    expect(parseGeminiReview(JSON.stringify(valid))).toEqual({
      executiveSummary: "Pengeluaran terkendali.",
      tacticalRecommendations: ["Kurangi jajan"],
      nextMonthAllocationAdvice: ["Naikkan tabungan"],
    });
  });

  it("takes the JSON object out of a code fence or surrounding text", () => {
    const wrapped = "Berikut hasilnya:\n```json\n" + JSON.stringify(valid) + "\n```";
    expect(parseGeminiReview(wrapped)?.tacticalRecommendations).toEqual(["Kurangi jajan"]);
  });

  it("drops keys outside the schema so Gemini cannot override server numbers", () => {
    const parsed = parseGeminiReview(JSON.stringify({ ...valid, disciplineScore: 100 }));
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed ?? {})).toEqual([
      "executiveSummary",
      "tacticalRecommendations",
      "nextMonthAllocationAdvice",
    ]);
  });

  it.each([
    ["no text", undefined],
    ["empty text", ""],
    ["text without JSON", "Maaf, saya tidak bisa membantu."],
    ["broken JSON", '{"executiveSummary": "a",'],
    ["missing field", JSON.stringify({ executiveSummary: "a", tacticalRecommendations: ["b"] })],
    ["blank summary", JSON.stringify({ ...valid, executiveSummary: "   " })],
    ["empty list", JSON.stringify({ ...valid, tacticalRecommendations: [] })],
    ["list given as text", JSON.stringify({ ...valid, nextMonthAllocationAdvice: "naikkan tabungan" })],
    ["blank list item", JSON.stringify({ ...valid, tacticalRecommendations: ["ok", " "] })],
    ["too many items", JSON.stringify({ ...valid, tacticalRecommendations: Array(9).fill("x") })],
    ["summary too long", JSON.stringify({ ...valid, executiveSummary: "x".repeat(1_001) })],
    ["item too long", JSON.stringify({ ...valid, nextMonthAllocationAdvice: ["x".repeat(501)] })],
  ])("rejects %s", (_label, raw) => {
    expect(parseGeminiReview(raw)).toBeNull();
  });
});
