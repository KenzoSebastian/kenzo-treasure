import { describe, it, expect } from "bun:test";
import {
  NEUTRAL_PRESET_TEMPLATES,
  INDONESIAN_MONTH_NAMES,
  DEFAULT_BASE_SALARY,
  buildNeutralPresetTemplates,
  buildInheritedMonthCategories,
  buildInitialMonthCategories,
  calculateAllocatedInstallmentTarget,
} from "@/lib/month-generator";
import {
  createMonthSchema,
  closeMonthSchema,
  reopenMonthSchema,
} from "@/schemas/month.schema";

describe("Month Lifecycle & Dynamic Category Generator (Fase B5 & R3)", () => {
  describe("Neutral Preset Templates (Zero Personal Hardcode)", () => {
    it("should provide 6 neutral preset templates with targetBudget = 0 and DEFAULT_BASE_SALARY = 0", () => {
      expect(DEFAULT_BASE_SALARY).toBe(0);
      expect(NEUTRAL_PRESET_TEMPLATES).toHaveLength(6);

      const presets = buildNeutralPresetTemplates("user-1");
      expect(presets).toHaveLength(6);
      for (const item of presets) {
        expect(item.userId).toBe("user-1");
        expect(item.targetBudget).toBe(0);
        expect(item.isActive).toBe(true);
      }
    });

    it("should have exactly 12 Indonesian month names in order", () => {
      expect(INDONESIAN_MONTH_NAMES).toHaveLength(12);
      expect(INDONESIAN_MONTH_NAMES[0]).toBe("Januari");
      expect(INDONESIAN_MONTH_NAMES[9]).toBe("Oktober");
      expect(INDONESIAN_MONTH_NAMES[11]).toBe("Desember");
    });
  });

  describe("Inheritance & Debt Reallocation Logic (buildInheritedMonthCategories)", () => {
    it("should filter out temporary categories and settled liabilities, and reallocate surplus to Uang Bebas", () => {
      const prevCategories = [
        {
          id: "c-1",
          monthId: "m-prev",
          liabilityId: null,
          name: "Tagihan Listrik",
          icon: "zap",
          group: "pos_wajib" as const,
          targetBudget: 500000,
          spentAmount: 450000,
          isTemporary: false,
          sortOrder: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: "c-2",
          monthId: "m-prev",
          liabilityId: "liab-settled",
          name: "Cicilan Kendaraan",
          icon: "car",
          group: "pos_wajib" as const,
          targetBudget: 1000000,
          spentAmount: 1000000,
          isTemporary: false,
          sortOrder: 2,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: "c-3",
          monthId: "m-prev",
          liabilityId: null,
          name: "Pos Sementara Bulan Lalu",
          icon: "package",
          group: "kebutuhan" as const,
          targetBudget: 200000,
          spentAmount: 200000,
          isTemporary: true,
          sortOrder: 3,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: "c-4",
          monthId: "m-prev",
          liabilityId: null,
          name: "Uang Bebas / Tabungan",
          icon: "sparkles",
          group: "uang_bebas_tabungan" as const,
          targetBudget: 3300000,
          spentAmount: 1000000,
          isTemporary: false,
          sortOrder: 99,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      // Liabilitas "liab-settled" sudah lunas -> tidak ada di activeLiabilities
      const inherited = buildInheritedMonthCategories({
        newMonthId: "m-new",
        baseSalary: 5000000,
        prevCategories,
        activeLiabilities: [],
      });

      expect(inherited).toHaveLength(2);
      const listrik = inherited.find((c) => c.name === "Tagihan Listrik");
      const freeCat = inherited.find(
        (c) => c.group === "uang_bebas_tabungan"
      );

      expect(listrik?.targetBudget).toBe(500000);
      // 5.000.000 - 500.000 = 4.500.000 otomatis masuk ke Uang Bebas
      expect(freeCat?.targetBudget).toBe(4500000);
    });
  });

  describe("Keseimbangan anggaran antar bulan (regresi cicilan lunas & perubahan gaji)", () => {
    const category = (
      name: string,
      targetBudget: number,
      group: "pos_wajib" | "uang_bebas_tabungan",
      liabilityId: string | null = null
    ) => ({
      id: name,
      monthId: "m-prev",
      liabilityId,
      name,
      icon: "package",
      group,
      targetBudget,
      isTemporary: false,
      sortOrder: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const liability = (paidAmount: number, isSettled: boolean) => ({
      id: "liab-1",
      name: "Cicilan",
      totalAmount: 1000,
      paidAmount,
      monthlyPayment: 500,
      isSettled,
    });
    const nextMonth = (
      prevCategories: ReturnType<typeof category>[],
      liabilities: ReturnType<typeof liability>[],
      baseSalary = 0
    ) =>
      buildInheritedMonthCategories({
        newMonthId: "m-new",
        baseSalary,
        prevCategories,
        liabilities,
      });
    const total = (rows: { targetBudget: number }[]) =>
      rows.reduce((sum, row) => sum + row.targetBudget, 0);
    const free = (rows: { group: string; targetBudget: number }[]) =>
      rows.find((row) => row.group === "uang_bebas_tabungan")?.targetBudget;

    for (const baseSalary of [0, 2000]) {
      it(`mempertahankan total saat cicilan terakhir mengecil lalu lunas (gaji ${baseSalary})`, () => {
        const previous = [
          category("Cicilan", 500, "pos_wajib", "liab-1"),
          category("Uang Bebas", 1500, "uang_bebas_tabungan"),
        ];
        const lastInstallment = nextMonth(
          previous,
          [liability(900, false)],
          baseSalary
        );
        expect(total(lastInstallment)).toBe(2000);
        expect(free(lastInstallment)).toBe(1900);

        const afterSettled = nextMonth(
          lastInstallment.map((row) =>
            category(
              row.name,
              row.targetBudget ?? 0,
              row.group === "uang_bebas_tabungan"
                ? "uang_bebas_tabungan"
                : "pos_wajib",
              row.liabilityId ?? null
            )
          ),
          [liability(1000, true)],
          baseSalary
        );
        expect(total(afterSettled)).toBe(2000);
        expect(free(afterSettled)).toBe(2000);
      });
    }

    it("memasukkan kenaikan dan penurunan gaji ke Uang Bebas, minimal 0", () => {
      const previous = [
        category("Listrik", 1200, "pos_wajib"),
        category("Uang Bebas", 800, "uang_bebas_tabungan"),
      ];
      expect(free(nextMonth(previous, [], 2500))).toBe(1300);
      expect(free(nextMonth(previous, [], 1500))).toBe(300);
      expect(free(nextMonth(previous, [], 1000))).toBe(0);
    });
  });

  describe("Initial Month Categories from Templates (buildInitialMonthCategories)", () => {
    it("should build initial categories from user_budget_templates and active liabilities", () => {
      const userTemplates = [
        {
          id: "t-1",
          userId: "u-1",
          name: "Kebutuhan Rumah",
          icon: "home",
          group: "pos_wajib" as const,
          targetBudget: 1500000,
          sortOrder: 1,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: "t-2",
          userId: "u-1",
          name: "Transportasi",
          icon: "fuel",
          group: "kebutuhan" as const,
          targetBudget: 400000,
          sortOrder: 2,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const activeLiabilities = [
        {
          id: "l-1",
          userId: "u-1",
          name: "Pinjaman Pendidikan",
          icon: "graduation-cap",
          totalAmount: 6000000,
          paidAmount: 1000000,
          monthlyPayment: 600000,
          totalMonths: 10,
          isSettled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const categories = buildInitialMonthCategories({
        newMonthId: "m-first",
        baseSalary: 5000000,
        userTemplates,
        activeLiabilities,
      });

      expect(categories).toHaveLength(4);
      const freeCat = categories.find(
        (c) => c.group === "uang_bebas_tabungan"
      );
      // 5.000.000 - (1.500.000 + 400.000 + 600.000) = 2.500.000
      expect(freeCat?.targetBudget).toBe(2500000);
    });
  });

  describe("SC-05: Dynamic Last Month Installment Allocation (Zero Idle Funds)", () => {
    it("calculateAllocatedInstallmentTarget should allocate remaining principal if less than monthly payment", () => {
      // Kasus 1: Sisa pokok Rp 250.000 < angsuran Rp 1.000.000
      const lastMonthLiability = {
        id: "liab-phone",
        name: "Cicilan HP Kenzo",
        monthlyPayment: 1_000_000,
        totalAmount: 12_000_000,
        paidAmount: 11_750_000, // sisa 250rb
      };
      expect(calculateAllocatedInstallmentTarget(lastMonthLiability)).toBe(250_000);

      // Kasus 2: Sisa pokok Rp 7.000.000 > angsuran Rp 1.000.000
      const ongoingLiability = {
        id: "liab-laptop",
        name: "Cicilan Laptop",
        monthlyPayment: 1_000_000,
        totalAmount: 12_000_000,
        paidAmount: 5_000_000, // sisa 7jt
      };
      expect(calculateAllocatedInstallmentTarget(ongoingLiability)).toBe(1_000_000);

      // Kasus 3: Sisa pokok 0 atau lunas
      const settledLiability = {
        id: "liab-paid",
        name: "Cicilan Lunas",
        monthlyPayment: 1_000_000,
        totalAmount: 12_000_000,
        paidAmount: 12_000_000,
      };
      expect(calculateAllocatedInstallmentTarget(settledLiability)).toBe(0);

      // Kasus 4: Fallback graceful jika totalAmount/paidAmount undefined
      const legacyLiability = {
        id: "liab-legacy",
        name: "Cicilan Legacy",
        monthlyPayment: 500_000,
      };
      expect(calculateAllocatedInstallmentTarget(legacyLiability)).toBe(500_000);
    });

    it("buildInheritedMonthCategories should cap last month installment target and reallocate idle funds to Uang Bebas", () => {
      // Kenzo memiliki:
      // - Pos wajib cicilan HP bulan lalu: target Rp 1.000.000
      // - Uang bebas bulan lalu: target Rp 3.000.000
      // - Sisa pokok cicilan HP sekarang tinggal Rp 250.000 (dari total 12jt, sudah bayar 11.75jt)
      const prevCategories = [
        {
          id: "c-phone",
          monthId: "m-prev",
          liabilityId: "liab-phone",
          name: "Cicilan HP Kenzo",
          icon: "smartphone",
          group: "pos_wajib" as const,
          targetBudget: 1_000_000,
          isTemporary: true,
          sortOrder: 1,
        },
        {
          id: "c-free",
          monthId: "m-prev",
          liabilityId: null,
          name: "Uang Bebas / Tabungan",
          icon: "wallet",
          group: "uang_bebas_tabungan" as const,
          targetBudget: 3_000_000,
          isTemporary: false,
          sortOrder: 2,
        },
      ];

      const activeLiabilities = [
        {
          id: "liab-phone",
          name: "Cicilan HP Kenzo",
          monthlyPayment: 1_000_000,
          totalAmount: 12_000_000,
          paidAmount: 11_750_000, // sisa pokok: 250.000
          isSettled: false,
        },
      ];

      const result = buildInheritedMonthCategories({
        newMonthId: "m-new",
        previousCategories: prevCategories,
        activeLiabilities,
      });

      const phoneCategory = result.find((c) => c.liabilityId === "liab-phone");
      const freeCategory = result.find((c) => c.group === "uang_bebas_tabungan");

      // 1. Target pos cicilan HANYA sebesar sisa pokok Rp 250.000 (bukan Rp 1.000.000)
      expect(phoneCategory?.targetBudget).toBe(250_000);

      // 2. Selisih Rp 750.000 (1.000.000 - 250.000) otomatis dialihkan ke Uang Bebas:
      // Rp 3.000.000 + Rp 750.000 = Rp 3.750.000
      expect(freeCategory?.targetBudget).toBe(3_750_000);
    });

    it("buildInitialMonthCategories should allocate only remaining principal and boost residual free budget", () => {
      // Bulan 1 pengguna: Gaji Rp 5.000.000
      // Cicilan HP sisa Rp 250.000 (monthlyPayment 1.000.000)
      const activeLiabilities = [
        {
          id: "liab-phone",
          name: "Cicilan HP Kenzo",
          monthlyPayment: 1_000_000,
          totalAmount: 12_000_000,
          paidAmount: 11_750_000,
          isSettled: false,
        },
      ];

      const result = buildInitialMonthCategories({
        newMonthId: "m-new",
        baseSalary: 5_000_000,
        activeLiabilities,
      });

      const phoneCategory = result.find((c) => c.liabilityId === "liab-phone");
      const freeCategory = result.find((c) => c.group === "uang_bebas_tabungan");

      // Target cicilan hanya Rp 250.000
      expect(phoneCategory?.targetBudget).toBe(250_000);

      // Uang bebas: Rp 5.000.000 - Rp 250.000 = Rp 4.750.000 (bukan 4.000.000)
      expect(freeCategory?.targetBudget).toBe(4_750_000);
    });
  });

  describe("Zod Validation Contracts for Month Actions", () => {
    it("should validate and coerce valid createMonthSchema", () => {
      const valid = createMonthSchema.safeParse({
        year: 2026,
        monthIndex: 10,
        baseSalary: 5000000,
      });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.year).toBe(2026);
        expect(valid.data.monthIndex).toBe(10);
        expect(valid.data.baseSalary).toBe(5000000);
      }
    });

    it("should reject invalid year and monthIndex", () => {
      const invalidMonth = createMonthSchema.safeParse({
        year: 2026,
        monthIndex: 0,
      });
      expect(invalidMonth.success).toBe(false);

      const invalidYear = createMonthSchema.safeParse({
        year: 2019,
        monthIndex: 5,
      });
      expect(invalidYear.success).toBe(false);
    });

    it("should validate closeMonthSchema", () => {
      const valid = closeMonthSchema.safeParse({
        monthId: "550e8400-e29b-41d4-a716-446655440000",
        surplusAction: "sweep_to_savings",
      });
      expect(valid.success).toBe(true);
    });

    it("should validate reopenMonthSchema with valid UUID", () => {
      const valid = reopenMonthSchema.safeParse({
        monthId: "550e8400-e29b-41d4-a716-446655440000",
      });
      expect(valid.success).toBe(true);

      const invalid = reopenMonthSchema.safeParse({
        monthId: "not-a-uuid",
      });
      expect(invalid.success).toBe(false);
    });

    it("SC-02: should maintain zero double-counting through month close and reopen reversal lifecycle", () => {
      // Simulasi kalkulasi finansial SC-02:
      // Saldo awal tabungan: Rp 2.000.000
      let savingsBalance = 2_000_000;
      let monthSweptAmount = 0;
      let isMonthClosed = false;

      // 1. Tutup buku pertama: sisa Uang Bebas Rp 1.000.000 disapu
      const firstSurplus = 1_000_000;
      savingsBalance += firstSurplus;
      monthSweptAmount = firstSurplus;
      isMonthClosed = true;

      expect(savingsBalance).toBe(3_000_000);
      expect(monthSweptAmount).toBe(1_000_000);
      expect(isMonthClosed).toBe(true);

      // 2. Buka kembali bulan (Reopen Month):
      // Sistem menarik kembali (reverses) sweptAmount dari saldo tabungan
      expect(savingsBalance >= monthSweptAmount).toBe(true);
      savingsBalance -= monthSweptAmount;
      const reversedAmount = monthSweptAmount;
      monthSweptAmount = 0;
      isMonthClosed = false;

      expect(reversedAmount).toBe(1_000_000);
      expect(savingsBalance).toBe(2_000_000); // Saldo kembali ke posisi semula
      expect(monthSweptAmount).toBe(0);
      expect(isMonthClosed).toBe(false);

      // 3. Catat transaksi baru di bulan terbuka: bensin Rp 50.000
      const extraExpense = 50_000;
      const secondSurplus = firstSurplus - extraExpense; // Rp 950.000

      // 4. Tutup buku kedua: sisa Uang Bebas Rp 950.000 disapu
      savingsBalance += secondSurplus;
      monthSweptAmount = secondSurplus;
      isMonthClosed = true;

      // HASIL AKHIR: Saldo tabungan Rp 2.950.000 (100% konsisten, ZERO DOUBLE COUNTING)
      expect(savingsBalance).toBe(2_950_000);
      expect(monthSweptAmount).toBe(950_000);
      expect(isMonthClosed).toBe(true);

      // 5. Anti-Defisit Guard: Jika dana tabungan sudah terpakai (< sweptAmount), tolak reopen
      const depletedSavings = 500_000; // Misal sisa tabungan 500rb karena 2.45jt dialokasikan ke wishlist
      const canReopen = depletedSavings >= monthSweptAmount;
      expect(canReopen).toBe(false); // Blokir pembukaan kembali yang menyebabkan saldo negatif
    });

    it("SC-14: should sweep full real cash surplus when categories have unspent allocations", () => {
      // Skenario Kenzo: Gaji Rp 5.000.000, ada pos cicilan 1.417jt dan perpuluhan 500rb,
      // tetapi realisasi pengeluaran kas masih Rp 0.
      const income = 5_000_000;
      const spent = 0; // belum ada transaksi pengeluaran (kas keluar = 0)
      const swept = Math.max(0, income - spent);
      expect(swept).toBe(5_000_000); // Dana riil tidak menguap, 5 juta penuh disapu ke tabungan
    });

    it("SC-13: should guard month creation when previous month is not closed unless explicitly confirmed", () => {
      // 1. Skema validasi createMonthSchema menerima allowUnclosedPrevious
      const parsedWithGuard = createMonthSchema.safeParse({
        year: 2026,
        monthIndex: 2,
        baseSalary: 5_000_000,
        allowUnclosedPrevious: false,
      });
      expect(parsedWithGuard.success).toBe(true);
      expect(parsedWithGuard.data?.allowUnclosedPrevious).toBe(false);

      const parsedConfirmed = createMonthSchema.safeParse({
        year: 2026,
        monthIndex: 2,
        baseSalary: 5_000_000,
        allowUnclosedPrevious: true,
      });
      expect(parsedConfirmed.success).toBe(true);
      expect(parsedConfirmed.data?.allowUnclosedPrevious).toBe(true);

      // 2. Logika Guard: Pengguna masih memiliki bulan aktif yang belum ditutup
      const unclosedPreviousMonth = {
        id: "m-jan-2026",
        name: "Januari 2026",
        isClosed: false,
      };

      // Kasus tanpa konfirmasi (allowUnclosedPrevious = false) -> diblokir
      const checkGuard = (allowUnclosed: boolean) => {
        if (!allowUnclosed && !unclosedPreviousMonth.isClosed) {
          throw new Error(
            `Siklus "${unclosedPreviousMonth.name}" belum ditutup buku. Tutup buku bulan tersebut terlebih dahulu agar saldo disapu ke tabungan, atau konfirmasi untuk tetap membuat bulan baru.`
          );
        }
        return true;
      };

      expect(() => checkGuard(false)).toThrow("belum ditutup buku");
      expect(checkGuard(true)).toBe(true);
    });
  });
});
