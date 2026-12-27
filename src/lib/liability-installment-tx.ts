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
import {
  liabilities,
  budgetCategories,
  transactions,
  type Liability,
} from "@/db/schema";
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
  | "liabilityId"
  | "amount"
  | "method"
  | "description"
  | "date"
  | "isExtraPayment"
  | "clientId"
> & {
  /** Sudah dipastikan ada oleh server action (`MONTH_REQUIRED` dilempar sebelum transaksi). */
  monthId: string;
};

export interface RecordInstallmentTxResult {
  liability: Liability;
  isReplay?: boolean;
}

const LIABILITY_REF_TAG_END_RE = /\[ref:liability:([0-9a-fA-F-]{36})\]\s*$/;

interface ReplayCheckParams {
  userId: string;
  liabilityId: string;
  monthId: string;
  amount: number;
  isExtraPayment: boolean;
  clientId: string;
}

/**
 * Mencari transaksi ber-`clientId` dan memeriksa kecocokannya dengan permintaan saat ini.
 * Tidak menambah kunci baris apa pun sehingga urutan kunci `months → budget_categories →
 * liabilities` tetap terjaga.
 *
 * - `"none"`: ID belum pernah tercatat.
 * - `"match"`: transaksi aktif milik akun, bulan, utang, jenis bayar, dan nominal yang sama.
 * - Melempar `CLIENT_ID_CONFLICT`: ID sudah dipakai akun/utang/nominal/mode lain atau sudah dihapus.
 */
async function inspectExistingClientPaymentTx(
  tx: LiabilityTx,
  params: ReplayCheckParams
): Promise<"none" | "match"> {
  const [existing] = await tx
    .select({
      userId: transactions.userId,
      amount: transactions.amount,
      description: transactions.description,
      isDeleted: transactions.isDeleted,
      categoryMonthId: budgetCategories.monthId,
      categoryLiabilityId: budgetCategories.liabilityId,
      categoryGroup: budgetCategories.group,
    })
    .from(transactions)
    .leftJoin(budgetCategories, eq(transactions.categoryId, budgetCategories.id))
    .where(eq(transactions.id, params.clientId))
    .limit(1);

  if (!existing) {
    return "none";
  }

  const targetLiabilityId = params.liabilityId.toLowerCase();
  const targetMonthId = params.monthId.toLowerCase();
  const extraRefLiabilityId =
    existing.description
      .match(LIABILITY_REF_TAG_END_RE)?.[1]
      ?.toLowerCase() ?? null;

  const baseMatches =
    existing.userId.toLowerCase() === params.userId.toLowerCase() &&
    !existing.isDeleted &&
    existing.amount === params.amount &&
    existing.categoryMonthId?.toLowerCase() === targetMonthId;

  const modeMatches = params.isExtraPayment
    ? existing.categoryGroup === "uang_bebas_tabungan" &&
      extraRefLiabilityId === targetLiabilityId
    : existing.categoryLiabilityId?.toLowerCase() === targetLiabilityId &&
      extraRefLiabilityId === null;

  if (!baseMatches || !modeMatches) {
    throw new Error("CLIENT_ID_CONFLICT");
  }

  return "match";
}

/** Wajib dipanggil di dalam `db.transaction`. Melempar kode galat yang dipetakan server action. */
export async function recordInstallmentPaymentTx(
  tx: LiabilityTx,
  userId: string,
  input: RecordInstallmentTxInput
): Promise<RecordInstallmentTxResult> {
  const {
    liabilityId,
    amount,
    monthId,
    method,
    description,
    date,
    isExtraPayment,
    clientId,
  } = input;
  const extraPayment = Boolean(isExtraPayment);

  // Cek idempotensi di awal transaksi (sebelum kunci baris dan validasi lunas/bulan/saldo):
  // kirim ulang setelah kiriman pertama selesai langsung menjawab keadaan utang sekarang (R3).
  if (clientId) {
    const replayStatus = await inspectExistingClientPaymentTx(tx, {
      userId,
      liabilityId,
      monthId,
      amount,
      isExtraPayment: extraPayment,
      clientId,
    });
    if (replayStatus === "match") {
      const [currentLiability] = await tx
        .select()
        .from(liabilities)
        .where(
          and(eq(liabilities.id, liabilityId), eq(liabilities.userId, userId))
        )
        .limit(1);

      if (!currentLiability) {
        throw new Error("CLIENT_ID_CONFLICT");
      }

      return { liability: currentLiability, isReplay: true };
    }
  }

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

    // Cek idempotensi kedua setelah utang terkunci (R3 & R4): bila dua permintaan dengan
    // `clientId` sama tiba bersamaan, permintaan kedua antre di kunci pos/utang lalu
    // mendeteksi transaksi pertama di sini sebelum validasi lunas, sisa cicilan, atau Uang Bebas.
    if (clientId) {
      const replayStatus = await inspectExistingClientPaymentTx(tx, {
        userId,
        liabilityId,
        monthId,
        amount,
        isExtraPayment: extraPayment,
        clientId,
      });
      if (replayStatus === "match") {
        return { liability: existingLiability, isReplay: true };
      }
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
        ...(clientId ? { id: clientId } : {}),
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

      return { liability: updatedLiability };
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
      transactionId: clientId,
    });

    if (txResult.isReplay) {
      throw new Error("CLIENT_ID_CONFLICT");
    }

    if (!txResult.updatedLiability) {
      throw new Error("NOT_FOUND");
    }

    return { liability: txResult.updatedLiability };
  }
}
