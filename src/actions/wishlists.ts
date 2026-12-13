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
  amountArg?: number,
  notesArg?: string | null,
  explicitUserId?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const rawPayload =
      typeof inputOrWishlistId === "string"
        ? {
            wishlistId: inputOrWishlistId,
            amount: amountArg,
            direction: "deposit" as const,
            notes: notesArg ?? null,
          }
        : inputOrWishlistId;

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
        parsed.data.wishlistId,
        parsed.data.amount,
        parsed.data.notes ?? undefined,
        explicitUserId
      );
    }

    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const { wishlistId, amount, notes } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [targetWishlist] = await tx
        .select()
        .from(wishlists)
        .where(and(eq(wishlists.id, wishlistId), eq(wishlists.userId, userId)))
        .for("update");

      if (!targetWishlist) {
        throw new Error("WISHLIST_NOT_FOUND");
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

      await recordSavingsSnapshot(tx, {
        userId,
        freeSavingsBalance: newBalance,
        emergencyFundBalance: currentEmergency,
        deltaAmount: -amount,
        sourceEvent: "wishlist_allocate",
      });

      // 2. Tambah saved_amount di wishlists
      const [updatedWishlist] = await tx
        .update(wishlists)
        .set({
          savedAmount: targetWishlist.savedAmount + amount,
          updatedAt: new Date(),
        })
        .where(eq(wishlists.id, wishlistId))
        .returning();

      // 3. Catat riwayat di wishlist_allocations (+)
      await tx.insert(wishlistAllocations).values({
        wishlistId,
        userId,
        amount,
        notes: notes || "Setoran alokasi dari tabungan bebas",
      });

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

      return enrichWishlist(updatedWishlist, allocations);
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
  wishlistId: string,
  amount: number,
  notes?: string,
  explicitUserId?: string
): Promise<ActionResponse<WishlistWithProgress>> {
  try {
    const parsed = allocateWishlistSchema.safeParse({
      wishlistId,
      amount,
      direction: "withdraw",
      notes: notes ?? null,
    });

    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Validasi nominal penarikan gagal.",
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

      // Invarian SC-07: Hard freeze barang impian yang sudah terbeli (anti-penciptaan uang fiktif)
      if (targetWishlist.isPurchased) {
        throw new Error("WISHLIST_ALREADY_PURCHASED");
      }

      if (targetWishlist.savedAmount < parsed.data.amount) {
        throw new Error("INSUFFICIENT_WISHLIST_BALANCE");
      }

      const savingsRow = await lockSavingsAccount(tx, userId);

      // 1. Kurangi saved_amount di wishlists
      const [updatedWishlist] = await tx
        .update(wishlists)
        .set({
          savedAmount: targetWishlist.savedAmount - parsed.data.amount,
          updatedAt: new Date(),
        })
        .where(eq(wishlists.id, parsed.data.wishlistId))
        .returning();

      // 2. Kembalikan ke saldo tabungan bebas
      const newFreeBalance = savingsRow.balance + parsed.data.amount;
      const currentEmergency = savingsRow.emergencyFundBalance;

      await tx
        .update(savingsAccount)
        .set({
          balance: newFreeBalance,
          updatedAt: new Date(),
        })
        .where(eq(savingsAccount.userId, userId));

      await recordSavingsSnapshot(tx, {
        userId,
        freeSavingsBalance: newFreeBalance,
        emergencyFundBalance: currentEmergency,
        deltaAmount: parsed.data.amount,
        sourceEvent: "wishlist_withdraw",
      });

      // 3. Catat entri negatif (-) di wishlist_allocations
      await tx.insert(wishlistAllocations).values({
        wishlistId: parsed.data.wishlistId,
        userId,
        amount: -parsed.data.amount,
        notes: parsed.data.notes || "Penarikan kembali ke tabungan bebas",
      });

      const allocations = await tx
        .select()
        .from(wishlistAllocations)
        .where(
          and(
            eq(wishlistAllocations.wishlistId, parsed.data.wishlistId),
            eq(wishlistAllocations.userId, userId)
          )
        )
        .orderBy(desc(wishlistAllocations.createdAt));

      return enrichWishlist(updatedWishlist, allocations);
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
    const updated = await db.transaction(async (tx) => {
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

      if (targetWishlist.savedAmount < targetWishlist.targetAmount) {
        throw new Error("WISHLIST_NOT_FULFILLED");
      }

      const [row] = await tx
        .update(wishlists)
        .set({
          isPurchased: true,
          updatedAt: new Date(),
        })
        .where(eq(wishlists.id, parsed.data.wishlistId))
        .returning();

      return row;
    });

    const allocations = await db
      .select()
      .from(wishlistAllocations)
      .where(
        and(
          eq(wishlistAllocations.wishlistId, parsed.data.wishlistId),
          eq(wishlistAllocations.userId, userId)
        )
      )
      .orderBy(desc(wishlistAllocations.createdAt));

    revalidateDashboardRoutes();

    return {
      success: true,
      data: enrichWishlist(updated, allocations),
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

      // Invarian SC-11: Auto-refund dana tersimpan kembali ke savings_account.balance jika belum dibeli
      if (!targetWishlist.isPurchased && targetWishlist.savedAmount > 0) {
        refundedAmount = targetWishlist.savedAmount;

        const savingsRow = await lockSavingsAccount(tx, userId);
        await tx
          .update(savingsAccount)
          .set({
            balance: savingsRow.balance + refundedAmount,
            updatedAt: new Date(),
          })
          .where(eq(savingsAccount.userId, userId));

        // Grafik tabungan ikut naik hari ini, sama seperti tarik dana wishlist (audit No 44).
        await recordSavingsSnapshot(tx, {
          userId,
          freeSavingsBalance: savingsRow.balance + refundedAmount,
          emergencyFundBalance: savingsRow.emergencyFundBalance,
          deltaAmount: refundedAmount,
          sourceEvent: "wishlist_withdraw",
        });
      }

      // Hapus riwayat mutasi alokasi terkait
      await tx
        .delete(wishlistAllocations)
        .where(eq(wishlistAllocations.wishlistId, wishlistId));

      // Hapus baris wishlist
      await tx.delete(wishlists).where(eq(wishlists.id, wishlistId));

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
