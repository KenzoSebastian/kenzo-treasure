/**
 * ==============================================================================
 * Kenzo Treasury — Deteksi Milestone Setoran Wishlist (audit UI No 56, Keputusan K8)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Dulu confetti "Milestone tercapai" menyala di SETIAP setoran selama progres
 * ≥ 50%, sehingga setoran rutin dari 60% ke 70% terasa seperti perayaan palsu.
 * Keputusan K8: confetti hanya muncul saat setoran MELEWATI 50% (sebelumnya
 * di bawah, sesudahnya ≥ 50%) dan saat dana mencapai 100%.
 *
 * Perbandingan memakai nominal bulat, bukan persen yang sudah dibulatkan: 49,6%
 * dibulatkan jadi 50%, padahal secara uang belum setengah. `savedAmount * 2 <
 * targetAmount` setara "< 50%" tanpa pecahan.
 *
 * Pemanggil sebaiknya menghitung `savedBefore` dari hasil server dikurangi nominal
 * setoran (bukan dari props kartu), agar dua setoran beruntun sebelum
 * `router.refresh()` selesai tidak memicu milestone yang sama dua kali.
 */

export type WishlistMilestoneCrossing = "halfway" | "completed";

export interface WishlistMilestoneInput {
  targetAmount: number;
  savedBefore: number;
  savedAfter: number;
}

/**
 * Milestone yang dilewati oleh satu setoran, atau `null` bila tidak ada.
 * `completed` menang atas `halfway` bila satu setoran melompati keduanya.
 */
export function getWishlistMilestoneCrossing({
  targetAmount,
  savedBefore,
  savedAfter,
}: WishlistMilestoneInput): WishlistMilestoneCrossing | null {
  if (targetAmount <= 0 || savedAfter <= savedBefore) return null;

  if (savedBefore < targetAmount && savedAfter >= targetAmount) {
    return "completed";
  }
  if (savedBefore * 2 < targetAmount && savedAfter * 2 >= targetAmount) {
    return "halfway";
  }
  return null;
}
