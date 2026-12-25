/**
 * Penjaga bersama untuk dialog dan drawer (PLANAUDITUI F1).
 *
 * - No 34: menyentuh toast Sonner (misal tombol "Batal") dianggap Radix sebagai klik di luar
 *   dialog dan langsung menutup form yang sedang diisi. Toast ada di portal terpisah dengan
 *   atribut `data-sonner-toaster`, jadi event dari sana diabaikan.
 * - K13: di layar sentuh, memfokuskan kolom isian secara otomatis memunculkan keyboard di
 *   tengah animasi buka. `prefersTouchInput` dipakai untuk mematikan fokus otomatis itu.
 */

/** `true` bila event "di luar" dialog berasal dari dalam toast Sonner. */
export function isFromToast(event: Event): boolean {
  const target = event.target;
  return target instanceof Element && target.closest("[data-sonner-toaster]") !== null;
}

/** `true` di perangkat yang pointer utamanya jari (HP/tablet). Selalu `false` saat SSR. */
export function prefersTouchInput(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
}
