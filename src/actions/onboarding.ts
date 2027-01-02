"use server";

/**
 * ==============================================================================
 * Kenzo Treasury — Server Actions: Multi-Step Onboarding Wizard (Fase R10)
 * ==============================================================================
 *
 * Mengelola penyimpanan wizard `/onboarding`:
 * - `saveOnboardingVaultAndLiability`: Menyimpan saldo/target brankas dana darurat
 *   dan opsional cicilan awal ke tabel `liabilities`.
 * - `skipOnboarding`: Melewati wizard dengan pengaturan bawaan.
 * - `completeOnboarding`: Menyimpan seluruh isian wizard sekaligus dan menandai
 *   `users.onboardingCompletedAt`.
 *
 * Aksi per langkah lama (`saveOnboardingSalary`, `saveOnboardingTemplates`,
 * `applyNeutralPresetTemplates`) dihapus di PLANAUDITUI F5 karena wizard menyimpan
 * semuanya lewat `completeOnboarding`.
 */

import { eq, and, asc } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  userBudgetTemplates,
  savingsAccount,
  liabilities,
} from "@/db/schema";
import {
  onboardingVaultAndLiabilityStepSchema,
  onboardingSchema,
  type OnboardingVaultAndLiabilityStepInput,
  type OnboardingInput,
} from "@/schemas/onboarding.schema";
import { resolveCategoryIconKey } from "@/lib/category-icons";
import {
  generateMonthCategories,
  INDONESIAN_MONTH_NAMES,
} from "@/lib/month-generator";
import { getJakartaToday, resolveCurrentCycle } from "@/lib/month-cycle";
import { recordSavingsSnapshot } from "@/lib/savings-snapshots";
import { months, incomes } from "@/db/schema";
import { resolveAuthenticatedUserId } from "@/lib/queries/months";
import { revalidateDashboardRoutes } from "@/lib/revalidate";
import type { ActionResponse } from "@/types";

/* ══════════════════════════════════════════════════════════════════════════════
   4. SERVER ACTION: saveOnboardingVaultAndLiability (Step 4)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function saveOnboardingVaultAndLiability(
  input: OnboardingVaultAndLiabilityStepInput,
  explicitUserId?: string
): Promise<
  ActionResponse<{
    balance: number;
    emergencyFundTarget: number;
    liabilityCreated: boolean;
  }>
> {
  try {
    const parsed = onboardingVaultAndLiabilityStepSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Data brankas atau cicilan awal tidak valid.",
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

    const { currentBalance, emergencyFundTarget, initialLiability } =
      parsed.data;

    let liabilityCreated = false;

    await db.transaction(async (tx) => {
      // Kunci baris `users` lebih dulu agar klik ganda antre: cek "utang bernama sama sudah
      // ada" di bawah lalu dibaca setelah permintaan pertama selesai, sehingga utang awal hanya
      // tercatat sekali. `FOR NO KEY UPDATE` dengan alasan yang sama seperti di
      // `completeOnboarding`: tidak menahan cek foreign key transaksi lain (cegah deadlock).
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for("no key update");

      await tx
        .insert(savingsAccount)
        .values({
          userId,
          balance: currentBalance,
          emergencyFundTarget,
          emergencyFundBalance: 0,
        })
        .onConflictDoUpdate({
          target: savingsAccount.userId,
          set: {
            balance: currentBalance,
            emergencyFundTarget,
            updatedAt: new Date(),
          },
        });

      if (initialLiability) {
        const [existingSameName] = await tx
          .select({ id: liabilities.id })
          .from(liabilities)
          .where(
            and(
              eq(liabilities.userId, userId),
              eq(liabilities.name, initialLiability.name.trim())
            )
          )
          .limit(1);

        if (!existingSameName) {
          const isSettled =
            initialLiability.paidAmount >= initialLiability.totalAmount;
          await tx.insert(liabilities).values({
            userId,
            name: initialLiability.name.trim(),
            icon: resolveCategoryIconKey(
              initialLiability.icon,
              "pos_wajib",
              "liability"
            ),
            totalAmount: initialLiability.totalAmount,
            paidAmount: initialLiability.paidAmount,
            monthlyPayment: initialLiability.monthlyPayment,
            totalMonths:
              initialLiability.totalMonths ??
              Math.ceil(
                Math.max(
                  1,
                  initialLiability.totalAmount / initialLiability.monthlyPayment
                )
              ),
            isSettled,
          });
          liabilityCreated = true;
        }
      }
    });

    revalidateDashboardRoutes();

    return {
      success: true,
      data: {
        balance: currentBalance,
        emergencyFundTarget,
        liabilityCreated,
      },
    };
  } catch (err) {
    console.error("Gagal menyimpan brankas & cicilan onboarding:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyimpan data brankas & cicilan awal.",
    };
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   5. SERVER ACTION: completeOnboarding & skipOnboarding (Step 5)
   ══════════════════════════════════════════════════════════════════════════════ */

export async function skipOnboarding(
  explicitUserId?: string
): Promise<ActionResponse<{ skippedAt: string }>> {
  try {
    const userId = await resolveAuthenticatedUserId(explicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const [existingUser] = await db
      .select({ onboardingCompletedAt: users.onboardingCompletedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (existingUser?.onboardingCompletedAt) {
      return {
        success: true,
        data: {
          skippedAt: existingUser.onboardingCompletedAt.toISOString(),
        },
      };
    }

    const now = new Date();
    await db
      .update(users)
      .set({
        onboardingCompletedAt: now,
      })
      .where(eq(users.id, userId));

    revalidateDashboardRoutes();

    return {
      success: true,
      data: { skippedAt: now.toISOString() },
    };
  } catch (err) {
    console.error("Gagal melewati onboarding:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat melewati penyiapan awal.",
    };
  }
}

export async function completeOnboarding(
  payloadOrUserId?: OnboardingInput | string,
  explicitUserId?: string
): Promise<ActionResponse<{ completedAt: string }>> {
  try {
    const resolvedExplicitUserId =
      typeof payloadOrUserId === "string" ? payloadOrUserId : explicitUserId;
    const payload =
      typeof payloadOrUserId === "object" && payloadOrUserId !== null
        ? payloadOrUserId
        : undefined;

    const userId = await resolveAuthenticatedUserId(resolvedExplicitUserId);
    if (!userId) {
      return {
        success: false,
        error: "Pengguna tidak terautentikasi.",
      };
    }

    const [existingUser] = await db
      .select({ onboardingCompletedAt: users.onboardingCompletedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (existingUser?.onboardingCompletedAt) {
      return {
        success: true,
        data: {
          completedAt: existingUser.onboardingCompletedAt.toISOString(),
        },
      };
    }

    const now = new Date();

    if (payload) {
      const parsed = onboardingSchema.safeParse(payload);
      if (!parsed.success) {
        return {
          success: false,
          error:
            parsed.error.issues[0]?.message ??
            "Data konfigurasi onboarding tidak valid.",
          fieldErrors: parsed.error.flatten().fieldErrors,
        };
      }

      const {
        defaultBaseSalary,
        payday,
        emergencyFundTarget,
        initialFreeSavings,
        initialEmergencyFund,
        budgetTemplates,
        liabilities: initialLiabilities,
        createInitialMonth,
      } = parsed.data;

      const alreadyCompletedAt = await db.transaction(async (tx) => {
        // Audit No 11: cek "onboarding sudah selesai" di atas dibaca tanpa kunci, sehingga dua
        // tab yang menekan Selesai bersamaan sama-sama lolos dan utang awal tercatat dua kali.
        // Kunci baris `users` lalu baca ulang statusnya; permintaan kedua menunggu di sini dan
        // melihat `onboardingCompletedAt` yang sudah diisi permintaan pertama.
        // `FOR NO KEY UPDATE` (bukan `FOR UPDATE`) sama-sama saling menahan antar-permintaan
        // onboarding, tetapi tidak menahan cek foreign key (`FOR KEY SHARE`) dari transaksi lain
        // yang menyisipkan baris milik pengguna ini, misalnya snapshot tabungan yang sedang
        // memegang kunci `savings_account`. Dengan `FOR UPDATE`, transaksi itu bisa saling
        // menunggu dengan upsert `savings_account` di bawah (deadlock).
        const [lockedUser] = await tx
          .select({ onboardingCompletedAt: users.onboardingCompletedAt })
          .from(users)
          .where(eq(users.id, userId))
          .for("no key update");

        if (lockedUser?.onboardingCompletedAt) {
          return lockedUser.onboardingCompletedAt;
        }

        await tx
          .update(users)
          .set({
            defaultBaseSalary,
            payday,
            onboardingCompletedAt: now,
          })
          .where(eq(users.id, userId));

        await tx
          .insert(savingsAccount)
          .values({
            userId,
            balance: initialFreeSavings,
            emergencyFundTarget,
            emergencyFundBalance: initialEmergencyFund,
          })
          .onConflictDoUpdate({
            target: savingsAccount.userId,
            set: {
              balance: initialFreeSavings,
              emergencyFundTarget,
              emergencyFundBalance: initialEmergencyFund,
              updatedAt: now,
            },
          });

        if (initialFreeSavings > 0 || initialEmergencyFund > 0) {
          await recordSavingsSnapshot(tx, {
            userId,
            freeSavingsBalance: initialFreeSavings,
            emergencyFundBalance: initialEmergencyFund,
            deltaAmount: initialFreeSavings + initialEmergencyFund,
            sourceEvent: "initial",
          });
        }

        if (budgetTemplates.length > 0) {
          await tx
            .delete(userBudgetTemplates)
            .where(eq(userBudgetTemplates.userId, userId));

          await tx.insert(userBudgetTemplates).values(
            budgetTemplates.map((tpl, idx) => ({
              userId,
              name: tpl.name.trim(),
              icon: resolveCategoryIconKey(tpl.icon, tpl.group, null),
              group: tpl.group,
              targetBudget: tpl.targetBudget,
              sortOrder: tpl.sortOrder ?? idx + 1,
            }))
          );
        }

        if (initialLiabilities.length > 0) {
          for (const liab of initialLiabilities) {
            const isSettled = liab.paidAmount >= liab.totalAmount;
            await tx.insert(liabilities).values({
              userId,
              name: liab.name.trim(),
              icon: resolveCategoryIconKey(
                liab.icon,
                "pos_wajib",
                "liability"
              ),
              totalAmount: liab.totalAmount,
              paidAmount: liab.paidAmount,
              monthlyPayment: liab.monthlyPayment,
              totalMonths:
                liab.totalMonths ??
                Math.ceil(Math.max(1, liab.totalAmount / liab.monthlyPayment)),
              isSettled,
            });
          }
        }

        if (createInitialMonth) {
          const [existingMonth] = await tx
            .select({ id: months.id })
            .from(months)
            .where(eq(months.userId, userId))
            .limit(1);

          if (!existingMonth) {
            const { year, monthIndex, cycle } = resolveCurrentCycle(
              getJakartaToday(),
              payday
            );
            const monthName = `${INDONESIAN_MONTH_NAMES[monthIndex - 1]} ${year}`;

            const [createdMonth] = await tx
              .insert(months)
              .values({
                userId,
                name: monthName,
                year,
                monthIndex,
                startDate: cycle.startDate,
                isClosed: false,
              })
              .returning();

            if (defaultBaseSalary > 0) {
              await tx.insert(incomes).values({
                userId,
                monthId: createdMonth.id,
                source: "Gaji Pokok Bulanan",
                amount: defaultBaseSalary,
                date: cycle.startDate,
                isBaseSalary: true,
              });
            }

            await generateMonthCategories({
              tx,
              userId,
              newMonthId: createdMonth.id,
              year,
              monthIndex,
              baseSalary: defaultBaseSalary,
            });
          }
        }

        return null;
      });

      if (alreadyCompletedAt) {
        return {
          success: true,
          data: { completedAt: alreadyCompletedAt.toISOString() },
        };
      }

      revalidateDashboardRoutes();

      return {
        success: true,
        data: { completedAt: now.toISOString() },
      };
    }

    await db
      .update(users)
      .set({
        onboardingCompletedAt: now,
      })
      .where(eq(users.id, userId));

    // Pastikan savingsAccount sudah terinisialisasi
    await db
      .insert(savingsAccount)
      .values({
        userId,
        balance: 0,
        emergencyFundTarget: 0,
        emergencyFundBalance: 0,
      })
      .onConflictDoNothing();

    // Urutkan ulang sortOrder template jika ada
    const templates = await db
      .select()
      .from(userBudgetTemplates)
      .where(eq(userBudgetTemplates.userId, userId))
      .orderBy(asc(userBudgetTemplates.sortOrder));

    if (templates.length > 0) {
      await db.transaction(async (tx) => {
        for (let i = 0; i < templates.length; i++) {
          await tx
            .update(userBudgetTemplates)
            .set({ sortOrder: i + 1, updatedAt: new Date() })
            .where(eq(userBudgetTemplates.id, templates[i].id));
        }
      });
    }

    revalidateDashboardRoutes();

    return {
      success: true,
      data: { completedAt: now.toISOString() },
    };
  } catch (err) {
    console.error("Gagal menyelesaikan onboarding:", err);
    return {
      success: false,
      error: "Terjadi kesalahan saat menyelesaikan penyiapan awal.",
    };
  }
}
