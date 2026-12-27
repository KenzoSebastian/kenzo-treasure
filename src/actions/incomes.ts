"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Multi-Source Incomes Engine (Fase B6 + R10)
 * ==============================================================================
 *
 * Mengelola seluruh operasi mutasi (Server Actions) pemasukan multi-sumber:
 * 1. `addIncome`: Menambah pemasukan baru (gaji pokok atau freelance/bonus) dengan
 *    validasi Zod dan integrasi Dynamic Freedom Buffer.
 * 2. `updateIncome`: Memperbarui nominal, sumber, atau tanggal pemasukan.
 * 3. `deleteIncome`: Menghapus catatan pemasukan tambahan dengan proteksi bulan aktif
 *    serta memblokir penghapusan baris gaji pokok (`isBaseSalary = true`).
 */

import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/db";
import { months, incomes, budgetCategories, transactions } from "@/db/schema";
import {
  createIncomeSchema,
  updateIncomeSchema,
  deleteIncomeSchema,
  type CreateIncomeInput,
  type UpdateIncomeInput,
  type DeleteIncomeInput,
} from "@/schemas/income.schema";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import { getMonthlyIncomes, getIncomeById } from "@/lib/queries/incomes";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import {
  describeCycleDateError,
  isDateWithinMonthCycle,
} from "@/lib/month-cycle";
import { getMonthCycle } from "@/lib/queries/month-cycles";
import { lockOpenMonthForUpdate } from "@/lib/row-locks";
import { formatRupiah } from "@/lib/financial-calculations";
import type { ActionResponse, Income } from "@/types";

export { getMonthlyIncomes, getIncomeById };

type IncomeTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * SC-06: Memeriksa apakah penghapusan atau pengurangan nominal pemasukan
 * menyebabkan defisit arus kas riil atau defisit kuota Uang Bebas / Tabungan (Shock Deficit).
 *
 * Wajib dipanggil di dalam transaksi setelah `lockOpenMonthForUpdate`, agar belanja atau
 * Bayar Ekstra tidak menyelinap di antara cek ini dan penulisan pemasukan.
 */
async function checkShockDeficit(
  tx: IncomeTx,
  params: {
    userId: string;
    monthId: string;
    targetIncomeId: string;
    nextAmount?: number; // undefined bila income dihapus
    nextIsBaseSalary?: boolean;
  }
): Promise<{ hasDeficit: boolean; shockDeficit: number }> {
  const { userId, monthId, targetIncomeId, nextAmount } = params;

  // 1. Ambil seluruh pos anggaran di bulan terkait
  const monthCategories = await tx
    .select({
      id: budgetCategories.id,
      group: budgetCategories.group,
      targetBudget: budgetCategories.targetBudget,
    })
    .from(budgetCategories)
    .where(eq(budgetCategories.monthId, monthId));

  const categoryIds = monthCategories.map((c) => c.id);

  // 2. Ambil seluruh transaksi aktif (non-deleted) bulan ini
  const monthTransactions =
    categoryIds.length > 0
      ? await tx
          .select({
            categoryId: transactions.categoryId,
            amount: transactions.amount,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.categoryId, categoryIds),
              eq(transactions.isDeleted, false)
            )
          )
      : [];

  // 3. Ambil seluruh pemasukan di bulan terkait
  const monthIncomes = await tx
    .select({
      id: incomes.id,
      amount: incomes.amount,
      isBaseSalary: incomes.isBaseSalary,
    })
    .from(incomes)
    .where(and(eq(incomes.monthId, monthId), eq(incomes.userId, userId)));

  // 4. Hitung ulang total pemasukan baru
  let newTotalIncome = 0;
  let newAdditionalIncomesSum = 0;

  for (const inc of monthIncomes) {
    let effectiveAmount = inc.amount;
    if (inc.id === targetIncomeId) {
      if (nextAmount === undefined) {
        // Dihapus
        continue;
      }
      effectiveAmount = nextAmount;
    }

    newTotalIncome += effectiveAmount;
    const isBaseSalary = inc.id === targetIncomeId ? params.nextIsBaseSalary ?? inc.isBaseSalary : inc.isBaseSalary;
    if (!isBaseSalary) {
      newAdditionalIncomesSum += effectiveAmount;
    }
  }

  // 5. Cek defisit arus kas riil (Total Belanja > Total Pemasukan Baru)
  const totalSpent = monthTransactions.reduce((sum, tx) => sum + tx.amount, 0);
  const cashflowDeficit =
    totalSpent > newTotalIncome ? totalSpent - newTotalIncome : 0;

  // 6. Cek defisit pos Uang Bebas / Tabungan (Dynamic Freedom Buffer susut di bawah realisasi belanja bebas)
  let freeDeficit = 0;
  const freeCategory = monthCategories.find(
    (c) => c.group === "uang_bebas_tabungan"
  );

  if (freeCategory) {
    const freeSpent = monthTransactions
      .filter((tx) => tx.categoryId === freeCategory.id)
      .reduce((sum, tx) => sum + tx.amount, 0);

    const newEffectiveFreeTarget =
      freeCategory.targetBudget + newAdditionalIncomesSum;

    if (freeSpent > newEffectiveFreeTarget) {
      freeDeficit = freeSpent - newEffectiveFreeTarget;
    }
  }

  const shockDeficit = Math.max(cashflowDeficit, freeDeficit);

  return {
    hasDeficit: shockDeficit > 0,
    shockDeficit,
  };
}

/**
 * Mengembalikan pesan error bila tanggal pemasukan di luar siklus bulannya, atau `null` bila sah.
 * Memakai rentang dan pesan yang sama dengan validasi pengeluaran (`describeCycleDateError`).
 */
async function validateIncomeDate(
  userId: string,
  month: { name: string; year: number; monthIndex: number; startDate: string | null },
  date: string
): Promise<string | null> {
  const cycle = await getMonthCycle(db, userId, month);
  return isDateWithinMonthCycle(date, cycle)
    ? null
    : describeCycleDateError(date, month.name, cycle);
}

/**
 * Memastikan baris pemasukan yang sudah tersimpan dengan `clientId` yang sama benar-benar
 * berasal dari kiriman ulang permintaan yang identik (bukan akun, bulan, atau isian lain).
 */
function isMatchingIncomeReplay(
  existing: Income,
  userId: string,
  data: CreateIncomeInput
): boolean {
  return (
    existing.userId.toLowerCase() === userId.toLowerCase() &&
    existing.monthId.toLowerCase() === data.monthId.toLowerCase() &&
    existing.amount === data.amount &&
    existing.isBaseSalary === data.isBaseSalary &&
    existing.source.trim() === data.source &&
    existing.date === data.date
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: addIncome
   ══════════════════════════════════════════════════════════════════════════════ */

export async function addIncome(
  monthIdOrInput: string | CreateIncomeInput,
  dataOrUserId?: Omit<CreateIncomeInput, "monthId"> | string,
  explicitUserId?: string
): Promise<ActionResponse<Income>> {
  let validatedPayload: CreateIncomeInput | undefined;
  let resolvedUserId: string | undefined;

  try {
    let rawPayload: unknown;
    let targetUserId = explicitUserId;

    if (typeof monthIdOrInput === "string") {
      rawPayload = {
        monthId: monthIdOrInput,
        ...(typeof dataOrUserId === "object" ? dataOrUserId : {}),
      };
    } else {
      rawPayload = monthIdOrInput;
      if (typeof dataOrUserId === "string") {
        targetUserId = dataOrUserId;
      }
    }

    const parsed = createIncomeSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi data pemasukan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(targetUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
      };
    }

    validatedPayload = parsed.data;
    resolvedUserId = userId;

    // 0. Cek idempotensi `clientId` SEBELUM guard `isClosed` dan `validateIncomeDate`,
    //    supaya kirim ulang pemasukan yang sudah tersimpan tetap dibalas `isReplay: true`
    //    meski bulan sudah ditutup atau siklus baru telah dibuka sesudah kiriman pertama.
    if (parsed.data.clientId) {
      const [alreadySaved] = await db
        .select()
        .from(incomes)
        .where(eq(incomes.id, parsed.data.clientId))
        .limit(1);

      if (alreadySaved) {
        if (!isMatchingIncomeReplay(alreadySaved, userId, parsed.data)) {
          return {
            success: false,
            error: "ID pengiriman pemasukan tidak valid atau sudah digunakan.",
          };
        }
        revalidateDashboardRoutes();
        return {
          success: true,
          data: alreadySaved,
          isReplay: true,
        };
      }
    }

    const [monthRecord] = await db
      .select({
        id: months.id,
        isClosed: months.isClosed,
        name: months.name,
        year: months.year,
        monthIndex: months.monthIndex,
        startDate: months.startDate,
      })
      .from(months)
      .where(
        and(eq(months.id, parsed.data.monthId), eq(months.userId, userId))
      )
      .limit(1);

    if (!monthRecord) {
      return {
        success: false,
        error: "Siklus bulan tidak ditemukan atau bukan milik akun Anda.",
      };
    }

    if (monthRecord.isClosed) {
      return {
        success: false,
        error:
          "Tidak dapat menambah pemasukan pada siklus bulan yang telah ditutup (arsip).",
      };
    }

    // Tanggal pemasukan wajib berada di siklus bulannya, sama seperti pengeluaran
    // (audit No 24, Keputusan K1). Tanpa ini bonus bertanggal 2031 bisa masuk siklus Jan 2026.
    const dateError = await validateIncomeDate(userId, monthRecord, parsed.data.date);
    if (dateError) {
      return { success: false, error: dateError, fieldErrors: { date: [dateError] } };
    }

    const { income: newIncome, isReplay } = await db.transaction(async (tx) => {
      await lockOpenMonthForUpdate(tx, parsed.data.monthId, userId);

      // B7 + R4: cek idempotensi `clientId` setelah bulan terkunci `FOR UPDATE` dan SEBELUM
      // validasi gaji pokok ganda, supaya kiriman ulang (termasuk gaji pokok) dibalas replay.
      if (parsed.data.clientId) {
        const [existing] = await tx
          .select()
          .from(incomes)
          .where(eq(incomes.id, parsed.data.clientId))
          .limit(1);

        if (existing) {
          if (!isMatchingIncomeReplay(existing, userId, parsed.data)) {
            throw new Error("CLIENT_ID_CONFLICT");
          }
          return { income: existing, isReplay: true as const };
        }
      }

      // Audit No 19: cek "sudah ada gaji pokok" di bawah kunci bulan `FOR UPDATE` (bukan
      // `lockOpenMonth`/`FOR SHARE` yang tidak saling menahan antar-permintaan), sehingga
      // permintaan bersamaan (klik ganda, dua tab, atau edit pemasukan lain menjadi gaji pokok)
      // antre dan yang kedua melihat gaji pokok yang baru tersimpan.
      if (parsed.data.isBaseSalary) {
        const [existingBaseSalary] = await tx
          .select({ id: incomes.id })
          .from(incomes)
          .where(
            and(
              eq(incomes.monthId, parsed.data.monthId),
              eq(incomes.userId, userId),
              eq(incomes.isBaseSalary, true)
            )
          )
          .limit(1);

        if (existingBaseSalary) {
          throw new Error("DUPLICATE_BASE_SALARY");
        }
      }

      const [inserted] = await tx
        .insert(incomes)
        .values({
          ...(parsed.data.clientId ? { id: parsed.data.clientId } : {}),
          monthId: parsed.data.monthId,
          userId,
          source: parsed.data.source,
          amount: parsed.data.amount,
          date: parsed.data.date,
          isBaseSalary: parsed.data.isBaseSalary,
        })
        .onConflictDoNothing({ target: incomes.id })
        .returning();

      if (!inserted) {
        // Konflik PK saat dua permintaan ber-`clientId` sama menyentuh bulan/akun berbeda serentak.
        if (parsed.data.clientId) {
          const [existingAfterConflict] = await tx
            .select()
            .from(incomes)
            .where(eq(incomes.id, parsed.data.clientId))
            .limit(1);

          if (
            existingAfterConflict &&
            isMatchingIncomeReplay(existingAfterConflict, userId, parsed.data)
          ) {
            return { income: existingAfterConflict, isReplay: true as const };
          }
        }
        throw new Error("CLIENT_ID_CONFLICT");
      }

      return { income: inserted, isReplay: false as const };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: newIncome,
      ...(isReplay ? { isReplay: true } : {}),
    };
  } catch (error) {
    if (error instanceof Error && error.message === "CLIENT_ID_CONFLICT") {
      return {
        success: false,
        error: "ID pengiriman pemasukan tidak valid atau sudah digunakan.",
      };
    }
    if (error instanceof Error && error.message === "MONTH_CLOSED") {
      // Balapan langka: kiriman pertama sukses tepat sebelum `closeMonth`, lalu kiriman
      // ulang baru mendapat lock setelah bulan tertutup. Cek PK sekali lagi.
      if (validatedPayload?.clientId && resolvedUserId) {
        const [alreadySaved] = await db
          .select()
          .from(incomes)
          .where(eq(incomes.id, validatedPayload.clientId))
          .limit(1);
        if (alreadySaved) {
          if (!isMatchingIncomeReplay(alreadySaved, resolvedUserId, validatedPayload)) {
            return {
              success: false,
              error: "ID pengiriman pemasukan tidak valid atau sudah digunakan.",
            };
          }
          revalidateDashboardRoutes();
          return { success: true, data: alreadySaved, isReplay: true };
        }
      }
      return {
        success: false,
        error:
          "Tidak dapat menambah pemasukan pada siklus bulan yang telah ditutup (arsip).",
      };
    }
    if (error instanceof Error && error.message === "DUPLICATE_BASE_SALARY") {
      return {
        success: false,
        error:
          "Bulan ini sudah memiliki catatan gaji pokok. Gunakan tipe pemasukan sampingan/freelance untuk pemasukan tambahan.",
      };
    }
    console.error("Gagal menambahkan pemasukan:", error);
    return {
      success: false,
      error: "Terjadi kesalahan internal pada server saat menyimpan pemasukan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: updateIncome
   ══════════════════════════════════════════════════════════════════════════════ */

export async function updateIncome(
  inputOrId: string | UpdateIncomeInput,
  dataOrUserId?: Partial<Omit<UpdateIncomeInput, "incomeId">> | string,
  explicitUserId?: string
): Promise<ActionResponse<Income>> {
  try {
    let rawPayload: unknown;
    let targetUserId = explicitUserId;

    if (typeof inputOrId === "string") {
      rawPayload = {
        incomeId: inputOrId,
        ...(typeof dataOrUserId === "object" ? dataOrUserId : {}),
      };
    } else {
      rawPayload = inputOrId;
      if (typeof dataOrUserId === "string") {
        targetUserId = dataOrUserId;
      }
    }

    const parsed = updateIncomeSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi data pembaruan pemasukan gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const userId = await resolveAuthenticatedUserId(targetUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const [existingIncome] = await db
      .select({
        id: incomes.id,
        monthId: incomes.monthId,
        amount: incomes.amount,
        isBaseSalary: incomes.isBaseSalary,
        isClosed: months.isClosed,
        name: months.name,
        year: months.year,
        monthIndex: months.monthIndex,
        startDate: months.startDate,
      })
      .from(incomes)
      .innerJoin(months, eq(incomes.monthId, months.id))
      // Audit No 12: pemasukan akun ini yang menunjuk bulan akun lain dianggap tidak ada,
      // supaya cek defisit tidak membaca pos/saldo bulan milik akun lain.
      .where(
        and(
          eq(incomes.id, parsed.data.incomeId),
          eq(incomes.userId, userId),
          eq(months.userId, userId)
        )
      )
      .limit(1);

    if (!existingIncome) {
      return {
        success: false,
        error: "Catatan pemasukan tidak ditemukan atau bukan milik akun Anda.",
      };
    }

    if (existingIncome.isClosed) {
      return {
        success: false,
        error:
          "Tidak dapat mengubah catatan pemasukan pada bulan yang telah ditutup (arsip).",
      };
    }

    if (parsed.data.date !== undefined) {
      const dateError = await validateIncomeDate(
        userId,
        existingIncome,
        parsed.data.date
      );
      if (dateError) {
        return { success: false, error: dateError, fieldErrors: { date: [dateError] } };
      }
    }

    const updateData: Partial<typeof incomes.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.source !== undefined) updateData.source = parsed.data.source;
    if (parsed.data.amount !== undefined) updateData.amount = parsed.data.amount;
    if (parsed.data.date !== undefined) updateData.date = parsed.data.date;
    if (parsed.data.isBaseSalary !== undefined)
      updateData.isBaseSalary = parsed.data.isBaseSalary;

    // Cek gaji pokok ganda (audit No 19) dan cek defisit SC-06 dijalankan di bawah kunci bulan
    // `FOR UPDATE`, memakai nilai pemasukan yang dibaca ulang setelah kunci didapat.
    const outcome = await db.transaction(async (tx) => {
      await lockOpenMonthForUpdate(tx, existingIncome.monthId, userId);

      const [current] = await tx
        .select({ amount: incomes.amount, isBaseSalary: incomes.isBaseSalary })
        .from(incomes)
        .where(
          and(eq(incomes.id, parsed.data.incomeId), eq(incomes.userId, userId))
        )
        .limit(1);

      if (!current) {
        throw new Error("INCOME_NOT_FOUND");
      }

      if (parsed.data.isBaseSalary === true && !current.isBaseSalary) {
        const [otherBaseSalary] = await tx
          .select({ id: incomes.id })
          .from(incomes)
          .where(
            and(
              eq(incomes.monthId, existingIncome.monthId),
              eq(incomes.userId, userId),
              eq(incomes.isBaseSalary, true)
            )
          )
          .limit(1);

        if (otherBaseSalary) {
          throw new Error("OTHER_BASE_SALARY");
        }
      }

      // Invarian SC-06: Shock Deficit Guard saat nominal pemasukan dikurangi
      if (
        (parsed.data.amount ?? current.amount) < current.amount ||
        (!current.isBaseSalary && parsed.data.isBaseSalary === true)
      ) {
        const { hasDeficit, shockDeficit } = await checkShockDeficit(tx, {
          userId,
          monthId: existingIncome.monthId,
          targetIncomeId: parsed.data.incomeId,
          nextAmount: parsed.data.amount ?? current.amount,
          nextIsBaseSalary: parsed.data.isBaseSalary,
        });

        if (hasDeficit && !parsed.data.allowDeficit) {
          return { kind: "deficit" as const, shockDeficit };
        }
      }

      const [updated] = await tx
        .update(incomes)
        .set(updateData)
        .where(
          and(eq(incomes.id, parsed.data.incomeId), eq(incomes.userId, userId))
        )
        .returning();
      return { kind: "updated" as const, income: updated };
    });

    if (outcome.kind === "deficit") {
      const { shockDeficit } = outcome;
      return {
        success: false,
        error: `Pemasukan ini telah terpakai untuk belanja. Mengurangi nominalnya akan menyebabkan defisit anggaran sebesar -Rp ${shockDeficit.toLocaleString("id-ID")}. Harap konfirmasi untuk melanjutkan.`,
        fieldErrors: {
          allowDeficit: [`SHOCK_DEFICIT:${shockDeficit}`],
        },
      };
    }
    const updatedIncome = outcome.income;

    revalidateDashboardRoutes();

    return {
      success: true,
      data: updatedIncome,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "MONTH_CLOSED") {
      return {
        success: false,
        error:
          "Tidak dapat mengubah catatan pemasukan pada bulan yang telah ditutup (arsip).",
      };
    }
    if (error instanceof Error && error.message === "INCOME_NOT_FOUND") {
      return {
        success: false,
        error: "Catatan pemasukan tidak ditemukan atau bukan milik akun Anda.",
      };
    }
    if (error instanceof Error && error.message === "OTHER_BASE_SALARY") {
      return {
        success: false,
        error: "Siklus bulan ini sudah memiliki gaji pokok lain yang aktif.",
      };
    }
    console.error("Gagal memperbarui catatan pemasukan:", error);
    return {
      success: false,
      error: "Terjadi kesalahan internal saat memperbarui data pemasukan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: deleteIncome
   ══════════════════════════════════════════════════════════════════════════════ */

export async function deleteIncome(
  inputOrId: string | DeleteIncomeInput,
  explicitUserId?: string
): Promise<ActionResponse<{ id: string }>> {
  try {
    const rawPayload =
      typeof inputOrId === "string" ? { incomeId: inputOrId } : inputOrId;

    const parsed = deleteIncomeSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi ID pemasukan gagal.",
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

    const [existingIncome] = await db
      .select({
        id: incomes.id,
        monthId: incomes.monthId,
        amount: incomes.amount,
        isBaseSalary: incomes.isBaseSalary,
        isClosed: months.isClosed,
      })
      .from(incomes)
      .innerJoin(months, eq(incomes.monthId, months.id))
      // Audit No 12: pemasukan akun ini yang menunjuk bulan akun lain dianggap tidak ada,
      // supaya cek defisit tidak membaca pos/saldo bulan milik akun lain.
      .where(
        and(
          eq(incomes.id, parsed.data.incomeId),
          eq(incomes.userId, userId),
          eq(months.userId, userId)
        )
      )
      .limit(1);

    if (!existingIncome) {
      return {
        success: false,
        error: "Catatan pemasukan tidak ditemukan.",
      };
    }

    if (existingIncome.isClosed) {
      return {
        success: false,
        error:
          "Tidak dapat menghapus pemasukan pada bulan yang telah ditutup (arsip).",
      };
    }

    // Cek gaji pokok dan cek defisit SC-06 berada di transaksi yang sama dengan penghapusan,
    // di bawah kunci bulan `FOR UPDATE`. Bayar Ekstra (`recordInstallmentPayment`) memegang
    // `lockOpenMonth` (`FOR SHARE`) pada baris bulan yang sama, jadi keduanya antre: bila Bayar
    // Ekstra lebih dulu, cek defisit di sini melihat potongan Uang Bebasnya; bila hapus lebih
    // dulu, Bayar Ekstra membaca pemasukan tanpa bonus ini. Uang Bebas tidak bisa jadi minus.
    const outcome = await db.transaction(async (tx) => {
      await lockOpenMonthForUpdate(tx, existingIncome.monthId, userId);

      const [current] = await tx
        .select({ isBaseSalary: incomes.isBaseSalary })
        .from(incomes)
        .where(
          and(eq(incomes.id, parsed.data.incomeId), eq(incomes.userId, userId))
        )
        .limit(1);

      // Pemasukan ada saat dicek di luar transaksi, tetapi sudah dihapus permintaan lain yang
      // lebih dulu mendapat kunci (klik ganda, dua tab). Hasil akhirnya sama dengan yang diminta,
      // jadi dibalas sukses seperti hapus biasa (idempoten).
      if (!current) {
        return { kind: "deleted" as const };
      }

      // Invarian R10: Gaji pokok bulan aktif tidak dapat dihapus (hanya bisa diubah nominalnya)
      if (current.isBaseSalary) {
        throw new Error("BASE_SALARY_UNDELETABLE");
      }

      // Invarian SC-06: Shock Deficit Guard saat pemasukan dihapus
      const { hasDeficit, shockDeficit } = await checkShockDeficit(tx, {
        userId,
        monthId: existingIncome.monthId,
        targetIncomeId: parsed.data.incomeId,
        nextAmount: undefined,
      });

      if (hasDeficit && !parsed.data.allowDeficit) {
        return { kind: "deficit" as const, shockDeficit };
      }

      await tx
        .delete(incomes)
        .where(
          and(eq(incomes.id, parsed.data.incomeId), eq(incomes.userId, userId))
        );
      return { kind: "deleted" as const };
    });

    if (outcome.kind === "deficit") {
      const { shockDeficit } = outcome;
      return {
        success: false,
        error: `Pemasukan ini telah terpakai untuk belanja. Menghapusnya akan menyebabkan defisit anggaran sebesar -Rp ${shockDeficit.toLocaleString("id-ID")}. Harap konfirmasi jika Anda tetap ingin melanjutkan.`,
        fieldErrors: {
          allowDeficit: [`SHOCK_DEFICIT:${shockDeficit}`],
        },
      };
    }

    revalidateDashboardRoutes();

    return {
      success: true,
      data: { id: parsed.data.incomeId },
    };
  } catch (error) {
    if (error instanceof Error && error.message === "MONTH_CLOSED") {
      return {
        success: false,
        error:
          "Tidak dapat menghapus pemasukan pada bulan yang telah ditutup (arsip).",
      };
    }
    if (error instanceof Error && error.message === "BASE_SALARY_UNDELETABLE") {
      return {
        success: false,
        error:
          "Gaji pokok tidak dapat dihapus. Silakan ubah nominalnya apabila terdapat penyesuaian.",
      };
    }
    console.error("Gagal menghapus catatan pemasukan:", error);
    return {
      success: false,
      error: "Terjadi kesalahan sistem saat menghapus catatan pemasukan.",
    };
  }
}
