"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Action: AI Monthly Review Engine (Fase B13)
 * ==============================================================================
 *
 * Menghasilkan evaluasi cerdas tutup buku bulanan (`generateMonthlyReview`):
 * - Menganalisis data cashflow bulan berjalan dari database.
 * - Mengidentifikasi pos paling hemat vs paling boros/overbudget, skor disiplin
 *   anggaran (0-100), dan rekomendasi alokasi bulan depan.
 * - Menggunakan `@google/genai` bila `GEMINI_API_KEY` tersedia, atau fallback
 *   ke mesin analisis finansial deterministik presisi tinggi.
 */

import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getGeminiClient,
  DEFAULT_GEMINI_MODEL,
  buildDeterministicMonthlyEvaluation,
  parseGeminiReview,
  type GeminiReview,
} from "@/lib/ai/gemini";
import {
  AI_REVIEW_DAILY_LIMIT,
  consumeAiProviderAttempt,
  providerAttemptLimitMessage,
  quotaExceededMessage,
} from "@/lib/ai/review-quota";
import { formatRupiah } from "@/lib/financial-calculations";
import { getJakartaToday } from "@/lib/month-cycle";
import {
  resolveAuthenticatedUserId,
  getMonthDetailById,
} from "@/lib/queries/months";
import type { ActionResponse, MonthlyAiReview } from "@/types";

/**
 * Memakai satu jatah evaluasi hari ini secara atomik (audit No 30, Keputusan K3).
 *
 * `UPDATE ... WHERE` mengunci baris pengguna, sehingga permintaan bersamaan antre dan
 * masing-masing memeriksa ulang syaratnya terhadap hitungan terbaru: dari 6 permintaan
 * bersamaan tepat 5 yang lolos. Hari WIB baru (atau belum pernah dipakai) memulai hitungan
 * dari 1. Mengembalikan `false` bila jatah hari ini sudah habis.
 */
async function reserveAiReview(userId: string, today: string): Promise<boolean> {
  const reserved = await db
    .update(users)
    .set({
      // Ekspresi SET membaca nilai lama baris, jadi `ai_review_window_start` di sini masih
      // tanggal hitungan sebelumnya.
      aiReviewCount: sql`case when ${users.aiReviewWindowStart} = ${today} then ${users.aiReviewCount} + 1 else 1 end`,
      aiReviewWindowStart: today,
    })
    .where(
      and(
        eq(users.id, userId),
        or(
          isNull(users.aiReviewWindowStart),
          lt(users.aiReviewWindowStart, today),
          and(eq(users.aiReviewWindowStart, today), lt(users.aiReviewCount, AI_REVIEW_DAILY_LIMIT))
        )
      )
    )
    .returning({ id: users.id });
  return reserved.length > 0;
}

/**
 * Mengembalikan jatah yang dipakai saat Gemini gagal atau jawabannya tidak valid. Hanya
 * berlaku untuk hari jatah itu diambil: bila hari WIB sudah berganti dan hitungan baru sudah
 * dimulai, hitungan baru tidak ikut dikurangi.
 */
async function refundAiReview(userId: string, reservedOn: string): Promise<void> {
  await db
    .update(users)
    .set({ aiReviewCount: sql`${users.aiReviewCount} - 1` })
    .where(
      and(
        eq(users.id, userId),
        eq(users.aiReviewWindowStart, reservedOn),
        gt(users.aiReviewCount, 0)
      )
    );
}

export async function generateMonthlyReview(
  monthId: string,
  explicitUserId?: string
): Promise<ActionResponse<MonthlyAiReview>> {
  if (!monthId || typeof monthId !== "string") {
    return {
      success: false,
      error: "ID siklus bulan wajib diisi.",
    };
  }

  const userId = await resolveAuthenticatedUserId(explicitUserId);
  if (!userId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
    };
  }

  try {
    const detailRes = await getMonthDetailById(monthId, userId);
    if (!detailRes.success) {
      return {
        success: false,
        error: detailRes.error,
      };
    }

    const baseEval = buildDeterministicMonthlyEvaluation(detailRes.data);
    const client = getGeminiClient();

    if (!client) {
      return {
        success: true,
        data: {
          ...baseEval,
          generatedBy: "deterministic-engine",
          modelUsed: "deterministic-rule-engine-v1",
          generatedAt: new Date().toISOString(),
        },
      };
    }

    const categoryBreakdown = detailRes.data.categories
      .map(
        (c) =>
          `- ${c.name}: Target ${formatRupiah(
            c.targetBudget
          )}, Terpakai ${formatRupiah(c.spentAmount)}, Sisa ${formatRupiah(
            c.remainingBudget
          )} (${c.status})`
      )
      .join("\n");

    const prompt = `Kamu adalah penasihat keuangan pribadi Kenzo Treasury.
Analisis data anggaran siklus ${detailRes.data.name} berikut dalam Bahasa Indonesia yang ringkas, taktis, dan bebas basa-basi:
- Total Pemasukan: ${formatRupiah(detailRes.data.totalIncome)}
- Total Pengeluaran: ${formatRupiah(detailRes.data.totalSpent)}
- Net Surplus/Defisit: ${formatRupiah(detailRes.data.netCashflow)}
- Skor Disiplin: ${baseEval.disciplineScore}/100

Rincian Pos Anggaran:
${categoryBreakdown}

Kembalikan tepat dalam format JSON murni dengan struktur:
{
  "executiveSummary": "1-2 kalimat evaluasi utama",
  "tacticalRecommendations": ["poin 1", "poin 2"],
  "nextMonthAllocationAdvice": ["saran alokasi 1", "saran alokasi 2"]
}`;

    // Jatah diambil tepat sebelum memanggil Gemini, jadi kegagalan sebelum titik ini
    // (bulan tidak ditemukan, kunci API tidak ada) tidak menghabiskan kuota.
    const today = getJakartaToday();
    if (!(await reserveAiReview(userId, today))) {
      return { success: false, error: quotaExceededMessage() };
    }

    if (!consumeAiProviderAttempt(userId, today)) {
      await refundAiReview(userId, today);
      return { success: false, error: providerAttemptLimitMessage() };
    }

    let review: GeminiReview | null = null;
    try {
      const response = await client.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents: prompt,
        config: { responseMimeType: "application/json" },
      });
      review = parseGeminiReview(response.text);
      if (!review) {
        console.warn("Jawaban Gemini tidak sesuai skema evaluasi; jatah dikembalikan.");
      }
    } catch (aiErr) {
      console.warn(
        "Panggilan Gemini gagal; jatah dikembalikan:",
        aiErr instanceof Error ? aiErr.message : aiErr
      );
    }

    if (!review) {
      await refundAiReview(userId, today);
      return {
        success: false,
        error: "Evaluasi AI gagal dibuat. Jatah hari ini tidak berkurang; silakan coba lagi.",
      };
    }

    return {
      success: true,
      data: {
        ...baseEval,
        ...review,
        generatedBy: "gemini",
        modelUsed: DEFAULT_GEMINI_MODEL,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    console.error("Gagal membuat evaluasi bulanan AI:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menganalisis laporan keuangan bulanan.",
    };
  }
}
