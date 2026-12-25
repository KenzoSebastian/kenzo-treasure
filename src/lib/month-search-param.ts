/**
 * ==============================================================================
 * Kenzo Treasury — Pembacaan `?month=` Dashboard (audit UI No 58, Keputusan K7)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * `?month=` yang salah dulu diam-diam menampilkan bulan aktif, jadi pengguna
 * mengira sedang melihat bulan yang dia pilih. Keputusan K7: tetap tampilkan bulan
 * aktif, tetapi beri pemberitahuan "Bulan tidak ditemukan, menampilkan bulan aktif".
 *
 * Aturan keamanan:
 * - Format bukan UUID ditolak SEBELUM menyentuh database. Tanpa ini, Postgres
 *   melempar `invalid input syntax for type uuid` dan halaman jatuh ke error.
 * - Bulan yang tidak ada dan bulan milik akun lain memakai pesan yang SAMA,
 *   karena query sudah memfilter `userId`: hasilnya sama-sama "tidak ketemu",
 *   sehingga keberadaan bulan akun lain tidak bocor.
 */

import { z } from "zod";

/** Pesan tunggal untuk semua kasus `?month=` yang tidak bisa dibuka. */
export const MONTH_NOT_FOUND_NOTICE =
  "Bulan tidak ditemukan, menampilkan bulan aktif";

const monthIdSchema = z.string().uuid();

export type MonthSearchParam =
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "candidate"; monthId: string };

/**
 * Membaca nilai mentah `?month=`. Next.js memberi `string[]` bila parameter
 * diulang (`?month=a&month=b`); kasus itu dianggap tidak valid, bukan dipilih salah satu.
 */
export function parseMonthSearchParam(
  raw: string | string[] | undefined
): MonthSearchParam {
  if (raw === undefined) return { kind: "none" };
  if (typeof raw !== "string") return { kind: "invalid" };

  const value = raw.trim();
  if (value === "") return { kind: "none" };

  return monthIdSchema.safeParse(value).success
    ? { kind: "candidate", monthId: value }
    : { kind: "invalid" };
}

/**
 * Pemberitahuan yang ditampilkan di atas dashboard, atau `null`.
 *
 * Hanya muncul bila ada bulan aktif yang menggantikan; tanpa bulan sama sekali,
 * halaman sudah menampilkan ajakan membuat siklus, dan kalimat "menampilkan bulan
 * aktif" justru menyesatkan.
 */
export function getMonthFallbackNotice(input: {
  param: MonthSearchParam;
  requestedMonthFound: boolean;
  hasFallbackMonth: boolean;
}): string | null {
  const { param, requestedMonthFound, hasFallbackMonth } = input;
  if (param.kind === "none" || !hasFallbackMonth) return null;
  if (param.kind === "candidate" && requestedMonthFound) return null;
  return MONTH_NOT_FOUND_NOTICE;
}
