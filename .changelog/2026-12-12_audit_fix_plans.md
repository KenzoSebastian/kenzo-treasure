---
date: 2026-12-12
time: "21:58 WIB"
timezone: Asia/Jakarta
task: Menyusun 4 plan perbaikan hasil audit codebase dan cek hak akses Data API di DB asli
prompt: "1. semuanya, kita buat plannya dulu, tapi kita bikin pisah2 agar lebih spesifik mungkin 3-4 plan 2. apus aja dulu 3. bolehh"
author: Claude Code
status: PROPOSED — menunggu approval plan oleh Kenzo
---

# Changelog — 4 Plan Perbaikan Audit Codebase

## Ringkasan

1. **Cek nomor 12 di DB asli (read-only, atas izin Kenzo):** transaksi `READ ONLY`, tidak ada yang diubah. Hasil: peran `anon` dan `authenticated` punya hak penuh di 11 tabel `public`, default privileges ikut memberi hak penuh untuk objek baru, dan policy `incomes`, `transactions`, `wishlist_allocations` hanya memeriksa `user_id`. Aplikasi tidak memakai Data API untuk tabel, jadi hak itu aman dicabut. Celah nomor 12 terbukti nyata.
2. **64 temuan audit dibagi ke 4 plan bermode ORKESTRASI** (dipilih Kenzo), masing-masing dengan keputusan kunci, tabel gelombang, pelaksana per fase (semua `claudeAgent/claude-opus-5-5` atas pilihan Kenzo; lead Claude Code, worker dan reviewer subagent Claude baru), risiko, dan Definition of Done.
3. **Keputusan Kenzo yang sudah dicatat:** nomor 9 dihapus (PLANAUDITLANDING K1); React Query dan paket `cn` dihapus, pola data tetap Server Components + Server Actions, PRD dirapikan (PLANAUDITUI K5).
4. **Keputusan lama yang dijaga:** `autoComplete="off"` di halaman auth (Checkpoint 4, disetujui 1 Des 2026) tidak dibalik tanpa instruksi (PLANAUDITUI K10).

## Berkas yang Berubah

| Berkas | Perubahan |
|---|---|
| `[CREATED] docs/plans/PLANAUDITUANG.md` | 20 temuan angka dan data (1–8, 17, 18, 21, 22, 24, 25, 27, 28, 44, 46–48), 7 fase dalam 4 gelombang |
| `[CREATED] docs/plans/PLANAUDITKEAMANAN.md` | 14 temuan keamanan dan aksi bersamaan (10–12, 19, 20, 23, 26, 30, 43, 45, 49–52), 8 fase dalam 5 gelombang, migrasi DB asli di gate `STOP` |
| `[CREATED] docs/plans/PLANAUDITLANDING.md` | 11 temuan landing dan fitur yang dijanjikan (9, 13–16, 29, 31–33, 53, 54), 6 fase dalam 3 gelombang |
| `[CREATED] docs/plans/PLANAUDITUI.md` | 19 temuan tampilan dan kode (34–42, 55–64), 8 fase dalam 5 gelombang |
| `[MODIFIED] laporan.md` | Checkpoint baru, daftar roadmap, Checkpoint 5 lama dipindah ke arsip |

## Verifikasi

- **PASS:** audit Tailwind kanonikal untuk kelas yang dikenali di keempat plan (0 temuan).
- **PASS:** pembagian nomor 1–64 lengkap tanpa duplikasi (20 + 14 + 11 + 19 = 64).
- **NOT RUN:** lint, typecheck, test, build — tidak ada perubahan kode.

## Status

`PROPOSED`. Belum ada kode yang diubah. Eksekusi dimulai setelah Kenzo menyetujui plan, berurutan Uang → Keamanan → Landing → UI. Migrasi DB asli (PLANAUDITKEAMANAN Fase 2) tetap butuh izin terpisah.
