"use client";

import * as React from "react";

/**
 * ==============================================================================
 * Kenzo Treasury — Ukuran Area Layar yang Benar-Benar Terlihat (PLANAUDITUI F1, K11)
 * ==============================================================================
 *
 * Keyboard HP tidak mengecilkan `100dvh` maupun posisi `position: fixed`: Safari iOS dan
 * Chrome Android (mode bawaan `resizes-visual`) hanya mengecilkan *visual viewport*.
 * Akibatnya drawer dan dialog yang menempel di bawah/tengah layar tertutup keyboard.
 *
 * Sebelumnya drawer mengandalkan pengatur keyboard bawaan `vaul`, yang menyimpan saklar
 * "keyboard terbuka/tertutup" dan membaliknya setiap tinggi layar berubah > 60 px. Saklar
 * itu bisa terbalik (pindah keyboard angka → huruf) dan basi sampai halaman di-refresh.
 *
 * Hook ini tidak menyimpan status apa pun: setiap event `visualViewport` menghitung ulang
 * tiga variabel CSS di `<html>` dari ukuran saat itu juga, sehingga tidak ada nilai yang
 * bisa tertinggal setelah keyboard ditutup.
 *
 * | Variabel                 | Arti                                                       |
 * |--------------------------|------------------------------------------------------------|
 * | `--app-viewport-height`  | Tinggi area yang terlihat (di atas keyboard)               |
 * | `--app-viewport-top`     | Jarak area terlihat dari atas layout (Safari iOS menggeser layar) |
 * | `--app-keyboard-inset`   | Tinggi bagian bawah layout yang tertutup keyboard          |
 *
 * Selain itu `<html data-keyboard="open">` dipasang selama keyboard virtual terbuka. Footer
 * drawer dan dialog (tombol Batal/Simpan) memakainya untuk menyingkir, sehingga ruang di atas
 * keyboard dipakai penuh untuk kolom isian, lalu muncul lagi setelah keyboard ditutup.
 *
 * Tanpa `visualViewport` (browser lama) variabel tidak diisi, sehingga CSS pemakai jatuh
 * ke nilai cadangannya (`100dvh` / `0px`) dan perilakunya sama seperti sebelum hook ada.
 */

export interface ViewportMeasurements {
  /** `window.innerHeight`: tinggi layout viewport, tidak ikut mengecil saat keyboard muncul. */
  layoutHeight: number;
  /** `visualViewport.height`: tinggi area yang terlihat. */
  visualHeight: number;
  /** `visualViewport.offsetTop`: geseran area terlihat dari atas layout viewport. */
  visualOffsetTop: number;
  /** `visualViewport.scale`: > 1 berarti pengguna sedang cubit-zoom. */
  scale: number;
}

export interface ViewportInsets {
  height: number;
  top: number;
  keyboardInset: number;
}

/** Selisih kecil (toolbar browser, pembulatan) yang tidak dianggap keyboard. */
const KEYBOARD_THRESHOLD_PX = 1;

/**
 * Batas bawah tinggi yang dianggap keyboard virtual. Keyboard HP paling pendek (keypad angka)
 * sekitar 200–260 px; bilah kecil di atas keyboard fisik/iPad sekitar 50–70 px tidak dihitung.
 */
const KEYBOARD_OPEN_MIN_PX = 120;

/** `true` bila sisipan bawah cukup tinggi untuk dianggap keyboard virtual yang terbuka. */
export function isKeyboardOpen(keyboardInset: number): boolean {
  return keyboardInset >= KEYBOARD_OPEN_MIN_PX;
}

/**
 * Menghitung variabel viewport dari ukuran mentah browser. Fungsi murni agar bisa
 * di-unit-test tanpa browser.
 *
 * Saat cubit-zoom (`scale` > 1) area terlihat ikut mengecil walau tidak ada keyboard.
 * Elemen `fixed` ikut membesar bersama halaman, jadi tidak perlu digeser: kembalikan
 * ukuran layout penuh tanpa sisipan keyboard.
 */
export function computeViewportInsets({
  layoutHeight,
  visualHeight,
  visualOffsetTop,
  scale,
}: ViewportMeasurements): ViewportInsets {
  const safeLayout = Math.max(0, layoutHeight);
  if (scale > 1.01) {
    return { height: safeLayout, top: 0, keyboardInset: 0 };
  }

  const height = Math.max(0, Math.min(visualHeight, safeLayout));
  const top = Math.max(0, visualOffsetTop);
  const hidden = safeLayout - height - top;
  return {
    height,
    top,
    keyboardInset: hidden > KEYBOARD_THRESHOLD_PX ? Math.round(hidden) : 0,
  };
}

const CSS_VARS = {
  height: "--app-viewport-height",
  top: "--app-viewport-top",
  keyboardInset: "--app-keyboard-inset",
} as const;

/**
 * Memasang pendengar `visualViewport` sekali untuk seluruh aplikasi dan menulis variabel
 * CSS di `document.documentElement`. Pembaruan digabung per frame animasi agar tidak
 * memicu layout berulang selama keyboard beranimasi.
 */
export function useVisualViewportVars(): void {
  React.useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const root = document.documentElement;
    let frame = 0;

    const apply = () => {
      frame = 0;
      const insets = computeViewportInsets({
        layoutHeight: window.innerHeight,
        visualHeight: viewport.height,
        visualOffsetTop: viewport.offsetTop,
        scale: viewport.scale,
      });
      root.style.setProperty(CSS_VARS.height, `${insets.height}px`);
      root.style.setProperty(CSS_VARS.top, `${insets.top}px`);
      root.style.setProperty(CSS_VARS.keyboardInset, `${insets.keyboardInset}px`);
      if (isKeyboardOpen(insets.keyboardInset)) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(apply);
    };

    apply();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    // Rotasi layar dan toolbar browser mengubah tinggi layout, bukan hanya area terlihat.
    window.addEventListener("resize", schedule);

    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      for (const name of Object.values(CSS_VARS)) root.style.removeProperty(name);
      delete root.dataset.keyboard;
    };
  }, []);
}

/** Komponen tanpa tampilan untuk memasang `useVisualViewportVars` dari Server Component. */
export function VisualViewportSync(): null {
  useVisualViewportVars();
  return null;
}
