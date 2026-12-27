# 📊 Laporan Progres Pengembangan — Kenzo Treasury

Dokumen ini adalah rekapitulasi status pengerjaan proyek **Kenzo Treasury**, diperbarui secara berkala di setiap checkpoint pengembangan dengan mekanisme *Rolling Window* (maksimal 5 checkpoint aktif terbaru).

---

## 📌 Ringkasan Status Proyek

- **Status Saat Ini:**
  - **Seluruh Fase Backend (B1–B13) & Frontend (F1–F18):** `Approved by Kenzo ✅ (2026-11-15 13:21 WIB)` — Seluruh roadmap telah tuntas 100%.
  - **Revisi UI Pasca-Fase (2026-11-15 13:45 WIB):** Detail rincian `BudgetCategoryCard` diubah dari dropdown inline menjadi Modal Box (`Dialog`) + kompatibilitas Toast Undo 5 detik (`Approved by Kenzo ✅ 2026-11-15 13:46 WIB`).
  - **Batch Revisi Terkumpul (Fase R1–R10 & Action Grid):** `Approved by Kenzo ✅ (2026-11-15 18:33 WIB)` — Seluruh checklist `docs/plans/PLANREVISI.md` tuntas 100% dan terverifikasi penuh (`87/87 bun test PASS`, `typecheck PASS`, `font-mono = 0`, `bun run build PASS`).
  - **Penyelarasan Skeleton Tiap Halaman & Eliminasi Layout Ganda:** `Approved by Kenzo ✅ (2026-11-22 15:02 WIB)`.
  - **Penyelarasan Kontrak Cicilan (Auto-Calculate, Edit & Hapus Cicilan, Pos Lock, Status Target Terpenuhi):** `Approved by Kenzo ✅ (2026-11-22 15:02 WIB)`.
  - **Standardisasi Dialog Konfirmasi Seluruh Aksi Mutasi Finansial & Destruktif:** `Approved by Kenzo ✅ (2026-11-22 15:35 WIB)`.
  - **Skenario 1: Penanda Status "Sudah Dibayar Bulan Ini" & Fitur Bayar Ekstra dari Uang Bebas:** `Approved by Kenzo ✅ (2026-11-22 20:28 WIB)`.
- **Tech Stack Terkunci:**
  - Runtime & Package Manager: Bun (v1.4+)
  - Frontend: Next.js 16 (App Router, React 19, TypeScript)
  - Styling: Tailwind CSS v4 + Shadcn UI + Lucide React (Zero `font-mono`, 100% `tabular-nums`)
  - Form & Validation: React Hook Form + Zod (`@hookform/resolvers/zod`)
  - Database & ORM: Supabase (PostgreSQL) + Drizzle ORM / Drizzle Kit
  - Storage & Image Optimization: HTML5 Canvas WebP Compressor (`<200KB`) + Supabase Storage (`wishlist-images`)
  - Data & Mutasi: Server Components + Server Actions + `revalidatePath`, antrean offline `localStorage` per akun (TanStack Query dihapus 2026-12-25)
  - Charts & Theme: Recharts (`recharts@3.10.1`) + `next-themes` (Dark/Light Mode)
  - AI Review & Celebrations: Google GenAI SDK (`@google/genai@3.3.0`) + `canvas-confetti`

---

## 🚀 Roadmap Pelaksanaan Fase

Seluruh fase teknis didokumentasikan di tiga berkas roadmap:
- 🛠️ **Backend Roadmap:** [`docs/plans/PLANBACKEND.md`](docs/plans/PLANBACKEND.md) (13 Fase Granular: B1–B13 Disetujui ✅)
- 🎨 **Frontend Roadmap:** [`docs/plans/PLANFRONTEND.md`](docs/plans/PLANFRONTEND.md) (18 Fase Granular: F1–F18 Disetujui ✅)
- 🔄 **Revisi Roadmap:** [`docs/plans/PLANREVISI.md`](docs/plans/PLANREVISI.md) (10 Fase Granular: R1–R10 Disetujui ✅)
- 🛡️ **Perbaikan Audit 11 Des 2026 (mode ORKESTRASI; keempat plan PLANAUDITUANG, PLANAUDITKEAMANAN, PLANAUDITLANDING & PLANAUDITUI selesai & disetujui ✅):** [`PLANAUDITUANG.md`](docs/plans/PLANAUDITUANG.md) → [`PLANAUDITKEAMANAN.md`](docs/plans/PLANAUDITKEAMANAN.md) → [`PLANAUDITLANDING.md`](docs/plans/PLANAUDITLANDING.md) → [`PLANAUDITUI.md`](docs/plans/PLANAUDITUI.md) (COMPLETED ✅ 2026-12-25; termasuk audit mobile & keyboard HP M1–M9)

> **Status Roadmap:** Seluruh item checklist Fase B1–B13, F1–F18, dan R1–R10 telah dicentang (`- [x]`) setelah persetujuan eksplisit dari Kenzo.

---

## 📝 Log Checkpoint Terbaru (Maksimal 5 Checkpoint Aktif)

### Checkpoint 1: PLANWISHLISTWEALTH — Dana Wishlist Tetap di Total Simpanan Hingga Ditandai Terbeli (2026-12-27 21:19 WIB)
- **Status:** `IMPLEMENTED — AWAITING APPROVAL` (plan disetujui 2026-12-27; 5 commit lokal kode `d3a4481`..`76d535f` + penutupan docs, belum di-push; K2 data produksi menunggu izin terpisah)
- **Agent:** Antigravity (Lead + 2 worker paralel F2–F3 + 2 reviewer paralel read-only F4, semua `antigravity/gemini-4-neon` `thought_level: xhigh`)
- **Capaian Utama:**
  1. **Total Simpanan 3 Kantong tanpa migrasi DB (F1–F2):** `totalVaultBalance` & `savings_snapshots.total_balance` kini menjumlah `Tabungan Bebas + Dana Darurat + Dana Impian Aktif` (`is_purchased = false`). Alokasi, tarik, dan hapus wishlist belum dibeli mencatat `deltaAmount: 0`, sedangkan `markWishlistAsPurchased` menurunkan Total Simpanan tepat sekali (`wishlist_purchased`, `deltaAmount: -savedAmount`, idempoten).
  2. **Tampilan 3 Kantong lintas halaman (F3 & perbaikan F4):** `WealthHeroCard`, `WealthChartCustomTooltip`, dan `/dashboard/vault` (`EmergencyVaultCard`) kini menampilkan 3 kantong (*Tabungan Bebas*, *Dana Darurat*, *Dana Impian*) yang menjumlah persis ke Total Simpanan, diselaraskan dengan `DashboardSkeleton`, `VaultSkeleton`, dan copy `WishlistPurchaseDialog`.
  3. **Review 2 reviewer paralel (`76d535f`):** perbaikan `clock_timestamp()` WIB, baseline `allSorted[0]` & `delta = 0` pada bucket kosong, 1 MVCC statement di `getSavingsAccount`, skip 2 query fallback di `getAllTimeframeSnapshots`, perbaikan `XAxis`/`YAxis`/`handleMouseMove`/aksesibilitas mobile grafik, dan kontras badge WCAG AA ≥ 4.5:1.
  4. **Verifikasi:** typecheck PASS, lint 0 error / 42 warning (-2 dari baseline), unit 481 test / 0 fail, build PASS, audit Tailwind v4 0 temuan (`font-mono = 0`), seluruh 13 suite integration `kenzo_test` **126/126 PASS**.
- **Berikutnya:** uji manual UI + review akhir oleh Kenzo untuk approval plan, serta keputusan terpisah K2 (1 baris `savings_snapshots` produksi).
- **File Changelog:** [`2026-12-27_wishlist_wealth.md`](.changelog/2026-12-27_wishlist_wealth.md).

### Checkpoint 2: PLANINTEGRITASUANG — Antrean Offline Anti-Hapus, Batal Eksplisit & Idempotensi Mutasi Uang (2026-12-27 19:58 WIB)
- **Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-27 20:06 WIB)` (plan disetujui 2026-12-27; gate STOP F2 lulus; 7 commit lokal `089b35f`..`f15ba9d`, belum di-push)
- **Agent:** Antigravity (Lead + 3 worker paralel F3–F5 + 3 reviewer paralel read-only F6, semua `antigravity/gemini-4-neon` `thought_level: xhigh`)
- **Capaian Utama:**
  1. **Antrean offline lintas tab & Batal eksplisit (B1–B3, R1/R2/R5):** status `cancelled` eksplisit + `neverSent` dihapus sebelum kirim + `cancelClientTransaction` (tombstone bila belum tiba, soft-delete + rekonsiliasi cicilan bila sudah ada), serta hitungan `"pembatalan menunggu server"` di banner.
  2. **Idempotensi menyeluruh tanpa migrasi DB (B4–B8, R3/R4):** `createRequestIdKeeper()` + toast K4 `"Sudah tercatat sebelumnya"` di pengeluaran, Dana Darurat, Tabungan Bebas, bayar cicilan reguler & Bayar Ekstra, pemasukan, dan alokasi/tarik barang impian; query baca ulang pasca-commit dihapus di tabungan (`buildVaultSummaryInTx`), `updateFinanceDefaults`, dan `markWishlistAsPurchased`.
  3. **Review 3 reviewer paralel & K6:** seluruh temuan valid diperbaiki (`621026a`), aturan baru dicatat di `.agents/rules/financial-domain.md` §7, 3 worktree sementara dibersihkan, dan K6 read-only produksi (2 baris < 1 menit) dilaporkan ke Kenzo.
  4. **Verifikasi:** typecheck PASS, lint 0 error / 44 warning, unit 466 pass / 0 fail, build PASS, audit Tailwind 0 temuan, seluruh integration `kenzo_test` **118 pass / 0 fail** (12 berkas).
- **Berikutnya:** commit dokumen approval dan push sendiri oleh Kenzo (muat ulang tab lama sesudah deploy); backlog opsional: temuan form lama Reviewer C di `IncomeSection` & `AllocateWishlistDrawer`.
- **File Changelog:** [`2026-12-27_integritas_uang.md`](.changelog/2026-12-27_integritas_uang.md).

### Checkpoint 3: PLANTOASTLOADING — Status "Menyimpan…" di Semua Form & Hapus Refresh Dobel (2026-12-25 22:09 WIB)
- **Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-25 22:14 WIB)` (plan disetujui 21:52 WIB; gate STOP form transaksi lulus 21:56 WIB)
- **Agent:** Claude Code (lead + 3 worker Claude `claude-opus-5-6`), 2 reviewer Codex `gpt-6.2-astra`
- **Capaian Utama:**
  1. **35 aksi** menampilkan toast loading yang berubah jadi hasil, lewat satu helper `src/lib/action-toast.ts`.
  2. **Koneksi putus** tidak lagi mengganti halaman dengan layar error; pengguna diminta mengecek data dulu sebelum mengulang.
  3. **`router.refresh()`** turun dari 36 menjadi 11 dan dijaga test. Halaman disusun sekali per simpan.
  4. **Verifikasi:** typecheck PASS, lint 0 error / 44 warning, unit 324 pass / 0 fail, integration `kenzo_test` 83 pass / 0 fail, build PASS.
- **Berikutnya:** push oleh Kenzo, lalu approval [`PLANINTEGRITASUANG.md`](docs/plans/PLANINTEGRITASUANG.md) untuk bug uang temuan review (antrean offline dua tab, batal saat jawaban server hilang, Dana Darurat, bayar cicilan).
- **File Changelog:** [`2026-12-25_toast_loading.md`](.changelog/2026-12-25_toast_loading.md).

### Checkpoint 4: PLANAUDITUI Selesai — Keyboard HP, Tombol Sentuh, Konsistensi, Kode Mati & Pecah File (2026-12-25 14:24 WIB)
- **Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-25 14:33 WIB)` (plan disetujui 12:52 WIB; gate STOP uji keyboard lulus 13:26 WIB)
- **Agent:** Claude Code (lead) + worker dan 2 reviewer Claude `claude-opus-5-5` (effort high)
- **Capaian Utama:**
  1. **Keyboard HP:**
     - Drawer dan dialog selalu pas di atas keyboard tanpa status basi (`VisualViewportSync`).
     - Tombol Batal/Simpan menyingkir saat mengetik, dan kolom aktif digulir otomatis.
     - Kolom 16 px dan zoom diizinkan.
     - Diuji 3 putaran oleh Kenzo di Safari iOS.
  2. **Tampilan & aksesibilitas:**
     - Area sentuh ≥ 44 px di HP.
     - Batas status anggaran 80/100% satu sumber.
     - Header/navigasi solid.
     - Kontras tombol peringatan, bingkai kolom salah merah, fokus FAQ.
     - Logout lintas tab.
     - `?month=` salah diberi pemberitahuan.
     - Tenor/tahun bisa diketik ulang, foto wishlist bisa diganti, confetti hanya saat melewati 50%.
  3. **Bersih-bersih:**
     - Kode mati dan paket `cn` + `@tanstack/react-query` dihapus.
     - Query ekspor pindah ke `lib/queries`.
     - 6 berkas besar dipecah (≤ 515 baris) tanpa perubahan perilaku.
     - Audit Tailwind seluruh `src/` dari 42 temuan menjadi 0.
  4. **13 commit lokal** `d31b934..HEAD` (belum di-push), termasuk perbaikan review `421bff5`.
  5. **Verifikasi:**
     - typecheck PASS.
     - lint 0 error / 44 warning.
     - unit 308 pass / 0 fail.
     - integration `kenzo_test` PASS.
     - build PASS.
     - 0 `font-mono` baru.
- **Berikutnya:** commit dokumen approval dan push oleh Kenzo. Keempat plan audit 11 Des 2026 selesai; `docs/review/` sudah dihapus. Posisi toast di HP dibiarkan dulu.
- **File Changelog:** [`2026-12-25_audit_ui.md`](.changelog/2026-12-25_audit_ui.md), audit awal: [`2026-12-25_audit_mobile_keyboard.md`](.changelog/2026-12-25_audit_mobile_keyboard.md).

### Checkpoint 5: PLANAUDITLANDING Selesai — F0–F5, Review Silang & Perbaikan (2026-12-13 18:58 WIB)
- **Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-13 19:23 WIB)`
- **Agent:** Antigravity (pelaksana + 2 subagent `research` read-only atas persetujuan Kenzo)
- **Capaian Utama:**
  1. **8 commit lokal implementasi di `main` pasca `4976b54` (belum di-push):** F0 `f42cb06` (track `public/sw.js` & inventaris), F1 `40ccd0d` (hapus `rolloverSavings` & `isActive` palsu), F2 `2ff49a3` (Batal 5 detik online & antrean offline), F3 `9fece0c` & `a4c4bc9` (layar izin eksplisit sebelum kirim Google Gemini), F4 `f455e63` (`Unduh CSV` + `Cadangan Data (JSON)` dengan `savingsSnapshots` & transaksi `isDeleted`), F5 `74775db` (salin teks landing jujur berbasis siklus gajian, pindahkan `#cara-kerja`, `layout.tsx`, `manifest.json`, SVG, & PNG 192/512/180 via `qlmanage` + `sips` tanpa dependensi baru), perbaikan Review A & B `0bcf103`.
  2. **Perbaikan Review A & B:** perbaikan rentang tanggal gajian `(1–31)` & narasi sweep kas riil (`BentoFeatures`, `WorkflowSection`), `event.preventDefault()` di tombol `Batal`/`Undo` Sonner agar konfirmasi tidak langsung hilang `<200ms`, pre-send queue check & laporan gagal cancel mid-flight (`offline-transaction-queue.ts`, `use-offline-sync.ts`), pemisahan `TRANSACTION_UNDO_TOAST_ID` + `TRANSACTION_UNDO_TOAST_RESET`, serta reset `reviewState` saat mencabut izin AI (`AiMonthlyReviewModal.tsx`).
  3. **Verifikasi Akhir (`0bcf103`):** `typecheck` PASS (0 error), `lint` 0 error (48 warning), unit test `272 pass / 91 skip / 0 fail`, `kenzo_test` berurutan (`ownership`, `client-safety`, `money-integrity`, `liability-budget`) **51/51 PASS**, `bun run build` PASS (11/11 rute), Tailwind v4 `0` non-kanonikal pada 21 `.tsx` berubah, `font-mono` baru `0`.
- **Berikutnya:** Commit dokumen approval (`docs: mark landing audit plan as approved`) + push ke remote oleh Kenzo sendiri, lalu lanjut ke [`PLANAUDITUI.md`](docs/plans/PLANAUDITUI.md) bila siap.
- **File Changelog:** [`2026-12-13_audit_landing.md`](.changelog/2026-12-13_audit_landing.md).

---

## 📚 Rekapitulasi Arsip Milestone Lengkap

| Milestone / Fase | Tanggal Selesai | Ringkasan Capaian Utama | Berkas Changelog |
| :--- | :--- | :--- | :--- |
| **PLANAUDITKEAMANAN Selesai — F0–F7, Review Silang & Perbaikan** | 2026-12-13 | 10 commit perbaikan keamanan & RLS (migrasi 0007 diterapkan atas izin Kenzo, 82/82 integration `kenzo_test` PASS). Disetujui Kenzo 18:22 WIB. | [`2026-12-13_audit_keamanan.md`](.changelog/2026-12-13_audit_keamanan.md) |
| **PLANAUDITUANG Selesai — F0–F6, Review Silang & Penutupan** | 2026-12-13 | 8 commit perbaikan integritas uang (row locks, anti-double-count, 30/30 integration `kenzo_test` PASS). Disetujui Kenzo 01:15 WIB. | [`2026-12-13_audit_uang_closing.md`](.changelog/2026-12-13_audit_uang_closing.md) |
| **PLANAUDITUANG Fase 4: Hitungan Uang Bebas Seragam** | 2026-12-12 | Bayar Ekstra, Analitik, dan Dashboard memakai hitungan Uang Bebas yang sama; ubah gaji onboarding menghitung ulang pos persen. Disetujui Kenzo 22:55 WIB. | [`2026-12-12_audit_f4_uniform_free_money.md`](.changelog/2026-12-12_audit_f4_uniform_free_money.md) |
| **4 Plan Perbaikan Hasil Audit Codebase** | 2026-12-12 | 64 temuan dibagi ke 4 plan ORKESTRASI (Uang, Keamanan, Landing, UI) dan cek hak akses DB asli read-only; plan disetujui Kenzo 22:15 WIB. | [`2026-12-12_audit_fix_plans.md`](.changelog/2026-12-12_audit_fix_plans.md) |
| **Siklus Bulanan Berdasarkan Tanggal Gajian** | 2026-12-11 | Siklus gajian tgl 1–31 (default di onboarding & Pengaturan), DatePicker anti-outside-cycle, dan migrasi `0006` dengan izin Kenzo pukul 20:35 WIB. | [`2026-12-11_payday_based_month_cycle.md`](.changelog/2026-12-11_payday_based_month_cycle.md) |
| **Integritas uang, sesi, antrean offline dan RLS** | 2026-12-11 | Disetujui Kenzo pukul 20:18 WIB. Migrasi 0005 diterapkan dengan izin pukul 20:20 WIB. | [Changelog](.changelog/2026-12-11_money_integrity_session_guard_and_offline_queue.md) |
| **Penyederhanaan Onboarding, Fix Premature Submit, Hydration & Redirect Guard** | 2026-12-01 | Opsi pos onboarding disederhanakan, submit prematur langkah 2→3 diperbaiki, redirect guard & idempotensi onboarding. | [`2026-12-01_onboarding_readonly_uang_bebas.md`](.changelog/2026-12-01_onboarding_readonly_uang_bebas.md) |
| **Reveal Password Toggle, Konfirmasi Password & Nonaktif Autocomplete Auth** | 2026-12-01 | `PasswordInput` dengan toggle reveal, field konfirmasi password, dan suggestion browser dimatikan di halaman auth. | [`2026-12-01_auth_password_reveal_and_confirm.md`](.changelog/2026-12-01_auth_password_reveal_and_confirm.md) |
| **Auth Neo-Brutalism + DotGrid, Full-Viewport Hero & ShapeGrid** | 2026-11-30 | Halaman login dan daftar bergaya Neo-Brutalism dengan latar DotGrid, hero landing setinggi layar dengan latar ShapeGrid. | [`2026-11-30_auth_brutalism_hero_shapegrid.md`](.changelog/2026-11-30_auth_brutalism_hero_shapegrid.md) |
| **Neo-Brutalism Theme & Circular Theme Reveal** | 2026-11-29 | Warna terpusat di CSS variables semantik, tema Neo-Brutalism, dan transisi tema melingkar. | [`2026-11-29_neo_brutalism_semantic_colors_and_theme_transition.md`](.changelog/2026-11-29_neo_brutalism_semantic_colors_and_theme_transition.md) |
| **PLANUI Fase U1–U4: Cold Swiss Mineral & Penyederhanaan Copywriting** | 2026-11-29 | Palet dan elevasi kartu baru, primitives & navbar diselaraskan, istilah teknis di UI diganti bahasa sehari-hari. | [`2026-11-29_cold_swiss_mineral_ui_overhaul.md`](.changelog/2026-11-29_cold_swiss_mineral_ui_overhaul.md) |
| **PLANANALYTICS Fase A1–A3: Halaman Analitik Finansial 4-Tier** | 2026-11-25 | Merombak `/dashboard/analytics` menjadi 4 tier terfokus dengan filter tahun, KPI ringkas, Grouped Bar, Donut, dan Budget Discipline. | [`2026-11-25_redesign_analytics_4_tier.md`](.changelog/2026-11-25_redesign_analytics_4_tier.md) |
| **PLANWEALTHCHART Fase 1–7: Wealth Hero Card & Trajectory Chart** | 2026-11-24 | Mengimplementasikan `WealthHeroCard`, grafik time-series `WealthTrajectoryChart`, dan snapshot `savings_snapshots` di dashboard Tier 1. | [`2026-11-24_wealth_trajectory_chart.md`](.changelog/2026-11-24_wealth_trajectory_chart.md) |
| **Skenario SC-16: Preservasi Soft-Delete Permanen Transaksi** | 2026-11-23 | Mengeliminasi hard-delete fisik dan mempertahankan record `isDeleted = true` permanen untuk jejak audit finansial. | [`2026-11-23_sc16_permanent_soft_delete_audit_trail.md`](.changelog/2026-11-23_sc16_permanent_soft_delete_audit_trail.md) |
| **Skenario SC-15: Proteksi Transfer Brankas Dana Darurat** | 2026-11-23 | Memblokir transfer jika target Rp 0 dan meminta konfirmasi sadar saat target 100% tercapai. | [`2026-11-23_sc15_guard_emergency_fund_transfer_zero_or_full_target.md`](.changelog/2026-11-23_sc15_guard_emergency_fund_transfer_zero_or_full_target.md) |
| **Skenario SC-13: Proteksi Pembuatan Siklus Bulan Baru** | 2026-11-23 | Memblokir pembuatan bulan baru jika siklus aktif belum tutup buku tanpa konfirmasi sadar. | [`2026-11-23_sc13_guard_month_creation_unclosed_previous_cycle.md`](.changelog/2026-11-23_sc13_guard_month_creation_unclosed_previous_cycle.md) |
| **Skenario SC-12: Realokasi Kuota Belanja Pelunasan Cicilan** | 2026-11-23 | Realokasi dinamis sisa kuota cicilan yang ditandai lunas di bulan aktif ke Uang Bebas secara atomik. | [`2026-11-23_sc12_reallocate_unspent_quota_when_liability_settled.md`](.changelog/2026-11-23_sc12_reallocate_unspent_quota_when_liability_settled.md) |
| **Skenario SC-11: Edit, Hapus & Auto-Refund Wishlist** | 2026-11-23 | Validasi perubahan target, proteksi wishlist dibeli, dan pengembalian atomik dana ke Tabungan Bebas saat dihapus. | [`2026-11-23_sc11_wishlist_edit_delete_and_auto_refund.md`](.changelog/2026-11-23_sc11_wishlist_edit_delete_and_auto_refund.md) |
| **Skenario SC-10: Over-Allocation Guard pada Wishlists** | 2026-11-23 | Proteksi alokasi melebihi sisa kekurangan barang impian, likuiditas tabungan bebas terlindungi. | [`2026-11-23_sc10_prevent_wishlist_over_allocation.md`](.changelog/2026-11-23_sc10_prevent_wishlist_over_allocation.md) |
| **Skenario SC-09: Pencegahan Pos Hantu saat Menghapus Cicilan** | 2026-11-23 | Menjaga flag isTemporary: true pada pos yang dilepas keterikatannya agar tidak diwariskan ke siklus baru. | [`2026-11-23_sc09_prevent_ghost_categories_on_liability_deletion.md`](.changelog/2026-11-23_sc09_prevent_ghost_categories_on_liability_deletion.md) |
| **Skenario SC-08: Validasi Pokok Utang Tidak Boleh < Total Terbayar** | 2026-11-23 | Server-side FOR UPDATE row lock mencegah pokok utang diedit lebih kecil dari yang sudah dibayar. | [`2026-11-23_sc08_prevent_total_debt_smaller_than_paid.md`](.changelog/2026-11-23_sc08_prevent_total_debt_smaller_than_paid.md) |
| **Skenario SC-07: Hard Freeze Mutasi Tabungan pada Barang Impian Terbeli** | 2026-11-23 | Anti-magic money: mutasi alokasi & penarikan dikunci permanen saat isPurchased = true. | [`2026-11-23_sc07_freeze_mutations_on_purchased_wishlists.md`](.changelog/2026-11-23_sc07_freeze_mutations_on_purchased_wishlists.md) |
| **Skenario SC-06: Shock Deficit Guard pada Freelance Income Deletion** | 2026-11-23 | Pencegahan defisit mendadak saat pemasukan sampingan dihapus/dikurangi, dialog bahaya sadar. | [`2026-11-23_sc06_shock_deficit_guard_on_income_deletion.md`](.changelog/2026-11-23_sc06_shock_deficit_guard_on_income_deletion.md) |
| **Skenario SC-05: Penyesuaian Plafon Bulan Terakhir Cicilan & Relokasi Dana Menganggur** | 2026-11-23 | Target cicilan capped ke min(monthlyPayment, sisa pokok), surplus otomatis dialihkan ke uang bebas. | [`2026-11-23_sc05_last_month_installment_remaining_principal.md`](.changelog/2026-11-23_sc05_last_month_installment_remaining_principal.md) |
| **Skenario SC-03 & SC-04: Zero-Based Budgeting Rebalancing & Custom Category Leak Protection** | 2026-11-22 | Konservasi zero-sum saat edit target pos dan penyerapan kuota uang bebas saat tambah pos kustom. | [`2026-11-22_sc03_sc04_zbb_rebalancing_and_custom_category_leak_protection.md`](.changelog/2026-11-22_sc03_sc04_zbb_rebalancing_and_custom_category_leak_protection.md) |
| **Skenario SC-14: Tutup Buku Menyapu Bersih Surplus Realisasi Kas (Total Pemasukan – Total Kas Keluar)** | 2026-11-22 | Sweep saldo berbasis surplus kas riil bersih (max(0, income - expenses)), anti-uang menguap. | [`2026-11-22_sc14_real_cashflow_surplus_sweep.md`](.changelog/2026-11-22_sc14_real_cashflow_surplus_sweep.md) |
| **Skenario 2 (SC-02): Reopen Month Sweep Reversal & Anti-Double-Counting** | 2026-11-22 | Kolom sweptAmount di DB, penarikan kembali saldo sweep saat buka buku, dan anti-defisit guard. | [`2026-11-22_sc02_reopen_month_sweep_reversal_anti_double_counting.md`](.changelog/2026-11-22_sc02_reopen_month_sweep_reversal_anti_double_counting.md) |
| **Skenario 1 (SC-01): Status "Sudah Dibayar Bulan Ini" & Bayar Ekstra dari Uang Bebas** | 2026-11-22 | Badge hijau lunas bulan ini, tombol bayar ekstra dari uang bebas, validasi anti-defisit, dan undo rekonsiliasi. | [`2026-11-22_liability_extra_installment_and_paid_status.md`](.changelog/2026-11-22_liability_extra_installment_and_paid_status.md) |
| **Standardisasi Dialog Konfirmasi Seluruh Aksi Mutasi Finansial & Destruktif** | 2026-11-22 | Modal konfirmasi bayar cicilan, hapus transaksi, hapus pemasukan, hapus template pos, tutup buku, dan wishlist terbeli. | [`2026-11-22_action_confirmation_dialogs.md`](.changelog/2026-11-22_action_confirmation_dialogs.md) |
| **Penyelarasan Kontrak Cicilan** | 2026-11-22 | Smart auto-calculate pokok/tenor/angsuran, penguncian pos cicilan, dan modal edit cicilan terpusat. | [`2026-11-22_liability_smart_auto_calculate_and_budget_lock.md`](.changelog/2026-11-22_liability_smart_auto_calculate_and_budget_lock.md) |
| **Rekonfigurasi Skeleton Tiap Halaman** | 2026-11-22 | 5 skeleton otentik terdedikasi per rute, eliminasi layout ganda di `PageSectionSkeleton.tsx`. | [`2026-11-22_page_specific_skeletons_and_eliminate_double_layout.md`](.changelog/2026-11-22_page_specific_skeletons_and_eliminate_double_layout.md) |
| **Standarisasi Semua Modal Box & Sheet** | 2026-11-15 | Eliminasi padding Dialog, footer solid hitam nempel tepi-ke-tepi, tombol close lega. | [`2026-11-15_standardize_all_modal_boxes_fixed_header_footer_and_scrollable_body.md`](.changelog/2026-11-15_standardize_all_modal_boxes_fixed_header_footer_and_scrollable_body.md) |
| **Layout Card Pos 2 Baris, Animasi Tab Rp/% & 36 Ikon Finansial** | 2026-11-15 | MonthSelector 360px 2 baris, animasi geser sliding indicator, dan ekspansi 36 ikon finansial Lucide. | [`2026-11-15_refine_onboarding_template_cards_and_full_width_button.md`](.changelog/2026-11-15_refine_onboarding_template_cards_and_full_width_button.md) |
| **Implementasi Penuh Fase R1–R10 (Pilihan A Batch)** | 2026-11-15 | 100% zero-emoji, onboarding wizard, single-source of truth database, dynamic categories, concurrency guard, caching & performa. | [`2026-11-15_implement_phases_r1_to_r10_batch.md`](.changelog/2026-11-15_implement_phases_r1_to_r10_batch.md) |
| **Master Plan Revisi PLANREVISI.md (R1–R10)** | 2026-11-15 | Penyusunan backlog revisi 10 fase via /grill-me dan resolusi 17 temuan audit EGM. | [`2026-11-15_create_planrevisi_workflow.md`](.changelog/2026-11-15_create_planrevisi_workflow.md) |
| **Backend B7–B13 & Frontend F7–F18** | 2026-11-15 | Penuntasan penuh seluruh roadmap backend dan frontend (100% tuntas & disetujui). | [`2026-11-14_complete_phases_b7_b13_and_f7_f18.md`](.changelog/2026-11-14_complete_phases_b7_b13_and_f7_f18.md) |
| **Relokasi Plan ke `docs/plans/`** | 2026-11-14 | Memindahkan roadmap ke `docs/plans/` dan memperbarui seluruh referensi path. | [`2026-11-14_move_plans_to_docs_plans.md`](.changelog/2026-11-14_move_plans_to_docs_plans.md) |
| **Fase F6: Executive Summary Card & Cashflow KPI** | 2026-10-18 | Komponen `ExecutiveSummaryCard` dengan Multi-Zone Health Progress Bar + 7 unit test. | [`2026-10-18_fase_f6_executive_summary_card_cashflow_kpi.md`](.changelog/2026-10-18_fase_f6_executive_summary_card_cashflow_kpi.md) |
| **Fase B6: Multi-Source Incomes Engine** | 2026-10-18 | Kontrak tipe, query read-only, dan Server Actions pemasukan (`addIncome`, `updateIncome`, `deleteIncome`) + 11 unit test. | [`2026-10-18_fase_b6_server_actions_multi_source_incomes.md`](.changelog/2026-10-18_fase_b6_server_actions_multi_source_incomes.md) |
| **Optimasi Token Efisiensi Dokumentasi** | 2026-10-18 | Perampingan `AGENTS.md` (~45% hemat token) dan penerapan mekanisme Rolling Window di `laporan.md`. | [`2026-10-18_optimize_markdown_token_efficiency.md`](.changelog/2026-10-18_optimize_markdown_token_efficiency.md) |
| **Refactor Clean Page Architecture** | 2026-10-18 | Pemisahan `CashflowSummaryCard`, `DashboardHubCard`, `BudgetCategoryCard`, dan `BudgetCategoryList` dari `dashboard/page.tsx`. | [`2026-10-18_refactor_clean_page_architecture_and_feature_cards.md`](.changelog/2026-10-18_refactor_clean_page_architecture_and_feature_cards.md) |
| **Fase F5: Month Selector & 1-Click Generator** | 2026-10-18 | Komponen `MonthSelector`, `CreateMonthDialog`, integrasi URL `/dashboard?month=<id>`, dan baseline query bulan. | [`2026-10-18_fase_f5_dropdown_pemilih_bulan_generator.md`](.changelog/2026-10-18_fase_f5_dropdown_pemilih_bulan_generator.md) |
| **Fase B5: Month Lifecycle & Category Generator** | 2026-10-16 | Pemisahan modular 4 lapis, actions create/close/reopen, automatic savings sweep, 9 unit test lulus. | [`2026-10-16_fase_b5_server_actions_month_lifecycle.md`](.changelog/2026-10-16_fase_b5_server_actions_month_lifecycle.md) |
| **Fase B4: Shared Zod Validation Schemas** | 2026-10-15 | 8 skema validasi Zod terpusat di `src/schemas/`, inferensi tipe TS, 16 unit test lulus. | [`2026-10-15_fase_b4_shared_zod_schemas.md`](.changelog/2026-10-15_fase_b4_shared_zod_schemas.md) |
| **Fase F4: App Shell & Mobile Layout** | 2026-10-15 | `AppHeader`, `MobileBottomNav`, `DashboardLayout`, skeleton loading, dan error boundary. | [`2026-10-15_fase_f4_app_shell_mobile_layout_navigasi.md`](.changelog/2026-10-15_fase_f4_app_shell_mobile_layout_navigasi.md) |
| **Fase F3: Landing Page Publik 12 Seksi** | 2026-10-14 | Landing page publik lengkap, floating chassis iPhone titanium murni CSS, bebas `font-mono`. | [`2026-10-14_fase_f3_halaman_depan_publik_landing_page.md`](.changelog/2026-10-14_fase_f3_halaman_depan_publik_landing_page.md) |
| **Migrasi Edge Proxy Next.js 16** | 2026-10-14 | Migrasi middleware lama ke konvensi resmi Next.js 16 `src/proxy.ts`. | [`2026-10-14_migrate_middleware_to_proxy_next16.md`](.changelog/2026-10-14_migrate_middleware_to_proxy_next16.md) |
| **Fase F2: Setup Atomik Shadcn UI** | 2026-10-14 | Pemasangan 18 komponen atomik Shadcn UI, design tokens semantik Oklch, dan dark mode. | [`2026-10-14_fase_f2_setup_komponen_atomik_shadcn_ui.md`](.changelog/2026-10-14_fase_f2_setup_komponen_atomik_shadcn_ui.md) |
| **Fase B3: Financial Calculation Engine** | 2026-10-13 | Single source of truth rumus finansial di `src/lib/financial-calculations.ts`, 21 unit test lolos. | [`2026-10-13_fase_b3_financial_calculation_engine.md`](.changelog/2026-10-13_fase_b3_financial_calculation_engine.md) |
| **Fase B2: Supabase SSR & Auth Actions** | 2026-10-13 | Server Actions login/register, RLS aktif di 9 tabel publik, SSR cookie handler. | [`2026-10-13_fase_b2_supabase_ssr_and_auth_actions.md`](.changelog/2026-10-13_fase_b2_supabase_ssr_and_auth_actions.md) |
| **Instalasi Skill Domain Proyek** | 2026-10-13 | Integrasi skill `tanstack-query`, `recharts`, `zod`, dan `pwa-development` di `.agents/skills/`. | [`2026-10-13_add_project_specific_skills.md`](.changelog/2026-10-13_add_project_specific_skills.md) |
| **Penyelarasan Supabase Auth** | 2026-10-12 | Penghapusan kolom `password` dari `public.users`, integrasi profil 1:1 ke Supabase Auth. | [`2026-10-12_remove_users_password_and_align_supabase_auth.md`](.changelog/2026-10-12_remove_users_password_and_align_supabase_auth.md) |
| **Restrukturisasi Aturan & Invarian** | 2026-10-12 | Pemecahan aturan modular `.agents/rules/` dan kodifikasi invarian finansial anti-duplikasi. | [`2026-10-12_reorganize_rules_and_financial_domain.md`](.changelog/2026-10-12_reorganize_rules_and_financial_domain.md) |
| **Fase B1: Drizzle ORM & Skema 9 Tabel** | 2026-10-10 | Skema 9 tabel database, singleton pooling `src/db/index.ts`, dan migrasi Drizzle Supabase. | [`2026-10-10_phase_b1_completion.md`](.changelog/2026-10-10_phase_b1_completion.md) |
| **Fase F1: Inisialisasi Next.js 16 & Bun** | 2026-10-09 | Setup Next.js 16 App Router, Tailwind CSS v4, Bun runtime, dan provider query client. | [`2026-10-09_phase_f1_completion.md`](.changelog/2026-10-09_phase_f1_completion.md) |
| **Fase 0: Spesifikasi & Arsitektur Awal** | 2026-10-09 | Perumusan `PRD.md`, ERD 9 tabel Excalidraw, blueprint awal, dan migrasi Bun. | [`2026-10-09_initial_prd_and_rules.md`](.changelog/2026-10-09_initial_prd_and_rules.md) |
