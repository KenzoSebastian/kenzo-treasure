/**
 * ==============================================================================
 * Kenzo Treasury — Escape Sel CSV untuk Ekspor Data
 * ==============================================================================
 *
 * File ekspor dibuka di Excel, Numbers, atau Google Sheets. Keterangan transaksi dan nama
 * pos diketik pengguna, jadi bisa berisi teks seperti `=HYPERLINK("http://…")` yang
 * dijalankan sebagai rumus saat file dibuka (CSV/formula injection, audit No 51).
 */

/** Awalan yang membuat aplikasi spreadsheet membaca isi sel sebagai rumus. */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Mengubah satu nilai menjadi sel CSV yang aman:
 * - Teks yang diawali `=`, `+`, `-`, `@`, tab, atau carriage return diberi awalan `'`
 *   sehingga dibaca sebagai teks. Satu karakter saja (misal `-` sebagai pengganti data
 *   kosong) tidak bisa menjadi rumus, jadi dibiarkan.
 * - Angka tidak diubah: nominal tetap terbaca sebagai angka, termasuk yang negatif.
 * - Sel yang memuat koma, tanda kutip, atau baris baru dibungkus tanda kutip (RFC 4180).
 */
export function escapeCsvCell(
  value: string | number | boolean | null | undefined
): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (typeof value === "string" && str.length > 1 && FORMULA_PREFIX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
