/**
 * ==============================================================================
 * Kenzo Treasury — Isi Transaksi Bayar Cicilan (dipindah dari `actions/liabilities.ts`, F7)
 * ==============================================================================
 *
 * Badan `db.transaction` milik server action `recordInstallmentPayment`, dipindah apa adanya.
 * Validasi input, autentikasi, dan pemetaan pesan galat tetap di server action. Berkas ini
 * sengaja TIDAK memakai `"use server"` agar tidak menjadi endpoint publik baru.
 */

import { eq, and, desc, sql } from "drizzle-orm";
import { liabilities, budgetCategories, transactions } from "@/db/schema";
import type { RecordInstallmentInput } from "@/schemas/liability.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import {
  executeCategoryTransactionTx,
  getEffectiveFreeRemainingTx,
  stripLiabilityRefTags,
} from "@/lib/category-transaction-tx";
import { calculateInstallmentDueThisCycle } from "@/lib/financial-calculations";
import {
  isDateWithinMonthCycle,
  resolveDefaultCycleDate,
} from "@/lib/month-cycle";
import { getMonthCycle } from "@/lib/queries/month-cycles";
import {
  lockCategoriesWithLiability,
  lockOpenMonth,
  lockOpenMonthForUpdate,
} from "@/lib/row-locks";
import {
  type LiabilityTx,
  verifyAndLockFreeBudgetForLiability,
} from "@/lib/liability-locks";

export type RecordInstallmentTxInput = Pick<
  RecordInstallmentInput,
  "liabilityId" | "amount" | "method" | "description" | "date" | "isExtraPayment"
> & {
  /** Sudah dipastikan ada oleh server action (`MONTH_REQUIRED` dilempar sebelum transaksi). */
  monthId: string;
};

/** Wajib dipanggil di dalam `db.transaction`. Melempar kode galat yang dipetakan server action. */
export async function recordInstallmentPaymentTx(
  tx: LiabilityTx,
  userId: string,
  input: RecordInstallmentTxInput
) {
  const {
    liabilityId,
    amount,
    monthId,
    method,
    description,
    date,
    isExtraPayment,
  } = input;

  // Jalur terintegrasi bulan berjalan (sinkron ke transactions + budget_categories)
  {
    // Audit No 23: urutan kunci bulan → pos → utang, sama dengan `createTransaction`.
    // Dulu utang dikunci sebelum pos, sehingga Bayar Cicilan dan pencatatan belanja ke pos
    // cicilan yang bersamaan saling menunggu (deadlock).
    //
    // Kekuatan kunci bulan ditentukan dari pos cicilan bulan ini (dibaca tanpa kunci):
    // - Belum ada pos: aksi ini menyisipkan pos baru dan memotong kuota Uang Bebas (perubahan
    //   struktur), jadi butuh `FOR UPDATE` agar dua pembayaran pertama yang bersamaan tidak
    //   sama-sama membuat pos.
    // - Sudah ada pos, atau Bayar Ekstra: cukup `FOR SHARE`. Pembayaran boleh berjalan
    //   berdampingan dengan pencatatan lain dan antre di kunci pos.
    const [linkedRef] = isExtraPayment
      ? []
      : await tx
          .select({ id: budgetCategories.id })
          .from(budgetCategories)
          .where(
            and(
              eq(budgetCategories.monthId, monthId),
              eq(budgetCategories.liabilityId, liabilityId)
            )
          )
          .limit(1);
    const createsCategory = !isExtraPayment && !linkedRef;

    const targetMonth = createsCategory
      ? await lockOpenMonthForUpdate(tx, monthId, userId)
      : await lockOpenMonth(tx, monthId, userId);

    const cycle = await getMonthCycle(tx, userId, targetMonth);
    const txDate = date ?? resolveDefaultCycleDate(cycle);

    if (!isDateWithinMonthCycle(txDate, cycle)) {
      throw new Error("INVALID_CYCLE_DATE");
    }

    // Pos yang akan disentuh, dibaca ulang setelah bulan terkunci: pos Uang Bebas untuk
    // Bayar Ekstra dan pos baru, atau pos cicilan bulan ini.
    const findFreeCategoryId = async () => {
      const [freeRef] = await tx
        .select({ id: budgetCategories.id })
        .from(budgetCategories)
        .where(
          and(
            eq(budgetCategories.monthId, targetMonth.id),
            eq(budgetCategories.group, "uang_bebas_tabungan")
          )
        )
        .limit(1);
      if (!freeRef) throw new Error("FREE_CATEGORY_NOT_FOUND");
      return freeRef.id;
    };
    let pivotCategoryId: string;
    if (isExtraPayment) {
      pivotCategoryId = await findFreeCategoryId();
    } else {
      const [linkedNow] = await tx
        .select({ id: budgetCategories.id })
        .from(budgetCategories)
        .where(
          and(
            eq(budgetCategories.monthId, targetMonth.id),
            eq(budgetCategories.liabilityId, liabilityId)
          )
        )
        .limit(1);
      if (linkedNow) {
        pivotCategoryId = linkedNow.id;
      } else if (createsCategory) {
        pivotCategoryId = await findFreeCategoryId();
      } else {
        // Pos cicilan hilang setelah dibaca: hanya terjadi bila utangnya baru saja dihapus
        // (`deleteCategory` menolak pos yang tertaut utang). Kunci `FOR SHARE` tidak cukup
        // untuk membuat pos baru, jadi laporkan utangnya tidak ditemukan.
        throw new Error("NOT_FOUND");
      }
    }

    // Pos dikunci sebelum utang. Semua pos utang ini ikut dikunci karena pelunasan mengubah
    // `isTemporary` seluruh pos tersebut (lihat `lockCategoriesWithLiability`).
    await lockCategoriesWithLiability(
      tx,
      userId,
      [pivotCategoryId],
      liabilityId
    );

    const [existingLiability] = await tx
      .select()
      .from(liabilities)
      .where(
        and(
          eq(liabilities.id, liabilityId),
          eq(liabilities.userId, userId)
        )
      )
      .for("update");

    if (!existingLiability) {
      throw new Error("NOT_FOUND");
    }

    const remainingDebt = Math.max(
      0,
      existingLiability.totalAmount - existingLiability.paidAmount
    );

    if (existingLiability.isSettled || remainingDebt <= 0) {
      throw new Error("LIABILITY_ALREADY_SETTLED");
    }

    if (amount > remainingDebt) {
      throw new Error("LIABILITY_OVERPAYMENT");
    }

    // SKENARIO 1: PEMBAYARAN EKSTRA (PERCEPATAN POKOK) DARI UANG BEBAS
    if (isExtraPayment) {
      const [freeCategory] = await tx
        .select()
        .from(budgetCategories)
        .where(
          and(
            eq(budgetCategories.monthId, targetMonth.id),
            eq(budgetCategories.group, "uang_bebas_tabungan")
          )
        )
        .for("update");

      if (!freeCategory) {
        throw new Error("FREE_CATEGORY_NOT_FOUND");
      }

      // Verifikasi sisa kuota uang bebas riil saat ini (termasuk bonus, sama dengan Dashboard)
      const currentRemaining = await getEffectiveFreeRemainingTx(
        tx,
        freeCategory,
        targetMonth.id,
        userId
      );

      if (currentRemaining < amount) {
        throw new Error("INSUFFICIENT_FREE_BUDGET_EXTRA");
      }

      const paymentNote =
        stripLiabilityRefTags(description ?? "") ||
        `Percepatan Cicilan ${existingLiability.name}`;
      const txDesc = `${paymentNote} [ref:liability:${existingLiability.id}]`;

      // Catat transaksi di pos Uang Bebas / Tabungan
      await tx.insert(transactions).values({
        userId,
        categoryId: freeCategory.id,
        amount,
        date: txDate,
        description: txDesc,
        method: method ?? "transfer",
        isDeleted: false,
      });

      // Update data liability secara atomik
      const nextPaid = existingLiability.paidAmount + amount;
      const nextSettled = nextPaid >= existingLiability.totalAmount;

      const [updatedLiability] = await tx
        .update(liabilities)
        .set({
          paidAmount: nextPaid,
          isSettled: nextSettled,
          updatedAt: new Date(),
        })
        .where(eq(liabilities.id, existingLiability.id))
        .returning();

      if (nextSettled) {
        await tx
          .update(budgetCategories)
          .set({
            isTemporary: true,
            updatedAt: new Date(),
          })
          .where(eq(budgetCategories.liabilityId, existingLiability.id));
      }

      return updatedLiability;
    }

    // JALUR REGULER: Pos anggaran cicilan bulanan
    // Cari pos anggaran yang terhubung ke liability ini pada bulan berjalan.
    // Baris liability sudah dikunci di atas, sehingga jumlah terbayar siklus ini yang
    // dibaca di bawah tidak bisa berubah oleh pembayaran/transaksi lain sampai commit.
    let paidThisCycle = 0;
    let [linkedCategory] = await tx
      .select()
      .from(budgetCategories)
      .where(
        and(
          eq(budgetCategories.monthId, targetMonth.id),
          eq(budgetCategories.liabilityId, liabilityId)
        )
      )
      .limit(1);

    // Jika belum ada posnya di bulan terbuka ini, auto-create dengan memotong Uang Bebas
    if (!linkedCategory) {
      const requiredQuota = Math.min(
        existingLiability.monthlyPayment,
        Math.max(
          amount,
          existingLiability.totalAmount - existingLiability.paidAmount
        )
      );
      const freeCategory = await verifyAndLockFreeBudgetForLiability(
        tx,
        targetMonth.id,
        userId,
        requiredQuota
      );

      await tx
        .update(budgetCategories)
        .set({
          targetBudget: freeCategory.targetBudget - requiredQuota,
          updatedAt: new Date(),
        })
        .where(eq(budgetCategories.id, freeCategory.id));

      const [lastCat] = await tx
        .select({ sortOrder: budgetCategories.sortOrder })
        .from(budgetCategories)
        .where(eq(budgetCategories.monthId, targetMonth.id))
        .orderBy(desc(budgetCategories.sortOrder))
        .limit(1);

      const [createdCat] = await tx
        .insert(budgetCategories)
        .values({
          monthId: targetMonth.id,
          liabilityId: existingLiability.id,
          name: existingLiability.name,
          icon: resolveCategoryIconKey(
            existingLiability.icon,
            "pos_wajib",
            existingLiability.id
          ),
          group: "pos_wajib",
          targetBudget: requiredQuota,
          isTemporary: true,
          sortOrder: (lastCat?.sortOrder ?? 0) + 1,
        })
        .returning();

      linkedCategory = createdCat;
    } else {
      // Pos sudah ada: jika cicilan bulan ini sudah dibayar penuh (spent >= target), tolak double payment reguler
      const [catSpentAgg] = await tx
        .select({
          totalSpent: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.categoryId, linkedCategory.id),
            eq(transactions.userId, userId),
            eq(transactions.isDeleted, false)
          )
        );
      const catSpent = Number(catSpentAgg?.totalSpent ?? 0);
      if (
        catSpent >= linkedCategory.targetBudget &&
        linkedCategory.targetBudget > 0
      ) {
        throw new Error("INSTALLMENT_ALREADY_PAID_THIS_MONTH");
      }
      paidThisCycle = catSpent;
    }

    // Audit No 1 (K3): pembayaran reguler hanya boleh sebesar sisa cicilan siklus ini.
    // Pembayaran yang sudah masuk lewat transaksi biasa ke pos cicilan ikut dihitung,
    // sehingga cicilan 200 rb yang sudah dicatat 100 rb hanya bisa ditambah 100 rb.
    // Kelebihannya wajib lewat Bayar Ekstra (memotong Uang Bebas).
    const dueThisCycle = calculateInstallmentDueThisCycle({
      monthlyPayment: existingLiability.monthlyPayment,
      remainingDebt,
      paidThisCycle,
    });
    if (dueThisCycle <= 0) {
      throw new Error("INSTALLMENT_ALREADY_PAID_THIS_MONTH");
    }
    if (amount > dueThisCycle) {
      throw new Error(`INSTALLMENT_EXCEEDS_DUE:${dueThisCycle}`);
    }

    const txResult = await executeCategoryTransactionTx({
      tx,
      userId,
      categoryId: linkedCategory.id,
      amount,
      date: txDate,
      description:
        stripLiabilityRefTags(description ?? "") ||
        `Cicilan ${existingLiability.name}`,
      method: method ?? "transfer",
    });

    if (!txResult.updatedLiability) {
      throw new Error("NOT_FOUND");
    }

    return txResult.updatedLiability;
  }
}
