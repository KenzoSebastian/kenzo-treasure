/**
 * Penyimpanan persetujuan eksplisit per pengguna sebelum mengirim ringkasan anggaran
 * ke Google Gemini pada fitur Evaluasi AI (audit No 14, Keputusan K3).
 */

const CONSENT_KEY_PREFIX = "kenzo:ai-review-consent";

export const AI_DISCLOSED_DATA_ITEMS = [
  "Nama siklus bulan berjalan (misal: Desember 2026)",
  "Total pemasukan, total pengeluaran, dan selisih kas bersih siklus",
  "Skor disiplin anggaran yang dihitung di server sebelum analisis AI",
  "Daftar pos anggaran: nama pos, kelompok, target anggaran, dan total terpakai",
] as const;

export const AI_NOT_SENT_SUMMARY =
  "Catatan transaksi individu, keterangan belanja, saldo tabungan/wishlist, email, dan ID pengguna tidak dikirim ke Google Gemini.";

type ConsentStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): ConsentStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function aiReviewConsentKey(userId: string): string {
  return `${CONSENT_KEY_PREFIX}:${userId}`;
}

export function hasAiReviewConsent(
  userId?: string,
  storage: ConsentStorage | null = browserStorage()
): boolean {
  if (!userId || !storage) return false;
  try {
    return storage.getItem(aiReviewConsentKey(userId)) === "accepted";
  } catch {
    return false;
  }
}

export function grantAiReviewConsent(
  userId?: string,
  storage: ConsentStorage | null = browserStorage()
): boolean {
  if (!userId || !storage) return false;
  try {
    storage.setItem(aiReviewConsentKey(userId), "accepted");
    return true;
  } catch {
    return false;
  }
}

export function revokeAiReviewConsent(
  userId?: string,
  storage: ConsentStorage | null = browserStorage()
): void {
  if (!userId || !storage) return;
  try {
    storage.removeItem(aiReviewConsentKey(userId));
  } catch {
    // Abaikan jika penyimpanan diblokir browser
  }
}
