/**
 * ==============================================================================
 * Kenzo Treasury — Google Gemini AI Client & Financial Evaluation Engine (Fase B13)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Mengisolasi inisialisasi SDK resmi `@google/genai` dan konstruksi prompt
 * evaluasi tutup buku bulanan.
 *
 * Sesuai `docs/DECISIONS-NEEDED.md` & `docs/REVIEW-AUDIT.md`:
 * - Menggunakan model Gemini yang didukung saat ini (`gemini-2.5-flash` sebagai
 *   default, dapat dikonfigurasi via `process.env.GEMINI_MODEL`).
 * - Menyediakan fallback deterministik presisi tinggi apabila `GEMINI_API_KEY`
 *   belum disetel di environment lokal, sehingga fitur evaluasi bulanan tetap
 *   berfungsi penuh tanpa melempar runtime crash.
 */

import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  formatRupiah,
  calculateBudgetUsagePercentage,
  calculateDisciplineScore,
  calculateSavingsRate,
} from "@/lib/financial-calculations";
import type { MonthlyCycleDetail, MonthlyAiReview, CategoryReviewHighlight } from "@/types";

export const DEFAULT_GEMINI_MODEL =
  process.env.GEMINI_MODEL || "gemini-2.5-flash";

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Bentuk jawaban Gemini yang boleh ditampilkan (audit No 30). Jawaban di luar bentuk ini
 * (bukan JSON, field hilang, teks kosong, atau terlalu panjang) ditolak utuh, tidak diisi
 * sebagian, agar pengguna tidak melihat evaluasi kosong atau setengah jadi. Batas panjang
 * mencegah teks raksasa ikut dirender. `z.object` membuang key lain, jadi Gemini tidak bisa
 * menimpa angka hitungan server (misal `disciplineScore`) saat hasilnya digabung.
 */
const geminiReviewSchema = z.object({
  executiveSummary: z.string().trim().min(1).max(1_000),
  tacticalRecommendations: z.array(z.string().trim().min(1).max(500)).min(1).max(8),
  nextMonthAllocationAdvice: z.array(z.string().trim().min(1).max(500)).min(1).max(8),
});

export type GeminiReview = z.infer<typeof geminiReviewSchema>;

/**
 * Mengurai teks jawaban Gemini. Objek JSON diambil walau dibungkus teks atau blok kode.
 * Mengembalikan `null` bila jawabannya tidak lolos skema.
 */
export function parseGeminiReview(rawText: string | undefined): GeminiReview | null {
  const jsonMatch = rawText?.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  let json: unknown;
  try {
    json = JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }
  const parsed = geminiReviewSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * Menghitung metrik evaluasi deterministik dari data siklus bulanan aktual.
 */
export function buildDeterministicMonthlyEvaluation(
  detail: MonthlyCycleDetail
): Omit<MonthlyAiReview, "generatedBy" | "modelUsed" | "generatedAt"> {
  const { id, name, totalIncome, totalSpent, netCashflow, categories } = detail;
  const savingsRate = calculateSavingsRate(totalIncome, netCashflow);

  const overbudgetCategories = categories.filter(
    (c) => c.status === "overbudget"
  );

  const disciplineScore = calculateDisciplineScore({
    totalCategories: categories.length,
    overbudgetCategoriesCount: overbudgetCategories.length,
    savingsRate,
  });

  let statusLabel = "Sangat Disiplin";
  if (disciplineScore < 60) {
    statusLabel = "Perlu Koreksi Kas";
  } else if (disciplineScore < 80) {
    statusLabel = "Cukup Terkendali";
  }

  // Cari pos paling hemat (target > 0, persentase penggunaan terendah)
  const activeCategoriesWithTarget = categories.filter(
    (c) => c.targetBudget > 0
  );

  let mostFrugalCategory: CategoryReviewHighlight | null = null;
  let mostOverspentCategory: CategoryReviewHighlight | null = null;

  if (activeCategoriesWithTarget.length > 0) {
    const sortedByUsageAsc = [...activeCategoriesWithTarget].sort((a, b) => {
      const pctA = calculateBudgetUsagePercentage(a.targetBudget, a.spentAmount);
      const pctB = calculateBudgetUsagePercentage(b.targetBudget, b.spentAmount);
      return pctA - pctB;
    });

    const frugal = sortedByUsageAsc[0];
    if (frugal) {
      mostFrugalCategory = {
        name: frugal.name,
        icon: frugal.icon ?? "wallet",
        targetBudget: frugal.targetBudget,
        spentAmount: frugal.spentAmount,
        varianceAmount: Math.max(0, frugal.targetBudget - frugal.spentAmount),
        usagePercent: calculateBudgetUsagePercentage(
          frugal.targetBudget,
          frugal.spentAmount
        ),
      };
    }

    // Hanya pos yang benar-benar terpakai > target yang boleh disebut overbudget
    // (Audit No 17). Tanpa filter ini, pos 17% terpakai ikut tampil "Melebihi target Rp 0".
    // Filter dilakukan sebelum sort agar pos 100,4% tidak kalah oleh pos tepat 100%
    // akibat pembulatan persen.
    const sortedByUsageDesc = activeCategoriesWithTarget
      .filter((c) => c.spentAmount > c.targetBudget)
      .sort((a, b) => {
        const pctA = calculateBudgetUsagePercentage(a.targetBudget, a.spentAmount);
        const pctB = calculateBudgetUsagePercentage(b.targetBudget, b.spentAmount);
        return pctB - pctA;
      });

    const highest = sortedByUsageDesc[0];
    if (highest) {
      mostOverspentCategory = {
        name: highest.name,
        icon: highest.icon ?? "receipt",
        targetBudget: highest.targetBudget,
        spentAmount: highest.spentAmount,
        varianceAmount: Math.max(0, highest.spentAmount - highest.targetBudget),
        usagePercent: calculateBudgetUsagePercentage(
          highest.targetBudget,
          highest.spentAmount
        ),
      };
    }
  }

  const onTrackSentence =
    categories.length > 0
      ? ` Sebanyak ${
          categories.length - overbudgetCategories.length
        } dari ${categories.length} pos anggaran tetap sesuai target.`
      : "";

  const executiveSummary =
    netCashflow >= 0
      ? `Siklus ${name} mencatat surplus bersih sebesar ${formatRupiah(
          netCashflow
        )} (${savingsRate}% dari total pemasukan ${formatRupiah(
          totalIncome
        )}).${onTrackSentence}`
      : `Siklus ${name} mengalami tekanan arus kas dengan defisit ${formatRupiah(
          Math.abs(netCashflow)
        )}. Total pengeluaran ${formatRupiah(
          totalSpent
        )} melampaui pemasukan ${formatRupiah(totalIncome)}.`;

  const tacticalRecommendations: string[] = [];
  if (overbudgetCategories.length > 0) {
    const names = overbudgetCategories.map((c) => c.name).join(", ");
    tacticalRecommendations.push(
      `Tinjau ulang target pos yang melewati batas (${names}) agar tidak mengurangi sisa Uang Bebas.`
    );
  } else {
    tacticalRecommendations.push(
      "Seluruh pos anggaran berada di dalam batas aman. Pertahankan kebiasaan mencatat transaksi harian secara rutin."
    );
  }

  if (savingsRate >= 20) {
    tacticalRecommendations.push(
      `Rasio tabungan ${savingsRate}% sudah melampaui 20%. Pindahkan sisa Uang Bebas ke Brankas Dana Darurat atau Dana Impian.`
    );
  } else {
    tacticalRecommendations.push(
      `Rasio tabungan saat ini ${savingsRate}%. Targetkan penghematan minimal 10% pada pos kebutuhan fleksibel bulan depan.`
    );
  }

  const nextMonthAllocationAdvice: string[] = [
    "Pertahankan alokasi otomatis seluruh pos anggaran wajib sejak hari pertama gajian.",
    mostFrugalCategory
      ? `Sisa anggaran dari pos ${mostFrugalCategory.name} (${formatRupiah(
          mostFrugalCategory.varianceAmount
        )}) siap dipindahkan ke Tabungan Bebas saat tutup buku.`
      : "Gunakan Tutup Buku Bulanan untuk memindahkan sisa Uang Bebas ke Tabungan Bebas.",
    "Sisihkan pemasukan tambahan ke Tabungan Bebas atau Dana Darurat tanpa menaikkan biaya hidup rutin.",
  ];

  return {
    monthId: id,
    monthName: name,
    disciplineScore,
    statusLabel,
    totalIncome,
    totalSpent,
    netSavings: netCashflow,
    savingsRate,
    mostFrugalCategory,
    mostOverspentCategory,
    executiveSummary,
    tacticalRecommendations,
    nextMonthAllocationAdvice,
  };
}
