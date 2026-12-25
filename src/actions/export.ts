"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Action: Sovereign Financial Data Export (Fase B13)
 * ==============================================================================
 *
 * Menyediakan ekspor data mandiri untuk kedaulatan penuh data pengguna:
 * 1. Format `"csv"` (serta alias `"excel"` demi kompatibilitas): CSV rekap pos
 *    anggaran dan log transaksi aktif ber-BOM (`\uFEFF`) yang aman dibuka di
 *    aplikasi spreadsheet.
 * 2. Format `"json"`: Cadangan Data (JSON) lengkap milik pengguna, termasuk
 *    `savingsSnapshots` dan transaksi yang telah dihapus lunak (`isDeleted`).
 */

import {
  buildCsvExportPayload,
  buildJsonBackupPayload,
} from "@/lib/export-builder";
import { getJakartaToday } from "@/lib/month-cycle";
import { getUserExportData } from "@/lib/queries/export";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import type {
  ActionResponse,
  ExportFormat,
  ExportFilePayload,
} from "@/types";

/**
 * Mengekspor data finansial pengguna:
 * - Mendukung pemanggilan:
 *   1. `exportFinancialData(userId, format)`
 *   2. `exportFinancialData(format)`
 */
export async function exportFinancialData(
  userIdOrFormat: string | ExportFormat,
  formatArg?: ExportFormat
): Promise<ActionResponse<ExportFilePayload>> {
  let format: ExportFormat = "json";
  let explicitUserId: string | undefined;

  if (
    userIdOrFormat === "csv" ||
    userIdOrFormat === "json" ||
    userIdOrFormat === "excel"
  ) {
    format = userIdOrFormat;
  } else {
    explicitUserId = userIdOrFormat;
    format = formatArg ?? "json";
  }

  const userId = await resolveAuthenticatedUserId(explicitUserId);
  if (!userId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
    };
  }

  try {
    // Pembacaan data ada di `lib/queries/export.ts` (PLANAUDITUI No 61).
    const data = await getUserExportData(userId);

    const dateStamp = getJakartaToday();
    const exportedAt = new Date().toISOString();

    if (format === "json") {
      return {
        success: true,
        data: buildJsonBackupPayload({ dateStamp, exportedAt, ...data }),
      };
    }

    return {
      success: true,
      data: buildCsvExportPayload({
        dateStamp,
        exportedAt,
        months: data.months,
        budgetCategories: data.budgetCategories,
        transactions: data.transactions,
      }),
    };
  } catch (err) {
    console.error("Gagal mengekspor data finansial:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyiapkan file ekspor data.",
    };
  }
}
