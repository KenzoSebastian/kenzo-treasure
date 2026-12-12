/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test";
import {
  recalculatePercentTemplates,
  type OnboardingTemplateItem,
} from "../OnboardingWizard";

const row = (patch: Partial<OnboardingTemplateItem>): OnboardingTemplateItem => ({
  id: "tpl-1",
  name: "Makan",
  icon: "utensils",
  group: "kebutuhan",
  targetBudget: 0,
  sortOrder: 1,
  targetMode: "rp",
  targetPercent: 0,
  ...patch,
});

describe("recalculatePercentTemplates (audit No 22)", () => {
  it("menghitung ulang nominal pos persen dari gaji baru", () => {
    const percentRow = row({ targetMode: "percent", targetPercent: 10, targetBudget: 500_000 });
    const [updated] = recalculatePercentTemplates([percentRow], 8_000_000);
    expect(updated.targetBudget).toBe(800_000);
    expect(updated.targetPercent).toBe(10);
  });

  it("tidak mengubah pos bernominal tetap", () => {
    const fixedRow = row({ id: "tpl-2", targetMode: "rp", targetBudget: 600_000, targetPercent: 15 });
    const [updated] = recalculatePercentTemplates([fixedRow], 8_000_000);
    expect(updated).toBe(fixedRow);
    expect(updated.targetBudget).toBe(600_000);
  });

  it("menghasilkan 0 untuk pos persen saat gaji dikosongkan", () => {
    const percentRow = row({ targetMode: "percent", targetPercent: 25, targetBudget: 1_250_000 });
    expect(recalculatePercentTemplates([percentRow], 0)[0].targetBudget).toBe(0);
  });

  it("mempertahankan referensi array bila tidak ada yang berubah", () => {
    const templates = [row({ targetMode: "percent", targetPercent: 10, targetBudget: 500_000 })];
    expect(recalculatePercentTemplates(templates, 5_000_000)).toBe(templates);
  });
});
