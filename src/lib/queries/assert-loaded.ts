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

/**
 * Melempar error bila sesi gagal dibaca karena database (`retryable`), bukan karena belum login.
 * Tanpa ini `userId` menjadi `undefined` dan halaman melewati `assertLoaded`, sehingga saldo
 * kembali tampil Rp 0 dan form Pengaturan bisa disimpan dengan nilai cadangan.
 */
export function assertSessionReadable(
  session: { success: true } | { success: false; error: string; retryable?: boolean }
): void {
  if (!session.success && session.retryable) {
    throw new Error(session.error || "Gagal membaca sesi pengguna. Coba muat ulang.");
  }
}
