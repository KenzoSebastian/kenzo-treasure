"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Gamified Wishlists & Sinking Fund (Fase B10)
 * ==============================================================================
 *
 * Mengelola seluruh mutasi barang impian (`wishlists`) dan buku besar alokasi
 * dana (`wishlist_allocations`) dengan prinsip Transfer Antar-Kantong:
 * 1. `createWishlist`: Menambah target barang impian baru.
 * 2. `allocateSavings`: Memindahkan dana secara atomik dari `savings_account.balance`
 *    ke `wishlists.saved_amount` dan mencatat riwayat di `wishlist_allocations`.
 * 3. `withdrawFromWishlist`: Menarik kembali dana dari wishlist ke tabungan bebas.
 * 4. `markWishlistAsPurchased`: Menandai barang impian sebagai terbeli.
 */

import { eq, and, desc } from "drizzle-orm";
import { db } from "@/db";
import { wishlists, wishlistAllocations, savingsAccount } from "@/db/schema";
import {
  createWishlistSchema,
  updateWishlistSchema,
  deleteWishlistSchema,
  allocateWishlistSchema,
  markWishlistPurchasedSchema,
  type CreateWishlistInput,
  type UpdateWishlistInput,
  type DeleteWishlistInput,
  type AllocateWishlistInput,
  type MarkWishlistPurchasedInput,
} from "@/schemas/wishlist.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import { formatRupiah } from "@/lib/financial-calculations";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import { getWishlists, enrichWishlist } from "@/lib/queries/wishlists";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import { lockSavingsAccount } from "@/lib/row-locks";
import { recordSavingsSnapshot } from "@/lib/savings-snapshots";
import type { ActionResponse, WishlistWithProgress } from "@/types";

export { getWishlists };

type WishlistTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type WithdrawWishlistInput = Omit<AllocateWishlistInput, "direction"> & {
  direction?: "withdraw";
};

async function getWishlistAllocationsTx(
  tx: WishlistTx,
  wishlistId: string,
  userId: string
) {
  return tx
    .select()
    .from(wishlistAllocations)
    .where(
      and(
        eq(wishlistAllocations.wishlistId, wishlistId),
        eq(wishlistAllocations.userId, userId)
      )
    )
    .orderBy(desc(wishlistAllocations.createdAt));
}

/**
 * Mengecek apakah `requestId` sudah pernah tersimpan di `wishlist_allocations` (1 lookup PK).
 * - Belum ada → `false` (lanjutkan mutasi baru).
 * - Sudah ada dan cocok (akun, wishlist, arah & nominal bertanda) → `true` (replay).
 * - Sudah ada tapi tidak cocok → lempar `REQUEST_ID_CONFLICT`.
 */
async function checkAllocationReplayTx(
  tx: WishlistTx,
  params: {
    requestId: string;
    userId: string;
    wishlistId: string;
    expectedSignedAmount: number;
  }
): Promise<boolean> {
  const [existing] = await tx
    .select({
      userId: wishlistAllocations.userId,
      wishlistId: wishlistAllocations.wishlistId,
      amount: wishlistAllocations.amount,
    })
    .from(wishlistAllocations)
    .where(eq(wishlistAllocations.id, params.requestId))
    .limit(1);

  if (!existing) return false;

  if (
    existing.userId.toLowerCase() !== params.userId.toLowerCase() ||
    existing.wishlistId.toLowerCase() !== params.wishlistId.toLowerCase() ||
    existing.amount !== params.expectedSignedAmount
  ) {
    throw new Error("REQUEST_ID_CONFLICT");
  }

  return true;
}

/* ══════════════════════════════════════════════════════════════════════════════
   1. SERVER ACTION: createWishlist
   ══════════════════════════════════════════════════════════════════════════════ */

export async function createWishlist(
  input: CreateWishlistInput,
  explicitUserId?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const parsed = createWishlistSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi data barang impian gagal.",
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

    const [created] = await db
      .insert(wishlists)
      .values({
        userId,
        name: parsed.data.name,
        targetAmount: parsed.data.targetAmount,
        savedAmount: 0,
        icon: resolveCategoryIconKey(parsed.data.icon, "kebutuhan"),
        imageUrl: parsed.data.imageUrl || null,
        isPurchased: false,
      })
      .returning();

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichWishlist(created, []),
    };
  } catch (err) {
    console.error("Gagal membuat wishlist baru:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyimpan barang impian baru.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. SERVER ACTION: allocateSavings
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Mengalokasikan dana dari Saldo Tabungan Bebas (`savings_account.balance`) ke Wishlist:
 * - Mendukung `allocateSavings(wishlistId, amount, notes?)` atau `allocateSavings(input)`.
 * - Menolak mutasi jika saldo tabungan bebas tidak mencukupi (Anti-Defisit Invariant 5).
 */
export async function allocateSavings(
  inputOrWishlistId: string | AllocateWishlistInput,
  amountOrUserId?: number | string,
  notesArg?: string | null,
  explicitUserId?: string,
  requestIdArg?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrWishlistId === "string"
        ? {
            wishlistId: inputOrWishlistId,
            amount:
              typeof amountOrUserId === "number" ? amountOrUserId : undefined,
            direction: "deposit" as const,
            notes: notesArg ?? null,
            requestId: requestIdArg,
          }
        : inputOrWishlistId;
    const targetUserId =
      typeof inputOrWishlistId === "string"
        ? explicitUserId
        : typeof amountOrUserId === "string"
          ? amountOrUserId
          : explicitUserId;

    const parsed = allocateWishlistSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Validasi nominal alokasi gagal.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    if (parsed.data.direction === "withdraw") {
      return withdrawFromWishlist(
        {
          wishlistId: parsed.data.wishlistId,
          amount: parsed.data.amount,
          notes: parsed.data.notes ?? null,
          requestId: parsed.data.requestId,
        },
        targetUserId
      );
    }

    const userId = await resolveAuthenticatedUserId(targetUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const { wishlistId, amount, notes, requestId } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [targetWishlist] = await tx
        .select()
        .from(wishlists)
        .where(and(eq(wishlists.id, wishlistId), eq(wishlists.userId, userId)))
        .for("update");

      if (!targetWishlist) {
        throw new Error("WISHLIST_NOT_FOUND");
      }

      // B7 + R4: cek idempotensi setelah baris wishlist terkunci dan SEBELUM validasi
      // status terbeli, batas target, dan kecukupan saldo tabungan bebas.
      if (
        requestId &&
        (await checkAllocationReplayTx(tx, {
          requestId,
          userId,
          wishlistId,
          expectedSignedAmount: amount,
        }))
      ) {
        const allocations = await getWishlistAllocationsTx(
          tx,
          wishlistId,
          userId
        );
        return {
          wishlist: enrichWishlist(targetWishlist, allocations),
          isReplay: true as const,
        };
      }

      // Invarian SC-07: Hard freeze barang impian yang sudah terbeli
      if (targetWishlist.isPurchased) {
        throw new Error("WISHLIST_ALREADY_PURCHASED");
      }

      // Invarian SC-10: Over-allocation guard (tidak boleh melebihi sisa kebutuhan)
      const remainingNeeded = Math.max(
        0,
        targetWishlist.targetAmount - targetWishlist.savedAmount
      );
      if (remainingNeeded <= 0) {
        throw new Error("WISHLIST_ALREADY_FULFILLED");
      }
      if (amount > remainingNeeded) {
        throw new Error(`OVER_ALLOCATION:${remainingNeeded}`);
      }

      const savingsRow = await lockSavingsAccount(tx, userId);
      const availableBalance = savingsRow.balance;
      if (availableBalance < amount) {
        throw new Error("INSUFFICIENT_FUNDS");
      }

      // 1. Kurangi saldo tabungan bebas
      const newBalance = availableBalance - amount;
      const currentEmergency = savingsRow.emergencyFundBalance;

      await tx
        .update(savingsAccount)
        .set({
          balance: newBalance,
          updatedAt: new Date(),
        })
        .where(eq(savingsAccount.userId, userId));

      // 2. Tambah saved_amount di wishlists SEBELUM recordSavingsSnapshot agar
      //    SUM(wishlists.saved_amount) di dalam transaksi mencerminkan state akhir.
      const [updatedWishlist] = await tx
        .update(wishlists)
        .set({
          savedAmount: targetWishlist.savedAmount + amount,
          updatedAt: new Date(),
        })
        .where(eq(wishlists.id, wishlistId))
        .returning();

      // 3. Catat riwayat di wishlist_allocations (+)
      const [insertedAllocation] = await tx
        .insert(wishlistAllocations)
        .values({
          ...(requestId ? { id: requestId } : {}),
          wishlistId,
          userId,
          amount,
          notes: notes || "Setoran alokasi dari tabungan bebas",
        })
        .onConflictDoNothing({ target: wishlistAllocations.id })
        .returning({ id: wishlistAllocations.id });

      if (!insertedAllocation) {
        // Konflik PK lintas-wishlist/lintas-akun serentak → rollback seluruh mutasi saldo.
        throw new Error("REQUEST_ID_CONFLICT");
      }

      // 4. Catat snapshot kekayaan 3-kantong: dana hanya pindah dari Tabungan Bebas ke
      //    Dana Impian sehingga totalBalance tetap konstan (deltaAmount: 0, R1).
      await recordSavingsSnapshot(tx, {
        userId,
        freeSavingsBalance: newBalance,
        emergencyFundBalance: currentEmergency,
        deltaAmount: 0,
        sourceEvent: "wishlist_allocate",
      });

      const allocations = await getWishlistAllocationsTx(
        tx,
        wishlistId,
        userId
      );

      return {
        wishlist: enrichWishlist(updatedWishlist, allocations),
        isReplay: false as const,
      };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result.wishlist,
      ...(result.isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (err instanceof Error && err.message === "REQUEST_ID_CONFLICT") {
      return {
        success: false,
        error: "ID pengiriman alokasi tidak valid atau sudah digunakan.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_NOT_FOUND") {
      return {
        success: false,
        error: "Barang impian tidak ditemukan.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_ALREADY_PURCHASED") {
      return {
        success: false,
        error:
          "Barang impian ini sudah berstatus terbeli. Dana tidak dapat dialokasikan kembali.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_ALREADY_FULFILLED") {
      return {
        success: false,
        error: "Target tabungan barang impian ini sudah terpenuhi 100%.",
      };
    }
    if (err instanceof Error && err.message.startsWith("OVER_ALLOCATION:")) {
      const remaining = Number(err.message.split(":")[1]) || 0;
      return {
        success: false,
        error: `Nominal alokasi melebihi sisa kebutuhan barang impian ini (Sisa kebutuhan: ${formatRupiah(remaining)}).`,
      };
    }
    if (err instanceof Error && err.message === "INSUFFICIENT_FUNDS") {
      return {
        success: false,
        error:
          "Saldo tabungan bebas tidak mencukupi untuk alokasi nominal tersebut.",
      };
    }
    console.error("Gagal mengalokasikan tabungan ke wishlist:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat mengalokasikan dana ke wishlist.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. SERVER ACTION: withdrawFromWishlist
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Menarik kembali dana dari Wishlist ke Saldo Tabungan Bebas (`savings_account.balance`).
 */
export async function withdrawFromWishlist(
  inputOrWishlistId: string | WithdrawWishlistInput,
  amountOrUserId?: number | string,
  notesArg?: string | null,
  explicitUserId?: string,
  requestIdArg?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrWishlistId === "string"
        ? {
            wishlistId: inputOrWishlistId,
            amount:
              typeof amountOrUserId === "number" ? amountOrUserId : undefined,
            direction: "withdraw" as const,
            notes: notesArg ?? null,
            requestId: requestIdArg,
          }
        : {
            ...inputOrWishlistId,
            direction: "withdraw" as const,
          };
    const targetUserId =
      typeof inputOrWishlistId === "string"
        ? explicitUserId
        : typeof amountOrUserId === "string"
          ? amountOrUserId
          : explicitUserId;

    const parsed = allocateWishlistSchema.safeParse(rawPayload);

    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi nominal penarikan gagal.",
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

    const { wishlistId, amount, notes, requestId } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [targetWishlist] = await tx
        .select()
        .from(wishlists)
        .where(and(eq(wishlists.id, wishlistId), eq(wishlists.userId, userId)))
        .for("update");

      if (!targetWishlist) {
        throw new Error("WISHLIST_NOT_FOUND");
      }

      // B7 + R4: cek idempotensi setelah baris wishlist terkunci dan SEBELUM validasi
      // status terbeli dan kecukupan `savedAmount` (termasuk saat saldo wishlist sudah 0).
      if (
        requestId &&
        (await checkAllocationReplayTx(tx, {
          requestId,
          userId,
          wishlistId,
          expectedSignedAmount: -amount,
        }))
      ) {
        const allocations = await getWishlistAllocationsTx(
          tx,
          wishlistId,
          userId
        );
        return {
          wishlist: enrichWishlist(targetWishlist, allocations),
          isReplay: true as const,
        };
      }

      // Invarian SC-07: Hard freeze barang impian yang sudah terbeli (anti-penciptaan uang fiktif)
      if (targetWishlist.isPurchased) {
        throw new Error("WISHLIST_ALREADY_PURCHASED");
      }

      if (targetWishlist.savedAmount < amount) {
        throw new Error("INSUFFICIENT_WISHLIST_BALANCE");
      }

      const savingsRow = await lockSavingsAccount(tx, userId);

      // 1. Kurangi saved_amount di wishlists
      const [updatedWishlist] = await tx
        .update(wishlists)
        .set({
          savedAmount: targetWishlist.savedAmount - amount,
          updatedAt: new Date(),
        })
        .where(eq(wishlists.id, wishlistId))
        .returning();

      // 2. Kembalikan ke saldo tabungan bebas
      const newFreeBalance = savingsRow.balance + amount;
      const currentEmergency = savingsRow.emergencyFundBalance;

      await tx
        .update(savingsAccount)
        .set({
          balance: newFreeBalance,
          updatedAt: new Date(),
        })
        .where(eq(savingsAccount.userId, userId));

      // 3. Catat entri negatif (-) di wishlist_allocations
      const [insertedAllocation] = await tx
        .insert(wishlistAllocations)
        .values({
          ...(requestId ? { id: requestId } : {}),
          wishlistId,
          userId,
          amount: -amount,
          notes: notes || "Penarikan kembali ke tabungan bebas",
        })
        .onConflictDoNothing({ target: wishlistAllocations.id })
        .returning({ id: wishlistAllocations.id });

      if (!insertedAllocation) {
        // Konflik PK lintas-wishlist/lintas-akun serentak → rollback seluruh mutasi saldo.
        throw new Error("REQUEST_ID_CONFLICT");
      }

      // 4. Catat snapshot kekayaan 3-kantong: dana hanya pindah dari Dana Impian ke
      //    Tabungan Bebas sehingga totalBalance tetap konstan (deltaAmount: 0, R1).
      await recordSavingsSnapshot(tx, {
        userId,
        freeSavingsBalance: newFreeBalance,
        emergencyFundBalance: currentEmergency,
        deltaAmount: 0,
        sourceEvent: "wishlist_withdraw",
      });

      const allocations = await getWishlistAllocationsTx(
        tx,
        wishlistId,
        userId
      );

      return {
        wishlist: enrichWishlist(updatedWishlist, allocations),
        isReplay: false as const,
      };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result.wishlist,
      ...(result.isReplay ? { isReplay: true } : {}),
    };
  } catch (err) {
    if (err instanceof Error && err.message === "REQUEST_ID_CONFLICT") {
      return {
        success: false,
        error: "ID pengiriman penarikan tidak valid atau sudah digunakan.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_NOT_FOUND") {
      return {
        success: false,
        error: "Barang impian tidak ditemukan.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_ALREADY_PURCHASED") {
      return {
        success: false,
        error:
          "Barang impian ini sudah berstatus terbeli. Dana yang sudah dibelanjakan di dunia nyata tidak dapat ditarik kembali ke tabungan bebas.",
      };
    }
    if (
      err instanceof Error &&
      err.message === "INSUFFICIENT_WISHLIST_BALANCE"
    ) {
      return {
        success: false,
        error:
          "Nominal penarikan melebihi dana yang terkumpul pada barang impian ini.",
      };
    }
    console.error("Gagal menarik dana dari wishlist:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menarik dana dari wishlist.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: markWishlistAsPurchased
   ══════════════════════════════════════════════════════════════════════════════ */

export async function markWishlistAsPurchased(
  inputOrId: string | MarkWishlistPurchasedInput,
  explicitUserId?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrId === "string"
        ? { wishlistId: inputOrId }
        : inputOrId;

    const parsed = markWishlistPurchasedSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ID wishlist tidak valid.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    // Dikunci agar penarikan dana bersamaan tidak mengosongkan barang yang sedang ditandai terbeli.
    // B8: riwayat alokasi dibaca di dalam transaksi agar tidak ada query baca ulang sesudah commit.
    // R2 & R4: idempoten jika sudah terbeli; saat transisi false → true, kunci `savings_account`
    // (urutan kanonik `wishlists` → `savings_account`) lalu catat snapshot `wishlist_purchased`.
    const result = await db.transaction(async (tx) => {
      const [targetWishlist] = await tx
        .select()
        .from(wishlists)
        .where(
          and(
            eq(wishlists.id, parsed.data.wishlistId),
            eq(wishlists.userId, userId)
          )
        )
        .for("update");

      if (!targetWishlist) {
        throw new Error("WISHLIST_NOT_FOUND");
      }

      // R2: Idempoten — bila sudah terbeli, langsung kembalikan data beserta riwayat alokasi
      // tanpa mengunci `savings_account` dan tanpa menulis snapshot kedua.
      if (targetWishlist.isPurchased) {
        const allocations = await getWishlistAllocationsTx(
          tx,
          parsed.data.wishlistId,
          userId
        );
        return enrichWishlist(targetWishlist, allocations);
      }

      if (targetWishlist.savedAmount < targetWishlist.targetAmount) {
        throw new Error("WISHLIST_NOT_FULFILLED");
      }

      // Urutan kunci kanonik: `wishlists` (sudah terkunci) → `savings_account` (R4).
      const savingsRow = await lockSavingsAccount(tx, userId);

      // Update `isPurchased = true` SEBELUM `recordSavingsSnapshot` agar
      // `getActiveWishlistSavingsSum` mengecualikan dana barang yang baru dibeli ini.
      const [row] = await tx
        .update(wishlists)
        .set({
          isPurchased: true,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(wishlists.id, parsed.data.wishlistId),
            eq(wishlists.userId, userId)
          )
        )
        .returning();

      await recordSavingsSnapshot(tx, {
        userId,
        freeSavingsBalance: savingsRow.balance,
        emergencyFundBalance: savingsRow.emergencyFundBalance,
        deltaAmount:
          targetWishlist.savedAmount > 0 ? -targetWishlist.savedAmount : 0,
        sourceEvent: "wishlist_purchased",
      });

      const allocations = await getWishlistAllocationsTx(
        tx,
        parsed.data.wishlistId,
        userId
      );

      return enrichWishlist(row, allocations);
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "WISHLIST_NOT_FOUND") {
      return {
        success: false,
        error: "Barang impian tidak ditemukan.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_NOT_FULFILLED") {
      return {
        success: false,
        error:
          "Dana tabungan barang impian belum mencapai 100% dari target harga.",
      };
    }
    console.error("Gagal menandai wishlist sebagai dibeli:", err);
    return {
      success: false,
      error: "Gagal memperbarui status pembelian barang impian.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   5. SERVER ACTION: updateWishlist (Fase R1 & SC-11)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function updateWishlist(
  input: UpdateWishlistInput,
  explicitUserId?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const parsed = updateWishlistSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi data pembaruan barang impian gagal.",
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

    const { wishlistId, name, targetAmount, icon, imageUrl } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(wishlists)
        .where(and(eq(wishlists.id, wishlistId), eq(wishlists.userId, userId)))
        .for("update");

      if (!existing) {
        throw new Error("WISHLIST_NOT_FOUND");
      }

      if (existing.isPurchased) {
        throw new Error("WISHLIST_ALREADY_PURCHASED");
      }

      // Validasi SC-11: Target baru tidak boleh lebih kecil dari dana yang sudah terkumpul
      if (targetAmount !== undefined && targetAmount < existing.savedAmount) {
        throw new Error(`TARGET_LESS_THAN_SAVED:${existing.savedAmount}`);
      }

      const updatePayload: Record<string, unknown> = {
        updatedAt: new Date(),
      };
      if (name !== undefined) updatePayload.name = name;
      if (targetAmount !== undefined) updatePayload.targetAmount = targetAmount;
      if (icon !== undefined)
        updatePayload.icon = resolveCategoryIconKey(icon, "kebutuhan");
      if (imageUrl !== undefined) updatePayload.imageUrl = imageUrl || null;

      const [updated] = await tx
        .update(wishlists)
        .set(updatePayload)
        .where(eq(wishlists.id, wishlistId))
        .returning();

      const allocations = await tx
        .select()
        .from(wishlistAllocations)
        .where(
          and(
            eq(wishlistAllocations.wishlistId, wishlistId),
            eq(wishlistAllocations.userId, userId)
          )
        )
        .orderBy(desc(wishlistAllocations.createdAt));

      return enrichWishlist(updated, allocations);
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "WISHLIST_NOT_FOUND") {
      return {
        success: false,
        error: "Barang impian tidak ditemukan.",
      };
    }
    if (err instanceof Error && err.message === "WISHLIST_ALREADY_PURCHASED") {
      return {
        success: false,
        error: "Barang impian yang sudah terbeli tidak dapat diubah.",
      };
    }
    if (
      err instanceof Error &&
      err.message.startsWith("TARGET_LESS_THAN_SAVED:")
    ) {
      const saved = Number(err.message.split(":")[1]) || 0;
      return {
        success: false,
        error: `Target harga baru tidak boleh lebih kecil dari dana yang sudah terkumpul (${formatRupiah(
          saved
        )}).`,
      };
    }
    console.error("Gagal memperbarui wishlist:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat memperbarui barang impian.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   6. SERVER ACTION: deleteWishlist (SC-11 Auto-Refund)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function deleteWishlist(
  inputOrId: string | DeleteWishlistInput,
  explicitUserId?: string
): Promise<ActionResponse<{ id: string; refundedAmount: number }>> {
  try {
    const rawPayload =
      typeof inputOrId === "string" ? { wishlistId: inputOrId } : inputOrId;

    const parsed = deleteWishlistSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ID wishlist tidak valid.",
      };
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const { wishlistId } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [targetWishlist] = await tx
        .select()
        .from(wishlists)
        .where(and(eq(wishlists.id, wishlistId), eq(wishlists.userId, userId)))
        .for("update");

      if (!targetWishlist) {
        throw new Error("WISHLIST_NOT_FOUND");
      }

      let refundedAmount = 0;
      let snapshotContext: {
        freeSavingsBalance: number;
        emergencyFundBalance: number;
      } | null = null;

      // Invarian SC-11: Auto-refund dana tersimpan kembali ke savings_account.balance jika belum dibeli
      if (!targetWishlist.isPurchased && targetWishlist.savedAmount > 0) {
        refundedAmount = targetWishlist.savedAmount;

        const savingsRow = await lockSavingsAccount(tx, userId);
        const newFreeBalance = savingsRow.balance + refundedAmount;
        await tx
          .update(savingsAccount)
          .set({
            balance: newFreeBalance,
            updatedAt: new Date(),
          })
          .where(eq(savingsAccount.userId, userId));

        snapshotContext = {
          freeSavingsBalance: newFreeBalance,
          emergencyFundBalance: savingsRow.emergencyFundBalance,
        };
      }

      // Hapus riwayat mutasi alokasi & baris wishlist SEBELUM `recordSavingsSnapshot` agar
      // `getActiveWishlistSavingsSum` tidak menghitung ganda dana yang baru di-refund.
      await tx
        .delete(wishlistAllocations)
        .where(eq(wishlistAllocations.wishlistId, wishlistId));

      await tx.delete(wishlists).where(eq(wishlists.id, wishlistId));

      if (snapshotContext) {
        // Dana hanya pindah dari Dana Impian kembali ke Tabungan Bebas:
        // totalBalance tetap konstan (deltaAmount: 0, audit No 44 & R1).
        await recordSavingsSnapshot(tx, {
          userId,
          freeSavingsBalance: snapshotContext.freeSavingsBalance,
          emergencyFundBalance: snapshotContext.emergencyFundBalance,
          deltaAmount: 0,
          sourceEvent: "wishlist_withdraw",
        });
      }

      return {
        id: wishlistId,
        refundedAmount,
      };
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "WISHLIST_NOT_FOUND") {
      return {
        success: false,
        error: "Barang impian tidak ditemukan.",
      };
    }
    console.error("Gagal menghapus wishlist:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menghapus barang impian.",
    };
  }
}
