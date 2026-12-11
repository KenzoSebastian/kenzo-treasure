---
date: 2026-12-11
time: "20:06 WIB"
timezone: Asia/Jakarta
task: Perbaikan Integritas Uang, Validasi Sesi, Antrean Offline, RLS & Lint
prompt: Kerjakan semua temuan hasil audit repo (celah explicitUserId, Uang Bebas menggelembung setelah cicilan lunas, saldo salah saat aksi bersamaan, gaji baru tidak mengubah anggaran, migrasi RLS, antrean offline, lint rusak, dokumen usang).
author: Claude Code
---

# Perbaikan Integritas Uang, Validasi Sesi, Antrean Offline, RLS & Lint

**Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-11 20:18 WIB)`

## Ringkasan Perubahan
1. **Validasi sesi (`src/lib/queries/months.ts`):** `resolveAuthenticatedUserId` selalu mencocokkan `explicitUserId` dengan sesi. Sebelumnya nilai kiriman browser langsung dipercaya.
2. **Uang Bebas setelah cicilan lunas (`src/lib/month-generator.ts`):** kuota yang dialihkan memakai target pos bulan lalu, bukan `monthlyPayment`, sehingga tidak dihitung dua kali setelah SC-05.
3. **Perubahan gaji (`month-generator.ts`, `financial-calculations.ts`, `CreateMonthDialog.tsx`):** bila gaji terisi, Uang Bebas = gaji dikurangi pos lain (minimal 0). Dialog menampilkan peringatan bila total pos melebihi gaji.
4. **Aksi bersamaan (`src/lib/row-locks.ts`, `src/actions/*`):** baris bulan, wishlist, dan tabungan dikunci sebelum nilainya dibaca. Tutup/buka buku mengecek status di dalam transaksi.
5. **Antrean offline (`offline-transaction-queue.ts`, `use-offline-sync.ts`, `QuickTransactionDrawer.tsx`, `NetworkStatusBanner.tsx`):** pengeluaran saat koneksi putus disimpan di perangkat per akun lalu dikirim otomatis. `clientId` dipakai sebagai `transactions.id` agar pengiriman ulang tidak mencatat dobel. Transaksi yang ditolak server tetap terlihat dan bisa dikirim ulang atau dihapus.
6. **RLS (`src/db/migrations/0005_ensure_rls_core_tables.sql`):** migrasi idempoten untuk 9 tabel inti, tercatat di journal. Dijalankan ke database asli pada 2026-12-11 20:20 WIB atas izin Kenzo.
7. **Lint:** `next lint` sudah dihapus di Next.js 16; diganti `oxlint@1.95.0` dengan `.oxlintrc.json`.
8. **Dokumen:** aturan `financial-domain.md` §4 dan §7, label status `docs/UNHANDLED-SCENARIOS.md`, dan penggabungan arsip ganda di `laporan.md`.

## Koreksi setelah uji Kenzo
- **Gejala:** transaksi offline ditandai "ditolak server: Pengguna tidak terautentikasi" padahal pengguna sudah login.
- **Penyebab:** saat koneksi baru pulih, server belum bisa menghubungi Supabase Auth (`AuthRetryableFetchError`), lalu sesi dianggap kosong dan transaksinya dianggap ditolak.
- **Perbaikan:** respons gagal membawa penanda `retryable` (sesi belum terbaca atau database tidak terjangkau, `src/lib/connection-error.ts`). Transaksi tetap menunggu dan dikirim ulang otomatis setelah 3, 10, 30, lalu tiap 60 detik. Halaman tidak di-refresh selama server belum siap.
- **Toast bertumpuk:** semua kabar antrean offline memakai satu ID toast, sehingga pesan baru menggantikan yang lama. "Koneksi pulih" tidak lagi muncul saat pengiriman lain masih berjalan.

## Hasil Verifikasi
- `bun run typecheck`: **PASS**
- `bun test`: **PASS** (138 pass, 17 skip, 0 fail). Yang dilewati adalah test integrasi PostgreSQL.
- Test integrasi di PostgreSQL 17 lokal sementara: **PASS** (15 pass, 0 fail). Pada kode penguncian lama, 6 dari 12 test gagal.
- `bun run lint`: **PASS** (0 error; peringatan lama belum dirapikan)
- Audit kelas Tailwind kanonikal pada berkas UI yang diubah: **PASS** (0 temuan)
- `bun run build`: **PASS** dengan biner SWC sementara. Biner `next-swc.darwin-arm64.node` di `node_modules` lokal hilang sejak 2026-12-08 dan membuat `bun run dev`/`build` gagal; paketnya sudah dipasang ulang sesuai `bun.lock`.
- Build ulang setelah koreksi (salinan terpisah, env tiruan): **PASS** (11/11 rute)
- `bun run dev` setelah pemasangan ulang: **PASS** (`/`, `/login`, `/register` 200; `/dashboard` tanpa sesi dialihkan ke `/login`)
- Uji manual oleh Kenzo: kirim ulang transaksi offline **PASS** (dikonfirmasi Kenzo). Skenario manual lain: tidak dilaporkan.
- Migrasi `0005` di database asli: **PASS** (2026-12-11 20:20 WIB). RLS 11 tabel dan 11 policy sama persis sebelum dan sesudah; yang bertambah hanya catatan migrasi.
