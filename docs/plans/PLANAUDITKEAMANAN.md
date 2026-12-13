# PLANAUDITKEAMANAN — Celah Keamanan & Aksi Bersamaan (Audit 11 Des 2026)

> **Status:** COMPLETED ✅ — Approved by Kenzo (2026-12-13 18:22 WIB). Plan disetujui 2026-12-13 15:59 WIB; semua fase + review selesai 2026-12-13 18:15 WIB.
> **Disetujui:** Ken, 2026-12-13 15:59 WIB ("approve, masukin semua"), termasuk 4 sisa temuan PLANAUDITUANG (U1–U4 di §0).
> **Commit awal (basis review):** `c21ea7d`
> **Goal:** Tidak ada akun lain yang bisa menulis ke data Ken, klik ganda atau beberapa tab tidak menggandakan uang, dan kuota Gemini tidak bisa dihabiskan sembarangan.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-12)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Sumber temuan:** [`docs/review/AUDIT_CODEBASE.md`](../review/AUDIT_CODEBASE.md), nomor 10–12, 19, 20, 23, 26, 30, 43, 45, 49–52, ditambah sisa review PLANAUDITUANG (U1–U4).
> **Urutan antar-plan:** dimulai setelah [`PLANAUDITUANG.md`](PLANAUDITUANG.md) di-review Ken, karena kedua plan banyak menyentuh file `src/actions/` yang sama.

---

## 0. Ringkasan Temuan & Baseline

### Hasil cek DB asli untuk nomor 12 (2026-12-12, read-only)

| Yang dicek | Hasil |
|---|---|
| Hak akses tabel `public` untuk peran `anon` dan `authenticated` | **Penuh** (SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER) di 11 tabel |
| Default privileges skema `public` | Tabel, fungsi, dan sequence baru otomatis memberi hak penuh ke `anon` dan `authenticated` |
| RLS | Aktif di 11 tabel; semua policy hanya untuk peran `authenticated` |
| Policy `incomes`, `transactions`, `wishlist_allocations` | Hanya memeriksa `user_id = auth.uid()`, tidak memeriksa pemilik bulan, pos, atau wishlist induknya |
| Policy `budget_categories` | Sudah memeriksa pemilik bulan lewat `months` |
| Pemakaian Data API oleh aplikasi | **Tidak ada.** Semua data lewat Drizzle (koneksi langsung). Supabase hanya dipakai untuk login (`src/proxy.ts`). `src/lib/supabase/client.ts` tidak dipakai |

**Kesimpulan:** celah nomor 12 nyata. Akun mana pun bisa memakai kunci publik Supabase dari browser untuk menulis pemasukan dengan `user_id` miliknya sendiri ke `month_id` milik Ken. Query `src/lib/queries/months.ts:152` menjumlah pemasukan hanya berdasarkan `month_id`, jadi pemasukan itu ikut terhitung. Karena aplikasi tidak memakai Data API, hak akses `anon` dan `authenticated` ke tabel bisa dicabut tanpa mengubah perilaku aplikasi.

### Temuan lain

| No | Temuan | Bukti | Lokasi utama |
|---|---|---|---|
| 10 | Nonaktifkan pos bertransaksi dari beberapa tab menaikkan total anggaran (2 jt → 3 jt) | Diuji | `actions/categories.ts:684,781` |
| 11 | Onboarding dari dua tab mencatat utang dua kali | Diuji | `actions/onboarding.ts:419,459` |
| 19 | Dua gaji pokok dalam satu bulan lewat permintaan bersamaan | Diuji | `actions/incomes.ts:209,501` |
| 20 | Nominal > Rp 2.147.483.647 gagal dengan pesan umum, transaksi offline terus ditolak | Diuji | `src/schemas/*.ts` |
| 23 | Bayar, catat, dan edit cicilan bersamaan saling mengunci (deadlock) | Diuji | `lib/category-transaction-tx.ts:66`, `actions/liabilities.ts:328,522` |
| 26 | Edit target dan urutan pos tidak mengunci bulan, bisa mengubah arsip saat tutup buku | Dibaca | `actions/categories.ts:80,593` |
| 30 | Evaluasi AI tanpa batas pemakaian, jawaban AI tidak divalidasi | Dibaca | `actions/ai-review.ts:71` |
| 43 | Pos bisa ditautkan ke utang akun lain lewat permintaan buatan | Diuji | `actions/categories.ts:486` |
| 45 | Ganti akun di tab lain membuat antrean offline akun lama gagal | Dibaca | `hooks/use-offline-sync.ts` |
| 49 | Error pembuatan bulan menampilkan SQL mentah dan ID pengguna | Diuji | `actions/months.ts:299` |
| 50 | Belum ada header keamanan | Dibaca | `next.config.ts` |
| 51 | Isi CSV berawalan `=` bisa dibaca Excel sebagai rumus | Dibaca | `actions/export.ts:36` |
| 52 | `bun audit`: 33 peringatan, mayoritas dari paket turunan | Lead | `package.json`, `bun.lock` |
| U1 | `parseRupiah` salah membaca format bank (`"50000.00"`, `"50.000,00 DB"`, `"(50.000,00)"`) jadi 100× lipat | Review PLANAUDITUANG | `lib/financial-calculations.ts:138` |
| U2 | Memulihkan pembayaran cicilan setelah utangnya dihapus menambah Uang Bebas; ganti nama utang yang sudah lunas melepas kuota pos lagi | Review PLANAUDITUANG | `actions/transactions.ts:435`, `actions/liabilities.ts:815,1110-1145` |
| U3 | Tahun bawaan Analitik memakai tahun UTC server, bukan WIB | Review PLANAUDITUANG | `app/(dashboard)/dashboard/analytics/page.tsx:29` |
| U4 | Transaksi offline yang dipindah ke siklus lain tidak memberi tahu pengguna | Review PLANAUDITUANG | `actions/transactions.ts:186`, `hooks/use-offline-sync.ts` |

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | No 12: cara menutup celah | Tiga lapis: (a) query aplikasi menyaring `user_id`, (b) **cabut semua hak `anon` dan `authenticated` di tabel `public`** termasuk default privileges, (c) perketat policy `incomes`, `transactions`, `wishlist_allocations` agar memeriksa pemilik induknya | Disetujui (2026-12-13) |
| K2 | No 12: migrasi ke DB asli | Lewat gate `STOP` di Fase 2. Lead menunjukkan SQL lengkap, cara rollback, dan hasil uji di database `kenzo_test`, lalu menunggu izin eksplisit Ken sebelum menjalankannya ke DB asli | Disetujui (2026-12-13) |
| K3 | No 30: batas Evaluasi AI | Maksimal **5 evaluasi per pengguna per hari** (WIB), dicatat di kolom baru tabel `users`. Jawaban AI divalidasi dengan Zod; jawaban rusak menampilkan pesan gagal, bukan data kosong | Disetujui (2026-12-13) |
| K4 | No 50: header keamanan | Langsung aktif: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (kamera, mikrofon, lokasi mati). CSP dipasang sebagai **Report-Only** dulu supaya tidak merusak Next.js | Disetujui (2026-12-13) |
| K5 | No 52: peringatan dependensi | Hanya update paket langsung bila versi perbaikannya masih dalam rentang semver yang sama dan build lulus. Paket turunan dicatat, tidak dipaksa lewat `overrides` kecuali kritis dan berlaku di macOS/Linux | Disetujui (2026-12-13) |
| K6 | No 20: batas nominal | Semua skema nominal dibatasi Rp 2.000.000.000 dengan pesan "Nominal maksimal Rp 2 miliar". Transaksi offline yang melebihi batas ditandai gagal permanen, tidak dicoba ulang terus | Disetujui (2026-12-13) |

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    F0["F0: Preflight & alat uji bersamaan"] --> F1["F1: Saring pemilik di kode (12, 43)"]
    F0 --> F7["F7: Audit dependensi (52)"]
    F1 --> F2["F2: Migrasi hak akses & RLS (12, 30) — STOP"]
    F2 --> F3["F3: Kunci di dalam transaksi (10, 11, 19, 26)"]
    F2 --> F6["F6: Error, header, CSV, antrean, tahun Analitik, toast pindah siklus (45, 49-51, U3, U4)"]
    F3 --> F4["F4: Urutan kunci, batas nominal, parseRupiah, pulihkan cicilan (20, 23, U1, U2)"]
    F6 --> F4
    F2 --> F5["F5: Batas Evaluasi AI (30)"]
    F4 --> R["Review silang + verifikasi akhir"]
    F5 --> R
    F6 --> R
    F7 --> R
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Bergantung pada | Gate |
|---|---|---|---|---|---|
| 1 | F0 Preflight & alat uji bersamaan | Lead — Claude Code `claude-opus-5-5` | `src/actions/__tests__/helpers/**`, `src/actions/__tests__/money-integrity.integration.test.ts`, `src/actions/__tests__/test-helpers.integration.test.ts` | - | Lanjut |
| 2 | F1 Saring pemilik di kode | Worker — Claude `claude-opus-5-5` | Rencana: `src/lib/queries/months.ts`, `src/lib/queries/transactions.ts`, `src/lib/queries/wishlists.ts`, `src/actions/months.ts` (bagian sapuan), `src/actions/categories.ts` (tautan utang). Aktual: `src/lib/queries/{months,analytics}.ts`, `src/actions/{months,categories,incomes,liabilities,wishlists}.ts`, `src/actions/__tests__/ownership.integration.test.ts` | F0 | Lanjut |
| 2 | F7 Audit dependensi | Lead — Claude Code | `package.json`, `bun.lock` | F0 | Lanjut |
| 3 | F2 Migrasi hak akses & RLS | Lead — Claude Code | `src/db/migrations/0007_*.sql`, `src/db/migrations/meta/**`, `src/db/schema.ts`, `src/actions/__tests__/helpers/integration-env.ts`, `src/actions/__tests__/db-grants.integration.test.ts`, `src/actions/__tests__/money-integrity.integration.test.ts` (uji RLS dipindah) | F1 | **STOP** |
| 4 | F3 Kunci di dalam transaksi | Worker — Claude `claude-opus-5-5` | `src/actions/categories.ts`, `src/actions/onboarding.ts`, `src/actions/incomes.ts`. Aktual: ditambah `src/lib/row-locks.ts` (helper baru `lockOpenMonthForUpdate` saja) dan `src/actions/__tests__/locking.integration.test.ts` | F2 | Lanjut |
| 4 | F6 Error, header, CSV, antrean, U3, U4 | Lead — Claude Code | `src/actions/months.ts`, `next.config.ts`, `src/actions/export.ts`, `src/hooks/use-offline-sync.ts`, `src/lib/offline-transaction-queue.ts`, `src/app/(dashboard)/dashboard/analytics/page.tsx`, `src/actions/transactions.ts` (hasil `createTransaction`). Aktual: ditambah `src/lib/{csv,connection-error,month-cycle}.ts`, `src/lib/queries/analytics.ts` (tahun bawaan), `src/types/transaction.ts`, unit test terkait, `src/actions/__tests__/client-safety.integration.test.ts`, dan test No 25 di `money-integrity.integration.test.ts` | F2 | Lanjut |
| 5 | F4 Urutan kunci & batas nominal, U1, U2 | Worker — Codex `gpt-6.2-astra` (effort high) | `src/lib/category-transaction-tx.ts`, `src/lib/row-locks.ts`, `src/actions/liabilities.ts`, `src/schemas/*.ts`, `src/lib/financial-calculations.ts` (`parseRupiah`), `src/actions/transactions.ts` (`restoreTransaction`) | F3, F6 | Lanjut |
| 5 | F5 Batas Evaluasi AI | Lead — Claude Code | `src/actions/ai-review.ts`, `src/lib/ai/**`. Aktual: ditambah `src/lib/ai/review-quota.ts`, `src/components/features/ai/AiMonthlyReviewModal.tsx` (toast pesan gagal), unit test terkait, dan `src/actions/__tests__/ai-quota.integration.test.ts` | F2 | Lanjut |

- **Tempat uji (keputusan Ken, 2026-12-13):** integration test dan uji migrasi memakai database terpisah `kenzo_test` di instance Supabase yang sama, bukan Postgres lokal. Data asli ada di database `postgres` dan tidak bisa disentuh dari koneksi ke `kenzo_test`. Pengecualian: perintah tingkat cluster (`ALTER ROLE`, `CREATE/DROP ROLE`, `ALTER SYSTEM`) berlaku juga ke DB asli, jadi tidak boleh dijalankan di `kenzo_test` tanpa gate `STOP`.
- **F2 adalah gate STOP.** Migrasi dibuat dan diuji di database `kenzo_test`. Lead lalu berhenti, menunjukkan SQL, dampak, dan rollback, dan baru menjalankannya ke DB asli setelah Ken memberi izin untuk aksi itu.
- **Kolom kunci idempoten No 27 tidak perlu:** PLANAUDITUANG F6 menyelesaikannya dengan `savings_snapshots.id` sebagai ID permintaan, tanpa kolom baru.
- **Urutan kerja (2026-12-13):** fase dalam satu gelombang dikerjakan berurutan di checkout utama, tanpa worktree. Alasannya: integration test memakai satu database `kenzo_test` yang di-reset setiap run, dan F7 mengubah `node_modules`. Tiap fase menulis integration test di berkasnya sendiri (`src/actions/__tests__/<topik>.integration.test.ts`) memakai helper F0.
- **Effort agent:** `high` untuk semua lead, worker, dan reviewer, sesuai permintaan Ken (2026-12-12).
- **Reviewer akhir:** 2 subagent Claude `claude-opus-5-5` baru, read-only:
  - Reviewer A: F1, F2, F5, F6 (isolasi antar-akun, migrasi, AI, header), dengan playbook `edge-case-hunter`: `security-rbac-isolation-and-edge.md`.
  - Reviewer B: F3, F4, F7 (kunci, batas nominal, dependensi), dengan playbook `concurrency-payments-and-data-integrity.md`.
  - Semua pelaksana dan reviewer memakai `claudeAgent/claude-opus-5-5` sesuai pilihan Ken (2026-12-12). Karena tidak ada model lain, review silang dilakukan oleh subagent baru tanpa konteks lead dan tanpa riwayat fase yang di-review, sesuai `roles-routing.md` §2. Risikonya: blind spot penulis dan reviewer bisa sama, jadi lead tetap memverifikasi ulang setiap temuan dan menjalankan test.

---

## 3. Rincian Fase & Checklist Eksekusi

### [x] Fase 0 — Preflight & Alat Uji Bersamaan
> Delegasi: tidak

- [x] `git status --short` bersih, catat commit awal di plan ini (`c21ea7d`).
- [x] Baseline lint, typecheck, unit, dan integration test. **`TEST_DATABASE_URL` menunjuk database `kenzo_test`** (test menolak nama database lain). Hasil 2026-12-13: typecheck PASS, lint 0 error, unit 175 pass / 32 skip / 0 fail, integration 30/30 PASS.
- [x] Buat helper test `runConcurrently(n, fn)` yang menjalankan beberapa aksi server dengan sesi sama secara paralel, dipakai Fase 3 dan 4.
- [x] Buat helper `asOtherUser()` untuk test isolasi antar-akun. Ditambah `asUser(userId, fn)` berbasis AsyncLocalStorage, sehingga aksi beberapa akun aman dijalankan bersamaan.
- [x] Pindahkan setup bersama (cek `kenzo_test`, mock sesi, migrasi, reset data, seed) ke `src/actions/__tests__/helpers/integration-env.ts` agar tiap fase bisa punya berkas integration test sendiri. Semua berkas integration dijalankan dengan `bun test --timeout 120000 integration.test`: 34/34 PASS.
- [x] Commit: `test: add concurrency and isolation helpers`.

---

### [x] Fase 1 — Saring Pemilik di Kode (No 12 bagian kode, No 43)
> Delegasi: worker (Claude)

- [x] **No 12:** semua query pemasukan per bulan (`queries/months.ts:152`, sapuan di `actions/months.ts:357`) menambah syarat `incomes.user_id = userId`.
- [x] **No 12:** periksa query `transactions` dan `wishlist_allocations` yang hanya menyaring berdasarkan `category_id`, `month_id`, atau `wishlist_id`, lalu tambahkan syarat `user_id`. Diperbaiki: `updateLiability` (jumlah terpakai), `deleteLiability` (hitungan aktif), `deleteCategory` (jendela undo & jumlah pindahan), `updateIncome`/`deleteIncome` (join bulan milik sendiri), 4 riwayat alokasi di `wishlists.ts`, dan `getCategoryExpenseDistribution` (bulan kiriman klien dicek pemiliknya). Hitungan untuk keputusan FK RESTRICT sengaja tetap semua baris. Cek read-only DB asli: 0 baris sah yang `user_id`-nya beda dari pemilik induk.
- [x] **No 43:** menautkan pos ke utang (`actions/categories.ts:486`) memastikan utang itu milik pengguna yang sama. Bila bukan, tolak seperti ID tidak ditemukan ("Utang/cicilan tidak ditemukan."). `addCustomCategory` satu-satunya jalur yang menyimpan `liabilityId` kiriman klien.
- [x] Integration test: baris milik akun B yang menunjuk bulan atau pos milik A tidak ikut terhitung di A; tautan ke utang akun lain ditolak (`ownership.integration.test.ts`, 9 test; 8 gagal tanpa perbaikan).
- [x] Jalankan lint, typecheck, unit, dan integration test. Hasil: typecheck PASS, lint 0 error (49 warning lama), unit 175 pass / 46 skip / 0 fail, integration 43/43 PASS.
- Temuan di luar scope (ditutup F2): baris sisipan akun lain ikut dipindah saat hapus pos dan menahan hapus fisik pos karena FK RESTRICT. Uang A tetap benar.

---

### [x] Fase 2 — Migrasi Hak Akses & RLS (No 12 bagian DB, No 30 kolom kuota) — STOP
> Delegasi: tidak. Gate: **STOP sebelum menjalankan ke DB asli**

- [x] Buat `src/db/migrations/0007_revoke_data_api_grants.sql` berisi daftar di bawah. Dibuat lewat `drizzle-kit generate` agar jurnal dan snapshot memuat kolom baru, lalu SQL custom ditambahkan di berkas yang sama.
  - [x] `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;`
  - [x] `REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;`
  - [x] `ALTER DEFAULT PRIVILEGES` untuk peran `postgres` di skema `public`, mencabut hak tabel, sequence, dan fungsi dari `anon` dan `authenticated`. Default milik `supabase_admin` tidak bisa diubah peran `postgres` dan tetap ada; tabel aplikasi selalu dibuat migrasi sebagai `postgres`.
  - [x] Policy `incomes_manage_own` diganti agar `USING` dan `WITH CHECK` juga mensyaratkan `EXISTS (months milik auth.uid())`.
  - [x] Policy `transactions_manage_own` juga mensyaratkan pos induk berada di bulan milik `auth.uid()`.
  - [x] Policy `wishlist_allocations_manage_own` juga mensyaratkan wishlist induk milik `auth.uid()`.
  - [x] Kolom kuota AI di `users` (No 30): `ai_review_count integer DEFAULT 0 NOT NULL` dan `ai_review_window_start date`.
  - [x] Kolom kunci idempoten top up: **tidak perlu** (No 27 selesai lewat `savings_snapshots.id`, diuji integration test No 27).
- [x] Perbarui `src/db/schema.ts` agar sesuai migrasi.
- [x] Setup integration test berhenti memberi `GRANT` tabel ke `authenticated` setelah migrasi, supaya pencabutan hak ikut teruji. Sebagai gantinya, setup meniru default privileges DB asli **sebelum** migrasi.
- [x] Pastikan tidak ada fungsi di skema `public` yang dipakai lewat RPC, dan unggah gambar wishlist (Storage) tidak memakai hak tabel `public`. Cek read-only DB asli:
  - Hanya ada 2 fungsi: `auto_confirm_new_users` (trigger di `auth.users`, hanya mengisi `email_confirmed_at`) dan `rls_auto_enable` (event trigger yang menyalakan RLS). Keduanya tidak bisa dipanggil lewat RPC.
  - Storage: 0 bucket.
  - Kode aplikasi: 0 pemakaian `supabase.from`, `rpc`, atau `storage`.
- [x] Uji di database `kenzo_test` (peran Supabase asli): sisipan lintas akun ditolak, aplikasi (peran `postgres`) tetap berjalan, integration test lulus. Hasil:
  - Integration 48/48 PASS (`db-grants.integration.test.ts` 7 test).
  - Uji negatif: tanpa 0007, `anon` bisa SELECT dan `authenticated` bisa INSERT di 11 tabel. Dengan 0007, tidak ada hak sama sekali.
  - Typecheck, lint, unit, dan build PASS.
- [x] Tulis SQL rollback (GRANT ulang hak semula dan policy lama) di laporan untuk Ken. Lihat "SQL rollback F2" di bawah.
- [x] Commit lokal: `feat(db): revoke data api grants and tighten rls ownership checks` (`ff19e67`).
- [x] **STOP.** Laporkan ke Ken: SQL lengkap, dampak, rollback, dan hasil uji di `kenzo_test`. Tunggu izin eksplisit. Izin Ken: 2026-12-13 16:32 WIB ("approve"), khusus migrasi 0007 ke DB asli.
- [x] Setelah diizinkan: cadangkan hitungan baris dan total uang, jalankan migrasi ke DB asli, ulangi cek hak akses read-only, lalu bandingkan hitungan dan total uang (harus identik). Hasil 2026-12-13 16:33 WIB:
  - Hitungan baris 11 tabel dan total uang **identik** sebelum dan sesudah.
  - Hak `anon`/`authenticated` di tabel aplikasi: 0. Default privileges `postgres` hanya untuk `postgres` dan `service_role`.
  - Ketiga policy memeriksa induk, 2 kolom kuota AI ada, 8 migrasi tercatat, 0 tabel tanpa RLS.

**Prosedur pemulihan F2 (dipisah agar tidak mematahkan kolom kuota AI F5):**

**A. Pemulihan parsial hak akses Data API (bila kode F5 sudah aktif):** jalankan sebagai **migrasi maju baru** yang hanya mengembalikan hak objek yang memang diperlukan + policy lama, **TANPA** `DROP COLUMN ai_review_count` / `ai_review_window_start` dan **TANPA** menghapus baris jurnal `0007`:

```sql
BEGIN;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
DROP POLICY IF EXISTS "incomes_manage_own" ON public.incomes;
CREATE POLICY "incomes_manage_own" ON public.incomes FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "transactions_manage_own" ON public.transactions;
CREATE POLICY "transactions_manage_own" ON public.transactions FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "wishlist_allocations_manage_own" ON public.wishlist_allocations;
CREATE POLICY "wishlist_allocations_manage_own" ON public.wishlist_allocations FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
COMMIT;
```

**B. Rollback penuh 0007 (HANYA setelah aplikasi diturunkan ke commit sebelum F5):**

```sql
BEGIN;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
DROP POLICY IF EXISTS "incomes_manage_own" ON public.incomes;
CREATE POLICY "incomes_manage_own" ON public.incomes FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "transactions_manage_own" ON public.transactions;
CREATE POLICY "transactions_manage_own" ON public.transactions FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "wishlist_allocations_manage_own" ON public.wishlist_allocations;
CREATE POLICY "wishlist_allocations_manage_own" ON public.wishlist_allocations FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
ALTER TABLE public.users DROP COLUMN ai_review_count, DROP COLUMN ai_review_window_start;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797153705774;
COMMIT;
```

---

### [x] Fase 3 — Kunci di Dalam Transaksi (No 10, 11, 19, 26)
> Delegasi: worker (Claude)

- [x] **No 10:** nonaktifkan dan hapus pos (`actions/categories.ts:684,781`) membaca ulang pos dengan `FOR UPDATE` di dalam transaksi. Bila pos sudah nonaktif, kembalikan sukses tanpa mengembalikan kuota lagi. Kuota yang dikembalikan diambil dari baris terkunci; pos yang sudah dihapus permintaan lain dibalas sukses dengan kuota 0.
- [x] **No 11:** `completeOnboarding` mengunci baris `users` dan mengecek status onboarding di dalam transaksi yang sama. Kuncinya `FOR NO KEY UPDATE`, bukan `FOR UPDATE`: sama-sama saling menahan antar-onboarding, tetapi tidak menahan cek foreign key transaksi lain, sehingga tidak deadlock dengan upsert `savings_account`. Permintaan kedua dibalas sukses dengan waktu selesai yang sudah ada.
- [x] **No 19:** buat dan edit gaji pokok (`actions/incomes.ts:209,501`) mengunci baris bulan lalu mengecek gaji pokok yang sudah ada di dalam transaksi.
- [x] **Temuan tambahan (worker PLANAUDITUANG F4):** cek defisit saat hapus pemasukan (`actions/incomes.ts:501-524`) dipindah ke dalam transaksi yang mengunci bulan. Sekarang bonus bisa dihapus bersamaan dengan Bayar Ekstra yang memakainya, sehingga Uang Bebas jadi minus. Hapus bonus yang sama dua kali kini idempoten (keduanya sukses, bonus hilang sekali).
- [x] **No 26:** edit target dan urutan pos (`actions/categories.ts:80,593`) mengunci bulan dan menolak bila bulan sudah ditutup. Ditambah tambah pos (`addCustomCategory`): cek tutup buku dan "maksimal 1 Uang Bebas" kini di bawah kunci bulan.
- [x] Urutan kunci mengikuti aturan proyek: months → wishlists → savings_account. Helper baru `lockOpenMonthForUpdate` (`lib/row-locks.ts`) dipakai semua aksi pos dan pemasukan, sehingga aksi di bulan yang sama antre di level bulan dan tidak saling kunci di level pos. Onboarding: `users` → `savings_account`.
- [x] Integration test dengan `runConcurrently` (`locking.integration.test.ts`, 13 test): 3 nonaktif bersamaan tetap 2 jt, 2 onboarding bersamaan hanya 1 utang, 2 gaji pokok bersamaan hanya 1 tersimpan, edit saat tutup buku ditolak, aksi pos campuran tanpa deadlock, hapus bonus vs Bayar Ekstra. Tiap test memakai "gerbang" kunci (`pg_stat_activity`) agar race pasti terjadi. Tanpa perbaikan: 11 dari 13 gagal. Dua yang tetap lulus (hapus bonus ganda dan simpan utang awal ganda) memang sudah aman di kode lama dan disimpan sebagai penjaga regresi.
- [x] Jalankan lint, typecheck, unit, dan integration test. Hasil (dijalankan ulang lead): typecheck PASS, lint 0 error (49 warning lama), unit 175 pass / 66 skip / 0 fail, integration 61/61 PASS.
- Temuan di luar scope (masuk F4): `updateLiability` dan `deleteLiability` mengunci pos cicilan lalu pos Uang Bebas tanpa mengunci bulan dulu, sehingga masih bisa deadlock dengan `deleteCategory`.

---

### [x] Fase 4 — Urutan Kunci & Batas Nominal (No 20, 23, U1, U2)
> Delegasi: worker (Codex `gpt-6.2-astra`)

- [x] **No 23:** samakan urutan kunci di `lib/category-transaction-tx.ts:66` dan `actions/liabilities.ts:328,522` (users → bulan → pos → utang). Pakai helper di `lib/row-locks.ts`.
- [x] **No 23 (termasuk temuan review PLANAUDITUANG, dipindah dari F3 karena filenya milik F4):** `recordInstallmentPayment` mengunci pos lebih dulu lalu liability, sama seperti `createTransaction` ke pos cicilan, sehingga bayar cicilan bersamaan dengan catat pengeluaran tidak deadlock.
- [x] **No 23 (temuan worker F3):** `updateLiability` dan `deleteLiability` mengunci pengguna dan semua bulan terbuka dengan `lockUserBudget` + `lockOpenMonthsForUpdate` sebelum mengunci pos cicilan dan pos Uang Bebas (urut ID), agar tidak deadlock dengan `deleteCategory` atau berpacu dengan `createMonthlyCycle`. `createLiability` dengan `addToCurrentMonthBudget` juga mengunci pengguna dan bulan lebih dulu.
- [x] **No 23:** ulangi uji beban buatan dari audit (`liability-budget.integration.test.ts`); hasil 0 deadlock.
- [x] **U1:** `parseRupiah` membaca benar format bank (`"50000.00"`, `"50.000,00"`, `"50.000,00 DB"`, `"(50.000,00)"`, `"Rp 50.000"`), plus opsi `{ pasted: true }` pada `onPaste` `QuickTransactionDrawer` untuk tempelan pendek `"500.00"` tanpa merusak ketik live `"1.00"`, dengan unit test per format.
- [x] **U2:** memulihkan transaksi pembayaran yang utangnya sudah dihapus ditolak; memulihkan Bayar Ekstra mengecek ulang sisa Uang Bebas secara atomik; ganti nama utang yang sudah lunas tidak melepas kuota lagi. Integration test lulus di `liability-budget.integration.test.ts`.
- [x] **No 20:** tambahkan batas `max(2_000_000_000)` (`src/schemas/money.ts`) dengan pesan "Nominal maksimal Rp 2 miliar" di semua skema nominal di `src/schemas/*.ts` (Keputusan K6).
- [x] **No 20:** antrean offline menandai transaksi yang ditolak karena validasi sebagai gagal permanen (`invalid: true`, tidak dicoba ulang otomatis).
- [x] Unit test untuk batas nominal (`money-limits.test.ts`), `parseRupiah`, dan antrean offline; integration test untuk deadlock dan rekonsiliasi (`liability-budget.integration.test.ts`).
- [x] Jalankan lint, typecheck, unit, dan integration test (`c407075`, diperkuat perbaikan review di `d0f0d19`).

---

### [x] Fase 5 — Batas Evaluasi AI (No 30)
> Delegasi: tidak

- [x] `actions/ai-review.ts` menambah hitungan kuota secara atomik (`UPDATE ... RETURNING`) dan menolak bila melebihi 5 per hari WIB (Keputusan K3), dengan pesan sisa waktu (`review-quota.ts`).
- [x] Jawaban Gemini divalidasi dengan skema Zod (`parseGeminiReview`). Jawaban yang tidak lolos mengembalikan jatah K3 dan menampilkan pesan gagal, bukan data kosong.
- [x] Panggilan gagal sebelum sampai ke Gemini tidak menghabiskan kuota; plafon percobaan provider (`AI_REVIEW_DAILY_PROVIDER_ATTEMPTS = 15`) membatasi biaya retry jawaban invalid terus-menerus sambil tetap menjaga refund K3.
- [x] Unit test validasi jawaban & kuota (`gemini.test.ts`, `review-quota.test.ts`), integration test kuota (`ai-quota.integration.test.ts`, termasuk 6 panggilan bersamaan dan plafon percobaan provider).
- [x] Persetujuan sebelum data dikirim ke Gemini dikerjakan di `PLANAUDITLANDING.md` (No 14), bukan di sini.

---

### [x] Fase 6 — Error, Header, CSV, Antrean (No 45, 49, 50, 51, U3, U4)
> Delegasi: tidak

- [x] **No 49:** `actions/months.ts:299` memetakan error unik (bulan sudah ada) ke pesan ramah, dan error lain ke pesan umum. SQL dan ID tidak pernah dikirim ke klien; detailnya hanya di log server. Deteksinya lewat `isUniqueViolation` baru di `lib/connection-error.ts` (SQLSTATE 23505 di rantai `cause`). Integration test: 3 pembuatan bulan yang sama bersamaan → 1 sukses, 2 pesan ramah tanpa SQL/ID; gagal dengan kode lama.
- [x] **No 50:** tambahkan header di `next.config.ts` sesuai Keputusan K4. CSP dimulai sebagai `Content-Security-Policy-Report-Only`. Header: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. CSP mengikuti contoh "Without Nonces" di dokumentasi Next.js 16 yang terpasang, ditambah `img-src https:` (foto wishlist dari URL luar), tanpa `upgrade-insecure-requests` (akses LAN `http://`). Belum dipasang endpoint laporan (`report-to`/`report-uri`); penambahan endpoint laporan terkontrol masuk backlog sebelum enforcement.
- [x] **No 51:** `actions/export.ts:36` menambahkan awalan `'` pada sel yang diawali `=`, `+`, `-`, `@`, tab, atau carriage return. Fungsinya dipindah ke `lib/csv.ts` agar bisa diuji. Angka tidak diberi awalan (nominal tetap angka), begitu juga teks satu karakter seperti pengganti data kosong `-`.
- [x] **No 45:** `use-offline-sync.ts` menyimpan `userId` pada setiap item antrean dan hanya mengirim item milik sesi aktif. Item akun lain dibiarkan menunggu, tidak ditandai gagal. Kunci antrean sudah memuat `userId` sejak sebelumnya. Yang ditambah: perangkat mengirim pemilik antrean ke `createTransaction`, sehingga bila sesi browser sudah berganti akun di tab lain, server membalas `retryable` dan transaksi tetap menunggu.
- [x] **U3:** tahun bawaan Analitik memakai `getJakartaToday()`, bukan `new Date().getFullYear()`. Lewat helper `getJakartaYear()` di `lib/month-cycle.ts`, dipakai juga di nilai bawaan tahun `lib/queries/analytics.ts` (bug yang sama).
- [x] **U4:** `createTransaction` mengembalikan nama bulan tujuan bila transaksi offline dipindah ke siklus lain, termasuk pada kiriman ulang idempoten `clientId` (`relocatedToMonth`), dan sinkronisasi offline maupun kirim langsung (`QuickTransactionDrawer`) menampilkan notifikasi bulan tujuan "dicatat di bulan X".
- [x] Unit test untuk pemetaan error, escape CSV, dan filter antrean. Total +10 test: `csv.test.ts` (5), `isUniqueViolation` (2), `getJakartaYear` (1), antrean (2: antrean akun lain tidak tersentuh, bulan tujuan). Integration: `client-safety.integration.test.ts` (No 49, No 45) dan assertion U4 di test No 25.
- [x] Jalankan lint, typecheck, unit, dan `bun run build` (header tidak merusak build). Hasil: typecheck PASS, lint 0 error (49 warning lama), unit 185 pass / 66 skip / 0 fail, integration 63/63 PASS, build PASS. Header terkirim (dicek dengan `next start` sementara + `curl -I`; CSP produksi tanpa `unsafe-eval`). Audit Tailwind baris `.tsx` yang berubah: 0 temuan.

---

### [x] Fase 7 — Audit Dependensi (No 52)
> Delegasi: tidak

- [x] Jalankan `bun audit` dan kelompokkan per paket langsung yang menariknya. Awal: 33 peringatan (1 critical, 11 high, 18 moderate, 3 low).
- [x] Untuk tiap paket langsung, cek dokumentasi resmi dan changelog versi perbaikan. Update hanya bila memenuhi Keputusan K5. Hanya 2 paket langsung yang rentan:
  - `postcss` 8.5.3 → **8.5.29** (pin exact; CHANGELOG resmi 8.5.4–8.5.29 hanya perbaikan bug/keamanan; versi yang sama sudah dipakai `@tailwindcss/postcss` dan `shadcn`). Menutup 4 advisory postcss.
  - `zod` langsung sudah 4.6.7 (aman, advisory `<4.6.6`). Yang rentan adalah salinan `zod@3.25.76` milik `shadcn`/MCP SDK.
- [x] Jalankan lint, typecheck, unit, dan build setelah update: semua PASS. `bun audit` akhir: 29 peringatan (1 critical, 9 high, 16 moderate, 3 low).
- [x] Catat sisa peringatan yang tidak diperbaiki beserta alasannya di laporan akhir. Semua sisa adalah paket turunan. Sesuai K5, tidak dipaksa lewat `overrides`:
  - `@google/genai` → `@modelcontextprotocol/sdk`: `hono`, `@hono/node-server`, `express`/`body-parser`/`qs`, `ajv`/`fast-uri`, `zod@3`. Ini kode server dan klien MCP yang tidak dijalankan aplikasi; aplikasi hanya memanggil Gemini.
  - `shadcn` (CLI pembuat komponen): `undici`, `systeminformation`, `minimatch`, `execa`/`cross-spawn`, `zod@3`. Hanya jalan saat menambah komponen.
  - `drizzle-kit` (dev): `esbuild@0.18.20`. Advisory-nya untuk dev server esbuild, yang tidak dipakai.
  - Satu-satunya critical (`cross-spawn`) dan `systeminformation` hanya berlaku di Windows, jadi tidak memenuhi syarat override K5 (kritis dan berlaku di macOS/Linux).
  - Opsi lanjutan bila Ken mau: `bun audit fix` menaikkan paket turunan dalam rentang induknya (tanpa override). Opsi ini di luar K5, jadi tidak dijalankan.

---

### [x] Penutupan
> Delegasi: review silang

- [x] Review silang `git diff c21ea7d` oleh dua reviewer independen (Review A: isolasi akun/AI/keamanan klien; Review B: integritas uang/urutan kunci/batas nominal/dependensi), termasuk perburuan edge case.
- [x] Lead memverifikasi seluruh temuan `HIGH`/`MEDIUM`/`LOW`/`P1`/`P2` yang valid, lalu memperbaikinya di commit `fix:` (`d0f0d19`).
- [x] Verifikasi akhir: lint (0 error, 49 warning lama), typecheck PASS, unit (`263 pass / 90 skip / 0 fail`), integration `kenzo_test` (`82/82 PASS`), `bun run build` PASS, audit Tailwind v4 (0 non-kanonikal & 0 konflik di `.tsx` berubah), 0 `font-mono` baru, dan cek hak akses DB asli read-only (`11/11` tabel RLS aktif, `0` hak tabel `anon`/`authenticated`).
- [x] 1 entri changelog (`.changelog/2026-12-13_audit_keamanan.md`), perbarui `laporan.md`, commit `docs:` terpisah.
- [x] Laporan ke Ken beserta checklist uji manual gabungan.
- [x] Status plan → `IMPLEMENTED — AWAITING APPROVAL`.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Ada bagian aplikasi yang ternyata memakai Data API | Fitur itu berhenti setelah hak dicabut | Grep `supabase.from`/`rpc` sebelum F2 (saat audit: 0 pemakaian); uji build dan alur utama sebelum STOP |
| Migrasi gagal setengah jalan di DB asli | Hak akses tidak konsisten | Migrasi dalam satu transaksi; SQL rollback siap; cek ulang read-only setelahnya |
| Policy RLS baru lebih lambat | Query Data API lambat | Aplikasi tidak memakai Data API; policy hanya lapis cadangan |
| CSP memblokir skrip Next.js | Halaman rusak | CSP dimulai Report-Only |
| Kunci tambahan menambah waktu tunggu | Aksi sedikit lebih lambat saat bersamaan | Kunci hanya di baris terkait; diuji dengan beban buatan |
| Update dependensi merusak build | Aplikasi tidak bisa di-deploy | Hanya patch/minor dalam semver; build wajib lulus; mudah dibatalkan per commit |
| Integration test mengarah ke DB asli | Data asli rusak | Test hanya berjalan bila URL dan `current_database()` sama-sama `kenzo_test`; perintah tingkat cluster tidak dijalankan di `kenzo_test` |

---

## 5. Definition of Done

- [x] 14 temuan audit + 4 sisa review PLANAUDITUANG (U1–U4) di plan ini selesai.
- [x] Peran `anon` dan `authenticated` tidak punya hak apa pun di tabel `public` DB asli (dicek read-only setelah migrasi).
- [x] Test isolasi antar-akun dan test bersamaan lulus.
- [x] Lint, typecheck, unit, integration (`kenzo_test`), dan build lulus.
- [x] Migrasi ke DB asli hanya dijalankan setelah izin eksplisit Ken, dan hitungan baris serta total uang identik sebelum dan sesudah.
- [x] Review silang selesai, changelog dan `laporan.md` diperbarui.

---

## 6. Log Eksekusi

Pada 13 Desember 2026 Ken menyetujui Codex untuk meneruskan F4 dan kedua review setelah Claude mencapai batas pemakaian. Lead sesi lanjutan dan agent Codex memakai `gpt-6.2-astra` dengan effort high. Setelah Codex kehabisan kredit workspace pada pukul 17:58 WIB (sesaat setelah menulis draf awal perbaikan review), sesi dilanjutkan dan dituntaskan oleh Antigravity.

| Fase | Pelaksana | Commit | Verifikasi |
|---|---|---|---|
| Persiapan | Lead (Claude Code) | `c21ea7d` | Integration dipindah ke database `kenzo_test` (keputusan Ken 2026-12-13) |
| F0 | Lead (Claude Code) | `935d004` | typecheck PASS, lint 0 error, integration 34/34 PASS |
| F1 | Worker Claude `claude-opus-5-5` (effort high) | `8bab9ea` | typecheck PASS, lint 0 error, unit 0 fail, integration 43/43 PASS (dijalankan ulang lead) |
| F7 | Lead (Claude Code) | `f8d0c5f` | typecheck PASS, lint 0 error, unit 0 fail, build PASS, `bun audit` 33 → 29 |
| F2 (kode & uji `kenzo_test`) | Lead (Claude Code) | `ff19e67` | typecheck PASS, lint 0 error, unit 0 fail, build PASS, integration 48/48 PASS, uji negatif tanpa 0007 terdeteksi. **STOP: menunggu izin Ken untuk migrasi DB asli** |
| F2 (migrasi DB asli) | Lead (Claude Code), izin Ken 2026-12-13 16:32 WIB | - | Migrasi 0007 dijalankan 16:33 WIB. Hitungan baris dan total uang identik, 0 hak `anon`/`authenticated`, policy memeriksa induk, 8 migrasi, 0 tabel tanpa RLS |
| F3 | Worker Claude `claude-opus-5-5` (effort high), 1 putaran revisi | `7bf99ed` | typecheck PASS, lint 0 error, unit 175 pass / 66 skip / 0 fail, integration 61/61 PASS (dijalankan ulang lead) |
| F6 | Lead (Claude Code) | `2f9145e` | typecheck PASS, lint 0 error, unit 185 pass / 66 skip / 0 fail, integration 63/63 PASS, build PASS, header dicek `curl -I`, uji negatif No 49 gagal tanpa perbaikan |
| F5 | Claude Code + Codex | `9f351ad` | 6/6 integration test kuota lulus di `kenzo_test`, termasuk 6 permintaan serentak, refund, dan pergantian hari WIB (Gemini tiruan); typecheck & build PASS |
| F4 | Worker Codex `gpt-6.2-astra` (effort high), di-commit Antigravity | `c407075` | typecheck PASS, build PASS, 260 unit test PASS |
| Review silang + Perbaikan | Reviewer A & B (Codex `gpt-6.2-astra` high), perbaikan oleh Codex & Antigravity | `d0f0d19` | typecheck PASS, lint 0 error (49 warning lama), unit 263 pass / 90 skip / 0 fail, integration `kenzo_test` 82/82 PASS, build PASS, Tailwind v4 0 temuan di `.tsx` berubah, 0 `font-mono` baru, DB asli read-only 11/11 RLS & 0 hak `anon`/`authenticated` |
| Penutupan Docs & Approval | Lead (Antigravity) | `7c8f6fc` | Status `IMPLEMENTED — AWAITING APPROVAL` di-commit `7c8f6fc`; disetujui Kenzo ("okee") pada 2026-12-13 18:22 WIB |
