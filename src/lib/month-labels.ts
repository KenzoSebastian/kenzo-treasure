/**
 * Singkatan nama bulan Indonesia, satu sumber untuk label grafik (audit No 64).
 *
 * Kenapa file sendiri: sebelumnya `queries/analytics.ts` memakai "Agu" dan
 * `queries/savings-snapshots.ts` memakai "Ags" untuk Agustus, sehingga grafik
 * Analitik dan grafik Kekayaan menulis bulan yang sama secara berbeda. File ini
 * sengaja tanpa dependensi (bukan `month-generator.ts` yang memuat Drizzle) agar
 * aman diimpor dari query server maupun komponen client.
 *
 * Bentuknya = 3 huruf pertama `INDONESIAN_MONTH_NAMES` ("Agustus" → "Agu");
 * kesesuaian itu dijaga unit test.
 */
export const INDONESIAN_SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;
