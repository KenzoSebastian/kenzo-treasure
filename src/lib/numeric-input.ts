/**
 * ==============================================================================
 * Kenzo Treasury — Helper Kolom Angka Bulat (Tenor, dsb.) (audit UI No 37)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Kolom `type="number"` sulit diketik ulang di HP maupun laptop: menghapus "12"
 * lalu mengetik "24" bisa menghasilkan "0", "024", atau "124" karena nilai kosong
 * langsung dipaksa jadi angka (0 atau 1) di setiap ketukan. Polanya sekarang sama
 * dengan kolom nominal: nilai disimpan sebagai TEKS selama diketik (`type="text"` +
 * `inputMode="numeric"`), dan baru diubah ke angka saat validasi/submit.
 *
 * - `sanitizeDigitInput`: dipanggil di `onChange`; hanya menyisakan digit, membuang
 *   nol di depan, dan membatasi panjang. Kolom kosong tetap kosong (`""`), bukan 0.
 * - `parseTenorMonths`: dipanggil saat submit; `null` bila kosong/0 sehingga form
 *   bisa menampilkan pesan, bukan diam-diam memakai 1 bulan seperti dulu.
 *
 * Batas atas sengaja TIDAK divalidasi: form memakai `noValidate`, jadi atribut
 * `max={360}` lama tidak pernah berlaku, dan tenor hasil hitung otomatis
 * (Total ÷ Cicilan) bisa sah melebihi 360. Ketikan manual dibatasi 4 digit, cukup untuk tenor
 * hasil hitung otomatis (misal 1200 bulan) tanpa terpotong saat diketik ulang (temuan review).
 */

/** Panjang maksimal ketikan manual kolom tenor (bulan). */
export const TENOR_MONTHS_MAX_DIGITS = 4;

/** Pesan validasi tenor yang dipakai bersama form cicilan dan onboarding. */
export const TENOR_MONTHS_ERROR = "Tenor pelunasan wajib diisi minimal 1 bulan";

/**
 * Membersihkan ketikan kolom angka bulat.
 *
 * Nol di depan dibuang agar "024" tidak pernah muncul; konsekuensinya mengetik "0"
 * saja menghasilkan kolom kosong, yang memang bukan tenor sah.
 *
 * @example sanitizeDigitInput("1a2", 3) // "12"
 * @example sanitizeDigitInput("024", 3) // "24"
 * @example sanitizeDigitInput("", 3) // ""
 */
export function sanitizeDigitInput(value: string, maxLength: number): string {
  return value.replace(/\D/g, "").replace(/^0+/, "").slice(0, maxLength);
}

/**
 * Mengubah teks tenor menjadi jumlah bulan, atau `null` bila tidak sah.
 *
 * @example parseTenorMonths("24") // 24
 * @example parseTenorMonths("") // null
 * @example parseTenorMonths("0") // null
 */
export function parseTenorMonths(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const months = Number(trimmed);
  if (!Number.isSafeInteger(months) || months < 1) return null;
  return months;
}
