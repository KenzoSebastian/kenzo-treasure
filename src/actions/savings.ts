"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Brankas Dana Darurat (Emergency Fund Vault) (Fase B11)
 * ==============================================================================
 *
 * Mengelola seluruh mutasi akun tabungan & dana darurat (`savings_account`):
 * 1. `transferToEmergencyFund`: Memindahkan dana dari saldo tabungan bebas ke
 *    brankas dana darurat (atau menyetor ke dana darurat).
 * 2. `withdrawFromEmergencyFund`: Menarik dana dari brankas dana darurat kembali
 *    ke saldo tabungan bebas.
 * 3. `topUpFreeSavings`: Menambah saldo tabungan bebas (opsional untuk penyesuaian saldo awal).
 */

import { desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  budgetCategories,
  months,
  savingsAccount,
  savingsSnapshots,
  type SavingsAccount,
} from "@/db/schema";
import {
  transferEmergencyFundSchema,
} from "@/schemas/savings.schema";
import { isUniqueViolation } from "@/lib/connection-error";
import { calculateSafetyMonths } from "@/lib/financial-calculations";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import {
  DEFAULT_MONTHLY_FIXED_EXPENSE,
  getSavingsAccount,
} from "@/lib/queries/savings";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import { lockSavingsAccount } from "@/lib/row-locks";
import {
  getActiveWishlistSavingsSum,
  recordSavingsSnapshot,
} from "@/lib/savings-snapshots";
import type { ActionResponse, SavingsVaultSummary } from "@/types";

export { getSavingsAccount };

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type EmergencyTransferArgs = {
  amount: number;
  allowOverTarget?: boolean;
  requestId?: string;
};

type EmergencyWithdrawArgs = {
  amount: number;
  requestId?: string;
};

/**
 * Helper internal: resolves `(userId, amount, ...)`, `(amount)`, atau `({ amount, requestId? }, explicitUserId?)`
 */
function parseAmountAndUserArgs(
  arg1: string | number | EmergencyTransferArgs,
  arg2?: number | string,
  arg3?: boolean | string,
  arg4?: string
): {
  rawAmount: unknown;
  allowOverTarget?: boolean;
  requestId?: unknown;
  explicitUserId?: string;
} {
  if (typeof arg1 === "string" && arg2 !== undefined) {
    return {
      rawAmount: arg2,
      allowOverTarget: typeof arg3 === "boolean" ? arg3 : undefined,
      requestId: typeof arg3 === "string" ? arg3 : arg4,
      explicitUserId: arg1,
    };
  }
  if (typeof arg1 === "object" && arg1 !== null && "amount" in arg1) {
    return {
      rawAmount: arg1.amount,
      allowOverTarget: arg1.allowOverTarget,
      requestId: arg1.requestId,
      explicitUserId: typeof arg2 === "string" ? arg2 : undefined,
    };
  }
  return {
    rawAmount: arg1,
    allowOverTarget: typeof arg3 === "boolean" ? arg3 : undefined,
    requestId: typeof arg3 === "string" ? arg3 : arg4,
    explicitUserId: typeof arg2 === "string" ? arg2 : undefined,
  };
}

/**
 * Memeriksa apakah `requestId` sudah tercatat pada `savings_snapshots` (1 lookup PK).
 * Wajib dipanggil SETELAH `lockSavingsAccount(tx, userId)` dan SEBELUM validasi saldo/target,
 * sehingga kiriman ulang yang saldo atau targetnya berubah setelah eksekusi pertama tetap
 * dikenali sebagai replay yang aman.
 *
 * Catatan `deltaAmount`: pada `savings_snapshots`, kolom ini merepresentasikan perubahan
 * total simpanan (`free + emergency`) yang ditampilkan `WealthTrajectoryChart`. Karena transfer
 * dan tarik Dana Darurat hanya memindahkan dana antar-kantong (perubahan total = 0), keduanya
 * menyimpan & memverifikasi `deltaAmount === 0`, sementara `top_up` memverifikasi `deltaAmount === amount`.
 */
async function findReplayedSavingsSnapshot(
  tx: DatabaseTransaction,
  requestId: string | undefined,
  expected: {
    userId: string;
    sourceEvent: "emergency_transfer" | "emergency_withdraw" | "top_up";
    deltaAmount: number;
  }
): Promise<boolean> {
  if (!requestId) return false;

  const [alreadySaved] = await tx
    .select({
      userId: savingsSnapshots.userId,
      sourceEvent: savingsSnapshots.sourceEvent,
      deltaAmount: savingsSnapshots.deltaAmount,
    })
    .from(savingsSnapshots)
    .where(eq(savingsSnapshots.id, requestId))
    .limit(1);

  if (!alreadySaved) return false;

  if (
    alreadySaved.userId !== expected.userId ||
    alreadySaved.sourceEvent !== expected.sourceEvent ||
    alreadySaved.deltaAmount !== expected.deltaAmount
  ) {
    throw new Error("REQUEST_ID_CONFLICT");
  }

  return true;
}

/**
 * Menyusun `SavingsVaultSummary` identik dengan `getSavingsAccount` dari dalam transaksi
 * yang sudah mengunci/memperbarui `savings_account`, sehingga tidak ada baca ulang setelah
 * commit yang bisa membuat aksi melapor gagal padahal uang sudah berpindah (B4).
 */
async function buildVaultSummaryInTx(
  tx: DatabaseTransaction,
  account: SavingsAccount,
  precomputedWishlistSavings?: number
): Promise<SavingsVaultSummary> {
  const latestMonthSq = tx
    .select({ id: months.id })
    .from(months)
    .where(eq(months.userId, account.userId))
    .orderBy(desc(months.year), desc(months.monthIndex))
    .limit(1)
    .as("latest_month");

  const [[fixedRow], wishlistSavingsBalance] = await Promise.all([
    tx
      .select({
        total: sql<string>`coalesce(sum(${budgetCategories.targetBudget}), 0)`,
      })
      .from(budgetCategories)
      .innerJoin(latestMonthSq, eq(budgetCategories.monthId, latestMonthSq.id))
      .where(inArray(budgetCategories.group, ["pos_wajib", "kebutuhan"])),
    precomputedWishlistSavings !== undefined
      ? Promise.resolve(precomputedWishlistSavings)
      : getActiveWishlistSavingsSum(tx, account.userId),
  ]);

  const fixedSum = Number(fixedRow?.total ?? 0);
  const monthlyFixedExpense =
    fixedSum > 0 ? fixedSum : DEFAULT_MONTHLY_FIXED_EXPENSE;

  const safetyResult = calculateSafetyMonths(
    account.emergencyFundBalance,
    monthlyFixedExpense,
    account.emergencyFundTarget
  );

  return {
    id: account.id,
    userId: account.userId,
    freeSavingsBalance: account.balance,
    emergencyFundBalance: account.emergencyFundBalance,
    wishlistSavingsBalance,
    emergencyFundTarget: account.emergencyFundTarget,
    totalVaultBalance:
      account.balance + account.emergencyFundBalance + wishlistSavingsBalance,
    monthlyFixedExpense,
    safetyMonths: safetyResult.safetyMonths,
    percentageOfTarget: safetyResult.percentageOfTarget,
    isTargetReached: safetyResult.isTargetReached,
    updatedAt: account.updatedAt,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: transferToEmergencyFund
   ══════════════════════════════════════════════════════════════════════════════ */

export async function transferToEmergencyFund(
  userIdOrAmount: string | number | EmergencyTransferArgs,
  amountOrUserId?: number | string,
  allowOverTargetArg?: boolean,
  requestIdArg?: string
): Promise<ActionResponse<SavingsVaultSummary>> {
  let validatedRequestId: string | undefined;

  try {
    const { rawAmount, allowOverTarget, requestId, explicitUserId } =
      parseAmountAndUserArgs(
        userIdOrAmount,
        amountOrUserId,
        allowOverTargetArg,
        requestIdArg
      );

    const parsed = transferEmergencyFundSchema.safeParse({
      amount: rawAmount,
      allowOverTarget,
      requestId,
    });
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Nominal setoran dana darurat tidak valid.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi. Silakan login terlebih dahulu.",
      };
    }

    const { amount, requestId: parsedRequestId } = parsed.data;
    validatedRequestId = parsedRequestId;

    const result = await db.transaction(async (tx) => {
      const account = await lockSavingsAccount(tx, userId);

      const isReplay = await findReplayedSavingsSnapshot(tx, parsedRequestId, {
        userId,
        sourceEvent: "emergency_transfer",
        deltaAmount: 0,
      });
      if (isReplay) {
        const summary = await buildVaultSummaryInTx(tx, account);
        return { summary, isReplay: true };
      }

      // Invarian SC-15: Guard saat target Rp 0 atau sudah 100% tercapai
      if (account.emergencyFundTarget <= 0) {
        throw new Error("TARGET_ZERO");
      }

      if (
        account.emergencyFundBalance >= account.emergencyFundTarget &&
        !parsed.data.allowOverTarget
      ) {
        throw new Error("TARGET_ALREADY_REACHED");
      }

      if (account.balance < amount) {
        throw new Error("INSUFFICIENT_FREE_SAVINGS");
      }

      const nextFreeBalance = account.balance - amount;
      const nextEmergencyBalance = account.emergencyFundBalance + amount;
      const now = new Date();

      const [updatedAccount] = await tx
        .update(savingsAccount)
        .set({
          balance: nextFreeBalance,
          emergencyFundBalance: nextEmergencyBalance,
          updatedAt: now,
        })
        .where(eq(savingsAccount.userId, userId))
        .returning();

      const wishlistSavingsBalance = await getActiveWishlistSavingsSum(tx, userId);

      await recordSavingsSnapshot(tx, {
        id: parsedRequestId,
        userId,
        freeSavingsBalance: nextFreeBalance,
        emergencyFundBalance: nextEmergencyBalance,
        wishlistSavingsBalance,
        deltaAmount: 0,
        sourceEvent: "emergency_transfer",
      });

      const summary = await buildVaultSummaryInTx(
        tx,
        updatedAccount ?? {
          ...account,
          balance: nextFreeBalance,
          emergencyFundBalance: nextEmergencyBalance,
          updatedAt: now,
        },
        wishlistSavingsBalance
      );

      return { summary, isReplay: false };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result.summary,
      ...(result.isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (
      (err instanceof Error && err.message === "REQUEST_ID_CONFLICT") ||
      (validatedRequestId && isUniqueViolation(err))
    ) {
      return { success: false, error: "ID pengiriman tidak valid." };
    }
    if (err instanceof Error && err.message === "TARGET_ZERO") {
      return {
        success: false,
        error:
          "Target Dana Darurat belum ditentukan (Rp 0). Tentukan target nominal dana darurat Anda terlebih dahulu.",
      };
    }
    if (err instanceof Error && err.message === "TARGET_ALREADY_REACHED") {
      return {
        success: false,
        error:
          "Target Dana Darurat sudah tercapai 100%. Naikkan target dana darurat atau konfirmasi untuk tetap menambahkan cadangan ekstra.",
      };
    }
    if (err instanceof Error && err.message === "INSUFFICIENT_FREE_SAVINGS") {
      return {
        success: false,
        error:
          "Saldo tabungan bebas tidak mencukupi untuk dipindahkan ke Brankas Dana Darurat.",
      };
    }
    console.error("Gagal menyetor ke dana darurat:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyetor ke Brankas Dana Darurat.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: withdrawFromEmergencyFund
   ══════════════════════════════════════════════════════════════════════════════ */

export async function withdrawFromEmergencyFund(
  userIdOrAmount: string | number | EmergencyWithdrawArgs,
  amountOrUserId?: number | string,
  requestIdArg?: string
): Promise<ActionResponse<SavingsVaultSummary>> {
  let validatedRequestId: string | undefined;

  try {
    const { rawAmount, requestId, explicitUserId } = parseAmountAndUserArgs(
      userIdOrAmount,
      amountOrUserId,
      requestIdArg
    );

    const parsed = transferEmergencyFundSchema.safeParse({
      amount: rawAmount,
      requestId,
    });
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Nominal penarikan dana darurat tidak valid.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const { amount, requestId: parsedRequestId } = parsed.data;
    validatedRequestId = parsedRequestId;

    const result = await db.transaction(async (tx) => {
      const account = await lockSavingsAccount(tx, userId);

      const isReplay = await findReplayedSavingsSnapshot(tx, parsedRequestId, {
        userId,
        sourceEvent: "emergency_withdraw",
        deltaAmount: 0,
      });
      if (isReplay) {
        const summary = await buildVaultSummaryInTx(tx, account);
        return { summary, isReplay: true };
      }

      if (account.emergencyFundBalance < amount) {
        throw new Error("INSUFFICIENT_EMERGENCY_BALANCE");
      }

      const nextFreeBalance = account.balance + amount;
      const nextEmergencyBalance = account.emergencyFundBalance - amount;
      const now = new Date();

      const [updatedAccount] = await tx
        .update(savingsAccount)
        .set({
          emergencyFundBalance: nextEmergencyBalance,
          balance: nextFreeBalance,
          updatedAt: now,
        })
        .where(eq(savingsAccount.userId, userId))
        .returning();

      const wishlistSavingsBalance = await getActiveWishlistSavingsSum(tx, userId);

      await recordSavingsSnapshot(tx, {
        id: parsedRequestId,
        userId,
        freeSavingsBalance: nextFreeBalance,
        emergencyFundBalance: nextEmergencyBalance,
        wishlistSavingsBalance,
        deltaAmount: 0,
        sourceEvent: "emergency_withdraw",
      });

      const summary = await buildVaultSummaryInTx(
        tx,
        updatedAccount ?? {
          ...account,
          balance: nextFreeBalance,
          emergencyFundBalance: nextEmergencyBalance,
          updatedAt: now,
        },
        wishlistSavingsBalance
      );

      return { summary, isReplay: false };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result.summary,
      ...(result.isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (
      (err instanceof Error && err.message === "REQUEST_ID_CONFLICT") ||
      (validatedRequestId && isUniqueViolation(err))
    ) {
      return { success: false, error: "ID pengiriman tidak valid." };
    }
    if (
      err instanceof Error &&
      err.message === "INSUFFICIENT_EMERGENCY_BALANCE"
    ) {
      return {
        success: false,
        error:
          "Nominal penarikan melebihi saldo yang tersedia di Brankas Dana Darurat.",
      };
    }
    console.error("Gagal menarik dana darurat:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menarik dana darurat.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: topUpFreeSavings (Setor Saldo Tabungan Bebas)
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * `requestId` adalah UUID per pengiriman form (audit No 27). Bila koneksi putus setelah setoran
 * tersimpan, form menampilkan error dan pengguna mengirim ulang dengan ID yang sama. ID ini
 * disimpan sebagai `id` snapshot `top_up`, sehingga kiriman ulang tidak menambah saldo lagi.
 * Tidak butuh kolom baru: snapshot tidak pernah dihapus selain ikut terhapus bersama pengguna.
 */
export async function topUpFreeSavings(
  amount: number,
  explicitUserId?: string,
  requestId?: string
): Promise<ActionResponse<SavingsVaultSummary>> {
  try {
    const parsed = transferEmergencyFundSchema.safeParse({ amount });
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Nominal setoran tidak valid.",
      };
    }

    if (requestId !== undefined && !z.string().uuid().safeParse(requestId).success) {
      return { success: false, error: "ID pengiriman setoran tidak valid." };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const result = await db.transaction(async (tx) => {
      // Kunci rekening dulu agar kiriman ganda dengan ID sama berjalan bergantian.
      const account = await lockSavingsAccount(tx, userId);

      const isReplay = await findReplayedSavingsSnapshot(tx, requestId, {
        userId,
        sourceEvent: "top_up",
        deltaAmount: parsed.data.amount,
      });
      if (isReplay) {
        const summary = await buildVaultSummaryInTx(tx, account);
        return { summary, isReplay: true };
      }

      const newFree = account.balance + parsed.data.amount;
      const now = new Date();

      const [updatedAccount] = await tx
        .update(savingsAccount)
        .set({
          balance: newFree,
          updatedAt: now,
        })
        .where(eq(savingsAccount.userId, userId))
        .returning();

      const wishlistSavingsBalance = await getActiveWishlistSavingsSum(tx, userId);

      await recordSavingsSnapshot(tx, {
        userId,
        freeSavingsBalance: newFree,
        emergencyFundBalance: account.emergencyFundBalance,
        wishlistSavingsBalance,
        deltaAmount: parsed.data.amount,
        sourceEvent: "top_up",
        id: requestId,
      });

      const summary = await buildVaultSummaryInTx(
        tx,
        updatedAccount ?? {
          ...account,
          balance: newFree,
          updatedAt: now,
        },
        wishlistSavingsBalance
      );

      return { summary, isReplay: false };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result.summary,
      ...(result.isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (
      (err instanceof Error && err.message === "REQUEST_ID_CONFLICT") ||
      (requestId && isUniqueViolation(err))
    ) {
      return { success: false, error: "ID pengiriman setoran tidak valid." };
    }
    console.error("Gagal menambah saldo tabungan bebas:", err);
    return {
      success: false,
      error: "Gagal menambah saldo tabungan bebas.",
    };
  }
}
