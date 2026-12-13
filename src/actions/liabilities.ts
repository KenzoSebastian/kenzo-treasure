"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Finite Liabilities & Installment Tracker (Fase B7 + R8)
 * ==============================================================================
 *
 * Mengelola seluruh mutasi utang/cicilan bertarget lunas (`liabilities`):
 * 1. `createLiability`: Menambah pos cicilan bertarget baru + opsional membuat
 *    pos anggaran `pos_wajib` (`isTemporary = true`) di bulan berjalan dengan
 *    memotong kuota `Uang Bebas` apabila syarat dua lapis terpenuhi.
 * 2. `recordInstallmentPayment`: Mencatat pembayaran cicilan bulanan secara atomik:
 *    - Bila `monthId` disertakan, menyinkronkan ke `transactions` + `budget_categories`
 *      melalui helper atomik `executeCategoryTransactionTx` (`FOR UPDATE`).
 *    - Otomatis menandai `isSettled = true` jika `paidAmount >= totalAmount` dan
 *      menolak overpayment melebihi sisa pokok utang.
 * 3. `updateLiability`: Memperbarui parameter cicilan & menyinkronkan pos bulan aktif.
 */

import { eq, and, desc, count, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  liabilities,
  budgetCategories,
  months,
  incomes,
  transactions,
} from "@/db/schema";
import {
  createLiabilitySchema,
  recordInstallmentSchema,
  updateLiabilitySchema,
  deleteLiabilitySchema,
  type CreateLiabilityInput,
  type RecordInstallmentInput,
  type UpdateLiabilityInput,
  type DeleteLiabilityInput,
} from "@/schemas/liability.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import { executeCategoryTransactionTx } from "@/lib/category-transaction-tx";
import {
  calculateDynamicFreedomBuffer,
  calculateInstallmentDueThisCycle,
  formatRupiah,
} from "@/lib/financial-calculations";
import { calculateAllocatedInstallmentTarget } from "@/lib/month-generator";
import {
  isDateWithinMonthCycle,
  resolveDefaultCycleDate,
} from "@/lib/month-cycle";
import { getMonthCycle } from "@/lib/queries/month-cycles";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import {
  getLiabilities,
  getLiabilityById,
  enrichLiabilityWithProgress,
} from "@/lib/queries/liabilities";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import {
  lockCategoriesWithLiability,
  lockOpenMonth,
  lockOpenMonthForUpdate,
  lockOpenMonthsForUpdate,
} from "@/lib/row-locks";
import type { ActionResponse, LiabilityWithProgress } from "@/types";

export { getLiabilities, getLiabilityById };

type LiabilityTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Helper internal: sisa kuota Uang Bebas riil sebuah bulan, memakai rumus yang sama
 * dengan Dashboard (`getMonthDetailById`): target pos + seluruh pemasukan non-gaji pokok
 * (`isBaseSalary = false`) lewat `calculateDynamicFreedomBuffer`, dikurangi transaksi aktif
 * di pos tersebut (audit No 21).
 *
 * Wajib dipanggil di dalam transaksi setelah baris pos Uang Bebas dikunci `FOR UPDATE`,
 * sehingga transaksi lain di pos itu tidak bisa menyelinap di antara baca dan tulis.
 */
async function getEffectiveFreeRemainingTx(
  tx: LiabilityTx,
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

/**
 * Helper internal: memeriksa syarat dua lapis Uang Bebas pada bulan terbuka
 * (`freeCategory.targetBudget >= requiredAmount` DAN `effectiveFreeRemaining >= requiredAmount`).
 */
async function verifyAndLockFreeBudgetForLiability(
  tx: LiabilityTx,
  monthId: string,
  userId: string,
  requiredAmount: number
) {
  const [freeCategory] = await tx
    .select()
    .from(budgetCategories)
    .where(
      and(
        eq(budgetCategories.monthId, monthId),
        eq(budgetCategories.group, "uang_bebas_tabungan")
      )
    )
    .for("update");

  if (!freeCategory) {
    throw new Error("FREE_CATEGORY_NOT_FOUND");
  }

  const effectiveFreeRemaining = await getEffectiveFreeRemainingTx(
    tx,
    freeCategory,
    monthId,
    userId
  );

  if (
    freeCategory.targetBudget < requiredAmount ||
    effectiveFreeRemaining < requiredAmount
  ) {
    throw new Error("INSUFFICIENT_FREE_BUDGET");
  }

  return freeCategory;
}

/**
 * Helper internal (audit No 23): kunci untuk aksi yang mengubah pos cicilan dan pos Uang Bebas
 * sebuah utang di semua bulan terbuka (`updateLiability`, `deleteLiability`).
 *
 * Urutan: semua bulan terbuka `FOR UPDATE` (urut ID) → pos cicilan utang ini + pos Uang Bebas di
 * bulan-bulan tempat pos itu berada (urut ID) → baru kemudian baris utang oleh pemanggil.
 * Tanpa kunci bulan, aksi ini mengunci pos cicilan lalu pos Uang Bebas, sedangkan `deleteCategory`
 * mengunci bulan lalu semua pos bulan itu urut `sortOrder`; keduanya bisa saling menunggu.
 * `FOR UPDATE` (bukan `FOR SHARE`) karena aksi ini mengubah kuota pos: pencatatan dan Bayar
 * Cicilan di bulan-bulan itu menunggu sampai selesai, bukan membaca kuota setengah jadi.
 */
async function lockLiabilityBudgetRows(
  tx: LiabilityTx,
  userId: string,
  liabilityId: string
): Promise<void> {
  const openMonths = await lockOpenMonthsForUpdate(tx, userId);
  if (openMonths.length === 0) {
    await lockCategoriesWithLiability(tx, userId, [], liabilityId);
    return;
  }

  const linkedMonthIds = [
    ...new Set(
      (
        await tx
          .select({ monthId: budgetCategories.monthId })
          .from(budgetCategories)
          .where(
            and(
              eq(budgetCategories.liabilityId, liabilityId),
              inArray(
                budgetCategories.monthId,
                openMonths.map((month) => month.id)
              )
            )
          )
      ).map((row) => row.monthId)
    ),
  ];
  const freeCategoryIds =
    linkedMonthIds.length > 0
      ? (
          await tx
            .select({ id: budgetCategories.id })
            .from(budgetCategories)
            .where(
              and(
                inArray(budgetCategories.monthId, linkedMonthIds),
                eq(budgetCategories.group, "uang_bebas_tabungan")
              )
            )
        ).map((row) => row.id)
      : [];

  await lockCategoriesWithLiability(tx, userId, freeCategoryIds, liabilityId);
}

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: createLiability
   ══════════════════════════════════════════════════════════════════════════════ */

export async function createLiability(
  input: CreateLiabilityInput,
  explicitUserId?: string
): Promise<ActionResponse<LiabilityWithProgress>> {
  try {
    const parsed = createLiabilitySchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi data cicilan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
      };
    }

    const {
      name,
      totalAmount,
      monthlyPayment,
      totalMonths,
      paidAmount,
      icon,
      monthId,
      addToCurrentMonthBudget,
    } = parsed.data;
    const isSettled = paidAmount >= totalAmount;
    const normalizedIcon = resolveCategoryIconKey(icon, "pos_wajib", "liability");

    const allocatesToMonth = Boolean(
      monthId && addToCurrentMonthBudget && !isSettled
    );

    const created = await db.transaction(async (tx) => {
      // Audit No 23: kunci bulan lebih dulu (`FOR UPDATE`, karena pos baru disisipkan dan kuota
      // Uang Bebas dipotong) sebelum pos Uang Bebas dikunci, sama dengan aksi pos lain.
      const targetMonth =
        allocatesToMonth && monthId
          ? await lockOpenMonthForUpdate(tx, monthId, userId)
          : null;

      const freeCategory = targetMonth
        ? await verifyAndLockFreeBudgetForLiability(tx, targetMonth.id, userId, monthlyPayment)
        : null;

      const [inserted] = await tx
        .insert(liabilities)
        .values({
          userId,
          name,
          icon: normalizedIcon,
          totalAmount,
          paidAmount,
          monthlyPayment,
          totalMonths:
            totalMonths ?? Math.ceil(Math.max(1, totalAmount / monthlyPayment)),
          isSettled,
        })
        .returning();

      // Jika diminta mengalokasikan langsung ke bulan berjalan yang terbuka
      if (targetMonth && freeCategory) {
        await tx
          .update(budgetCategories)
          .set({
            targetBudget: freeCategory.targetBudget - monthlyPayment,
            updatedAt: new Date(),
          })
          .where(eq(budgetCategories.id, freeCategory.id));

        const [lastCat] = await tx
          .select({ sortOrder: budgetCategories.sortOrder })
          .from(budgetCategories)
          .where(eq(budgetCategories.monthId, targetMonth.id))
          .orderBy(desc(budgetCategories.sortOrder))
          .limit(1);

        await tx.insert(budgetCategories).values({
          monthId: targetMonth.id,
          liabilityId: inserted.id,
          name: inserted.name,
          icon: normalizedIcon,
          group: "pos_wajib",
          targetBudget: inserted.monthlyPayment,
          isTemporary: true,
          sortOrder: (lastCat?.sortOrder ?? 0) + 1,
        });
      }

      return inserted;
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichLiabilityWithProgress(created),
    };
  } catch (err) {
    if (err instanceof Error) {
      if (
        err.message === "INSUFFICIENT_FREE_BUDGET" ||
        err.message === "FREE_CATEGORY_NOT_FOUND"
      ) {
        return {
          success: false,
          error:
            "Kuota atau sisa Uang Bebas bulan berjalan tidak mencukupi untuk menyerap cicilan bulanan ini. Matikan opsi alokasi bulan berjalan atau sesuaikan kuota Uang Bebas.",
        };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat mengalokasikan pos cicilan ke siklus bulan yang telah ditutup.",
        };
      }
      if (err.message === "MONTH_NOT_FOUND") {
        return {
          success: false,
          error: "Siklus bulan berjalan tidak ditemukan.",
        };
      }
    }
    console.error("Gagal membuat pos cicilan baru:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyimpan pos cicilan baru.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: recordInstallmentPayment
   ══════════════════════════════════════════════════════════════════════════════ */

export async function recordInstallmentPayment(
  inputOrLiabilityId: string | RecordInstallmentInput,
  amountArg?: number,
  transactionIdArg?: string | null,
  explicitUserId?: string
): Promise<ActionResponse<LiabilityWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrLiabilityId === "string"
        ? {
            liabilityId: inputOrLiabilityId,
            amount: amountArg,
            transactionId: transactionIdArg ?? null,
          }
        : inputOrLiabilityId;

    const parsed = recordInstallmentSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi nominal pembayaran cicilan gagal.",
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

    const {
      liabilityId,
      amount,
      monthId,
      method,
      description,
      date,
      isExtraPayment,
    } = parsed.data;

    // Audit No 4: tanpa bulan, pembayaran tidak punya pos untuk dicatat, sehingga
    // `paidAmount` naik tanpa satu pun transaksi. Jalur lama `transactionId` juga dihapus
    // (review akhir PLANAUDITUANG): ia menaikkan `paidAmount` tanpa memeriksa transaksinya ada,
    // milik pengguna, atau sudah terhitung, sehingga 3 panggilan dengan UUID acak bisa melunasi utang.
    // Kolom `transactionId` di input kini diabaikan; pembayaran selalu lewat pos bulan.
    if (!monthId) {
      throw new Error("MONTH_REQUIRED");
    }

    const updatedRecord = await db.transaction(async (tx) => {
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

          const paymentNote = description?.trim() || `Percepatan Cicilan ${existingLiability.name}`;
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
            description?.trim() || `Cicilan ${existingLiability.name}`,
          method: method ?? "transfer",
        });

        if (!txResult.updatedLiability) {
          throw new Error("NOT_FOUND");
        }

        return txResult.updatedLiability;
      }
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichLiabilityWithProgress(updatedRecord),
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND") {
        return {
          success: false,
          error: "Data cicilan tidak ditemukan atau bukan milik akun Anda.",
        };
      }
      if (err.message === "LIABILITY_ALREADY_SETTLED") {
        return {
          success: false,
          error: "Cicilan ini sudah lunas. Tidak dapat mencatat pembayaran lagi.",
        };
      }
      if (err.message === "LIABILITY_OVERPAYMENT") {
        return {
          success: false,
          error:
            "Nominal pembayaran melebihi sisa pokok cicilan yang belum dibayar.",
        };
      }
      if (err.message === "MONTH_CLOSED") {
        return {
          success: false,
          error:
            "Tidak dapat mencatat pembayaran cicilan pada siklus bulan yang telah ditutup.",
        };
      }
      if (err.message === "INVALID_CYCLE_DATE") {
        return {
          success: false,
          error:
            "Tanggal pembayaran harus berada di dalam rentang siklus bulan terpilih.",
        };
      }
      if (
        err.message === "INSUFFICIENT_FREE_BUDGET" ||
        err.message === "FREE_CATEGORY_NOT_FOUND"
      ) {
        return {
          success: false,
          error:
            "Pos cicilan belum tersedia di bulan berjalan dan kuota Uang Bebas tidak mencukupi untuk membuat pos otomatis.",
        };
      }
      if (err.message === "INSUFFICIENT_FREE_BUDGET_EXTRA") {
        return {
          success: false,
          error:
            "Sisa kuota Uang Bebas / Tabungan tidak mencukupi untuk melakukan pembayaran ekstra cicilan ini.",
        };
      }
      if (err.message === "INSTALLMENT_ALREADY_PAID_THIS_MONTH") {
        return {
          success: false,
          error:
            "Cicilan bulan ini sudah dibayar penuh. Gunakan opsi Bayar Ekstra untuk percepatan pelunasan.",
        };
      }
      if (err.message.startsWith("INSTALLMENT_EXCEEDS_DUE:")) {
        const due = Number(err.message.split(":")[1] ?? 0);
        return {
          success: false,
          error: `Sisa cicilan bulan ini tinggal ${formatRupiah(due)}. Untuk membayar lebih dari itu, gunakan Bayar Ekstra.`,
        };
      }
      if (err.message === "MONTH_REQUIRED") {
        return {
          success: false,
          error: "Buat bulan dulu sebelum mencatat pembayaran cicilan.",
        };
      }
    }
    console.error("Gagal mencatat pembayaran cicilan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat mencatat pembayaran cicilan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: updateLiability
   ══════════════════════════════════════════════════════════════════════════════ */

export async function updateLiability(
  inputOrId: string | UpdateLiabilityInput,
  data?: Partial<Omit<UpdateLiabilityInput, "liabilityId">>,
  explicitUserId?: string
): Promise<ActionResponse<LiabilityWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrId === "string"
        ? { liabilityId: inputOrId, ...(data ?? {}) }
        : inputOrId;

    const parsed = updateLiabilitySchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi pembaruan cicilan gagal.",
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

    const updated = await db.transaction(async (tx) => {
      // Audit No 23: bulan → pos → utang. Lihat `lockLiabilityBudgetRows`.
      await lockLiabilityBudgetRows(tx, userId, parsed.data.liabilityId);

      const [existing] = await tx
        .select()
        .from(liabilities)
        .where(
          and(
            eq(liabilities.id, parsed.data.liabilityId),
            eq(liabilities.userId, userId)
          )
        )
        .for("update");

      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      const nextTotal = parsed.data.totalAmount ?? existing.totalAmount;
      const nextMonthly = parsed.data.monthlyPayment ?? existing.monthlyPayment;
      if (nextMonthly > nextTotal) {
        throw new Error("MONTHLY_EXCEEDS_TOTAL");
      }

      // Invarian SC-08: Total pokok utang tidak boleh lebih kecil dari nominal yang sudah dibayar
      if (nextTotal < existing.paidAmount) {
        throw new Error(`TOTAL_LESS_THAN_PAID:${existing.paidAmount}`);
      }

      const nextIsSettled =
        parsed.data.isSettled !== undefined
          ? parsed.data.isSettled
          : existing.paidAmount >= nextTotal;
      const nextPaid =
        parsed.data.isSettled === true
          ? Math.max(existing.paidAmount, nextTotal)
          : existing.paidAmount;
      const nextName = parsed.data.name ?? existing.name;
      const nextIcon = parsed.data.icon
        ? resolveCategoryIconKey(parsed.data.icon, "pos_wajib", existing.id)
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
            parsed.data.totalMonths !== undefined
              ? parsed.data.totalMonths
              : existing.totalMonths,
          isSettled: nextIsSettled,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(liabilities.id, parsed.data.liabilityId),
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
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichLiabilityWithProgress(updated),
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND") {
        return {
          success: false,
          error: "Data cicilan tidak ditemukan.",
        };
      }
      if (err.message === "MONTHLY_EXCEEDS_TOTAL") {
        return {
          success: false,
          error: "Cicilan per bulan tidak boleh melebihi total kewajiban utang.",
        };
      }
      if (err.message.startsWith("TOTAL_LESS_THAN_PAID")) {
        const parts = err.message.split(":");
        const paid = parts[1] ? Number(parts[1]) : 0;
        return {
          success: false,
          error: `Total pokok utang tidak boleh lebih kecil dari nominal yang sudah dibayar (${formatRupiah(paid)}).`,
        };
      }
      if (
        err.message === "INSUFFICIENT_FREE_BUDGET" ||
        err.message === "FREE_CATEGORY_NOT_FOUND"
      ) {
        return {
          success: false,
          error:
            "Kenaikan cicilan bulanan melebihi sisa kuota Uang Bebas pada bulan berjalan.",
        };
      }
    }
    console.error("Gagal memperbarui data cicilan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat memperbarui data cicilan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: deleteLiability
   ══════════════════════════════════════════════════════════════════════════════ */

export interface DeleteLiabilityResult {
  deletedLiabilityId: string;
  name: string;
  reallocatedAmount: number;
  removedLinkedCategoriesCount: number;
}

export async function deleteLiability(
  inputOrId: string | DeleteLiabilityInput,
  explicitUserId?: string
): Promise<ActionResponse<DeleteLiabilityResult>> {
  try {
    const rawPayload =
      typeof inputOrId === "string" ? { liabilityId: inputOrId } : inputOrId;

    const parsed = deleteLiabilitySchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi penghapusan cicilan gagal.",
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

    const result = await db.transaction(async (tx) => {
      // Audit No 23: bulan → pos → utang. Lihat `lockLiabilityBudgetRows`.
      await lockLiabilityBudgetRows(tx, userId, parsed.data.liabilityId);

      const [existing] = await tx
        .select()
        .from(liabilities)
        .where(
          and(
            eq(liabilities.id, parsed.data.liabilityId),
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
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return {
        success: false,
        error: "Data cicilan tidak ditemukan.",
      };
    }
    console.error("Gagal menghapus data cicilan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menghapus data cicilan.",
    };
  }
}
