/**
 * ==============================================================================
 * Kenzo Treasury — Batas Nominal Uang Bersama (audit No 20, Keputusan K6)
 * ==============================================================================
 *
 * Kolom uang di database bertipe `integer` (maks 2.147.483.647). Tanpa batas di skema,
 * nominal sebesar itu lolos validasi lalu ditolak database dengan pesan umum, dan transaksi
 * offline-nya terus dikirim ulang. Batas dibulatkan ke Rp 2 miliar agar pesannya mudah dibaca
 * dan masih menyisakan ruang di bawah batas kolom.
 */

export const MAX_RUPIAH_AMOUNT = 2_000_000_000;
export const MAX_RUPIAH_MESSAGE = "Nominal maksimal Rp 2 miliar";
