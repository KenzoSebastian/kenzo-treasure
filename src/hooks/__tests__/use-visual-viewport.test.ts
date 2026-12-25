import { describe, expect, it } from "bun:test";
import {
  computeRevealScroll,
  computeViewportInsets,
  isEditableElement,
  isKeyboardOpen,
} from "@/hooks/use-visual-viewport";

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
 * terbuka. Uji HP 25 Des 2026: Safari iOS ikut mengecilkan `innerHeight`, jadi deteksi tidak
 * boleh bergantung pada selisih `innerHeight` dengan area terlihat.
 */
describe("isKeyboardOpen", () => {
  const typing = { baselineHeight: 760, scale: 1, isTouch: true, hasEditableFocus: true };

  it("area terlihat menyusut setinggi keypad angka atau keyboard huruf: terbuka", () => {
    expect(isKeyboardOpen({ ...typing, visualHeight: 500 })).toBe(true);
    expect(isKeyboardOpen({ ...typing, visualHeight: 430 })).toBe(true);
  });

  it("perubahan kecil (toolbar browser, bilah keyboard fisik): tertutup", () => {
    expect(isKeyboardOpen({ ...typing, visualHeight: 760 })).toBe(false);
    expect(isKeyboardOpen({ ...typing, visualHeight: 680 })).toBe(false);
  });

  it("keyboard diturunkan tanpa melepas fokus (Back Android): tertutup", () => {
    expect(isKeyboardOpen({ ...typing, visualHeight: 758 })).toBe(false);
  });

  it("laptop, tanpa kolom fokus, atau sedang cubit-zoom: tidak pernah dianggap keyboard", () => {
    expect(isKeyboardOpen({ ...typing, visualHeight: 430, isTouch: false })).toBe(false);
    expect(isKeyboardOpen({ ...typing, visualHeight: 430, hasEditableFocus: false })).toBe(false);
    expect(isKeyboardOpen({ ...typing, visualHeight: 380, scale: 2 })).toBe(false);
  });
});

describe("isEditableElement", () => {
  const el = (tagName: string, extra: Record<string, unknown> = {}) =>
    ({ tagName, ...extra }) as unknown as Element;

  it("kolom teks, angka, textarea, dan contenteditable memunculkan keyboard", () => {
    expect(isEditableElement(el("INPUT", { type: "text" }))).toBe(true);
    expect(isEditableElement(el("INPUT", { type: "" }))).toBe(true);
    expect(isEditableElement(el("INPUT", { type: "number" }))).toBe(true);
    expect(isEditableElement(el("TEXTAREA"))).toBe(true);
    expect(isEditableElement(el("DIV", { isContentEditable: true }))).toBe(true);
  });

  it("tombol, checkbox, file, dan elemen biasa tidak", () => {
    expect(isEditableElement(el("INPUT", { type: "checkbox" }))).toBe(false);
    expect(isEditableElement(el("INPUT", { type: "file" }))).toBe(false);
    expect(isEditableElement(el("BUTTON"))).toBe(false);
    expect(isEditableElement(el("DIV"))).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });
});

/**
 * Kolom yang sedang diketik (misal "Keterangan Singkat" di bawah drawer) digulir otomatis ke
 * area terlihat setelah keyboard muncul (permintaan Ken, uji HP 25 Des 2026).
 */
describe("computeRevealScroll", () => {
  const area = { containerTop: 100, containerHeight: 300 };

  it("kolom sudah terlihat utuh: tidak digulir", () => {
    expect(computeRevealScroll({ ...area, elementTop: 150, elementHeight: 44 })).toBe(0);
  });

  it("kolom di bawah area terlihat: digulir turun sampai kolom di tengah", () => {
    // Tengah kolom 622, tengah area 250.
    expect(computeRevealScroll({ ...area, elementTop: 600, elementHeight: 44 })).toBe(372);
  });

  it("kolom terpotong di tepi bawah atau atas: tetap dibawa ke tengah", () => {
    expect(computeRevealScroll({ ...area, elementTop: 370, elementHeight: 44 })).toBe(142);
    expect(computeRevealScroll({ ...area, elementTop: 80, elementHeight: 44 })).toBe(-148);
  });
});
