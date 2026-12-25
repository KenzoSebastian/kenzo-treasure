/**
 * ==============================================================================
 * Kenzo Treasury — Isi Transaksi Target & Tambah Pos (dipindah dari `actions/categories.ts`, F7)
 * ==============================================================================
 *
 * Badan `db.transaction` milik server action `updateCategoryTarget` dan `addCustomCategory`,
 * dipindah apa adanya (`parsed.data` menjadi parameter `input`). Validasi, autentikasi,
 * revalidasi, dan pemetaan pesan galat tetap di server action. Berkas ini sengaja TIDAK memakai
 * `"use server"` agar tidak menjadi endpoint publik baru. Urutan kunci tetap
 * `months` → `budget_categories` (lihat `row-locks.ts`).
 */

import { eq, and, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  budgetCategories,
  months,
  transactions,
  incomes,
  liabilities,
} from "@/db/schema";
import type {
  CreateCategoryInput,
  UpdateCategoryTargetInput,
} from "@/schemas/category.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import { lockOpenMonthForUpdate } from "@/lib/row-locks";

export type CategoryTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Wajib dipanggil di dalam `db.transaction` (badan transaksi `updateCategoryTarget`). */
export async function updateCategoryTargetTx(
  tx: CategoryTx,
  userId: string,
  input: UpdateCategoryTargetInput
) {
  // 0. Audit No 26: kunci bulan sebelum pos. Tanpa ini status `isClosed` dibaca tanpa
  // kunci, sehingga edit yang berbarengan dengan `closeMonth` bisa menulis target setelah
  // bulan diarsipkan. `FOR UPDATE` (bukan `FOR SHARE`) membuat semua aksi yang mengubah
  // struktur/kuota pos di bulan yang sama antre di level bulan, sehingga tidak pernah saling
  // mengunci di level pos (deadlock). Urutan kunci: `months` → `budget_categories`.
  const [categoryRef] = await tx
    .select({ monthId: budgetCategories.monthId })
    .from(budgetCategories)
    .innerJoin(months, eq(budgetCategories.monthId, months.id))
    .where(
      and(
        eq(budgetCategories.id, input.categoryId),
        eq(months.userId, userId)
      )
    )
    .limit(1);

  if (!categoryRef) {
    throw new Error("NOT_FOUND");
  }

  await lockOpenMonthForUpdate(tx, categoryRef.monthId, userId);

  // 1. Ambil target pos dengan lock FOR UPDATE dan verifikasi kepemilikan akun
  const [catWithMonth] = await tx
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
        eq(budgetCategories.id, input.categoryId),
        eq(months.userId, userId)
      )
    )
    .for("update", { of: budgetCategories })
    .limit(1);

  if (!catWithMonth) {
    throw new Error("NOT_FOUND");
  }

  if (catWithMonth.isClosed) {
    throw new Error("MONTH_CLOSED");
  }

  if (catWithMonth.liabilityId) {
    throw new Error("LINKED_TO_LIABILITY");
  }

  if (catWithMonth.group === "uang_bebas_tabungan") {
    throw new Error("CANNOT_EDIT_FREE_BUDGET_DIRECTLY");
  }

  const delta = input.targetBudget - catWithMonth.targetBudget;

  // Jika target tidak berubah, langsung kembalikan data eksisting
  if (delta === 0) {
    const [existing] = await tx
      .select()
      .from(budgetCategories)
      .where(eq(budgetCategories.id, input.categoryId));
    return existing;
  }

  // 2. Kunci pos Uang Bebas / Tabungan di bulan yang sama untuk rebalancing ZBB
  const [freeCategory] = await tx
    .select()
    .from(budgetCategories)
    .where(
      and(
        eq(budgetCategories.monthId, catWithMonth.monthId),
        eq(budgetCategories.group, "uang_bebas_tabungan")
      )
    )
    .for("update")
    .limit(1);

  if (!freeCategory) {
    throw new Error("FREE_CATEGORY_NOT_FOUND");
  }

  // 3. Kasus A: Target NAIK (delta > 0) -> Memotong kuota dari Uang Bebas
  if (delta > 0) {
    const [monthIncomes, freeTransactions] = await Promise.all([
      tx
        .select({ amount: incomes.amount, isBaseSalary: incomes.isBaseSalary })
        .from(incomes)
        .where(
          and(
            eq(incomes.monthId, catWithMonth.monthId),
            eq(incomes.userId, userId)
          )
        ),
      tx
        .select({ amount: transactions.amount })
        .from(transactions)
        .where(
          and(
            eq(transactions.categoryId, freeCategory.id),
            eq(transactions.userId, userId),
            eq(transactions.isDeleted, false)
          )
        ),
    ]);

    const additionalIncomesSum = monthIncomes
      .filter((inc) => !inc.isBaseSalary)
      .reduce((sum, inc) => sum + inc.amount, 0);
    const freeSpentSum = freeTransactions.reduce(
      (sum, t) => sum + t.amount,
      0
    );
    const effectiveFreeRemaining =
      freeCategory.targetBudget + additionalIncomesSum - freeSpentSum;

    if (
      freeCategory.targetBudget < delta ||
      effectiveFreeRemaining < delta
    ) {
      throw new Error(
        `INSUFFICIENT_FREE_BUDGET:${Math.max(
          0,
          effectiveFreeRemaining
        )}:${delta}`
      );
    }

    // Potong target Uang Bebas sebesar delta
    await tx
      .update(budgetCategories)
      .set({
        targetBudget: freeCategory.targetBudget - delta,
        updatedAt: new Date(),
      })
      .where(eq(budgetCategories.id, freeCategory.id));
  } else {
    // 4. Kasus B: Target TURUN (delta < 0) -> Mengembalikan surplus ke Uang Bebas
    // Validasi: target baru tidak boleh lebih kecil dari uang yang sudah dibelanjakan di pos ini
    const targetTransactions = await tx
      .select({ amount: transactions.amount })
      .from(transactions)
      .where(
        and(
          eq(transactions.categoryId, catWithMonth.id),
          eq(transactions.userId, userId),
          eq(transactions.isDeleted, false)
        )
      );

    const targetSpentSum = targetTransactions.reduce(
      (sum, t) => sum + t.amount,
      0
    );
    if (input.targetBudget < targetSpentSum) {
      throw new Error(
        `TARGET_BELOW_EXPENSES:${targetSpentSum}:${input.targetBudget}`
      );
    }

    // Kembalikan selisih |delta| ke Uang Bebas
    await tx
      .update(budgetCategories)
      .set({
        targetBudget: freeCategory.targetBudget + Math.abs(delta),
        updatedAt: new Date(),
      })
      .where(eq(budgetCategories.id, freeCategory.id));
  }

  // 5. Perbarui target pos yang bersangkutan
  const [updatedRow] = await tx
    .update(budgetCategories)
    .set({
      targetBudget: input.targetBudget,
      updatedAt: new Date(),
    })
    .where(eq(budgetCategories.id, input.categoryId))
    .returning();

  return updatedRow;
}

/** Wajib dipanggil di dalam `db.transaction` (badan transaksi `addCustomCategory`). */
export async function addCustomCategoryTx(
  tx: CategoryTx,
  userId: string,
  input: CreateCategoryInput
) {
  // 1. Kunci bulan (`FOR UPDATE`) sebelum cek apa pun. Status tutup buku dan invarian
  // "maksimal 1 Uang Bebas" di bawah dibaca di bawah kunci ini, sehingga klik ganda tidak
  // menggandakan pos dan pos baru tidak bisa masuk setelah `closeMonth` mengarsipkan bulan.
  // Melempar `MONTH_NOT_FOUND` / `MONTH_CLOSED`. Urutan kunci: `months` → `budget_categories`.
  await lockOpenMonthForUpdate(tx, input.monthId, userId);

  // Audit No 43: `liabilityId` dikirim klien. Utang akun lain dibalas sama seperti ID
  // yang tidak ada, sehingga keberadaan data akun lain tidak bocor.
  if (input.liabilityId) {
    const [ownedLiability] = await tx
      .select({ id: liabilities.id })
      .from(liabilities)
      .where(
        and(
          eq(liabilities.id, input.liabilityId),
          eq(liabilities.userId, userId)
        )
      )
      .limit(1);

    if (!ownedLiability) {
      throw new Error("LIABILITY_NOT_FOUND");
    }
  }

  // Invarian: Maksimal 1 pos kelompok uang_bebas_tabungan per siklus bulan
  if (input.group === "uang_bebas_tabungan") {
    const [existingFree] = await tx
      .select({ id: budgetCategories.id })
      .from(budgetCategories)
      .where(
        and(
          eq(budgetCategories.monthId, input.monthId),
          eq(budgetCategories.group, "uang_bebas_tabungan")
        )
      )
      .limit(1);

    if (existingFree) {
      throw new Error("DUPLICATE_FREE_CATEGORY");
    }
  }

  // 2. SC-04: Jika target pos baru > 0, wajib potong kuota dari Uang Bebas secara atomik (ZBB Conservation)
  if (
    input.targetBudget > 0 &&
    input.group !== "uang_bebas_tabungan"
  ) {
    const [freeCategory] = await tx
      .select()
      .from(budgetCategories)
      .where(
        and(
          eq(budgetCategories.monthId, input.monthId),
          eq(budgetCategories.group, "uang_bebas_tabungan")
        )
      )
      .for("update")
      .limit(1);

    if (!freeCategory) {
      throw new Error("FREE_CATEGORY_NOT_FOUND");
    }

    const [monthIncomes, freeTransactions] = await Promise.all([
      tx
        .select({
          amount: incomes.amount,
          isBaseSalary: incomes.isBaseSalary,
        })
        .from(incomes)
        .where(
          and(
            eq(incomes.monthId, input.monthId),
            eq(incomes.userId, userId)
          )
        ),
      tx
        .select({ amount: transactions.amount })
        .from(transactions)
        .where(
          and(
            eq(transactions.categoryId, freeCategory.id),
            eq(transactions.userId, userId),
            eq(transactions.isDeleted, false)
          )
        ),
    ]);

    const additionalIncomesSum = monthIncomes
      .filter((inc) => !inc.isBaseSalary)
      .reduce((sum, inc) => sum + inc.amount, 0);
    const freeSpentSum = freeTransactions.reduce(
      (sum, t) => sum + t.amount,
      0
    );
    const effectiveFreeRemaining =
      freeCategory.targetBudget + additionalIncomesSum - freeSpentSum;

    if (
      freeCategory.targetBudget < input.targetBudget ||
      effectiveFreeRemaining < input.targetBudget
    ) {
      throw new Error(
        `INSUFFICIENT_FREE_BUDGET:${Math.max(
          0,
          effectiveFreeRemaining
        )}:${input.targetBudget}`
      );
    }

    await tx
      .update(budgetCategories)
      .set({
        targetBudget: freeCategory.targetBudget - input.targetBudget,
        updatedAt: new Date(),
      })
      .where(eq(budgetCategories.id, freeCategory.id));
  }

  let sortOrder = input.sortOrder;
  if (!sortOrder || sortOrder <= 0) {
    const [lastCat] = await tx
      .select({ sortOrder: budgetCategories.sortOrder })
      .from(budgetCategories)
      .where(eq(budgetCategories.monthId, input.monthId))
      .orderBy(desc(budgetCategories.sortOrder))
      .limit(1);
    sortOrder = (lastCat?.sortOrder ?? 0) + 1;
  }

  const normalizedIcon = resolveCategoryIconKey(
    input.icon,
    input.group,
    input.liabilityId
  );

  const [createdRow] = await tx
    .insert(budgetCategories)
    .values({
      monthId: input.monthId,
      liabilityId: input.liabilityId ?? null,
      name: input.name,
      icon: normalizedIcon,
      group: input.group,
      targetBudget: input.targetBudget,
      isTemporary: input.isTemporary,
      sortOrder,
    })
    .returning();

  return createdRow;
}
