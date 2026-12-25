"use client";

import * as React from "react";
import { prefersTouchInput } from "@/lib/overlay-guards";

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
 * Batas bawah penyusutan area terlihat yang dianggap keyboard virtual. Keyboard HP paling
 * pendek (keypad angka) sekitar 200–260 px; perubahan toolbar browser dan bilah kecil di atas
 * keyboard fisik/iPad sekitar 50–90 px tidak dihitung.
 */
const KEYBOARD_OPEN_MIN_PX = 120;

export interface KeyboardSignals {
  /** Tinggi area terlihat terbesar yang tercatat pada lebar layar saat ini (tanpa keyboard). */
  baselineHeight: number;
  visualHeight: number;
  scale: number;
  /** Perangkat ber-pointer jari; keyboard virtual tidak ada di laptop/desktop. */
  isTouch: boolean;
  /** Ada kolom ketik yang sedang fokus; keyboard virtual hanya muncul untuk kolom seperti itu. */
  hasEditableFocus: boolean;
}

/**
 * Keyboard virtual dianggap terbuka bila area terlihat menyusut ≥ 120 px dibanding tinggi
 * tanpa keyboard, di perangkat sentuh, saat kolom ketik fokus.
 *
 * Dibandingkan dengan tinggi terbesar yang pernah tercatat, bukan dengan `innerHeight`,
 * karena tidak semua browser sama: ada yang hanya mengecilkan *visual viewport*
 * (`innerHeight` tetap), ada juga yang ikut mengecilkan layout (`innerHeight` turun bersama
 * keyboard, seperti Safari iOS di uji HP Ken 25 Des 2026). Area terlihat selalu menyusut di
 * keduanya. Syarat fokus mencegah jendela desktop yang diperkecil dianggap keyboard.
 * Keyboard yang diturunkan tanpa melepas fokus (tombol Back Android) tetap terdeteksi
 * tertutup karena area terlihat kembali penuh.
 */
export function isKeyboardOpen({
  baselineHeight,
  visualHeight,
  scale,
  isTouch,
  hasEditableFocus,
}: KeyboardSignals): boolean {
  if (!isTouch || !hasEditableFocus || scale > 1.01) return false;
  return baselineHeight - visualHeight >= KEYBOARD_OPEN_MIN_PX;
}

/** Jenis `<input>` yang tidak memunculkan keyboard virtual. */
const NON_TEXT_INPUT_TYPES = new Set([
  "button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit",
]);

/** `true` untuk elemen yang memunculkan keyboard saat fokus (kolom teks, textarea, contenteditable). */
export function isEditableElement(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const type = ((element as HTMLInputElement).type || "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return (element as HTMLElement).isContentEditable === true;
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

export interface RevealMeasurements {
  containerTop: number;
  containerHeight: number;
  elementTop: number;
  elementHeight: number;
  /** Jarak aman dari tepi atas/bawah area scroll. */
  margin?: number;
}

/**
 * Selisih scroll (px) agar kolom yang sedang diketik terlihat di area scroll drawer/dialog.
 * `0` bila kolom sudah terlihat utuh (dengan jarak aman), supaya pindah antar-kolom yang
 * sama-sama terlihat tidak membuat isi melompat. Selain itu kolom dibawa ke tengah area.
 */
export function computeRevealScroll({
  containerTop,
  containerHeight,
  elementTop,
  elementHeight,
  margin = 16,
}: RevealMeasurements): number {
  const visibleTop = containerTop + margin;
  const visibleBottom = containerTop + containerHeight - margin;
  if (elementTop >= visibleTop && elementTop + elementHeight <= visibleBottom) return 0;
  return Math.round(elementTop + elementHeight / 2 - (containerTop + containerHeight / 2));
}

/** Kontainer drawer/dialog tempat kolom isian perlu dibawa ke area terlihat. */
const OVERLAY_SELECTOR = `[data-slot="drawer-content"], [data-slot="dialog-content"]`;

/** Leluhur terdekat (masih di dalam `boundary`) yang benar-benar bisa di-scroll vertikal. */
function findScrollContainer(element: HTMLElement, boundary: Element): HTMLElement | null {
  let node = element.parentElement;
  while (node && boundary.contains(node)) {
    const { overflowY } = window.getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Menggulir area isi drawer/dialog supaya kolom yang sedang diketik tidak tertutup keyboard
 * (permintaan Ken, uji HP 25 Des 2026: kolom "Keterangan Singkat" di bagian bawah harus
 * di-scroll manual untuk melihat ketikan). Hanya kontainer scroll di dalam drawer/dialog yang
 * digeser; dokumen tidak di-scroll agar halaman di belakang tidak ikut bergeser.
 */
function revealFocusedField(): void {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || !isEditableElement(element)) return;
  const overlay = element.closest(OVERLAY_SELECTOR);
  if (!overlay) return;
  const container = findScrollContainer(element, overlay);
  if (!container) return;

  // Batasi ke bagian kontainer yang benar-benar terlihat di atas keyboard. Dialog di layar
  // ≥ 640 px tetap di tengah layout, jadi sebagian kontainernya bisa berada di balik keyboard
  // (temuan review: HP landscape/tablet).
  const containerRect = container.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  const viewport = window.visualViewport;
  const visibleTop = Math.max(containerRect.top, viewport?.offsetTop ?? containerRect.top);
  const visibleBottom = Math.min(
    containerRect.bottom,
    viewport ? viewport.offsetTop + viewport.height : containerRect.bottom
  );
  if (visibleBottom <= visibleTop) return;
  const delta = computeRevealScroll({
    containerTop: visibleTop,
    containerHeight: visibleBottom - visibleTop,
    elementTop: elementRect.top,
    elementHeight: elementRect.height,
  });
  if (delta === 0) return;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  container.scrollBy({ top: delta, behavior: reduceMotion ? "auto" : "smooth" });
}

/**
 * Jeda sebelum menggulir: tunggu keyboard dan drawer selesai berubah ukuran. Setiap perubahan
 * tinggi berikutnya menunda ulang, jadi guliran terjadi sekali setelah ukurannya tenang.
 */
const REVEAL_DELAY_MS = 150;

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
    // Tinggi area terlihat tanpa keyboard, per lebar layar (dicatat ulang saat HP diputar).
    // Dicatat per lebar agar memutar HP bolak-balik tidak menghapus acuan orientasi lain.
    const baselines = new Map<number, number>([[window.innerWidth, viewport.height]]);
    // Status sebelumnya, untuk tahu kapan kolom aktif perlu dibawa ke area terlihat.
    let wasKeyboardOpen = false;
    let lastFocused: Element | null = null;
    let lastVisualHeight = viewport.height;
    let revealTimer = 0;

    const apply = () => {
      frame = 0;
      if (viewport.scale <= 1.01) {
        const width = window.innerWidth;
        // Orientasi baru yang pertama kali terlihat saat keyboard mungkin terbuka: `innerHeight`
        // (tidak ikut menyusut di Chrome Android) adalah perkiraan tinggi tanpa keyboard yang
        // lebih baik. Di browser yang ikut menyusut, deteksi pulih setelah keyboard ditutup sekali.
        const seen = baselines.get(width) ?? Math.max(viewport.height, window.innerHeight);
        baselines.set(width, Math.max(seen, viewport.height));
      }
      const insets = computeViewportInsets({
        layoutHeight: window.innerHeight,
        visualHeight: viewport.height,
        visualOffsetTop: viewport.offsetTop,
        scale: viewport.scale,
      });
      root.style.setProperty(CSS_VARS.height, `${insets.height}px`);
      root.style.setProperty(CSS_VARS.top, `${insets.top}px`);
      root.style.setProperty(CSS_VARS.keyboardInset, `${insets.keyboardInset}px`);
      const keyboardOpen = isKeyboardOpen({
        baselineHeight: baselines.get(window.innerWidth) ?? viewport.height,
        visualHeight: viewport.height,
        scale: viewport.scale,
        isTouch: prefersTouchInput(),
        hasEditableFocus: isEditableElement(document.activeElement),
      });
      if (keyboardOpen) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;

      // Gulir ulang hanya saat keyboard baru terbuka, pindah kolom, atau tinggi keyboard
      // berubah (keypad angka → huruf). Geseran/scroll biasa tidak memicu, supaya tidak
      // melawan pengguna yang sedang menggulir sendiri.
      const focused = document.activeElement;
      if (
        keyboardOpen &&
        (!wasKeyboardOpen || focused !== lastFocused || viewport.height !== lastVisualHeight)
      ) {
        window.clearTimeout(revealTimer);
        revealTimer = window.setTimeout(revealFocusedField, REVEAL_DELAY_MS);
      }
      wasKeyboardOpen = keyboardOpen;
      lastFocused = focused;
      lastVisualHeight = viewport.height;
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(apply);
    };

    apply();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    // Rotasi layar dan toolbar browser mengubah tinggi layout, bukan hanya area terlihat.
    window.addEventListener("resize", schedule);
    // Fokus pindah/lepas (misal tombol Selesai di keyboard) mengubah status keyboard.
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    // Halaman yang dipulihkan dari bfcache (geser kembali iOS) dihitung ulang, supaya tanda
    // keyboard tidak tertinggal tanpa keyboard.
    window.addEventListener("pageshow", schedule);

    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      window.clearTimeout(revealTimer);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      window.removeEventListener("pageshow", schedule);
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
