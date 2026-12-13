---
date: 2026-12-13
time: "18:15 WIB"
timezone: Asia/Jakarta
task: Penutupan audit keamanan dan konsistensi transaksi (F0–F7, review silang & perbaikan)
prompt: Lanjutkan dan tuntaskan penutupan PLANAUDITKEAMANAN.md (F4, perbaikan review A/B, verifikasi penuh, dan dokumentasi penutupan).
author: Claude Code, Codex, Antigravity
status: COMPLETED ✅ — Approved by Kenzo (2026-12-13 18:22 WIB)
---

# Changelog — PLANAUDITKEAMANAN: Celah Keamanan & Aksi Bersamaan

## Status

`COMPLETED ✅ — Approved by Kenzo (2026-12-13 18:22 WIB)` — Seluruh fase F0–F7 beserta perbaikan temuan Review A & Review B telah diimplementasikan dan di-commit lokal di `main` (belum di-push; push oleh Kenzo setelah commit dokumen approval). Implementasi dimulai oleh Claude Code, dilanjutkan oleh Codex, dan diselesaikan penutupannya oleh Antigravity.

## Ringkasan Commit Lokal per Fase (`c21ea7d`..HEAD)

| Fase | Commit | Pelaksana | Ringkasan |
|---|---|---|---|
| F0 | `935d004` | Claude Code | Helper uji bersamaan (`runConcurrently`) & isolasi akun (`asUser`, `asOtherUser`, `integration-env.ts`) |
| F1 | `8bab9ea` | Worker Claude | Filter pemilik (`user_id`) di query/mutasi anak dan penolakan tautan utang lintas akun (No 12 kode, No 43) |
| F7 | `f8d0c5f` | Claude Code | Pin `postcss@8.5.29` pada dependensi langsung (`bun audit` 33 → 29; No 52) |
| F2 | `ff19e67` | Claude Code | Migrasi `0007`: cabut semua hak `anon`/`authenticated`, perketat policy RLS induk, tambah kolom kuota AI; dijalankan ke DB asli atas izin Ken 16:32 WIB |
| F3 | `7bf99ed` | Worker Claude | Kunci baris di dalam transaksi untuk kategori, pemasukan, dan onboarding (No 10, 11, 19, 26) |
| F6 | `2f9145e` | Claude Code | Sembunyikan error SQL bulan, tambah header keamanan + CSP `Report-Only`, escape formula CSV, kunci antrean offline per akun, tahun Analitik WIB, toast pindah siklus (No 45, 49–51, U3, U4) |
| F5 | `9f351ad` | Claude Code + Codex | Batas evaluasi AI 5×/hari WIB secara atomik + validasi skema jawaban Gemini + refund saat gagal (No 30) |
| F4 | `c407075` | Worker Codex | Satukan urutan kunci pos/cicilan, batas nominal Rp2 miliar (`src/schemas/money.ts`), parser mutasi bank `parseRupiah`, gagal permanen antrean offline invalid, jaga Undo pembayaran (No 20, 23, U1, U2) |
| Review Fix | `d0f0d19` | Codex + Antigravity | Perbaikan seluruh temuan valid Review A & Review B serta penambahan unit & integration tests |
| Docs | `7c8f6fc` | Antigravity | Pembaruan status `PLANAUDITKEAMANAN.md`, `.changelog/2026-12-13_audit_keamanan.md`, dan `laporan.md` |

## Perbaikan Temuan Review Silang (`d0f0d19`)

- **Review A — HIGH operasional (F2 Rollback):** Memisahkan pemulihan parsial hak akses Data API (migrasi maju tanpa menjatuhkan kolom AI F5) dari rollback penuh `0007` (khusus setelah aplikasi diturunkan sebelum F5) di `docs/plans/PLANAUDITKEAMANAN.md`.
- **Review A — MEDIUM (F1 Kepemilikan `deleteCategory`):** Menghalangi penghapusan permanen jika pos masih memiliki transaksi akun lain (`CATEGORY_HISTORY_CONFLICT`), tetap mengizinkan `deactivate_next_month`, membatasi update bulk reassign ke `userId` pemilik, dan memverifikasi baris asing tidak berubah di `ownership.integration.test.ts`.
- **Review A — MEDIUM (F5 Biaya retry provider AI):** Menambah plafon percobaan panggilan provider harian (`AI_REVIEW_DAILY_PROVIDER_ATTEMPTS = 15`) di `src/lib/ai/review-quota.ts` sebelum memanggil Gemini, sambil mempertahankan pengembalian jatah K3 saat respons gagal/rusak.
- **Review A — LOW (F6/U4 Offline retry & direct toast):** Mempertahankan `relocatedToMonth` pada pengiriman ulang idempoten `clientId` di `src/actions/transactions.ts` serta menampilkan bulan tujuan pada toast kirim langsung di `QuickTransactionDrawer.tsx`.
- **Review A — LOW (F6/No 50 Komentar CSP):** Menyelaraskan komentar di `next.config.ts` bahwa CSP `Report-Only` belum memakai endpoint pelaporan dan pelaporan terkontrol dicatat sebagai backlog sebelum enforcement.
- **Review B — P1 (F4 Undo Bayar Ekstra):** Mengunci pos Uang Bebas sebelum baris `liabilities`, memprioritaskan error utang terhapus (`PAYMENT_LIABILITY_DELETED`), lalu mengecek ulang sisa kuota Uang Bebas riil (`getEffectiveFreeRemainingTx`) di `src/actions/transactions.ts`.
- **Review B — P1 (F4 `createMonthlyCycle` vs `updateLiability`):** Menambahkan `lockUserBudget` (`users` `FOR NO KEY UPDATE`) di `src/lib/row-locks.ts`, `src/actions/months.ts`, dan `src/actions/liabilities.ts` sebagai titik serialisasi awal sebelum membaca daftar bulan/cicilan.
- **Review B — P2 (F3 `updateIncome` bonus → gaji pokok):** Memicu `checkShockDeficit` saat pemasukan non-gaji diubah menjadi gaji pokok meski nominalnya tidak turun, dan menghitung defisit memakai jenis baru (`nextIsBaseSalary`) di `src/actions/incomes.ts`.
- **Review B — P2 (F4 Anti-spoof `[ref:liability:...]`):** Menambahkan `stripLiabilityRefTags` di `src/lib/category-transaction-tx.ts` dan menerapkannya pada `createTransaction` serta `recordInstallmentPayment` agar teks input pengguna tidak memengaruhi saldo utang.
- **Review B — P2 (F4 Hapus `isQuotaReleasedAfterDeletion`):** Menghapus fallback berbasis `updatedAt` di `src/actions/transactions.ts` yang keliru memblokir Undo belanja biasa setelah `reorderCategories` pada pos sementara bertarget 0.
- **Review B — P2 (F4 Urutan kunci pos):** Memastikan `reorderCategories` dan `deleteCategory` di `src/actions/categories.ts` mengunci baris `budget_categories` dalam urutan `id`.
- **Review B — P2 (F4 `parseRupiah` tempel vs ketik):** Menambahkan opsi `{ pasted?: boolean }` pada `parseRupiah` di `src/lib/financial-calculations.ts` dan handler `onPaste` di `QuickTransactionDrawer.tsx` agar `"500.00"` hasil tempel dibaca `500` sambil menjaga edit ketik `"1.00"` → `100`.

## Hasil Verifikasi Akhir

| Pemeriksaan | Hasil | Detail Aktual |
|---|---|---|
| TypeScript (`bun run typecheck`) | `PASS` | `tsc --noEmit` — 0 error |
| Linter (`bun run lint`) | `PASS` | `oxlint` — 0 error, 49 warning pre-existing pada 224 file |
| Unit test (`bun test`) | `PASS` | `263 pass / 90 skip / 0 fail` (353 test di 30 file; 90 skip adalah suite integrasi tanpa `TEST_DATABASE_URL`) |
| Integration test (`kenzo_test`) | `PASS` | **82 pass / 0 fail** (344 `expect()` di 8 file `*.integration.test.ts`, durasi 476.59s) |
| Production build (`bun run build`) | `PASS` | Next.js 16.4.6 (Turbopack) — 11/11 rute terkompilasi & build selesai |
| Audit Tailwind CSS v4 | `PASS` | `0` non-kanonikal & `0` konflik di 3 berkas `.tsx` berubah (`analytics/page.tsx`, `AiMonthlyReviewModal.tsx`, `QuickTransactionDrawer.tsx`); keseluruhan `src/` mencatat 36 saran kanonikal lama di luar diff audit dan 0 konflik |
| Cek `font-mono` baru | `PASS` | `0` penambahan `font-mono` sejak `c21ea7d` |
| Cek DB asli (read-only) | `PASS` | 11/11 tabel `public` ber-RLS aktif (`rowsecurity = true`), 0 hak tabel untuk `anon` dan `authenticated` |
| Uji UI manual Ken | `NOT RUN` | Menunggu pengujian manual Ken sesuai aturan proyek |

## Berkas per Fase

### F0 — alat uji dan fixture bersama (`935d004`)
- `src/actions/__tests__/helpers/integration-env.ts`
- `src/actions/__tests__/money-integrity.integration.test.ts`
- `src/actions/__tests__/test-helpers.integration.test.ts`

### F1 — pembatasan data menurut pemilik (`8bab9ea`)
- `src/actions/__tests__/ownership.integration.test.ts`
- `src/actions/categories.ts`
- `src/actions/incomes.ts`
- `src/actions/liabilities.ts`
- `src/actions/months.ts`
- `src/actions/wishlists.ts`
- `src/lib/queries/analytics.ts`
- `src/lib/queries/months.ts`

### F7 — pembaruan PostCSS dan lockfile (`f8d0c5f`)
- `bun.lock`
- `package.json`

### F2 — migrasi, skema, dan pemeriksaan hak akses (`ff19e67`)
- `src/actions/__tests__/db-grants.integration.test.ts`
- `src/actions/__tests__/helpers/integration-env.ts`
- `src/actions/__tests__/money-integrity.integration.test.ts`
- `src/db/migrations/0007_revoke_data_api_grants.sql`
- `src/db/migrations/meta/0007_snapshot.json`
- `src/db/migrations/meta/_journal.json`
- `src/db/schema.ts`

### F3 — penguncian mutasi dan tes integritas (`7bf99ed`)
- `src/actions/__tests__/locking.integration.test.ts`
- `src/actions/categories.ts`
- `src/actions/incomes.ts`
- `src/actions/onboarding.ts`
- `src/lib/row-locks.ts`

### F6 — pesan kesalahan, header, CSV, antrean offline, U3, U4 (`2f9145e`)
- `next.config.ts`
- `src/actions/__tests__/client-safety.integration.test.ts`
- `src/actions/__tests__/money-integrity.integration.test.ts`
- `src/actions/export.ts`
- `src/actions/months.ts`
- `src/actions/transactions.ts`
- `src/app/(dashboard)/dashboard/analytics/page.tsx`
- `src/hooks/use-offline-sync.ts`
- `src/lib/__tests__/connection-error.test.ts`
- `src/lib/__tests__/csv.test.ts`
- `src/lib/__tests__/month-cycle.test.ts`
- `src/lib/__tests__/offline-transaction-queue.test.ts`
- `src/lib/connection-error.ts`
- `src/lib/csv.ts`
- `src/lib/month-cycle.ts`
- `src/lib/offline-transaction-queue.ts`
- `src/lib/queries/analytics.ts`
- `src/types/transaction.ts`

### F5 — kuota evaluasi AI dan validasi respons (`9f351ad`)
- `src/actions/__tests__/ai-quota.integration.test.ts`
- `src/actions/__tests__/helpers/integration-env.ts`
- `src/actions/ai-review.ts`
- `src/components/features/ai/AiMonthlyReviewModal.tsx`
- `src/lib/ai/__tests__/gemini.test.ts`
- `src/lib/ai/__tests__/review-quota.test.ts`
- `src/lib/ai/gemini.ts`
- `src/lib/ai/review-quota.ts`

### F4 — urutan kunci pos/utang, batas nominal, `parseRupiah`, proteksi Undo (`c407075`)
- `src/actions/__tests__/liability-budget.integration.test.ts` — uji integrasi cicilan, alokasi, dan rekonsiliasi Undo
- `src/actions/liabilities.ts` — urutan kunci bulan → pos → utang dan metadata referensi utang saat hapus
- `src/actions/transactions.ts` — penguncian transaksi dalam bulan terbuka saat Hapus/Undo
- `src/lib/category-transaction-tx.ts` — penguncian semua pos terkait utang urut ID sebelum kunci utang
- `src/lib/financial-calculations.ts` — parsing format mutasi bank (`50000.00`, `DB/CR`, tanda kurung)
- `src/lib/__tests__/financial-calculations.test.ts` — unit test format bank
- `src/lib/offline-transaction-queue.ts` — tandai item invalid (mis. melewati Rp2 miliar) sebagai gagal permanen (`invalid: true`)
- `src/lib/__tests__/offline-transaction-queue.test.ts` — unit test antrean invalid
- `src/lib/row-locks.ts` — helper `lockOpenMonthsForUpdate` dan `lockCategoriesWithLiability`
- `src/schemas/money.ts` — konstanta batas `MAX_RUPIAH_AMOUNT = 2_000_000_000` & pesan validasi
- `src/schemas/__tests__/money-limits.test.ts` — unit test batas nominal
- `src/schemas/{category,income,liability,month,onboarding,savings,settings,transaction,wishlist}.schema.ts` — penerapan batas nominal Rp2 miliar

### Perbaikan Review Silang (`d0f0d19`)
- `next.config.ts` — perjelas komentar mode CSP `Report-Only` tanpa endpoint laporan
- `src/lib/row-locks.ts` — tambah `lockUserBudget` dan perbarui komentar urutan kunci `users → months → ...`
- `src/lib/category-transaction-tx.ts` — pindah helper `getEffectiveFreeRemainingTx` & tambah `stripLiabilityRefTags`
- `src/actions/months.ts` — kunci `lockUserBudget` saat pembuatan siklus baru
- `src/actions/liabilities.ts` — kunci `lockUserBudget` + sanitasi `stripLiabilityRefTags`
- `src/actions/transactions.ts` — anti-spoof `[ref:liability:...]`, `relocatedToMonth` saat retry idempoten, hapus `isQuotaReleasedAfterDeletion`, cek `PAYMENT_LIABILITY_DELETED` & sisa Uang Bebas pada Undo Bayar Ekstra
- `src/actions/categories.ts` — tolak hapus permanen bila ada transaksi akun lain + kunci `id` di `reorderCategories` & `deleteCategory`
- `src/actions/incomes.ts` — `checkShockDeficit` dipicu saat bonus diubah menjadi gaji pokok
- `src/lib/ai/review-quota.ts` & `src/actions/ai-review.ts` — plafon percobaan provider AI harian (`15`)
- `src/lib/financial-calculations.ts` & `src/components/features/transactions/QuickTransactionDrawer.tsx` — `{ pasted: true }` pada `onPaste` nominal & toast bulan tujuan saat kirim langsung
- `src/lib/__tests__/financial-calculations.test.ts`, `src/lib/ai/__tests__/review-quota.test.ts`, `src/actions/__tests__/{ai-quota,liability-budget,locking,money-integrity,ownership}.integration.test.ts` — unit & integration tests untuk seluruh perbaikan review

## Backlog Bersyarat (Tidak Dipaksakan Sesuai Scope & K5)

1. **Kolom `transactions.liability_id` khusus:** Riwayat pembayaran ekstra/terhapus saat ini masih mengandalkan penanda server `[ref:liability:<uuid>]` (input klien sudah disanitasi); memindahkannya ke kolom tabel terpisah membutuhkan migrasi skema baru (di luar scope agar tanpa perubahan DB tambahan pasca-F2).
2. **Hak `EXECUTE` fungsi via `PUBLIC`:** Migrasi `0007` mencabut default privilege `anon`/`authenticated`; bila kelak menambah RPC publik baru, cabut juga hak `EXECUTE` dari `PUBLIC` secara eksplisit.
3. **Hardening whitespace/LF awal sel CSV:** `escapeCsvCell` menangani `=`, `+`, `-`, `@`, `\t`, `\r` di awal string; perilaku spasi/LF di awal sel bergantung importer spreadsheet.
4. **Endpoint pelaporan CSP:** Sebelum menaikkan `Content-Security-Policy-Report-Only` menjadi `Content-Security-Policy` penuh, pasang endpoint `report-to`/`report-uri` terkontrol.
5. **Plafon percobaan provider AI multi-instance:** Penghitung `AI_REVIEW_DAILY_PROVIDER_ATTEMPTS` saat ini in-memory per proses (cukup untuk single-instance/serverless hangat; kuota valid tetap konsisten di DB).
6. **29 advisory dependensi turunan (F7):** Seluruh sisa advisory berasal dari paket turunan dev/CLI/MCP SDK yang tidak dijalankan aplikasi runtime (`@modelcontextprotocol/sdk`, `shadcn`, `drizzle-kit`); sesuai Keputusan K5 tidak dipaksa lewat `overrides`.

Rincian keputusan dan pemeriksaan tiap fase tercatat di [plan audit keamanan](../docs/plans/PLANAUDITKEAMANAN.md).

## Uji Manual Gabungan untuk Ken

Gunakan akun uji dan siklus dengan data contoh:

| No | Alur | Hasil yang Diharapkan |
|---|---|---|
| 1 | Dari dua tab, catat pengeluaran pada pos cicilan dan bayar sebagian cicilan yang sama secara cepat. | Riwayat memuat setiap transaksi yang berhasil tepat sekali. Sisa utang dan sisa anggaran konsisten tanpa error deadlock. |
| 2 | Lakukan Bayar Ekstra dari Uang Bebas, tekan Undo saat Uang Bebas masih cukup; lalu ulangi Bayar Ekstra → Hapus → habiskan Uang Bebas hingga di bawah nominal pembayaran → tekan Undo. | Undo pertama berhasil dan mengembalikan saldo utang; Undo kedua ditolak dengan pesan sisa Uang Bebas tidak cukup dan saldo utang tetap 0. |
| 3 | Tempel angka `"500.00"` dan `"50.000,00 DB"` ke kolom nominal `QuickTransactionDrawer`, serta ketik manual `"1000"` lalu hapus satu digit. | Tempel `"500.00"` menjadi `500`, `"50.000,00 DB"` menjadi `50.000`, dan hapus digit pada input live tetap terbaca `100` (bukan `1`). |
| 4 | Ganti nama utang yang sudah lunas. | Nama baru tersimpan dan target pos Uang Bebas tidak berubah. |
| 5 | Ubah pemasukan bonus yang sudah terpakai belanja menjadi Gaji Pokok (`isBaseSalary: true`). | Muncul konfirmasi defisit (`SHOCK_DEFICIT`) sebelum perubahan disimpan. |
| 6 | Isi nominal di atas Rp 2.000.000.000 pada form transaksi, pemasukan, pos, atau utang. | Form menolak dengan pesan "Nominal maksimal Rp 2 miliar" dan saldo tidak berubah. |
| 7 | Simpan pengeluaran saat offline, ganti akun, lalu sambungkan kembali ke akun asal (termasuk saat siklus sudah berganti). | Antrean menunggu akun asal. Setelah kembali ke akun asal, transaksi tercatat sekali; bila siklus berganti, toast menyebut bulan tujuan (`dicatat di bulan X`). |
| 8 | Buka Evaluasi AI saat kuota akun uji (5×/hari WIB) sudah habis. | Modal menampilkan evaluasi lokal beserta pesan error/sisa waktu tunggu sampai reset pukul 00.00 WIB. |
| 9 | Buat siklus dengan bulan yang sudah ada (atau kirim ganda tombol buat bulan). | Pengguna mendapat pesan ramah duplikasi bulan tanpa teks SQL atau ID pengguna. |
| 10 | Buka `/dashboard/analytics` dan periksa Console / Network Response Headers. | Tahun bawaan mengikuti tanggal WIB; response memuat `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, dan `Content-Security-Policy-Report-Only`. |
