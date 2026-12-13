import { describe, expect, it } from "bun:test";
import {
  calculateCycleStartDate,
  describeCycleDateError,
  formatCycleRange,
  getJakartaYear,
  isDateWithinMonthCycle,
  resolveCycleMonth,
  resolveDefaultCycleDate,
  resolveMonthCycle,
  resolveCurrentCycle,
  resolveUpcomingCycle,
  validateCycleStartDate,
} from "@/lib/month-cycle";

const december = { year: 2026, monthIndex: 12 };
const january = { year: 2027, monthIndex: 1, startDate: "2026-12-28" };

describe("calculateCycleStartDate", () => {
  it("memulai siklus di bulan sebelumnya bila gajian akhir bulan", () => {
    expect(calculateCycleStartDate(2027, 1, 28)).toBe("2026-12-28");
    expect(calculateCycleStartDate(2027, 2, 28)).toBe("2027-01-28");
  });

  it("memulai siklus di bulan yang sama bila gajian awal bulan", () => {
    expect(calculateCycleStartDate(2027, 1, 1)).toBe("2027-01-01");
    expect(calculateCycleStartDate(2027, 1, 5)).toBe("2027-01-05");
  });

  it("memakai hari terakhir pada bulan yang lebih pendek", () => {
    expect(calculateCycleStartDate(2027, 3, 31)).toBe("2027-02-28");
    expect(calculateCycleStartDate(2028, 3, 30)).toBe("2028-02-29");
    expect(calculateCycleStartDate(2027, 5, 31)).toBe("2027-04-30");
  });
});

describe("resolveMonthCycle", () => {
  it("siklus lama tanpa start_date tetap mulai tanggal 1 dan berakhir saat gajian", () => {
    expect(resolveMonthCycle(december, january, 28)).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-27",
      lastEntryDate: "2026-12-28",
      hasNextCycle: true,
    });
  });

  it("menerima transaksi 7 hari setelah gajian selama siklus baru belum dibuat", () => {
    const cycle = resolveMonthCycle(december, null, 28);
    expect(cycle.endDate).toBe("2026-12-27");
    expect(isDateWithinMonthCycle("2027-01-04", cycle)).toBe(true);
    expect(isDateWithinMonthCycle("2027-01-05", cycle)).toBe(false);
  });

  it("mengikuti tanggal mulai aktual saat gaji telat, tanpa celah antar siklus", () => {
    const late = { ...january, startDate: "2026-12-30" };
    expect(resolveMonthCycle(december, late, 28).endDate).toBe("2026-12-29");
    expect(resolveMonthCycle(late, null, 28).endDate).toBe("2027-01-27");
  });

  it("mengganti tanggal gajian tidak menggeser mulai siklus yang sudah ada", () => {
    const cycle = resolveMonthCycle(january, null, 5);
    expect(cycle.startDate).toBe("2026-12-28");
    expect(cycle.endDate).toBe("2027-02-04");
  });

  it("menampilkan siklus berikutnya untuk tanggal gajian yang diisi", () => {
    const upcoming = resolveUpcomingCycle("2026-12-11", 28);
    expect(upcoming.monthIndex).toBe(1);
    expect(formatCycleRange(upcoming.cycle)).toBe("28 Des 2026 – 27 Jan 2027");
  });

  it("menentukan siklus pertama dari tanggal daftar dan tanggal gajian", () => {
    const cases = [
      ["2026-12-30", 28, 1, "28 Des 2026 – 27 Jan 2027"],
      ["2026-12-11", 28, 12, "28 Nov 2026 – 27 Des 2026"],
      ["2026-12-11", 1, 12, "1 Des 2026 – 31 Des 2026"],
      ["2026-12-03", 5, 11, "5 Nov 2026 – 4 Des 2026"],
    ] as const;
    for (const [today, payday, monthIndex, range] of cases) {
      const current = resolveCurrentCycle(today, payday);
      expect(current.monthIndex).toBe(monthIndex);
      expect(formatCycleRange(current.cycle)).toBe(range);
    }
  });

  it("selalu menghasilkan siklus berurutan untuk semua tanggal gajian", () => {
    for (let payday = 1; payday <= 31; payday++) {
      let previous = "";
      for (let i = 0; i < 36; i++) {
        const year = 2026 + Math.floor(i / 12);
        const start = calculateCycleStartDate(year, (i % 12) + 1, payday);
        expect(start > previous).toBe(true);
        expect(resolveCycleMonth(start, payday)).toEqual({
          year,
          monthIndex: (i % 12) + 1,
        });
        previous = start;
      }
    }
  });
});

describe("pencatatan transaksi di sekitar hari gajian", () => {
  const decemberCycle = resolveMonthCycle(december, january, 28);
  const januaryCycle = resolveMonthCycle(january, null, 28);

  it("menerima belanja 29-30 Desember di siklus Januari, bukan Desember", () => {
    for (const date of ["2026-12-29", "2026-12-30"]) {
      expect(isDateWithinMonthCycle(date, januaryCycle)).toBe(true);
      expect(isDateWithinMonthCycle(date, decemberCycle)).toBe(false);
    }
  });

  it("menerima hari gajian di kedua siklus", () => {
    expect(isDateWithinMonthCycle("2026-12-28", januaryCycle)).toBe(true);
    expect(isDateWithinMonthCycle("2026-12-28", decemberCycle)).toBe(true);
    expect(isDateWithinMonthCycle("2026-12-27", januaryCycle)).toBe(false);
  });

  it("mengisi tanggal hari ini (WIB) hanya bila masuk siklus", () => {
    const now = new Date("2026-12-28T17:30:00Z"); // 29 Des 00:30 WIB
    expect(resolveDefaultCycleDate(januaryCycle, now)).toBe("2026-12-29");
    expect(resolveDefaultCycleDate(decemberCycle, now)).toBe("2026-12-01");
  });

  it("menyarankan membuat siklus baru hanya bila belum ada", () => {
    expect(
      describeCycleDateError("2027-02-20", "Januari 2027", januaryCycle)
    ).toContain("buat siklus bulan berikutnya");
    expect(
      describeCycleDateError("2026-12-30", "Desember 2026", decemberCycle)
    ).not.toContain("buat siklus");
    expect(formatCycleRange(januaryCycle)).toBe("28 Des 2026 – 27 Jan 2027");
  });
});

describe("validateCycleStartDate", () => {
  const params = { year: 2027, monthIndex: 1, payday: 28, previousMonth: december };

  it("menerima gaji yang cair lebih cepat atau telat", () => {
    for (const startDate of ["2026-12-24", "2026-12-28", "2026-12-30"]) {
      expect(validateCycleStartDate({ ...params, startDate })).toBeNull();
    }
  });

  it("menolak tanggal terlalu jauh, mundur dari siklus sebelumnya, atau tidak ada", () => {
    for (const startDate of ["2027-02-01", "2026-12-01", "2026-12-32", ""]) {
      expect(validateCycleStartDate({ ...params, startDate })).not.toBeNull();
    }
  });

  it("tidak error saat tahun di luar jangkauan sedang diketik", () => {
    const startDate = calculateCycleStartDate(999_999, 1, 28);
    expect(
      validateCycleStartDate({ ...params, year: 999_999, startDate })
    ).not.toBeNull();
  });
});

describe("batas siklus pemasukan & transaksi (audit No 24)", () => {
  const february2028 = { year: 2028, monthIndex: 2, startDate: "2028-02-01" };
  const march2028 = { year: 2028, monthIndex: 3, startDate: "2028-03-01" };
  const cycle = resolveMonthCycle(february2028, march2028, 1);

  it("menerima tanggal tepat di awal dan akhir siklus, termasuk 29 Februari", () => {
    expect(isDateWithinMonthCycle("2028-02-01", cycle)).toBe(true);
    expect(isDateWithinMonthCycle("2028-02-29", cycle)).toBe(true);
    expect(isDateWithinMonthCycle(cycle.lastEntryDate, cycle)).toBe(true);
  });

  it("menolak satu hari di luar siklus dan tanggal yang tidak ada", () => {
    expect(isDateWithinMonthCycle("2028-01-31", cycle)).toBe(false);
    expect(isDateWithinMonthCycle("2028-03-02", cycle)).toBe(false);
    expect(isDateWithinMonthCycle("2026-02-29", resolveMonthCycle({ year: 2026, monthIndex: 2 }, null, 1))).toBe(false);
  });
});

describe("getJakartaYear", () => {
  it("memakai tahun WIB walau jam server (UTC) masih tahun lalu (audit U3)", () => {
    // 31 Des 2026 18.00 UTC = 1 Jan 2027 01.00 WIB.
    expect(getJakartaYear(new Date("2026-12-31T18:00:00Z"))).toBe(2027);
    expect(getJakartaYear(new Date("2026-12-31T16:59:59Z"))).toBe(2026);
  });
});
