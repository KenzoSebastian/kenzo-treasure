/**
 * Memastikan hasil query halaman benar-benar terbaca sebelum dirender (audit No 8).
 *
 * Kenapa perlu: query di `src/lib/queries/` mengembalikan `{ success: false }` saat database
 * gagal dibaca. Halaman lama lalu memakai nilai cadangan 0, sehingga saldo tampak hilang dan
 * form Pengaturan bisa menimpa nilai asli dengan 0. Dengan melempar error, `error.tsx` segmen
 * dashboard menampilkan kartu "coba muat ulang" dan tidak ada form yang dirender tanpa data.
 *
 * Hanya dipakai saat `userId` sudah pasti ada, karena tanpa sesi kegagalan berarti belum login,
 * bukan database bermasalah.
 */
type LoadResult = { success: true } | { success: false; error: string };

export function assertLoaded(...results: LoadResult[]): void {
  for (const result of results) {
    if (!result.success) {
      throw new Error(result.error || "Gagal memuat data. Coba muat ulang.");
    }
  }
}
