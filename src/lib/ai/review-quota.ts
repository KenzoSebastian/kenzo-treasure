/**
 * ==============================================================================
 * Kenzo Treasury — Batas Pemakaian Evaluasi AI (audit No 30, Keputusan K3)
 * ==============================================================================
 *
 * Setiap evaluasi memanggil Gemini memakai API key pemilik aplikasi, jadi pemakaiannya
 * dibatasi per pengguna per hari kalender WIB. Hitungannya disimpan di
 * `users.ai_review_count` untuk tanggal WIB `users.ai_review_window_start`, dan dinaikkan
 * secara atomik oleh `generateMonthlyReview`.
 */

/** Maksimal evaluasi Gemini per pengguna per hari WIB. */
export const AI_REVIEW_DAILY_LIMIT = 5;

/** Plafon percobaan panggilan provider per pengguna per hari WIB (menjaga biaya retry invalid). */
export const AI_REVIEW_DAILY_PROVIDER_ATTEMPTS = 15;

const providerAttempts = new Map<string, { day: string; count: number }>();

const DAY_MS = 24 * 60 * 60 * 1000;
/** WIB = UTC+7 sepanjang tahun (tanpa daylight saving), jadi selisihnya tetap. */
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Menghitung satu percobaan panggilan ke provider AI dalam batas harian per proses.
 * Mengembalikan `false` jika batas percobaan sudah tercapai untuk hari WIB `day`.
 */
export function consumeAiProviderAttempt(userId: string, day: string): boolean {
  if (providerAttempts.size > 1000) {
    for (const [key, entry] of providerAttempts.entries()) {
      if (entry.day !== day) {
        providerAttempts.delete(key);
      }
    }
  }

  const current = providerAttempts.get(userId);
  if (!current || current.day !== day) {
    providerAttempts.set(userId, { day, count: 1 });
    return true;
  }

  if (current.count >= AI_REVIEW_DAILY_PROVIDER_ATTEMPTS) {
    return false;
  }

  providerAttempts.set(userId, { day, count: current.count + 1 });
  return true;
}

/** Menghapus cache hitungan percobaan provider di memori (khusus isolasi pengujian). */
export function resetAiProviderAttempts(): void {
  providerAttempts.clear();
}

/** Sisa waktu sampai kuota pulih pukul 00.00 WIB, misalnya "3 jam 12 menit". */
export function describeTimeUntilQuotaReset(now: Date = new Date()): string {
  const msIntoWibDay = (now.getTime() + WIB_OFFSET_MS) % DAY_MS;
  // Dibulatkan ke atas agar tidak pernah menulis "0 menit" sebelum kuota benar-benar pulih.
  const totalMinutes = Math.ceil((DAY_MS - msIntoWibDay) / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} menit`;
  if (minutes === 0) return `${hours} jam`;
  return `${hours} jam ${minutes} menit`;
}

/** Pesan penolakan saat kuota hari ini sudah habis. */
export function quotaExceededMessage(now: Date = new Date()): string {
  return `Batas evaluasi AI hari ini sudah tercapai (${AI_REVIEW_DAILY_LIMIT} kali). Coba lagi dalam ${describeTimeUntilQuotaReset(now)}.`;
}

/** Pesan penolakan saat percobaan gagal ke provider melebihi batas harian. */
export function providerAttemptLimitMessage(now: Date = new Date()): string {
  return `Terlalu banyak percobaan Evaluasi AI yang gagal hari ini. Coba lagi dalam ${describeTimeUntilQuotaReset(now)}.`;
}
