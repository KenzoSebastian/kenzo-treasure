import { describe, expect, it } from "bun:test";
import { parseTenorMonths, sanitizeDigitInput } from "@/lib/numeric-input";
import { getWishlistMilestoneCrossing } from "@/lib/wishlist-milestone";
import {
  getMonthFallbackNotice,
  MONTH_NOT_FOUND_NOTICE,
  parseMonthSearchParam,
} from "@/lib/month-search-param";

describe("sanitizeDigitInput (No 37)", () => {
  it("kolom kosong tetap kosong, bukan 0", () => {
    expect(sanitizeDigitInput("", 3)).toBe("");
  });

  it("menghapus 12 lalu mengetik 24 menghasilkan 24, bukan 024 atau 124", () => {
    // Simulasi ketukan dari "12": hapus dua kali → "", lalu ketik "2" → "24"
    expect(sanitizeDigitInput("1", 3)).toBe("1");
    let value = sanitizeDigitInput("", 3);
    expect(value).toBe("");
    value = sanitizeDigitInput(`${value}2`, 3);
    value = sanitizeDigitInput(`${value}4`, 3);
    expect(value).toBe("24");
  });

  it("membuang karakter non-digit, nol di depan, dan memotong panjang", () => {
    expect(sanitizeDigitInput("1a2", 3)).toBe("12");
    expect(sanitizeDigitInput("024", 3)).toBe("24");
    expect(sanitizeDigitInput("0", 3)).toBe("");
    expect(sanitizeDigitInput("12345", 3)).toBe("123");
    expect(sanitizeDigitInput("-5", 3)).toBe("5");
  });
});

describe("parseTenorMonths (No 37)", () => {
  it("menerima angka bulat ≥ 1, termasuk tenor hitung otomatis di atas 360", () => {
    expect(parseTenorMonths("1")).toBe(1);
    expect(parseTenorMonths("24")).toBe(24);
    expect(parseTenorMonths("480")).toBe(480);
  });

  it("menolak kosong, 0, dan bukan angka bulat", () => {
    expect(parseTenorMonths("")).toBeNull();
    expect(parseTenorMonths("0")).toBeNull();
    expect(parseTenorMonths("1.5")).toBeNull();
    expect(parseTenorMonths("abc")).toBeNull();
  });
});

describe("getWishlistMilestoneCrossing (No 56, Keputusan K8)", () => {
  const targetAmount = 1_000_000;

  it("tepat 50% dari bawah 50% memicu halfway", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 400_000, savedAfter: 500_000 })
    ).toBe("halfway");
  });

  it("dari 49% ke 51% memicu halfway", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 490_000, savedAfter: 510_000 })
    ).toBe("halfway");
  });

  it("dari 60% ke 70% tidak memicu apa pun", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 600_000, savedAfter: 700_000 })
    ).toBeNull();
  });

  it("dari tepat 50% ke 60% tidak memicu lagi", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 500_000, savedAfter: 600_000 })
    ).toBeNull();
  });

  it("49,6% (dibulatkan 50%) tetap dianggap di bawah setengah", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 496_000, savedAfter: 500_000 })
    ).toBe("halfway");
  });

  it("mencapai 100% memicu completed", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 800_000, savedAfter: 1_000_000 })
    ).toBe("completed");
  });

  it("satu setoran dari 0% langsung lunas memicu completed, bukan halfway", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 0, savedAfter: 1_000_000 })
    ).toBe("completed");
  });

  it("di bawah 50% sebelum dan sesudah tidak memicu apa pun", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 100_000, savedAfter: 300_000 })
    ).toBeNull();
  });

  it("target 0 atau saldo tidak naik tidak memicu apa pun", () => {
    expect(
      getWishlistMilestoneCrossing({ targetAmount: 0, savedBefore: 0, savedAfter: 100 })
    ).toBeNull();
    expect(
      getWishlistMilestoneCrossing({ targetAmount, savedBefore: 600_000, savedAfter: 400_000 })
    ).toBeNull();
  });
});

describe("parseMonthSearchParam & getMonthFallbackNotice (No 58, Keputusan K7)", () => {
  const validId = "3f2b8c1e-7d4a-4b9e-9c1a-2e5f6a7b8c9d";

  it("tanpa parameter atau parameter kosong dianggap none", () => {
    expect(parseMonthSearchParam(undefined)).toEqual({ kind: "none" });
    expect(parseMonthSearchParam("")).toEqual({ kind: "none" });
    expect(parseMonthSearchParam("   ")).toEqual({ kind: "none" });
  });

  it("UUID sah menjadi kandidat yang perlu dicek ke database", () => {
    expect(parseMonthSearchParam(validId)).toEqual({ kind: "candidate", monthId: validId });
  });

  it("format salah dan parameter ganda ditolak sebelum query", () => {
    expect(parseMonthSearchParam("abc")).toEqual({ kind: "invalid" });
    expect(parseMonthSearchParam("1; drop table months")).toEqual({ kind: "invalid" });
    expect(parseMonthSearchParam([validId, validId])).toEqual({ kind: "invalid" });
  });

  it("pesan sama untuk format salah dan bulan tidak ketemu (termasuk milik akun lain)", () => {
    const invalidNotice = getMonthFallbackNotice({
      param: { kind: "invalid" },
      requestedMonthFound: false,
      hasFallbackMonth: true,
    });
    const notFoundNotice = getMonthFallbackNotice({
      param: { kind: "candidate", monthId: validId },
      requestedMonthFound: false,
      hasFallbackMonth: true,
    });
    expect(invalidNotice).toBe(MONTH_NOT_FOUND_NOTICE);
    expect(notFoundNotice).toBe(MONTH_NOT_FOUND_NOTICE);
  });

  it("tidak ada pemberitahuan bila bulan ketemu, tanpa parameter, atau tanpa bulan aktif", () => {
    expect(
      getMonthFallbackNotice({
        param: { kind: "candidate", monthId: validId },
        requestedMonthFound: true,
        hasFallbackMonth: true,
      })
    ).toBeNull();
    expect(
      getMonthFallbackNotice({ param: { kind: "none" }, requestedMonthFound: false, hasFallbackMonth: true })
    ).toBeNull();
    expect(
      getMonthFallbackNotice({ param: { kind: "invalid" }, requestedMonthFound: false, hasFallbackMonth: false })
    ).toBeNull();
  });
});
