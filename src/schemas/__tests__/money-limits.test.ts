import { describe, expect, it } from "bun:test";
import type { z } from "zod";
import {
  allocateWishlistSchema,
  budgetTemplateItemSchema,
  createCategorySchema,
  createIncomeSchema,
  createLiabilitySchema,
  createMonthSchema,
  createTransactionSchema,
  createWishlistSchema,
  onboardingInitialLiabilityItemSchema,
  onboardingSalarySchema,
  onboardingSalaryStepSchema,
  onboardingSchema,
  onboardingVaultAndLiabilityStepSchema,
  onboardingVaultSchema,
  recordInstallmentSchema,
  transferEmergencyFundSchema,
  updateCategorySchema,
  updateCategoryTargetSchema,
  updateEmergencyTargetSchema,
  updateFinanceDefaultsSchema,
  updateIncomeSchema,
  updateLiabilitySchema,
  updateTransactionSchema,
  updateWishlistSchema,
  upsertBudgetTemplateSchema,
} from "../index";

/**
 * Audit No 20 (Keputusan K6): semua field nominal uang dibatasi Rp 2 miliar dengan pesan yang
 * sama, karena kolom database bertipe `integer` (maks 2.147.483.647).
 */
const MESSAGE = "Nominal maksimal Rp 2 miliar";

const moneyFields: Array<[string, z.ZodType]> = [
  ["createCategorySchema.targetBudget", createCategorySchema.shape.targetBudget],
  ["updateCategoryTargetSchema.targetBudget", updateCategoryTargetSchema.shape.targetBudget],
  ["updateCategorySchema.targetBudget", updateCategorySchema.shape.targetBudget],
  ["createIncomeSchema.amount", createIncomeSchema.shape.amount],
  ["updateIncomeSchema.amount", updateIncomeSchema.shape.amount],
  ["createLiabilitySchema.totalAmount", createLiabilitySchema.shape.totalAmount],
  ["createLiabilitySchema.monthlyPayment", createLiabilitySchema.shape.monthlyPayment],
  ["createLiabilitySchema.paidAmount", createLiabilitySchema.shape.paidAmount],
  ["recordInstallmentSchema.amount", recordInstallmentSchema.shape.amount],
  ["updateLiabilitySchema.totalAmount", updateLiabilitySchema.shape.totalAmount],
  ["updateLiabilitySchema.monthlyPayment", updateLiabilitySchema.shape.monthlyPayment],
  ["createMonthSchema.baseSalary", createMonthSchema.shape.baseSalary],
  ["onboardingSalarySchema.defaultBaseSalary", onboardingSalarySchema.shape.defaultBaseSalary],
  ["onboardingSalaryStepSchema.defaultBaseSalary", onboardingSalaryStepSchema.shape.defaultBaseSalary],
  ["budgetTemplateItemSchema.targetBudget", budgetTemplateItemSchema.shape.targetBudget],
  ["onboardingVaultSchema.balance", onboardingVaultSchema.shape.balance],
  ["onboardingVaultSchema.emergencyFundBalance", onboardingVaultSchema.shape.emergencyFundBalance],
  ["onboardingVaultSchema.emergencyFundTarget", onboardingVaultSchema.shape.emergencyFundTarget],
  ["onboardingInitialLiabilityItemSchema.totalAmount", onboardingInitialLiabilityItemSchema.shape.totalAmount],
  ["onboardingInitialLiabilityItemSchema.paidAmount", onboardingInitialLiabilityItemSchema.shape.paidAmount],
  ["onboardingInitialLiabilityItemSchema.monthlyPayment", onboardingInitialLiabilityItemSchema.shape.monthlyPayment],
  ["onboardingVaultAndLiabilityStepSchema.currentBalance", onboardingVaultAndLiabilityStepSchema.shape.currentBalance],
  ["onboardingVaultAndLiabilityStepSchema.emergencyFundTarget", onboardingVaultAndLiabilityStepSchema.shape.emergencyFundTarget],
  ["onboardingSchema.defaultBaseSalary", onboardingSchema.shape.defaultBaseSalary],
  ["onboardingSchema.emergencyFundTarget", onboardingSchema.shape.emergencyFundTarget],
  ["onboardingSchema.initialFreeSavings", onboardingSchema.shape.initialFreeSavings],
  ["onboardingSchema.initialEmergencyFund", onboardingSchema.shape.initialEmergencyFund],
  ["transferEmergencyFundSchema.amount (juga top up)", transferEmergencyFundSchema.shape.amount],
  ["updateEmergencyTargetSchema.targetAmount", updateEmergencyTargetSchema.shape.targetAmount],
  ["updateFinanceDefaultsSchema.defaultBaseSalary", updateFinanceDefaultsSchema.shape.defaultBaseSalary],
  ["updateFinanceDefaultsSchema.emergencyFundTarget", updateFinanceDefaultsSchema.shape.emergencyFundTarget],
  ["upsertBudgetTemplateSchema.targetBudget", upsertBudgetTemplateSchema.shape.targetBudget],
  ["createTransactionSchema.amount", createTransactionSchema.shape.amount],
  ["updateTransactionSchema.amount", updateTransactionSchema.shape.amount],
  ["createWishlistSchema.targetAmount", createWishlistSchema.shape.targetAmount],
  ["updateWishlistSchema.targetAmount", updateWishlistSchema.shape.targetAmount],
  ["allocateWishlistSchema.amount", allocateWishlistSchema.shape.amount],
];

describe("Batas nominal Rp 2 miliar (audit No 20)", () => {
  for (const [label, field] of moneyFields) {
    it(`${label}: menerima 2.000.000.000 dan menolak 2.000.000.001`, () => {
      expect(field.safeParse(2_000_000_000).success).toBe(true);

      const over = field.safeParse(2_000_000_001);
      expect(over.success).toBe(false);
      if (!over.success) {
        expect(over.error.issues.map((issue) => issue.message)).toContain(MESSAGE);
      }
    });
  }

  it("pesan pertama transaksi di atas batas adalah pesan batas nominal", () => {
    const result = createTransactionSchema.safeParse({
      categoryId: "3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b",
      amount: 2_147_483_648,
      date: "2026-12-11",
      description: "Beli rumah",
      method: "qris",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(MESSAGE);
    }
  });

  it("field non-uang tidak ikut dibatasi", () => {
    expect(createMonthSchema.shape.year.safeParse(2100).success).toBe(true);
    expect(createLiabilitySchema.shape.totalMonths.safeParse(3_000_000_000).success).toBe(true);
  });
});
