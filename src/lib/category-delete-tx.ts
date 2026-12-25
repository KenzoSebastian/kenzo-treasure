/**
 * ==============================================================================
 * Kenzo Treasury — Isi Transaksi Hapus Pos (dipindah dari `actions/categories.ts`, F7)
 * ==============================================================================
 *
 * Badan `db.transaction` milik server action `deleteCategory` (Anti-Cascade & 1-Click Bulk
 * Reassign), dipindah apa adanya. Validasi, autentikasi, revalidasi, dan pemetaan pesan galat
 * tetap di server action. Berkas ini sengaja TIDAK memakai `"use server"` agar tidak menjadi
 * endpoint publik baru. Urutan kunci tetap `months` → `budget_categories`.
 */

import { eq, and, asc } from "drizzle-orm";
import { budgetCategories, months, transactions } from "@/db/schema";
import type { DeleteCategoryInput } from "@/schemas/category.schema";
import { lockOpenMonthForUpdate } from "@/lib/row-locks";
import type { CategoryTx } from "@/lib/category-target-tx";

export interface DeleteCategoryResult {
  deletedCategoryId: string;
  modeUsed: "deactivate_next_month" | "permanent_delete";
  movedTransactionsCount: number;
  reallocatedBudget: number;
}

/** Wajib dipanggil di dalam `db.transaction` (badan transaksi `deleteCategory`). */
export async function deleteCategoryTx(
  tx: CategoryTx,
  userId: string,
  input: DeleteCategoryInput
): Promise<DeleteCategoryResult> {
  const { categoryId, mode, reassignToCategoryId } = input;

  const [targetWithMonth] = await tx
    .select({
      id: budgetCategories.id,
      monthId: budgetCategories.monthId,
      liabilityId: budgetCategories.liabilityId,
      group: budgetCategories.group,
      targetBudget: budgetCategories.targetBudget,
      isClosed: months.isClosed,
    })
    .from(budgetCategories)
    .innerJoin(months, eq(budgetCategories.monthId, months.id))
    .where(
      and(
        eq(budgetCategories.id, categoryId),
        eq(months.userId, userId)
      )
    )
    .limit(1);

  if (!targetWithMonth) {
    throw new Error("NOT_FOUND");
  }

  if (targetWithMonth.isClosed) {
    throw new Error("MONTH_CLOSED");
  }

  if (targetWithMonth.liabilityId !== null) {
    throw new Error("LINKED_TO_LIABILITY");
  }

  if (targetWithMonth.group === "uang_bebas_tabungan") {
    throw new Error("CANNOT_DELETE_FREE_BUDGET");
  }

  // Kunci bulan (`FOR UPDATE`) sebelum pos, agar penghapusan tidak menyelinap setelah
  // `closeMonth` mengarsipkan bulan dan antre dengan aksi pos lain di bulan yang sama.
  // Urutan kunci: `months` → `budget_categories`.
  await lockOpenMonthForUpdate(tx, targetWithMonth.monthId, userId);

  // Kunci seluruh pos pada bulan yang sama untuk konservasi saldo & verifikasi jumlah pos
  const monthCategories = await tx
    .select()
    .from(budgetCategories)
    .where(eq(budgetCategories.monthId, targetWithMonth.monthId))
    .orderBy(asc(budgetCategories.id))
    .for("update");

  // Audit No 10: `targetWithMonth` dibaca sebelum kunci. Permintaan yang sama dan bersamaan
  // (klik ganda, beberapa tab) menunggu di kunci di atas lalu membawa target lama, sehingga
  // kuota pos dikembalikan ke Uang Bebas berkali-kali. Nominal yang dikembalikan wajib
  // diambil dari baris yang sudah terkunci.
  const lockedTarget = monthCategories.find(
    (c) => c.id === targetWithMonth.id
  );

  // Pos sudah dihapus permanen oleh permintaan lain: hasilnya sama-sama "pos sudah hilang",
  // jadi dibalas sukses tanpa mengembalikan kuota apa pun lagi.
  if (!lockedTarget) {
    return {
      deletedCategoryId: targetWithMonth.id,
      modeUsed: "permanent_delete" as const,
      movedTransactionsCount: 0,
      reallocatedBudget: 0,
    };
  }

  // Bila pos sudah dinonaktifkan permintaan lain, target terkuncinya 0: langkah di bawah
  // tidak mengembalikan kuota lagi dan hasilnya tetap sukses yang konsisten.
  const targetBudget = lockedTarget.targetBudget;

  if (monthCategories.length <= 1) {
    throw new Error("MIN_ONE_CATEGORY");
  }

  const freeCategory = monthCategories.find(
    (c) =>
      c.group === "uang_bebas_tabungan" && c.id !== targetWithMonth.id
  );

  // Ambil seluruh transaksi pada pos ini (aktif maupun soft-deleted). Sengaja tanpa
  // filter `userId`: FK RESTRICT ikut menghitung baris akun lain, jadi keputusan hapus
  // permanen harus mempertimbangkan semua baris. Jendela undo dan jumlah
  // yang dilaporkan hanya memakai baris milik pengguna (audit No 12).
  const txRows = await tx
    .select()
    .from(transactions)
    .where(eq(transactions.categoryId, targetWithMonth.id));
  const ownTxRows = txRows.filter((row) => row.userId === userId);

  // KASUS 1: Pos kosong tanpa riwayat transaksi sama sekali -> langsung hapus & relokasi kuota ke Uang Bebas
  if (txRows.length === 0) {
    if (freeCategory && targetBudget > 0) {
      await tx
        .update(budgetCategories)
        .set({
          targetBudget:
            freeCategory.targetBudget + targetBudget,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, freeCategory.id));
    }

    await tx
      .delete(budgetCategories)
      .where(eq(budgetCategories.id, targetWithMonth.id));

    return {
      deletedCategoryId: targetWithMonth.id,
      modeUsed: "permanent_delete" as const,
      movedTransactionsCount: 0,
      reallocatedBudget: targetBudget,
    };
  }

  // KASUS 2: Pos memiliki transaksi -> cek jendela Undo < 10 detik terlebih dahulu
  const nowMs = Date.now();
  const hasActiveUndoWindow = ownTxRows.some(
    (row) =>
      row.isDeleted &&
      nowMs - new Date(row.updatedAt).getTime() < 10_000
  );

  if (hasActiveUndoWindow) {
    throw new Error("ACTIVE_UNDO_WINDOW");
  }

  // Opsi Default Non-Destruktif: Hentikan Mulai Bulan Depan (`targetBudget = 0, isTemporary = true`)
  if (mode === "deactivate_next_month") {
    if (freeCategory && targetBudget > 0) {
      await tx
        .update(budgetCategories)
        .set({
          targetBudget:
            freeCategory.targetBudget + targetBudget,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, freeCategory.id));
    }

    await tx
      .update(budgetCategories)
      .set({
        targetBudget: 0,
        isTemporary: true,
        updatedAt: new Date(),
      })
      .where(eq(budgetCategories.id, targetWithMonth.id));

    return {
      deletedCategoryId: targetWithMonth.id,
      modeUsed: "deactivate_next_month" as const,
      movedTransactionsCount: 0,
      reallocatedBudget: targetBudget,
    };
  }

  // Opsi Hapus Permanen + 1-Click Bulk Reassign ke pos tujuan di bulan yang sama
  if (txRows.length !== ownTxRows.length) throw new Error("CATEGORY_HISTORY_CONFLICT");
  const destinationId = reassignToCategoryId ?? freeCategory?.id ?? null;
  if (!destinationId) {
    throw new Error("INVALID_REASSIGN_TARGET");
  }

  const destinationCategory = monthCategories.find(
    (c) => c.id === destinationId
  );

  if (
    !destinationCategory ||
    destinationCategory.id === targetWithMonth.id ||
    destinationCategory.liabilityId !== null
  ) {
    throw new Error("INVALID_REASSIGN_TARGET");
  }

  // Pindahkan seluruh transaksi (aktif + soft-deleted expired) secara atomik
  await tx
    .update(transactions)
    .set({
      categoryId: destinationCategory.id,
      updatedAt: new Date(),
    })
    .where(and(eq(transactions.categoryId, targetWithMonth.id), eq(transactions.userId, userId)));

  // Konservasi saldo anggaran bulanan ke pos tujuan
  if (targetBudget > 0) {
    await tx
      .update(budgetCategories)
      .set({
        targetBudget:
          destinationCategory.targetBudget + targetBudget,
        updatedAt: new Date(),
      })
      .where(eq(budgetCategories.id, destinationCategory.id));
  }

  // Hapus pos sumber secara aman di bawah ON DELETE RESTRICT
  await tx
    .delete(budgetCategories)
    .where(eq(budgetCategories.id, targetWithMonth.id));

  const activeMovedCount = ownTxRows.filter((row) => !row.isDeleted).length;

  return {
    deletedCategoryId: targetWithMonth.id,
    modeUsed: "permanent_delete" as const,
    movedTransactionsCount: activeMovedCount,
    reallocatedBudget: targetBudget,
  };
}
