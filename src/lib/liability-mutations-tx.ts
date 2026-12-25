/**
 * ==============================================================================
 * Kenzo Treasury — Isi Transaksi Ubah & Hapus Utang (dipindah dari `actions/liabilities.ts`, F7)
 * ==============================================================================
 *
 * Badan `db.transaction` milik server action `updateLiability` dan `deleteLiability`, dipindah
 * apa adanya (`parsed.data` menjadi parameter `input`). Validasi, autentikasi, revalidasi, dan
 * pemetaan pesan galat tetap di server action. Berkas ini sengaja TIDAK memakai `"use server"`
 * agar tidak menjadi endpoint publik baru.
 */

import { eq, and, count, inArray, sql } from "drizzle-orm";
import {
  liabilities,
  budgetCategories,
  months,
  transactions,
} from "@/db/schema";
import type {
  UpdateLiabilityInput,
  DeleteLiabilityInput,
} from "@/schemas/liability.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import { calculateAllocatedInstallmentTarget } from "@/lib/month-generator";
import {
  type LiabilityTx,
  lockLiabilityBudgetRows,
  verifyAndLockFreeBudgetForLiability,
} from "@/lib/liability-locks";

/** Wajib dipanggil di dalam `db.transaction` (badan transaksi `updateLiability`). */
export async function updateLiabilityTx(
  tx: LiabilityTx,
  userId: string,
  input: UpdateLiabilityInput
) {
  // Audit No 23: bulan → pos → utang. Lihat `lockLiabilityBudgetRows`.
  await lockLiabilityBudgetRows(tx, userId, input.liabilityId);

  const [existing] = await tx
    .select()
    .from(liabilities)
    .where(
      and(
        eq(liabilities.id, input.liabilityId),
        eq(liabilities.userId, userId)
      )
    )
    .for("update");

  if (!existing) {
    throw new Error("NOT_FOUND");
  }

  const nextTotal = input.totalAmount ?? existing.totalAmount;
  const nextMonthly = input.monthlyPayment ?? existing.monthlyPayment;
  if (nextMonthly > nextTotal) {
    throw new Error("MONTHLY_EXCEEDS_TOTAL");
  }

  // Invarian SC-08: Total pokok utang tidak boleh lebih kecil dari nominal yang sudah dibayar
  if (nextTotal < existing.paidAmount) {
    throw new Error(`TOTAL_LESS_THAN_PAID:${existing.paidAmount}`);
  }

  const nextIsSettled =
    input.isSettled !== undefined
      ? input.isSettled
      : existing.paidAmount >= nextTotal;
  const nextPaid =
    input.isSettled === true
      ? Math.max(existing.paidAmount, nextTotal)
      : existing.paidAmount;
  const nextName = input.name ?? existing.name;
  const nextIcon = input.icon
    ? resolveCategoryIconKey(input.icon, "pos_wajib", existing.id)
    : existing.icon;

  const [updatedRow] = await tx
    .update(liabilities)
    .set({
      name: nextName,
      icon: nextIcon,
      totalAmount: nextTotal,
      paidAmount: nextPaid,
      monthlyPayment: nextMonthly,
      totalMonths:
        input.totalMonths !== undefined
          ? input.totalMonths
          : existing.totalMonths,
      isSettled: nextIsSettled,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(liabilities.id, input.liabilityId),
        eq(liabilities.userId, userId)
      )
    )
    .returning();

  // Sinkronkan pos anggaran terkait pada siklus bulan yang masih terbuka
  const openLinkedCategories = await tx
    .select({
      id: budgetCategories.id,
      monthId: budgetCategories.monthId,
      targetBudget: budgetCategories.targetBudget,
    })
    .from(budgetCategories)
    .innerJoin(months, eq(budgetCategories.monthId, months.id))
    .where(
      and(
        eq(budgetCategories.liabilityId, updatedRow.id),
        eq(months.userId, userId),
        eq(months.isClosed, false)
      )
    );

  // Audit No 2: target pos hanya dihitung ulang bila angka utangnya berubah. Ganti nama
  // atau ikon saja tidak boleh menggeser target (dan Uang Bebas) sama sekali.
  const isFinancialChange =
    nextTotal !== existing.totalAmount ||
    nextMonthly !== existing.monthlyPayment ||
    nextPaid !== existing.paidAmount ||
    nextIsSettled !== existing.isSettled;

  for (const linkedCat of openLinkedCategories) {
    const [spentRes] = await tx
      .select({
        totalSpent: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.categoryId, linkedCat.id),
          eq(transactions.userId, userId),
          eq(transactions.isDeleted, false)
        )
      );
    const spent = Number(spentRes?.totalSpent ?? 0);

    if (nextIsSettled && !isFinancialChange) {
      // Audit U2: utang sudah lunas dan yang berubah hanya nama/ikon. Kuota pos tidak boleh
      // dilepas ke Uang Bebas di sini. Pelepasan kuota hanya terjadi saat angka utangnya
      // berubah (misal ditandai lunas), bukan setiap kali utang lunas disimpan ulang.
      await tx
        .update(budgetCategories)
        .set({ name: nextName, icon: nextIcon, updatedAt: new Date() })
        .where(eq(budgetCategories.id, linkedCat.id));
    } else if (nextIsSettled) {
      // Invarian SC-12: Jika cicilan lunas di bulan aktif, realokasi kuota yang belum terpakai ke Uang Bebas
      const unspent = Math.max(0, linkedCat.targetBudget - spent);

      if (unspent > 0) {
        const [freeCat] = await tx
          .select()
          .from(budgetCategories)
          .where(
            and(
              eq(budgetCategories.monthId, linkedCat.monthId),
              eq(budgetCategories.group, "uang_bebas_tabungan")
            )
          )
          .for("update");

        if (freeCat) {
          await tx
            .update(budgetCategories)
            .set({
              targetBudget: freeCat.targetBudget + unspent,
              updatedAt: new Date(),
            })
            .where(eq(budgetCategories.id, freeCat.id));
        }
      }

      await tx
        .update(budgetCategories)
        .set({
          name: nextName,
          icon: nextIcon,
          targetBudget: spent,
          isTemporary: true,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, linkedCat.id));
    } else {
      // SC-05, sama dengan pembuatan bulan: target = min(cicilan, sisa pokok di awal siklus).
      // Sisa pokok awal siklus = pokok sekarang + yang sudah dibayar lewat pos ini siklus ini.
      // Target tidak boleh turun di bawah yang sudah dibelanjakan siklus ini (review akhir
      // PLANAUDITUANG): cicilan 200 rb yang sudah dibayar lalu diubah ke 100 rb tidak boleh
      // mengembalikan 100 rb yang sudah terpakai ke Uang Bebas.
      const nextTarget = isFinancialChange
        ? Math.max(
            spent,
            calculateAllocatedInstallmentTarget({
              id: updatedRow.id,
              name: nextName,
              monthlyPayment: nextMonthly,
              totalAmount: nextTotal,
              paidAmount: Math.max(0, nextPaid - spent),
            })
          )
        : linkedCat.targetBudget;
      const delta = nextTarget - linkedCat.targetBudget;
      if (delta > 0) {
        const freeCat = await verifyAndLockFreeBudgetForLiability(
          tx,
          linkedCat.monthId,
          userId,
          delta
        );
        await tx
          .update(budgetCategories)
          .set({
            targetBudget: freeCat.targetBudget - delta,
            updatedAt: new Date(),
          })
          .where(eq(budgetCategories.id, freeCat.id));
      } else if (delta < 0) {
        const [freeCat] = await tx
          .select()
          .from(budgetCategories)
          .where(
            and(
              eq(budgetCategories.monthId, linkedCat.monthId),
              eq(budgetCategories.group, "uang_bebas_tabungan")
            )
          )
          .for("update");

        if (freeCat) {
          await tx
            .update(budgetCategories)
            .set({
              targetBudget: freeCat.targetBudget + Math.abs(delta),
              updatedAt: new Date(),
            })
            .where(eq(budgetCategories.id, freeCat.id));
        }
      }

      await tx
        .update(budgetCategories)
        .set({
          name: nextName,
          icon: nextIcon,
          targetBudget: nextTarget,
          isTemporary: true,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, linkedCat.id));
    }
  }

  return updatedRow;
}

export interface DeleteLiabilityResult {
  deletedLiabilityId: string;
  name: string;
  reallocatedAmount: number;
  removedLinkedCategoriesCount: number;
}

/** Wajib dipanggil di dalam `db.transaction` (badan transaksi `deleteLiability`). */
export async function deleteLiabilityTx(
  tx: LiabilityTx,
  userId: string,
  input: DeleteLiabilityInput
): Promise<DeleteLiabilityResult> {
  // Audit No 23: bulan → pos → utang. Lihat `lockLiabilityBudgetRows`.
  await lockLiabilityBudgetRows(tx, userId, input.liabilityId);

  const [existing] = await tx
    .select()
    .from(liabilities)
    .where(
      and(
        eq(liabilities.id, input.liabilityId),
        eq(liabilities.userId, userId)
      )
    )
    .for("update");

  if (!existing) {
    throw new Error("NOT_FOUND");
  }

  // Ambil pos anggaran terkait pada siklus bulan yang masih terbuka
  const openLinkedCategories = await tx
    .select({
      id: budgetCategories.id,
      monthId: budgetCategories.monthId,
      targetBudget: budgetCategories.targetBudget,
    })
    .from(budgetCategories)
    .innerJoin(months, eq(budgetCategories.monthId, months.id))
    .where(
      and(
        eq(budgetCategories.liabilityId, existing.id),
        eq(months.userId, userId),
        eq(months.isClosed, false)
      )
    );

  // Setelah FK pos dilepas, Undo tetap perlu mengenali pembayaran yang sudah
  // dibatalkan. Simpan referensi yang juga dipakai Bayar Ekstra pada riwayat itu.
  const linkedCategoryIds = tx
    .select({ id: budgetCategories.id })
    .from(budgetCategories)
    .innerJoin(months, eq(months.id, budgetCategories.monthId))
    .where(and(eq(budgetCategories.liabilityId, existing.id), eq(months.userId, userId)));
  await tx
    .update(transactions)
    .set({ description: sql`${transactions.description} || ${` [ref:liability:${existing.id}]`}` })
    .where(and(
      inArray(transactions.categoryId, linkedCategoryIds),
      eq(transactions.userId, userId),
      eq(transactions.isDeleted, true)
    ));

  let reallocatedAmount = 0;
  let removedLinkedCategoriesCount = 0;

  for (const linkedCat of openLinkedCategories) {
    // Audit No 3 (K4): hitung SEMUA transaksi, termasuk yang terhapus lunak. Transaksi tidak
    // pernah dihapus fisik (SC-16) dan FK `transactions.category_id` ON DELETE RESTRICT,
    // jadi pos yang masih punya riwayat apa pun tidak boleh dihapus, cukup dilepas tautannya.
    // `total` sengaja menghitung baris semua akun: FK RESTRICT tetap menolak hapus pos
    // bila ada baris akun lain. `active` hanya milik pengguna (audit No 12), supaya baris
    // sisipan akun lain tidak menahan kuota pos ini dari Uang Bebas.
    const [txCountRow] = await tx
      .select({
        total: count(),
        active: sql<number>`count(*) filter (where ${transactions.isDeleted} = false and ${transactions.userId} = ${userId})`,
      })
      .from(transactions)
      .where(eq(transactions.categoryId, linkedCat.id));

    const historyTxCount = Number(txCountRow?.total ?? 0);
    const activeTxCount = Number(txCountRow?.active ?? 0);

    if (historyTxCount === 0) {
      // Belum ada transaksi: kembalikan alokasi target ke Uang Bebas / Tabungan
      const [freeCat] = await tx
        .select()
        .from(budgetCategories)
        .where(
          and(
            eq(budgetCategories.monthId, linkedCat.monthId),
            eq(budgetCategories.group, "uang_bebas_tabungan")
          )
        )
        .for("update");

      if (freeCat) {
        await tx
          .update(budgetCategories)
          .set({
            targetBudget: freeCat.targetBudget + linkedCat.targetBudget,
            updatedAt: new Date(),
          })
          .where(eq(budgetCategories.id, freeCat.id));
      }

      // Hapus pos anggaran terkait
      await tx
        .delete(budgetCategories)
        .where(eq(budgetCategories.id, linkedCat.id));

      reallocatedAmount += linkedCat.targetBudget;
      removedLinkedCategoriesCount++;
    } else if (activeTxCount === 0) {
      // Hanya ada riwayat terhapus (mis. pembayaran yang dibatalkan): pos tidak boleh
      // dihapus karena FK, tetapi kuotanya tetap dikembalikan ke Uang Bebas seperti pos tanpa
      // transaksi, supaya hasil uangnya sama dengan sebelum ada riwayat terhapus.
      const [freeCat] = await tx
        .select()
        .from(budgetCategories)
        .where(
          and(
            eq(budgetCategories.monthId, linkedCat.monthId),
            eq(budgetCategories.group, "uang_bebas_tabungan")
          )
        )
        .for("update");

      if (freeCat) {
        await tx
          .update(budgetCategories)
          .set({
            targetBudget: freeCat.targetBudget + linkedCat.targetBudget,
            updatedAt: new Date(),
          })
          .where(eq(budgetCategories.id, freeCat.id));
        reallocatedAmount += linkedCat.targetBudget;
      }

      await tx
        .update(budgetCategories)
        .set({
          liabilityId: null,
          isTemporary: true,
          targetBudget: freeCat ? 0 : linkedCat.targetBudget,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, linkedCat.id));
    } else {
      // Ada riwayat transaksi: lepas keterikatan liabilityId agar riwayat pengeluaran tetap utuh
      // Invarian SC-09: Tetap pertahankan isTemporary = true agar generator bulan depan
      // menghentikan pos ini dan tidak memunculkan pos hantu berulang ke siklus baru.
      await tx
        .update(budgetCategories)
        .set({
          liabilityId: null,
          isTemporary: true,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, linkedCat.id));
    }
  }

  // Lepas keterikatan pada pos anggaran di bulan yang sudah tutup (arsip) jika ada
  await tx
    .update(budgetCategories)
    .set({ liabilityId: null })
    .where(eq(budgetCategories.liabilityId, existing.id));

  // Hapus data cicilan dari liabilities
  await tx
    .delete(liabilities)
    .where(eq(liabilities.id, existing.id));

  return {
    deletedLiabilityId: existing.id,
    name: existing.name,
    reallocatedAmount,
    removedLinkedCategoriesCount,
  };
}
