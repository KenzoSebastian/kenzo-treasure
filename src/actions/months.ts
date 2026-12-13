"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Month Lifecycle Mutations
 * ==============================================================================
 *
 * Mengelola seluruh operasi mutasi (Server Actions) siklus bulan:
 * 1. `createMonthlyCycle`: Membuat bulan baru, membaca `defaultBaseSalary` pengguna
 *    apabila nominal gaji pokok tidak dispesifikasikan, serta memanggil generator
 *    pos anggaran dinamis dari `src/lib/month-generator.ts`.
 * 2. `closeMonth`: Menutup siklus bulan aktif dan mengeksekusi Automatic Savings Sweep
 *    (memindahkan surplus kas riil ke saldo tabungan) tepat satu kali.
 * 3. `reopenMonth`: Membuka kembali bulan yang telah ditutup untuk koreksi catatan.
 */

import { eq, and, sql, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  budgetCategories,
  incomes,
  months,
  savingsAccount,
  transactions,
  users,
} from "@/db/schema";
import {
  createMonthSchema,
  closeMonthSchema,
  reopenMonthSchema,
  type CreateMonthInput,
  type CloseMonthInput,
  type ReopenMonthInput,
} from "@/schemas/month.schema";
import {
  calculateMonthSweep,
  DEFAULT_EMERGENCY_FUND_TARGET,
} from "@/lib/financial-calculations";
import {
  calculateCycleStartDate,
  validateCycleStartDate,
} from "@/lib/month-cycle";
import { isUniqueViolation } from "@/lib/connection-error";
import { getUserPayday } from "@/lib/queries/month-cycles";
import { recordSavingsSnapshot } from "@/lib/savings-snapshots";
import {
  generateMonthCategories,
  INDONESIAN_MONTH_NAMES,
  DEFAULT_BASE_SALARY,
} from "@/lib/month-generator";
import {
  resolveAuthenticatedUserId,
  getActiveMonth,
  getAllMonths,
} from "@/lib/queries/months";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import { lockSavingsAccount, lockUserBudget } from "@/lib/row-locks";
import type { ActionResponse } from "@/types";

export { getActiveMonth, getAllMonths };

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: createMonthlyCycle
   ══════════════════════════════════════════════════════════════════════════════ */

export async function createMonthlyCycle(
  input: CreateMonthInput
): Promise<
  ActionResponse<{
    monthId: string;
    name: string;
    categoriesCreated: number;
    /** Bagian target pos yang tidak tertutup gaji pokok (0 bila seimbang). */
    budgetShortfall: number;
  }>
> {
  // Jalur lama `(userId, year, monthIndex)` dihapus (audit No 46): tidak dipanggil di mana pun
  // dan melewati `createMonthSchema`, sehingga tahun/bulan tidak tervalidasi.
  const parsed = createMonthSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ?? "Input pembuatan bulan tidak valid",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const {
    year,
    monthIndex,
    baseSalary: explicitBaseSalary,
    name: customName,
    startDate: explicitStartDate,
  } = parsed.data;
  const allowUnclosedPrevious = Boolean(parsed.data.allowUnclosedPrevious);

  const resolvedUserId = await resolveAuthenticatedUserId();
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Sesi tidak valid. Pengguna wajib login terlebih dahulu.",
    };
  }

  const monthName =
    customName ||
    `${INDONESIAN_MONTH_NAMES[monthIndex - 1] ?? "Bulan"} ${year}`;

  try {
    const existingMonth = await db
      .select({ id: months.id })
      .from(months)
      .where(
        and(
          eq(months.userId, resolvedUserId),
          eq(months.year, year),
          eq(months.monthIndex, monthIndex)
        )
      )
      .limit(1);

    if (existingMonth.length > 0) {
      return {
        success: false,
        error: `Siklus bulan untuk ${monthName} sudah pernah dibuat.`,
      };
    }

    // Invarian Kronologis: Cegah pembuatan bulan lebih lama dari siklus terakhir di DB
    const [latestExistingMonth] = await db
      .select({
        name: months.name,
        year: months.year,
        monthIndex: months.monthIndex,
        startDate: months.startDate,
      })
      .from(months)
      .where(eq(months.userId, resolvedUserId))
      .orderBy(desc(months.year), desc(months.monthIndex))
      .limit(1);

    if (latestExistingMonth) {
      const requestedSerial = year * 12 + monthIndex;
      const latestSerial =
        latestExistingMonth.year * 12 + latestExistingMonth.monthIndex;

      if (requestedSerial < latestSerial) {
        return {
          success: false,
          error: `Tidak dapat membuat siklus "${monthName}" karena lebih lama dari siklus terakhir ("${latestExistingMonth.name}").`,
        };
      }
    }

    const payday = await getUserPayday(db, resolvedUserId);
    const startDate =
      explicitStartDate ?? calculateCycleStartDate(year, monthIndex, payday);
    const startDateError = validateCycleStartDate({
      startDate,
      year,
      monthIndex,
      payday,
      previousMonth: latestExistingMonth,
    });
    if (startDateError) {
      return {
        success: false,
        error: startDateError,
        fieldErrors: { startDate: [startDateError] },
      };
    }

    // Invarian SC-13: Periksa apakah ada siklus bulan aktif yang belum ditutup buku
    if (!allowUnclosedPrevious) {
      const [unclosedMonth] = await db
        .select({
          id: months.id,
          name: months.name,
          monthIndex: months.monthIndex,
          year: months.year,
        })
        .from(months)
        .where(
          and(
            eq(months.userId, resolvedUserId),
            eq(months.isClosed, false)
          )
        )
        .limit(1);

      if (unclosedMonth) {
        return {
          success: false,
          error: `Siklus "${unclosedMonth.name}" belum ditutup buku. Tutup buku bulan tersebut terlebih dahulu agar saldo disapu ke tabungan, atau konfirmasi untuk tetap membuat bulan baru.`,
        };
      }
    }

    const result = await db.transaction(async (tx) => {
      await lockUserBudget(tx, resolvedUserId);
      // Baca defaultBaseSalary pengguna jika baseSalary belum dispesifikasikan
      let resolvedBaseSalary = explicitBaseSalary;
      if (resolvedBaseSalary === undefined) {
        const [userRow] = await tx
          .select({ defaultBaseSalary: users.defaultBaseSalary })
          .from(users)
          .where(eq(users.id, resolvedUserId))
          .limit(1);
        resolvedBaseSalary = userRow?.defaultBaseSalary ?? DEFAULT_BASE_SALARY;
      }

      // Pastikan akun tabungan terinisialisasi dengan target netral (0)
      await tx
        .insert(savingsAccount)
        .values({
          userId: resolvedUserId,
          balance: 0,
          emergencyFundTarget: DEFAULT_EMERGENCY_FUND_TARGET,
          emergencyFundBalance: 0,
        })
        .onConflictDoNothing();

      // Buat baris bulan di tabel `months`
      const [newMonth] = await tx
        .insert(months)
        .values({
          userId: resolvedUserId,
          name: monthName,
          year,
          monthIndex,
          startDate,
          isClosed: false,
        })
        .returning();

      // Buat baris gaji pokok di tabel `incomes` jika nominal > 0
      if (resolvedBaseSalary > 0) {
        await tx.insert(incomes).values({
          monthId: newMonth.id,
          userId: resolvedUserId,
          source: "Gaji Pokok",
          amount: resolvedBaseSalary,
          date: startDate,
          isBaseSalary: true,
        });
      }

      // Simpan gaji pokok terbaru sebagai defaultBaseSalary pengguna bila belum terisi
      if (resolvedBaseSalary > 0) {
        await tx
          .update(users)
          .set({
            defaultBaseSalary: resolvedBaseSalary,
          })
          .where(
            and(
              eq(users.id, resolvedUserId),
              sql`${users.defaultBaseSalary} IS NULL`
            )
          );
      }

      // Generate pos anggaran secara dinamis dari database (templates, liabilities & previous month)
      const { categoriesCreated, budgetShortfall } = await generateMonthCategories({
        tx,
        userId: resolvedUserId,
        newMonthId: newMonth.id,
        year,
        monthIndex,
        baseSalary: resolvedBaseSalary,
      });

      return {
        monthId: newMonth.id,
        name: newMonth.name,
        categoriesCreated,
        budgetShortfall,
      };
    });

    revalidateDashboardRoutes();
    return {
      success: true,
      data: result,
    };
  } catch (err: unknown) {
    // Audit No 49: pesan error database memuat teks SQL beserta parameternya (termasuk ID
    // pengguna), jadi rinciannya hanya untuk log server. Klien menerima pesan yang aman.
    console.error("Gagal membuat siklus bulanan baru:", err);
    return {
      success: false,
      // Permintaan bersamaan yang sama-sama lolos cek "bulan sudah ada" di atas ditolak
      // constraint unik `months_user_year_month_unique`; hasilnya sama dengan cek itu.
      error: isUniqueViolation(err)
        ? `Siklus bulan untuk ${monthName} sudah pernah dibuat.`
        : "Terjadi kesalahan sistem saat membuat bulan baru. Silakan coba lagi.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: closeMonth
   ══════════════════════════════════════════════════════════════════════════════ */

export async function closeMonth(
  input: string | CloseMonthInput,
  explicitUserId?: string
): Promise<
  ActionResponse<{ monthId: string; isClosed: boolean; sweptAmount: number }>
> {
  const parsed =
    typeof input === "string"
      ? closeMonthSchema.safeParse({ monthId: input })
      : closeMonthSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ?? "Input penutupan bulan tidak valid",
    };
  }

  const { monthId, surplusAction } = parsed.data;
  const resolvedUserId = await resolveAuthenticatedUserId(explicitUserId);
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Sesi tidak valid. Pengguna wajib login terlebih dahulu.",
    };
  }

  try {
    const sweptAmount = await db.transaction(async (tx) => {
      // `FOR UPDATE` menunggu pencatatan yang sedang berjalan (`lockOpenMonth`) dan membuat
      // permintaan tutup buku kedua melihat `isClosed = true`, sehingga sweep terjadi satu kali.
      const [targetMonth] = await tx
        .select()
        .from(months)
        .where(and(eq(months.id, monthId), eq(months.userId, resolvedUserId)))
        .for("update");

      if (!targetMonth) throw new Error("MONTH_NOT_FOUND");
      if (targetMonth.isClosed) throw new Error("MONTH_CLOSED");

      const [incomeAgg] = await tx
        .select({ total: sql<string>`coalesce(sum(${incomes.amount}), 0)` })
        .from(incomes)
        // Audit No 12: hanya pemasukan milik pemilik bulan yang ikut disapu ke tabungan.
        .where(
          and(eq(incomes.monthId, monthId), eq(incomes.userId, resolvedUserId))
        );
      const [expenseAgg] = await tx
        .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)` })
        .from(transactions)
        .innerJoin(
          budgetCategories,
          eq(transactions.categoryId, budgetCategories.id)
        )
        .where(
          and(
            eq(budgetCategories.monthId, monthId),
            eq(transactions.userId, resolvedUserId),
            eq(transactions.isDeleted, false)
          )
        );

      // Opsi 1 (SC-14): Surplus kas riil disapu dari (Total Pemasukan - Total Pengeluaran Kas).
      // Pos wajib / kebutuhan yang belum dibelanjakan (kas keluar = 0) tidak menguap,
      // melainkan diakui sebagai sisa uang kas fisik yang disapu ke Tabungan Bebas.
      const surplus = calculateMonthSweep(
        Number(incomeAgg.total),
        Number(expenseAgg.total)
      );

      if (surplus > 0 && surplusAction === "sweep_to_savings") {
        const account = await lockSavingsAccount(tx, resolvedUserId);
        const newBalance = account.balance + surplus;

        await tx
          .update(savingsAccount)
          .set({
            balance: newBalance,
            updatedAt: new Date(),
          })
          .where(eq(savingsAccount.userId, resolvedUserId));

        await recordSavingsSnapshot(tx, {
          userId: resolvedUserId,
          freeSavingsBalance: newBalance,
          emergencyFundBalance: account.emergencyFundBalance,
          deltaAmount: surplus,
          sourceEvent: "month_sweep",
        });
      }

      // Pilihan "simpan" tidak menyapu apa pun, jadi angka yang dilaporkan juga 0 (audit No 46).
      const swept = surplusAction === "sweep_to_savings" ? surplus : 0;

      await tx
        .update(months)
        .set({
          isClosed: true,
          sweptAmount: swept,
          updatedAt: new Date(),
        })
        .where(eq(months.id, monthId));

      return swept;
    });

    revalidateDashboardRoutes();
    return {
      success: true,
      data: {
        monthId,
        isClosed: true,
        sweptAmount,
      },
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "MONTH_NOT_FOUND") {
      return {
        success: false,
        error: "Siklus bulan tidak ditemukan atau bukan milik Anda",
      };
    }
    if (err instanceof Error && err.message === "MONTH_CLOSED") {
      return {
        success: false,
        error: "Siklus bulan ini sudah ditutup sebelumnya.",
      };
    }
    console.error("Gagal menutup siklus bulan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat memproses tutup buku bulan.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: reopenMonth (Anti-Double Counting & Reversal Reopen)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function reopenMonth(
  input: string | ReopenMonthInput,
  explicitUserId?: string
): Promise<
  ActionResponse<{
    monthId: string;
    isClosed: boolean;
    reversedSweptAmount: number;
  }>
> {
  const parsed =
    typeof input === "string"
      ? reopenMonthSchema.safeParse({ monthId: input })
      : reopenMonthSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ?? "Input pembukaan bulan tidak valid",
    };
  }

  const { monthId } = parsed.data;
  const resolvedUserId = await resolveAuthenticatedUserId(explicitUserId);
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Sesi tidak valid. Pengguna wajib login terlebih dahulu.",
    };
  }

  try {
    const previousSwept = await db.transaction(async (tx) => {
      const [targetMonth] = await tx
        .select()
        .from(months)
        .where(and(eq(months.id, monthId), eq(months.userId, resolvedUserId)))
        .for("update");

      if (!targetMonth) throw new Error("MONTH_NOT_FOUND");
      if (!targetMonth.isClosed) throw new Error("MONTH_ALREADY_OPEN");

      const sweptToReverse = targetMonth.sweptAmount;

      // 1. Jika ada nominal yang disapu saat tutup buku sebelumnya, lakukan reversal dari Tabungan Bebas
      if (sweptToReverse > 0) {
        const savingsRow = await lockSavingsAccount(tx, resolvedUserId);
        const currentSavings = savingsRow.balance;

        // Anti-Defisit Guard:
        // Cek apakah saldo tabungan bebas mencukupi untuk ditarik kembali
        if (currentSavings < sweptToReverse) {
          throw new Error("INSUFFICIENT_SAVINGS_FOR_REOPEN");
        }

        // Potong kembali saldo tabungan bebas sebesar sweptToReverse
        const [updatedAccount] = await tx
          .update(savingsAccount)
          .set({
            balance: currentSavings - sweptToReverse,
            updatedAt: new Date(),
          })
          .where(eq(savingsAccount.userId, resolvedUserId))
          .returning();

        if (updatedAccount) {
          await recordSavingsSnapshot(tx, {
            userId: resolvedUserId,
            freeSavingsBalance: updatedAccount.balance,
            emergencyFundBalance: updatedAccount.emergencyFundBalance,
            deltaAmount: -sweptToReverse,
            sourceEvent: "month_reopen",
          });
        }
      }

      // 2. Buka kembali siklus bulan dan reset sweptAmount ke 0
      await tx
        .update(months)
        .set({
          isClosed: false,
          sweptAmount: 0,
          updatedAt: new Date(),
        })
        .where(eq(months.id, monthId));

      return sweptToReverse;
    });

    revalidateDashboardRoutes();
    return {
      success: true,
      data: {
        monthId,
        isClosed: false,
        reversedSweptAmount: previousSwept,
      },
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "MONTH_NOT_FOUND") {
      return {
        success: false,
        error: "Siklus bulan tidak ditemukan",
      };
    }
    if (err instanceof Error && err.message === "MONTH_ALREADY_OPEN") {
      return {
        success: false,
        error: "Siklus bulan ini memang sedang aktif/terbuka.",
      };
    }
    if (
      err instanceof Error &&
      err.message === "INSUFFICIENT_SAVINGS_FOR_REOPEN"
    ) {
      return {
        success: false,
        error:
          "Saldo tabungan bebas tidak mencukupi untuk menarik kembali saldo sweep dari tutup buku sebelumnya (kemungkinan sebagian dana sudah dialokasikan ke Wishlist atau Dana Darurat). Silakan tarik kembali dana ke tabungan bebas terlebih dahulu.",
      };
    }
    console.error("Gagal membuka kembali bulan:", err);
    return {
      success: false,
      error: "Terjadi kesalahan sistem saat membuka kembali siklus bulan.",
    };
  }
}
