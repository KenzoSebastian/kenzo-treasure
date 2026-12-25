"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Budget Categories Management (Fase B8 + R10)
 * ==============================================================================
 *
 * Mengelola seluruh mutasi pos anggaran bulanan (`budget_categories`):
 * 1. `updateCategoryTarget`: Mengubah plafon target anggaran pos pada bulan aktif.
 * 2. `addCustomCategory`: Menambah pos anggaran kustom baru pada bulan aktif
 *    (dengan proteksi maksimal 1 pos kelompok `uang_bebas_tabungan`).
 * 3. `reorderCategories`: Menyusun ulang urutan (`sortOrder`) pos anggaran.
 * 4. `deleteCategory`: Menghapus atau menghentikan pos anggaran bulan aktif
 *    secara aman di bawah `ON DELETE RESTRICT` tanpa menghilangkan riwayat cashflow.
 */

import { eq, and, inArray, asc } from "drizzle-orm";
import { db } from "@/db";
import { budgetCategories, months } from "@/db/schema";
import { formatRupiah } from "@/lib/financial-calculations";
import {
  createCategorySchema,
  updateCategoryTargetSchema,
  reorderCategoriesSchema,
  deleteCategorySchema,
  type CreateCategoryInput,
  type UpdateCategoryTargetInput,
  type ReorderCategoriesInput,
  type DeleteCategoryInput,
} from "@/schemas/category.schema";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import { getCategoriesByMonth } from "@/lib/queries/categories";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import { lockOpenMonthForUpdate } from "@/lib/row-locks";
import {
  updateCategoryTargetTx,
  addCustomCategoryTx,
} from "@/lib/category-target-tx";
import {
  deleteCategoryTx,
  type DeleteCategoryResult,
} from "@/lib/category-delete-tx";
import type { ActionResponse, BudgetCategory } from "@/types";

export { getCategoriesByMonth };

export type { DeleteCategoryResult };

// Badan transaksi aksi besar dipindah ke `src/lib/category-*-tx.ts` (F7, K9) tanpa mengubah
// urutan kunci `months` → `budget_categories`.

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: updateCategoryTarget
   ══════════════════════════════════════════════════════════════════════════════ */

export async function updateCategoryTarget(
  categoryIdOrInput: string | UpdateCategoryTargetInput,
  newTarget?: number,
  explicitUserId?: string
): Promise<ActionResponse<BudgetCategory>> {
  try {
    const rawPayload =
      typeof categoryIdOrInput === "string"
        ? { categoryId: categoryIdOrInput, targetBudget: newTarget }
        : categoryIdOrInput;

    const parsed = updateCategoryTargetSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi perubahan target anggaran gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const updated = await db.transaction((tx) =>
      updateCategoryTargetTx(tx, userId, parsed.data)
    );

    revalidateDashboardRoutes();

    return {
      success: true,
      data: updated,
    };
  } catch (err: unknown) {
    console.error("Gagal memperbarui target pos anggaran:", err);
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND" || err.message === "MONTH_NOT_FOUND") {
        return {
          success: false,
          error: "Pos anggaran tidak ditemukan atau bukan milik akun Anda.",
        };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat mengubah target pos anggaran pada siklus bulan yang telah ditutup (arsip).",
        };
      }
      if (err.message === "LINKED_TO_LIABILITY") {
        return {
          success: false,
          error:
            "Pos anggaran ini terikat pada kontrak cicilan. Ubah nominal tagihan melalui menu Tracking Cicilan di bawah.",
        };
      }
      if (err.message === "CANNOT_EDIT_FREE_BUDGET_DIRECTLY") {
        return {
          success: false,
          error:
            "Target Uang Bebas / Tabungan diatur otomatis sebagai penyeimbang anggaran Zero-Based Budgeting.",
        };
      }
      if (err.message === "FREE_CATEGORY_NOT_FOUND") {
        return {
          success: false,
          error: "Pos Uang Bebas / Tabungan tidak ditemukan pada siklus bulan ini.",
        };
      }
      if (err.message.startsWith("INSUFFICIENT_FREE_BUDGET:")) {
        const [, remainingStr, neededStr] = err.message.split(":");
        const remainingNum = parseInt(remainingStr ?? "0", 10);
        const neededNum = parseInt(neededStr ?? "0", 10);
        return {
          success: false,
          error: `Sisa kuota Uang Bebas tidak mencukupi untuk menambah target pos ini (Tersedia: ${formatRupiah(
            remainingNum
          )}, Dibutuhkan: ${formatRupiah(neededNum)}).`,
        };
      }
      if (err.message.startsWith("TARGET_BELOW_EXPENSES:")) {
        const [, spentStr, targetStr] = err.message.split(":");
        const spentNum = parseInt(spentStr ?? "0", 10);
        const targetNum = parseInt(targetStr ?? "0", 10);
        return {
          success: false,
          error: `Target baru tidak boleh lebih kecil dari realisasi belanja saat ini (Sudah terpakai: ${formatRupiah(
            spentNum
          )}, Target baru: ${formatRupiah(targetNum)}).`,
        };
      }
    }
    return {
      success: false,
      error: "Terjadi kesalahan saat memperbarui target pos anggaran.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: addCustomCategory (Fase B8, R10 & SC-04 ZBB Conservation)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function addCustomCategory(
  monthIdOrInput: string | CreateCategoryInput,
  data?: Omit<CreateCategoryInput, "monthId">,
  explicitUserId?: string
): Promise<ActionResponse<BudgetCategory>> {
  try {
    const rawPayload =
      typeof monthIdOrInput === "string"
        ? { monthId: monthIdOrInput, ...(data ?? {}) }
        : monthIdOrInput;

    const parsed = createCategorySchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi pos anggaran baru gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const created = await db.transaction((tx) =>
      addCustomCategoryTx(tx, userId, parsed.data)
    );

    revalidateDashboardRoutes();

    return {
      success: true,
      data: created,
    };
  } catch (err: unknown) {
    console.error("Gagal menambah pos anggaran kustom:", err);
    if (err instanceof Error) {
      if (err.message === "MONTH_NOT_FOUND") {
        return { success: false, error: "Siklus bulan tidak ditemukan." };
      }
      if (err.message === "LIABILITY_NOT_FOUND") {
        return { success: false, error: "Utang/cicilan tidak ditemukan." };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat menambah pos anggaran pada siklus bulan yang telah ditutup.",
        };
      }
      if (err.message === "DUPLICATE_FREE_CATEGORY") {
        return {
          success: false,
          error:
            "Setiap siklus bulan hanya boleh memiliki maksimal 1 pos kelompok Uang Bebas / Tabungan.",
        };
      }
      if (err.message === "FREE_CATEGORY_NOT_FOUND") {
        return {
          success: false,
          error: "Pos Uang Bebas / Tabungan tidak ditemukan pada siklus bulan ini.",
        };
      }
      if (err.message.startsWith("INSUFFICIENT_FREE_BUDGET:")) {
        const [, remainingStr, neededStr] = err.message.split(":");
        const remainingNum = parseInt(remainingStr ?? "0", 10);
        const neededNum = parseInt(neededStr ?? "0", 10);
        return {
          success: false,
          error: `Sisa kuota Uang Bebas tidak mencukupi untuk membuat pos anggaran baru (Tersedia: ${formatRupiah(
            remainingNum
          )}, Dibutuhkan: ${formatRupiah(neededNum)}).`,
        };
      }
    }
    return {
      success: false,
      error: "Terjadi kesalahan internal saat menambah pos anggaran.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: reorderCategories
   ══════════════════════════════════════════════════════════════════════════════ */

export async function reorderCategories(
  inputOrIds: string[] | ReorderCategoriesInput,
  explicitUserId?: string
): Promise<ActionResponse<{ updatedCount: number }>> {
  try {
    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    let categoryIds: string[] = [];
    if (Array.isArray(inputOrIds)) {
      if (inputOrIds.length === 0) {
        return {
          success: false,
          error: "Daftar urutan kategori tidak boleh kosong.",
        };
      }
      categoryIds = inputOrIds;
    } else {
      const parsed = reorderCategoriesSchema.safeParse(inputOrIds);
      if (!parsed.success) {
        return {
          success: false,
          error:
            parsed.error.issues[0]?.message ??
            "Validasi urutan kategori gagal.",
        };
      }
      categoryIds = parsed.data.categoryIds;
    }

    const matched = await db
      .select({
        id: budgetCategories.id,
        monthId: budgetCategories.monthId,
        isClosed: months.isClosed,
      })
      .from(budgetCategories)
      .innerJoin(months, eq(budgetCategories.monthId, months.id))
      .where(
        and(
          inArray(budgetCategories.id, categoryIds),
          eq(months.userId, userId)
        )
      );

    if (matched.length === 0) {
      return {
        success: false,
        error: "Pos anggaran tidak ditemukan.",
      };
    }

    if (matched.some((m) => m.isClosed)) {
      return {
        success: false,
        error:
          "Tidak dapat mengubah urutan pos pada bulan yang telah ditutup.",
      };
    }

    const validIds = new Set(matched.map((m) => m.id));
    await db.transaction(async (tx) => {
      // Audit No 26: cek `isClosed` di atas dibaca tanpa kunci. Kunci ulang setiap bulan
      // terkait (`FOR UPDATE`, urutan ID tetap agar dua penyusunan ulang tidak saling kunci)
      // sebelum menulis, agar urutan pos tidak berubah setelah `closeMonth` mengarsipkan bulan
      // dan aksi pos lain di bulan yang sama antre. Urutan kunci: `months` → `budget_categories`.
      const monthIds = [...new Set(matched.map((m) => m.monthId))].sort();
      for (const monthId of monthIds) {
        await lockOpenMonthForUpdate(tx, monthId, userId);
      }

      await tx.select({ id: budgetCategories.id }).from(budgetCategories)
        .where(inArray(budgetCategories.id, [...validIds])).orderBy(asc(budgetCategories.id)).for("update");

      let order = 1;
      for (const id of categoryIds) {
        if (!validIds.has(id)) continue;
        await tx
          .update(budgetCategories)
          .set({ sortOrder: order++, updatedAt: new Date() })
          .where(eq(budgetCategories.id, id));
      }
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: { updatedCount: validIds.size },
    };
  } catch (err) {
    if (err instanceof Error && err.message === "MONTH_CLOSED") {
      return {
        success: false,
        error:
          "Tidak dapat mengubah urutan pos pada bulan yang telah ditutup.",
      };
    }
    if (err instanceof Error && err.message === "MONTH_NOT_FOUND") {
      return {
        success: false,
        error: "Pos anggaran tidak ditemukan.",
      };
    }
    console.error("Gagal menyusun ulang urutan kategori:", err);
    return {
      success: false,
      error: "Gagal menyimpan urutan pos anggaran.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: deleteCategory (Anti-Cascade & 1-Click Bulk Reassign)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function deleteCategory(
  inputOrId: string | DeleteCategoryInput,
  explicitUserId?: string
): Promise<ActionResponse<DeleteCategoryResult>> {
  try {
    const rawPayload =
      typeof inputOrId === "string"
        ? { categoryId: inputOrId, mode: "deactivate_next_month" as const }
        : inputOrId;

    const parsed = deleteCategorySchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi penghapusan pos anggaran gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const result = await db.transaction((tx) =>
      deleteCategoryTx(tx, userId, parsed.data)
    );

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND" || err.message === "MONTH_NOT_FOUND") {
        return {
          success: false,
          error: "Pos anggaran tidak ditemukan atau bukan milik akun Anda.",
        };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat menghapus pos anggaran pada siklus bulan yang telah ditutup.",
        };
      }
      if (err.message === "LINKED_TO_LIABILITY") {
        return {
          success: false,
          error:
            "Pos anggaran yang terikat cicilan aktif dikelola melalui Pelacak Utang.",
        };
      }
      if (err.message === "CANNOT_DELETE_FREE_BUDGET") {
        return {
          success: false,
          error: "Pos utama Uang Bebas / Tabungan tidak dapat dihapus.",
        };
      }
      if (err.message === "MIN_ONE_CATEGORY") {
        return {
          success: false,
          error: "Siklus bulan harus memiliki minimal 1 pos anggaran.",
        };
      }
      if (err.message === "CATEGORY_HISTORY_CONFLICT") {
        return { success: false, error: "Riwayat pos ini menghalangi penghapusan permanen. Pilih nonaktifkan pos." };
      }
      if (err.message === "ACTIVE_UNDO_WINDOW") {
        return {
          success: false,
          error:
            "Terdapat transaksi yang baru dihapus kurang dari 10 detik lalu (jendela Undo aktif). Tunggu beberapa detik sebelum menghapus pos ini.",
        };
      }
      if (err.message === "INVALID_REASSIGN_TARGET") {
        return {
          success: false,
          error:
            "Pos tujuan pemindahan transaksi tidak valid. Pilih pos reguler lain pada bulan yang sama.",
        };
      }
    }
    console.error("Gagal menghapus pos anggaran:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menghapus pos anggaran.",
    };
  }
}
