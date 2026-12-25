import { describe, expect, it } from "bun:test";
import { computeViewportInsets, isKeyboardOpen } from "@/hooks/use-visual-viewport";

/**
 * PLANAUDITUI F1 (M2–M5, K11): drawer dan dialog menempel di atas keyboard memakai angka
 * ini, jadi nilainya harus benar di setiap keadaan dan tidak pernah negatif.
 */
describe("computeViewportInsets", () => {
  it("keyboard tertutup: area terlihat = layout, tanpa sisipan", () => {
    expect(
      computeViewportInsets({ layoutHeight: 800, visualHeight: 800, visualOffsetTop: 0, scale: 1 })
    ).toEqual({ height: 800, top: 0, keyboardInset: 0 });
  });

  it("keyboard terbuka: sisipan = tinggi yang tertutup keyboard", () => {
    expect(
      computeViewportInsets({ layoutHeight: 800, visualHeight: 470, visualOffsetTop: 0, scale: 1 })
    ).toEqual({ height: 470, top: 0, keyboardInset: 330 });
  });

  it("layar digeser browser ke atas: sisipan dikurangi geseran agar drawer tetap pas di atas keyboard", () => {
    expect(
      computeViewportInsets({ layoutHeight: 800, visualHeight: 470, visualOffsetTop: 120, scale: 1 })
    ).toEqual({ height: 470, top: 120, keyboardInset: 210 });
  });

  it("nilai tidak wajar dijepit: tidak ada tinggi atau sisipan negatif", () => {
    expect(
      computeViewportInsets({ layoutHeight: 800, visualHeight: 900, visualOffsetTop: -10, scale: 1 })
    ).toEqual({ height: 800, top: 0, keyboardInset: 0 });
  });

  it("selisih pembulatan 1 px tidak dianggap keyboard", () => {
    expect(
      computeViewportInsets({ layoutHeight: 800, visualHeight: 799.5, visualOffsetTop: 0, scale: 1 })
        .keyboardInset
    ).toBe(0);
  });

  it("cubit-zoom tidak dianggap keyboard: drawer tidak ikut naik", () => {
    expect(
      computeViewportInsets({ layoutHeight: 800, visualHeight: 400, visualOffsetTop: 100, scale: 2 })
    ).toEqual({ height: 800, top: 0, keyboardInset: 0 });
  });
});

/**
 * Footer drawer/dialog (Batal & Simpan) menyingkir hanya saat keyboard virtual benar-benar
 * terbuka, bukan karena bilah kecil keyboard fisik atau toolbar browser.
 */
describe("isKeyboardOpen", () => {
  it("keypad angka dan keyboard huruf dianggap terbuka", () => {
    expect(isKeyboardOpen(260)).toBe(true);
    expect(isKeyboardOpen(330)).toBe(true);
  });

  it("tanpa keyboard atau hanya bilah kecil dianggap tertutup", () => {
    expect(isKeyboardOpen(0)).toBe(false);
    expect(isKeyboardOpen(60)).toBe(false);
    expect(isKeyboardOpen(119)).toBe(false);
  });
});
