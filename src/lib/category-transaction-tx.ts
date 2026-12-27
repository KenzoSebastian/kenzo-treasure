/**
 * ==============================================================================
 * Kenzo Treasury — Shared Transactional Helper: Category & Liability Mutation (Fase R8)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Menyatukan mutasi atomik pembuatan transaksi pengeluaran pos (`transactions`)
 * sekaligus rekonsiliasi pembayaran cicilan (`liabilities`) dengan row-level locking
 * (`FOR UPDATE`) agar terhindar dari:
 * 1. Double-counting atau ketidakcocokan antara pembayaran cicilan via
 *    `QuickTransactionDrawer` (`createTransaction`) dan `LiabilityTrackerCard`
 *    (`recordInstallmentPayment`).
 * 2. Race condition pada klik ganda konkuren yang berpotensi menyebabkan overpay
 *    melebihi `remainingAmount` atau menembus `isSettled = true`.
 * 3. Transaksi ganda saat permintaan yang sama dikirim ulang (`transactionId` dari
 *    perangkat): kunci pos membuat pengiriman kedua menunggu lalu mengembalikan
 *    transaksi pertama tanpa menyentuh cicilan.
 *
 * Pemanggil wajib lebih dulu memastikan bulan terbuka lewat `lockOpenMonth`.
 *
 * Urutan kunci (audit No 23): bulan (oleh pemanggil) → pos → utang. Lihat `row-locks.ts`.
 */

import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  budgetCategories,
  liabilities,
  incomes,
  transactions,
  type Liability,
  type Transaction,
} from "@/db/schema";
import * as schema from "@/db/schema";
import { calculateDynamicFreedomBuffer } from "@/lib/financial-calculations";
import { lockCategoriesWithLiability } from "@/lib/row-locks";

const LIABILITY_REF_TAG_RE = /\s*\[ref:liability:[^\]]*\]/gi;

/** Menghapus seluruh tag referensi internal `[ref:liability:...]` (termasuk yang bersarang). */
export function stripLiabilityRefTags(description: string): string {
  let current = description;
  for (;;) {
    const next = current.replace(LIABILITY_REF_TAG_RE, "");
    if (next === current) return next.trim();
    current = next;
  }
}

export interface ExecuteCategoryTransactionTxParams {
  tx: PostgresJsDatabase<typeof schema>;
  userId: string;
  categoryId: string;
  amount: number;
  date: string;
  description: string;
  method: "cash" | "debit" | "qris" | "transfer";
  /** ID buatan perangkat untuk idempotensi. */
  transactionId?: string;
}

export interface ExecuteCategoryTransactionTxResult {
  transaction: Transaction;
  updatedLiability: Liability | null;
  isReplay?: boolean;
}

/**
 * Mengeksekusi insert `transactions` + update `liabilities` (bila pos terikat `liabilityId`)
 * di dalam satu transaksi database dengan penguncian baris (`FOR UPDATE`).
 */
export async function executeCategoryTransactionTx({
  tx,
  userId,
  categoryId,
  amount,
  date,
  description,
  method,
  transactionId,
}: ExecuteCategoryTransactionTxParams): Promise<ExecuteCategoryTransactionTxResult> {
  // 1. Baca tautan utang pos tanpa kunci, hanya untuk menentukan baris mana yang dikunci.
  const [categoryRef] = await tx
    .select({ liabilityId: budgetCategories.liabilityId })
    .from(budgetCategories)
    .where(eq(budgetCategories.id, categoryId));

  if (!categoryRef) {
    throw new Error("CATEGORY_NOT_FOUND");
  }

  // 2. Kunci pos ini beserta semua pos utang yang sama (urut ID) SEBELUM baris utang. Pelunasan
  //    di bawah mengubah semua pos utang itu, jadi pos-pos tersebut harus sudah dipegang sebelum
  //    utang dikunci; kalau tidak, dua pencatatan di bulan berbeda saling menunggu (deadlock).
  const lockedRows = await lockCategoriesWithLiability(
    tx,
    userId,
    [categoryId],
    categoryRef.liabilityId
  );
  const lockedCategory = lockedRows.find((row) => row.id === categoryId);

  if (!lockedCategory) {
    throw new Error("CATEGORY_NOT_FOUND");
  }

  if (transactionId) {
    const [existing] = await tx
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .limit(1);
    if (existing) {
      if (existing.userId !== userId) {
        throw new Error("CLIENT_ID_CONFLICT");
      }
      return { transaction: existing, updatedLiability: null, isReplay: true };
    }
  }

  let updatedLiability: Liability | null = null;

  // 3. Jika pos terikat ke cicilan (`liabilityId`), kunci baris liabilities dengan FOR UPDATE & cek batas sisa.
  //    Tautan dibaca dari baris terkunci: bila utangnya baru saja dihapus, tautannya sudah kosong
  //    dan transaksi dicatat sebagai belanja biasa. Tautan tidak pernah berganti ke utang lain.
  if (lockedCategory.liabilityId) {
    const [lockedLiability] = await tx
      .select()
      .from(liabilities)
      .where(
        and(
          eq(liabilities.id, lockedCategory.liabilityId),
          eq(liabilities.userId, userId)
        )
      )
      .for("update");

    if (!lockedLiability) {
      throw new Error("LIABILITY_NOT_FOUND");
    }

    const remainingDebt = Math.max(
      0,
      lockedLiability.totalAmount - lockedLiability.paidAmount
    );

    if (lockedLiability.isSettled || remainingDebt <= 0) {
      throw new Error("LIABILITY_ALREADY_SETTLED");
    }

    if (amount > remainingDebt) {
      throw new Error("LIABILITY_OVERPAYMENT");
    }

    const nextPaid = lockedLiability.paidAmount + amount;
    const nextSettled = nextPaid >= lockedLiability.totalAmount;

    const [updated] = await tx
      .update(liabilities)
      .set({
        paidAmount: nextPaid,
        isSettled: nextSettled,
        updatedAt: new Date(),
      })
      .where(eq(liabilities.id, lockedLiability.id))
      .returning();

    updatedLiability = updated;

    if (nextSettled) {
      await tx
        .update(budgetCategories)
        .set({
          isTemporary: true,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.liabilityId, lockedLiability.id));
    }
  }

  // 4. Simpan baris transaksi pengeluaran
  const [insertedTx] = await tx
    .insert(transactions)
    .values({
      ...(transactionId ? { id: transactionId } : {}),
      userId,
      categoryId,
      amount,
      date,
      description,
      method,
      isDeleted: false,
    })
    .returning();

  return {
    transaction: insertedTx,
    updatedLiability,
  };
}

/**
 * Helper internal: sisa kuota Uang Bebas riil sebuah bulan, memakai rumus yang sama
 * dengan Dashboard (`getMonthDetailById`): target pos + seluruh pemasukan non-gaji pokok
 * (`isBaseSalary = false`) lewat `calculateDynamicFreedomBuffer`, dikurangi transaksi aktif
 * di pos tersebut (audit No 21).
 *
 * Wajib dipanggil di dalam transaksi setelah baris pos Uang Bebas dikunci `FOR UPDATE`,
 * sehingga transaksi lain di pos itu tidak bisa menyelinap di antara baca dan tulis.
 */
export async function getEffectiveFreeRemainingTx(
  tx: ExecuteCategoryTransactionTxParams["tx"],
  freeCategory: { id: string; targetBudget: number },
  monthId: string,
  userId: string
): Promise<number> {
  const [monthIncomes, freeTransactions] = await Promise.all([
    tx
      .select({ amount: incomes.amount, isBaseSalary: incomes.isBaseSalary })
      .from(incomes)
      .where(and(eq(incomes.monthId, monthId), eq(incomes.userId, userId))),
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

  const additionalIncomes = monthIncomes
    .filter((inc) => !inc.isBaseSalary)
    .map((inc) => inc.amount);
  const freeSpentSum = freeTransactions.reduce((sum, t) => sum + t.amount, 0);

  return (
    calculateDynamicFreedomBuffer(freeCategory.targetBudget, additionalIncomes) -
    freeSpentSum
  );
}
