# PLANANTISLOP — Audit & Perombakan Copywriting dan UI Anti-AI-Slop + Opsi B Dashboard

> **Status:** IMPLEMENTED — AWAITING APPROVAL (selesai 2027-01-02 21:22 WIB; menunggu review & persetujuan Kenzo; baseline commit `dcb611a`, 6 commit implementasi/perbaikan `a789e3f..23040b1`)
> **Goal:** Menghilangkan seluruh AI slop pada copywriting dan UI dari Landing Page sampai seluruh workspace Dashboard, menerapkan **Opsi B** (batas Brankas 3 kantong vs Sisa Kas Bulan Ini), memperbaiki kontras WCAG AA (termasuk tombol primary Dark Mode), dan menuntaskan bug layout/sentuh mobile 360px di dalam identitas **Neo-Brutalism Primary Orange (`docs/DESIGN-SYSTEM.md`)**.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2027-01-02)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.

---

## 0. Ringkasan Temuan & Baseline

Audit baca-saja menyeluruh pada `dcb611a` (working tree bersih; `0 font-mono` pada angka, `0` emoji literal, font `Geist` sudah aktif) menemukan 6 kelompok masalah yang akan diselesaikan:

| Area | Temuan Terverifikasi | Dampak | Berkas Utama |
|---|---|---|---|
| **Opsi B (Batas Brankas vs Kas Bulan Ini)** | Subteks `WealthHeroCard` hanya menulis *"Total simpanan Anda saat ini."* dan `CashflowCockpitCard` belum menegaskan bahwa Sisa Kas Bulan Ini belum masuk Brankas sebelum Tutup Buku | User bingung kenapa gaji/sisa bulan berjalan tidak ikut angka Hero (terutama saat saldo Brankas `Rp 0`) | `WealthHeroCard.tsx`, `CashflowCockpitCard.tsx`, `(overview)/page.tsx` |
| **Kejujuran Konten & Copy AI-Slop** | Klaim ekspor `"Excel"` palsu di `settings/page.tsx`; klaim `"< 5 Detik"` (6×) & angka kompetitor karangan (`15-30 Detik`, `> 30 Detik`); `+15.000` di drawer padahal replace bukan tambah; jargon `"Sub-Second Quick Add"`, `"secara atomik"`, `"selebrasi Confetti"`, `"Dynamic Freedom Buffer"`, `"Nihil Overbudget!"`; em/en-dash (`—`/`–`) bocor di 8 lokasi; synonym cycling 4 nama untuk Settings & Wishlist | Tampilan & tulisan terasa seperti template AI dan menurunkan kepercayaan produk | Seluruh `landing/*`, `dashboard/*`, `categories/*`, `transactions/*`, `incomes/*`, `liabilities/*`, `wishlists/*`, `savings/*`, `analytics/*`, `settings/*`, `ai/*`, `month-cycle.ts` |
| **Landing Page Layout & Bento** | 9 eyebrow dari 10 section (batas ≤ 4); 8/10 header center identik; `BentoFeatures` adalah 6 kartu 3-kolom simetris (bukan Bento); pill versi `v1.0` + trust strip di Hero; `LandingNavbar` pakai `backdrop-blur`/`border-b`/`rgba`; `MobileShowcase` punya 10+ hardcoded color & `<Button>` mati; `ComparisonTable` lebar `108.3%` tanpa `min-w`; `FaqAccordion` `not-last:border-b-0` memotong border 5 kartu | Halaman depan terasa generik AI SaaS dan melanggar `DESIGN-SYSTEM.md` sendiri | `src/app/page.tsx`, `src/components/features/landing/*.tsx` |
| **Kontras WCAG AA & Warna Hardcoded** | Dark Mode `--primary: #ea580c` + `--primary-foreground: #ffffff` hanya **3.56:1** (< 4.5:1); Light Mode `bg-warning/10 text-warning` (~2.9:1); `AppCategoryIcon` masih hardcode `amber-*`/`indigo-*`/`emerald-*`; nomor langkah `WorkflowSection` (~2.3:1); logo `AppHeader` pakai simbol `$` | Teks tombol Dark Mode & badge warning sulit dibaca; pelanggaran Zero Hardcoded Colors; simbol mata uang salah | `globals.css`, `AppCategoryIcon.tsx`, `AppHeader.tsx`, `WorkflowSection.tsx`, `CashflowCockpitCard.tsx`, `BudgetCategoryCard.tsx` |
| **Affordance Palsu & Konflik `.brutal-card`** | `.brutal-card-interactive` dipasang di 20+ kartu statis tak-clickable; `<Card border-dashed>` empty state (`LiabilityTrackerCard`, `WishlistCard`) & border merah `overbudget` (`BudgetCategoryCard`) tertimpa `.brutal-card !important`; `onboarding/error.tsx` menampilkan pesan *"Kendala Memuat Dashboard"* | Hover kartu menipu klik; empty state & status overbudget kehilangan pembeda visual | `globals.css`, `BudgetCategoryCard.tsx`, `DashboardHubCard.tsx`, `AnalyticsKpiGrid.tsx`, `LiabilityItemCard.tsx`, `WishlistCard.tsx`, `landing/*.tsx`, `onboarding/error.tsx` |
| **Bug Mobile 360px, Motion & Skeleton** | `DataExportPanel` tombol mewarisi `whitespace-nowrap` (meluap 360px); footer Step 3 `OnboardingWizard` overflow 360px; `ThemeToggle` `overflow-hidden` memotong hit-area 44px jadi 36px; `<select>` `text-xs` di `BudgetCategoryCard` memicu zoom iOS; `transition-all` (~12 file) & `backdrop-blur-md` di tooltip chart; `SettingsSkeleton` masih 3 kolom (aktual 2); `Sparkles` generik di 11 tempat non-AI | Overflow horizontal di HP, zoom tak diinginkan di Safari iOS, CLS skeleton, dan motion tidak patuh `prefers-reduced-motion` | `DataExportPanel.tsx`, `OnboardingWizard.tsx`, `ThemeToggle.tsx`, `BudgetCategoryCard.tsx`, `ui/{button,skeleton,dialog,input}.tsx`, `*Skeleton.tsx`, `*Chart.tsx` |

**Baseline (`dcb611a`, 2027-01-02):** `git status` bersih; verifikasi terakhir pada commit kode `76d535f` (typecheck PASS, lint 0 error / 42 warning, unit 481 test / 0 fail, build PASS, Tailwind v4 0 temuan). Akan diverifikasi ulang di Preflight.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | Arah visual UI | Pertahankan **Neo-Brutalism Primary Orange (`docs/DESIGN-SYSTEM.md`)** — rombak copy AI-slop, Bento Grid asimetris (`grid-flow-dense`), kontras Dark Mode, dan seluruh bug UI di dalamnya | Disetujui (2027-01-02) |
| K2 | Batas Brankas vs Sisa Kas Bulan Ini (**Opsi B**) | Pertahankan pemisahan data (0 perubahan rumus DB/grafik). Perjelas subteks `WealthHeroCard` + tampilkan hint mikro sisa kas bulan berjalan **hanya** saat `!isClosed && remainingCash > 0`, serta perjelas subteks `CashflowCockpitCard` soal Tutup Buku | Disetujui (2027-01-02) |
| K3 | Kontras tombol CTA Dark Mode (`--primary-foreground`) | Ubah `.dark --primary-foreground` di `src/app/globals.css` dari `#ffffff` (**3.56:1**, gagal WCAG AA) menjadi `#141210` (**5.25:1**, lulus WCAG AA — konsisten dengan `--success-foreground` & `--warning-foreground` Dark Mode) | Disetujui (2027-01-02) |
| K4 | Kamus Istilah Tunggal Aplikasi (Anti Synonym-Cycling) | Seragamkan seluruh aplikasi: `/dashboard/settings` → **`Pengaturan`**; `/dashboard/vault` → **`Brankas`** / **`Brankas Simpanan`**; Wishlist → **`Wishlist`** (kantong saldo tetap **`Dana Impian`**; tombol `Lunasi` → **`Genapkan`**); pronomina **`Anda`** & **`Kata Sandi`**; status anggaran **`Aman` / `Mendekati Batas` / `Lewat Batas` / `Defisit`**; status siklus **`Aktif` / `Sudah Ditutup`**; istilah **`Rasio Tabungan`**, **`Pemasukan Tambahan`**, **`Pindahkan Sisa ke Tabungan`** | Disetujui (2027-01-02) |
| K5 | Kejujuran Konten (`content-honesty.md`) | Hapus klaim ekspor `"Excel"`, klaim `"< 5 Detik"` (6×), angka kompetitor karangan (`15-30 Detik` / `> 30 Detik`), dan `"100% Terencana/Privat"` — ganti dengan mekanisme faktual aplikasi (*input nominal langsung aktif, 3 langkah simpan*, *ekspor CSV & JSON*, *data terisolasi per akun*) | Disetujui (2027-01-02) |
| K6 | Ikon Logo Header (`AppHeader.tsx`) | Ganti inline SVG simbol Dolar (`$`) menjadi ikon vektor `Wallet` (Lucide) atau monogram `KT` agar selaras dengan aplikasi Rupiah | Disetujui (2027-01-02) |

### 1.1 Batasan Global

- **Nol perubahan database/backend uang:** Tidak ada migrasi SQL, perubahan skema DB, perubahan rumus `financial-calculations.ts`, perubahan Server Actions mutasi uang, atau penambahan paket dependency baru.
- **Invarian proyek mutlak:** `0 font-mono` pada angka/metrik, `0` literal emoji, `0` warna hardcoded Tailwind/hex di seluruh `src/components/**` dan `src/app/**`, wajib `tabular-nums` pada angka.
- **Em-dash & En-dash Ban:** `0` karakter `—` atau `–` pada seluruh teks UI terlihat, `<title>`, dan output `formatCycleRange` (gunakan `-` atau `|`).
- **Hormati keputusan lama Kenzo:** Pertahankan `autoComplete="off"` di `/login` & `/register` (disetujui 2026-12-01), font `Geist`, CSS native device mockup (diperbaiki tanpa hardcoded colors & tanpa `<Button>` mati), Smart Navbar scroll-hide (solid `bg-background` tanpa `backdrop-blur`/`border-b`), serta `router.refresh()` tetap 11 (`action-feedback-guard.test.ts` tetap hijau).
- **Verifikasi UI:** Manual oleh Kenzo saja (dilarang browser automation / Playwright / Puppeteer).

### 1.2 Fokus Review

| # | Skenario / Invarian | Yang Diharapkan | Dites di |
|---|---|---|---|
| R1 | Guard anti-slop lintas `src/app/` & `src/components/` | `0` warna hardcoded Tailwind/hex di komponen, `0` em/en-dash pada string UI terlihat & `formatCycleRange`, `0` `"Excel"` di settings, `0` `"< 5 Detik"` & `"Sub-Second Quick Add"`, `0` `transition-all` pada komponen/primitif, `0` `font-mono` | F5 (`ui-antislop-guard.test.ts`), unit |
| R2 | Kontras WCAG AA & Mobile Native Ergonomics | `.dark --primary-foreground: #141210` (≥ 4.5:1), badge warning Light Mode pakai teks kontras tinggi (`text-foreground`), `ThemeToggle` tanpa `overflow-hidden` di `<Button>`, `<select>` `BudgetCategoryCard` aman dari auto-zoom iOS (`pointer-coarse:text-base` / Shadcn `Select`), `globals.css` punya `touch-action: manipulation` & reduced-motion `.brutal-btn:active` | F1 & F4, unit + audit Tailwind v4 |
| R3 | Opsi B State Guard di `WealthHeroCard` & `CashflowCockpitCard` | Hint sisa kas bulan ini di `WealthHeroCard` muncul **hanya** saat `!isClosed && remainingCash > 0`; **tersembunyi** saat `isClosed === true` (arsip) atau `remainingCash <= 0` (defisit/nol); angka headline tetap `vault.totalVaultBalance` | F4 (`WealthTrajectoryChart.test.tsx`), unit |
| R4 | Layout Bento, Affordance & Overflow 360px | `BentoFeatures` memakai `grid-flow-dense` + span asimetris; 0 `.brutal-card-interactive` di kartu non-clickable; empty state dashed (`LiabilityTrackerCard`, `WishlistCard`) bukan `<Card>`; `DataExportPanel` punya `whitespace-normal`; `ComparisonTable` punya `min-w`; `FaqAccordion` tanpa `not-last:border-b-0`; `OnboardingWizard` Step 3 tidak overflow 360px | F2, F3, F4, F5 (`ui-antislop-guard.test.ts` + unit) |
| R5 | Regresi Fungsional & Guard Eksisting | `typecheck`, `lint` (0 error, ≤ 42 warning), seluruh unit test (termasuk `month-cycle.test.ts`, `frontend-phases-f7-f18.test.tsx`, `AnalyticsDashboard.test.tsx`, `action-feedback-guard.test.ts`, `gemini.test.ts`), audit kanonikal Tailwind v4 (`nonCanon: 0, conflicts: 0`), dan `bun run build` lulus 100% | F1–F6 |

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    P["Preflight"] --> F1["F1: Fondasi CSS, Kontras, Primitif & App Shell"]
    F1 --> F2["F2: Landing Page Anti-Slop & Bento Grid"]
    F1 --> F3["F3: Auth & Onboarding Polish"]
    F1 --> F4["F4: Dashboard Core, Opsi B & Arus Kas"]
    F2 --> F5["F5: Sub-Halaman, AI Modal & Shared UI Tests"]
    F3 --> F5
    F4 --> F5
    F5 --> F6["F6: Review Silang (3 Reviewer) & Penutupan"]
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Skill & Rules | Bergantung pada | Gate |
|---|---|---|---|---|---|---|
| 1 | F1 Fondasi CSS, Kontras, Primitif & App Shell | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/{button,dialog,input,skeleton,shape-grid}.tsx`, `src/components/common/{AppCategoryIcon,PaydayField,NetworkStatusBanner,IconPicker,SlidingSegmentedControl}.tsx`, `src/components/layout/{AppHeader,MobileBottomNav,DashboardLayout,ThemeToggle,DashboardErrorBoundary}.tsx`, `src/lib/month-cycle.ts`, `src/lib/__tests__/month-cycle.test.ts`, `docs/DESIGN-SYSTEM.md` | `design-taste-web`, `copywriting`, `frontend-design.md`, `DESIGN-SYSTEM.md` | Preflight | Lanjut |
| 2 | F2 Landing Page Anti-Slop & Bento Grid | Worker A, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/app/page.tsx`, `src/components/features/landing/*.tsx` (12 berkas) | `design-taste-web`, `copywriting`, `frontend-design.md`, `DESIGN-SYSTEM.md` | F1 | Lanjut |
| 2 | F3 Auth & Onboarding Polish | Worker B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/app/(auth)/layout.tsx` (baru), `src/app/(auth)/{login,register}/page.tsx`, `src/components/features/auth/*.tsx`, `src/app/onboarding/{page,error}.tsx`, `src/components/features/onboarding/*.tsx` | `design-taste-web`, `copywriting`, `frontend-design.md`, `DESIGN-SYSTEM.md` | F1 | Lanjut |
| 2 | F4 Dashboard Core, Opsi B & Arus Kas Harian | Worker C, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/app/(dashboard)/layout.tsx`, `src/app/(dashboard)/dashboard/(overview)/page.tsx`, `src/components/layout/DashboardSkeleton.tsx`, `src/components/features/dashboard/*.tsx`, `src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx`, `src/components/features/months/*.tsx`, `src/components/features/categories/*.tsx`, `src/components/features/transactions/*.tsx`, `src/components/features/incomes/*.tsx` | `design-taste-web`, `copywriting`, `recharts`, `frontend-design.md`, `DESIGN-SYSTEM.md` | F1 | Lanjut |
| 3 | F5 Sub-Halaman, AI Modal & Shared UI Tests | Worker D (UI sub-halaman) + Lead (sync shared test & guard), Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/app/(dashboard)/dashboard/{wishlists,vault,analytics,settings}/page.tsx`, `src/components/layout/{Wishlists,Vault,Analytics,Settings}Skeleton.tsx`, `src/components/features/{liabilities,wishlists,savings,analytics,settings,ai}/*.tsx`, `src/components/features/analytics/__tests__/AnalyticsDashboard.test.tsx`, `src/lib/ai/gemini.ts`, `src/components/features/__tests__/frontend-phases-f7-f18.test.tsx`, `src/components/features/__tests__/ui-antislop-guard.test.ts` (baru) | `design-taste-web`, `copywriting`, `recharts`, `frontend-design.md`, `DESIGN-SYSTEM.md` | F2, F3, F4 | Lanjut |
| 4 | F6 Review Silang (3 Reviewer Paralel) & Penutupan | Lead + 3 Reviewer read-only, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`, sesi baru independen tanpa konteks Lead) | Perbaikan temuan review (`fix:`), `.changelog/`, `laporan.md`, `docs/plans/PLANANTISLOP.md` | `quality-verification`, `change-documentation`, `code-review`, `edge-case-hunter`, `design-taste-web`, `copywriting` | F5 | Review akhir Ken |

- **Kenapa F1 & F5 tidak di gelombang yang sama:**
  - **F1** memegang `globals.css`, primitif `ui/*` & `common/*`, serta `month-cycle.ts` yang dipakai bersama oleh F2, F3, F4, dan F5.
  - **Gelombang 2** menjalankan batas maksimum **3 worker paralel** (F2, F3, F4) di 3 worktree terisolasi dengan kepemilikan file 100% terpisah (Worker C tidak menyentuh `frontend-phases-f7-f18.test.tsx`).
  - **F5** dijalankan di Gelombang 3 agar tetap dalam batas maks 3 worker paralel per gelombang, sekaligus menjadi titik penyelarasan berkas test bersama (`frontend-phases-f7-f18.test.tsx`) dan guard baru (`ui-antislop-guard.test.ts`) setelah F4 & F5 sama-sama masuk.
- **Worktree:** 3 checkout sementara di Gelombang 2 (Worker A, B, C), dibereskan segera setelah Gelombang 2 terintegrasi dan di-commit; Worker D di Gelombang 3 memakai 1 worktree sementara lalu dibereskan setelah commit F5.
- **Susunan Reviewer Akhir (F6 — perkiraan > 40 file → 3 reviewer paralel read-only):**
  - **Audit wajib bersama untuk ketiga reviewer:** selain `code-review` dan playbook `edge-case-hunter`, **ketiga reviewer juga wajib memeriksa sisa AI slop** pada copywriting (`copywriting/references/ai-tells.md` + `content-honesty.md`) dan UI/visual (`design-taste-web/references/ai-tells-and-anti-patterns.md` + `preflight-checklist.md`) — termasuk memastikan tidak ada em/en-dash baru, klise AI, contrast reveal, negation list, trailing pile-on, reflexive three, klaim tanpa bukti, badge/ikon dekoratif, atau pola template SaaS yang tersisa.
  - **Reviewer A (F1 Fondasi + F2 Landing Page):** `web-ui-hydration-css-and-forms.md` & `ui-layout-shift-and-worst-case-data.md` + audit AI slop Landing/CSS.
  - **Reviewer B (F3 Auth/Onboarding + F4 Dashboard Core & Opsi B):** `state-lifecycle-and-weird-user-actions.md` & `input-boundary-encoding-and-search.md` + audit AI slop Auth/Onboarding/Dashboard.
  - **Reviewer C (F5 Sub-Halaman, AI Modal & A11y/Mobile Cross-Check):** `web-ui-hydration-css-and-forms.md` & `ui-layout-shift-and-worst-case-data.md` (cakupan terpisah khusus sub-halaman & dialog) + audit AI slop Sub-halaman/AI Modal.
- **Alasan pilihan model:** Semua agent memakai `antigravity/gemini-4-neon` (`thought_level: xhigh`) sesuai kesepakatan sesi sebelumnya; keterbatasan keluarga model sama pada reviewer dimitigasi dengan 3 sesi baru independen tanpa konteks Lead dan cakupan diff terpisah. *(Jika Kenzo ingin mengganti reviewer ke model keluarga lain, sebutkan sebelum approve.)*

---

## 3. Rincian Fase & Checklist Eksekusi

### [ ] Preflight
> Delegasi: tidak

- [x] Pastikan `git status --short` bersih pada berkas yang dipegang plan; catat commit awal (`dcb611a`).
- [x] Jalankan baseline `bun run typecheck`, `bun run lint`, dan `env -u TEST_DATABASE_URL bun test` agar status awal terukur (typecheck PASS, lint 0 error / 42 warning, unit 481 test / 0 fail).

---

### [ ] Fase 1 — Fondasi CSS, Kontras Dark Mode, Primitif & App Shell
> Delegasi: tidak

- [x] Perbarui `src/app/globals.css`:
  - **K3:** ubah `.dark --primary-foreground` ke `#141210` (kontras 5.25:1 pada `#ea580c`).
  - Tambah token permukaan mockup ponsel (agar `MobileShowcase` tidak memakai hardcoded hex/Tailwind di F2), misal `--device-chassis` / `--device-screen` di `:root` & `.dark`.
  - Tambah rule `.brutal-card[data-state="overbudget"]` agar border merah `var(--destructive)` tidak dikalahkan `!important`.
  - Tambah baseline mobile-web di `@layer base`: `-webkit-tap-highlight-color: transparent`, `button, a, [role="button"] { touch-action: manipulation; }`, `@media (pointer: coarse) { input, textarea, select { font-size: 16px; } }`.
  - Matikan travel transform `.brutal-btn:active` di `@media (prefers-reduced-motion: reduce)`.
- [x] Perbarui `src/app/layout.tsx`:
  - Hapus em-dash (`—`) pada `<title>` (`"Kenzo Treasury | Keuangan Pribadi & Siklus Gajian"`), hapus jargon `"mobile-first"` di `description`, dan tambahkan `interactiveWidget: "resizes-content"` pada `viewport`.
- [x] Perbarui primitif bersama:
  - `src/components/ui/button.tsx`: ganti `transition-all` → `transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150`.
  - `src/components/ui/dialog.tsx`: ubah `<span className="sr-only">Close</span>` → `"Tutup"`, tambah `overscroll-contain` pada area scroll bila relevan.
  - `src/components/ui/skeleton.tsx`: tambah `motion-reduce:animate-none`.
  - `src/components/ui/input.tsx`: tambah `pointer-coarse:text-base` selain `max-md:text-base` agar tablet layar sentuh aman dari zoom.
  - `src/components/ui/shape-grid.tsx`: tambahkan guard `prefers-reduced-motion` pada `onDown` (`clickCascade`).
- [x] Perbarui komponen umum & utilitas bersama:
  - `src/components/common/AppCategoryIcon.tsx`: hapus warna Tailwind hardcoded (`amber-*`, `indigo-*`, `emerald-*`), ganti ke semantic tokens (`warning`, `primary`, `chart-2`, `success`).
  - `src/components/common/IconPicker.tsx`: ganti `transition-all` → `transition-colors duration-150`.
  - `src/components/common/PaydayField.tsx`: ganti en-dash `"Tanggal Gajian (1–31)"` → `"Tanggal Gajian (1-31)"`.
  - `src/components/common/NetworkStatusBanner.tsx`: rapikan copy `"Sedang offline: pengeluaran baru disimpan di perangkat."` & hindari 2 bullet `•` dalam 1 baris.
  - `src/components/common/SlidingSegmentedControl.tsx`: pastikan ergonomi sentuh aman (`touchHitAreaClassName` atau tinggi aman di coarse pointer).
  - `src/lib/month-cycle.ts` & `src/lib/__tests__/month-cycle.test.ts`: ubah `formatCycleRange` dari en-dash `` `${start} – ${end}` `` ke hyphen `` `${start} - ${end}` `` dan selaraskan 6 ekspektasi di `month-cycle.test.ts`.
- [x] Perbarui App Shell (`src/components/layout/`):
  - `AppHeader.tsx`: ganti inline SVG simbol `$` ke ikon vektor `Wallet` (K6), hapus subtitle `"Sistem Anggaran Mandiri"`, seragamkan label nav (`"Brankas"`, `"Wishlist"`, `"Pengaturan"`, `"Keluar"`), pastikan tap target ≥ 44px.
  - `MobileBottomNav.tsx`: seragamkan label `"Pengaturan"` (bukan `"Backup"`), tambah `motion-reduce:active:scale-100` & `transition-[transform,color]`.
  - `ThemeToggle.tsx`: hapus `overflow-hidden` pada `<Button>` agar `touchHitAreaClassName` 44px tidak terpotong; hapus duplikat `sr-only` `"Toggle..."`; ganti `transition-all` ke `transition-[transform,opacity] duration-200 motion-reduce:transition-none`.
  - `DashboardLayout.tsx`: tambah skip-to-main link (`sr-only focus:not-sr-only`) + `id="main-content"` di `<main>`.
  - `DashboardErrorBoundary.tsx`: tambah props opsional `title` & `description` (agar `onboarding/error.tsx` tidak salah konteks), ganti `min-h-[60vh]` → `min-h-[60dvh]`, dan hapus jargon `"di database"`.
- [x] Sinkronkan `docs/DESIGN-SYSTEM.md` §2–§3 (`Geist` menggantikan rujukan lama `Inter`, dan `.dark --primary-foreground: #141210`).
- [x] Verifikasi F1: `typecheck`, `lint`, `bun test src/lib/__tests__/month-cycle.test.ts`, dan full unit test. Commit F1.

---

### [ ] Fase 2 — Landing Page Anti-AI-Slop & Bento Grid Nyata
> Delegasi: worker

- [x] `src/app/page.tsx`: hapus em-dash (`—`) di metadata title, hapus `"mobile-first"`, ubah wrapper ke `min-h-dvh`, dan bungkus `<main className="flex-1 w-full max-w-full overflow-x-clip">`.
- [x] `src/components/features/landing/LandingNavbar.tsx`: patuhi `DESIGN-SYSTEM.md` §6 (`bg-background` solid tanpa `backdrop-blur-md`, tanpa `border-b`, tanpa hardcoded `rgba`, `transition-transform duration-300`), hapus badge `PWA`, seragamkan CTA ke `"Mulai Gratis"`, tambah `aria-expanded` & handler `Escape`, perbesar link menu mobile (`min-h-11`).
- [x] `src/components/features/landing/HeroSection.tsx` & `HeroBackground.tsx`:
  - Hapus pill versi `v1.0` + `animate-pulse` dot + panah placebo dan hapus trust micro-strip di bawah CTA (jaga Hero stack ≤ 4 elemen agar mockup naik mendekati viewport awal).
  - Lebarkan H1 ke `max-w-5xl` (2 baris desktop), pangkas subtext ≤ 18 kata tanpa reflexive three, seragamkan CTA primer `"Mulai Gratis"`, ganti en-dash `25–24` → `25-24`, perbaiki typo `"Terlunas"` & nama pos realistis di mockup, tambah label `"Contoh Tampilan"`, perbaiki stack baris pos mockup untuk 360px (`flex-col sm:flex-row`).
  - Di `HeroBackground.tsx`: pertimbangkan `speed={0}` agar hemat CPU namun tetap merespons hover.
- [x] `src/components/features/landing/MetricsStrip.tsx`: hapus persentase slogan (`100% Terencana`, `100% Privat`, `< 5 Detik`) dan ganti dengan 4 fakta mekanisme nyata tanpa klaim tak terverifikasi.
- [x] `src/components/features/landing/ProblemSolutionSection.tsx`: hapus eyebrow meta-label, hapus weasel attribution (`"banyak orang"`) & jargon (`"Kerapuhan... konvensional"`, `"memonetisasi"`, `"snapshot"`), ubah ke header rata kiri, ganti unicode `✕`/`✓` ke Lucide `<X />`/`<Check />` (`shrink-0 aspect-square rounded-full`), gunakan `.brutal-card`, hapus unused import `ArrowRight`.
- [x] `src/components/features/landing/BentoFeatures.tsx`:
  - Rombak dari 6 kartu 3-kolom simetris menjadi **Bento Grid asimetris nyata** (`grid-flow-dense`, `lg:grid-cols-6` dengan variasi `col-span-4` / `col-span-2` / `col-span-3` dan variasi latar tonal `bg-primary/5` / `bg-muted/25`, 0 void kosong).
  - Hapus badge `Pilar 1..6` + penomoran ganda `1..6.`, ganti `.brutal-card-interactive` → `.brutal-card`, hapus `truncate` yang memotong highlight, hapus en-dash (`1-31`), bullet `•`, `5×/hari` → `5 kali/hari`, dan calque `"disapu"`.
- [x] `src/components/features/landing/MobileShowcase.tsx`:
  - Hapus seluruh hardcoded colors (`#080914`, `indigo-500`, `neutral-*`, `bg-black`) → pakai token semantik CSS dari F1 (`globals.css`).
  - Hapus `<Button>` mati di dalam mockup (ganti `<div>` + `aria-hidden="true"`), hapus `animate-float` & `hover:scale` tak tergate, pangkas subtext ≤ 20 kata, hapus klise `"Secepat Kilat"` / `"dalam 5 Detik"` / `"Kasir Kilat"`.
- [x] `src/components/features/landing/WorkflowSection.tsx`: hapus eyebrow & footer duplikat `"Terstruktur & Jelas"` di 4 kartu, ganti `.brutal-card-interactive` → tata letak langkah bernomor yang kontras (`text-primary/80`, lulus WCAG AA), ganti `"1 ketukan"` & `"menyapu"`.
- [x] `src/components/features/landing/SecuritySection.tsx`: hapus eyebrow meta-label, header rata kiri, ganti `.brutal-card-interactive` → `.brutal-card`, hilangkan pengulangan `"Terpisah per akun"` & jargon `"snapshot"`, hapus unused imports (`ShieldCheck`, `FileCheck2`).
- [x] `src/components/features/landing/ComparisonTable.tsx`: hapus angka detik kompetitor karangan (`15-30 Detik`, `> 30 Detik`) & klaim `"< 5 Detik"`, hapus eyebrow & badge `PWA`, perbaiki total lebar kolom `100%` + `min-w-170` agar scroll horizontal mulus di 360px, pangkas ke 5-6 baris pembeda faktual.
- [x] `src/components/features/landing/FaqAccordion.tsx`: hapus eyebrow ganda `"Tanya Jawab"`, hapus bug `not-last:border-b-0` yang memotong garis bawah 5 kartu pertama, ganti `5×/hari` → `5 kali/hari` & `"snapshot"` → `"riwayat saldo tabungan"`, hilangkan subtext klise AI.
- [x] `src/components/features/landing/LandingFooter.tsx`: hapus eyebrow `"Mulai Sekarang"`, klise `"Tidak ada lagi rasa cemas..."`, fake-profound kicker, 4 pill duplikat, dan badge `PWA`; samakan label tautan dengan `LandingNavbar` & CTA primer `"Mulai Gratis"`.
- [x] Total eyebrow seluruh Landing Page dijaga **≤ 3** (`ceil(10/3) = 4`), variasi header tidak semua rata tengah, dan `text-[10px]` informatif dinaikkan minimal `text-xs`.
- [x] Verifikasi F2: `typecheck`, `lint`, unit test, audit Tailwind v4.

---

### [ ] Fase 3 — Auth & Onboarding Polish
> Delegasi: worker

- [x] Buat `src/app/(auth)/layout.tsx` (metadata `<title>` spesifik rute) atau set metadata bersih; bungkus form `/login` & `/register` dengan landmark `<main>`.
- [x] Perbarui `src/app/(auth)/login/page.tsx`, `src/app/(auth)/register/page.tsx`, dan `src/components/features/auth/PasswordInput.tsx`:
  - Jadikan pill brand `Kenzo Treasury` sebagai `<Link href="/">` agar navigasi tidak buntu.
  - Seragamkan pronomina **`Anda`** (ganti `bulananmu`), seragamkan **`Kata Sandi`** (ganti label `Password`), hilangkan jargon `cashflow` dan tanda seru `!` pada toast status rutin.
  - Ganti `transition-all` → `transition-colors`, pastikan tombol submit `min-h-11`.
  - **Wajib pertahankan `autoComplete="off"`** sesuai keputusan Kenzo `2026-12-01`.
- [x] Perbarui `src/app/onboarding/page.tsx` & `src/app/onboarding/error.tsx`:
  - Hapus em-dash (`—`) pada `<title>` (`"Penyiapan Awal Keuangan - Kenzo Treasury"`).
  - Pass props `title="Kendala Memuat Penyiapan Awal"` & `description` kontekstual ke `DashboardErrorBoundary` di `onboarding/error.tsx`.
- [x] Perbarui `src/components/features/onboarding/{OnboardingWizard,OnboardingStepSalary,OnboardingStepTemplates,OnboardingStepLiabilities,use-onboarding-wizard}.*`:
  - Perbaiki typo `"Pondasi"` → `"Fondasi"`, ganti `"Settings"` → `"Pengaturan"`, `"setup"` → `"penyiapan awal"`, hilangkan penomoran 3× bertumpuk (`Langkah N:` di H2 step).
  - Perbaiki overflow 360px: top bar `flex-col sm:flex-row`, step tabs ringkas di `< sm` dengan `disabled={item.num >= step}` & `aria-current={isCurrent ? "step" : undefined}`, singkat CTA Step 3 menjadi `"Simpan & Mulai"` (1 ikon) + footer `flex-col-reverse sm:flex-row`, bar alokasi pakai `flex-wrap gap-1`.
  - Kaitkan seluruh `<Label htmlFor>` + `id` (atau `aria-label` jelas pada baris template dinamis Step 2), ganti `transition-all` (3 lokasi) ke properti eksplisit, dan naikkan tap target chip/toggle.
- [x] Verifikasi F3: `typecheck`, `lint`, unit test (`recalculate-percent-templates.test.ts` + full unit), audit Tailwind v4.

---

### [ ] Fase 4 — Dashboard Core, Opsi B & Arus Kas Harian
> Delegasi: worker

- [x] Terapkan **Opsi B** lintas `src/app/(dashboard)/dashboard/(overview)/page.tsx`, `src/components/features/dashboard/WealthHeroCard.tsx`, dan `src/components/features/dashboard/CashflowCockpitCard.tsx`:
  - Teruskan prop opsional `openMonthRemainingCash` (`!currentMonthDetail.isClosed && remainingCash > 0 ? remainingCash : undefined`) dari `page.tsx` ke `WealthHeroCard`.
  - Di `WealthHeroCard.tsx`: ubah subteks `"Total simpanan Anda saat ini."` → `"Dana terkumpul di Brankas, di luar kas belanja bulan berjalan."`; tampilkan catatan mikro **hanya** saat `openMonthRemainingCash && openMonthRemainingCash > 0`: `"Sisa kas bulan ini (+Rp X) masuk ke Tabungan Bebas saat Tutup Buku."` (`tabular-nums`). Hapus 3 badge mikro `text-[9px]` dekoratif (`Likuid`, `Wishlist`) atau naikkan readability (`% Target` tetap informatif dengan kontras ≥ 4.5:1), perbaiki kontras badge warning Light Mode (`text-foreground`), bersihkan dead classes `border-border/80 shadow-xs` yang ditimpa `<Card>`.
  - Di `CashflowCockpitCard.tsx`: hapus `"Kondisi kas prima..."`, colon reveal `"Waspada:"`, `"Overbudget"`, `"Arsip Bulan Lalu"`, `"Realisasi Belanja"`, `"Batas Kas:"`; seragamkan status (`Aman` / `Mendekati Batas` / `Defisit`), subteks `"Pemasukan dikurangi belanja bulan ini (belum dipindah ke Brankas; sisa akhir masuk ke Tabungan Bebas saat Tutup Buku)."`, ganti ikon `Sparkles` → `ArrowLeftRight`/`Wallet`, ganti `transition-all duration-300` → `transition-[width] duration-200 motion-reduce:transition-none`, perbaiki kontras badge warning Light Mode.
- [x] Perbarui `src/app/(dashboard)/layout.tsx`, `src/app/(dashboard)/dashboard/(overview)/page.tsx`, `src/components/layout/DashboardSkeleton.tsx`, dan komponen dashboard lainnya:
  - Hapus `animate-in fade-in-50 duration-200` pada wrapper halaman & skeleton; lengkapi `DashboardSkeleton` dengan bentuk blok `IncomeSection` & `LiabilityTrackerCard`.
  - `WealthTrajectoryChart.tsx`: ubah label periode ke bahasa Indonesia (`30 Hari`/`30H`, `12 Minggu`/`12Mgg`, `12 Bulan`/`12Bln`, `3 Tahun`/`3Thn`), hapus `"Sumbu Y: ..."`, ringkas instruksi, ganti tooltip `bg-popover/95 backdrop-blur-md` → `bg-popover` solid, set `animationDuration={200}` & hormati `prefers-reduced-motion`.
  - `DashboardOverviewHeader.tsx`, `DashboardHubCard.tsx`, `DashboardHubSection.tsx`, `DashboardSetupNotices.tsx`: hapus decorative status dot, hapus `.brutal-card-interactive` dari `DashboardHubCard` yang tidak clickable penuh (atau jadikan tautan utuh), seragamkan label (`Aktif` / `Sudah Ditutup`, `Buka Pengaturan`, `Buka Wishlist`, `Buka Analitik`, `Dana Darurat`), hapus jargon (`Hub`, `Wizard`, `Settings`, `database`, `template`), ganti `Sparkles` non-AI, perbaiki `grid-cols-3` tombol header di 360px agar tidak terpotong (`truncate`), hapus dead classes `border-border/80 shadow-2xs` di `<Button>`.
- [x] Perbarui `src/components/features/{months,categories,transactions,incomes}/*.tsx`:
  - `CreateMonthDialog.tsx` & `MonthSelector.tsx`: hapus `Sparkles` non-AI, hapus decorative status dot, ganti `"Generate Bulan"` → `"Buat Bulan"`, `"Siklus bulan berhasil dibuat!"` → `"Bulan baru dibuat"`, hapus jargon `"lembar kerja"`/`"template"`, perbaiki tap target tombol `h-7` bersebelahan & kontras infobox warning.
  - `BudgetCategoryList.tsx` & `BudgetCategoryCard.tsx`: ganti `.brutal-card-interactive` → `.brutal-card` + `data-state={isOverbudget ? "overbudget" : undefined}`, ganti `<select>` native `text-xs` ke Shadcn `<Select>` atau tambah `pointer-coarse:text-base` + `.brutal-input`, seragamkan label (`Lewat Batas`, `Mendekati Batas`, `Terpakai`, `Sisa`, hapus `"Zero-Based Budgeting"` & `"Kustom"`), perbaiki kontras warning Light Mode, ganti `transition-all`.
  - `QuickTransactionDrawer.tsx` & `TransactionSubList.tsx`: hapus eyebrow `"Sub-Second Quick Add"`, hapus tanda `+` menyesatkan pada quick amount pills (`15.000`, `25.000`, dst.) & tombol (`"Catat Pengeluaran"`), hapus jargon `"notifikasi Toast Undo"` & `"Klik"`, ganti `transition-all` & tambah `motion-reduce:active:scale-100`, tingkatkan tap target quick pills.
  - `IncomeSection.tsx`: ubah `"Sumber Pemasukan: Gaji Pokok vs Freelance"` → `"Pemasukan Bulan Ini"`, seragamkan `"Pemasukan Tambahan"`, hapus jargon `"buffer"` & AI cliché kartu Gaji Pokok, ubah grid modal `grid-cols-2` → `grid-cols-1 sm:grid-cols-2` agar tidak mepet di 360px, ganti `Sparkles` → `TrendingUp`, naikkan tap target preset chip.
- [x] Perbarui `src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx`: tambah test **R3** (Opsi B: hint sisa kas tampil saat `!isClosed && remainingCash > 0`, hilang saat `isClosed` atau `remainingCash <= 0`, headline tetap `totalVaultBalance`) dan selaraskan label baru. *(Worker C tidak mengedit `frontend-phases-f7-f18.test.tsx` — diselaraskan di F5.)*
- [x] Verifikasi F4: `typecheck`, `lint`, `bun test src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx`, audit Tailwind v4.

---

### [ ] Fase 5 — Sub-Halaman, AI Modal & Penyelarasan Shared UI Tests
> Delegasi: worker

- [x] Perbarui halaman & skeleton (`wishlists`, `vault`, `analytics`, `settings`):
  - Hapus `animate-in fade-in-50 duration-200` pada keempat `page.tsx` dan keempat `*Skeleton.tsx`.
  - `settings/page.tsx`: **hapus klaim palsu `"Excel"`** → `"CSV atau JSON"`, seragamkan judul `Pengaturan & Cadangan Data`.
  - `wishlists/page.tsx`: hapus jargon `"Sinking fund ... selebrasi Confetti, dan kompresor foto WebP"` → copy lugas manfaat pengguna.
  - `vault/page.tsx`: selaraskan subtitle & hindari duplikasi H1/H2 identik dengan `EmergencyVaultCard`.
  - `SettingsSkeleton.tsx`, `WishlistsSkeleton.tsx`, `AnalyticsSkeleton.tsx`, `VaultSkeleton.tsx`: perbaiki jumlah kolom ekspor Settings (`3 → 2`), tambah skeleton `PaydayField`, tambah `pt-0` pada kartu gambar `WishlistsSkeleton`, samakan surface `.brutal-card`.
- [x] Perbarui `src/components/features/liabilities/*.tsx`:
  - Ganti `"Tracking Cicilan & Utang Bertarget Lunas"` → `"Cicilan & Utang"`; hapus `"secara atomik"` → `"otomatis"`; ringkas duplikasi pesan Uang Bebas di `LiabilityPayDialog`; ganti `Sparkles` non-AI; ubah empty state `<Card border-dashed>` → `<div>` dashed dengan CTA; hapus `.brutal-card-interactive` dari `LiabilityItemCard` non-clickable; ganti `transition-all duration-500` → `transition-[width] duration-200 motion-reduce:transition-none`.
- [x] Perbarui `src/components/features/wishlists/*.tsx`:
  - Seragamkan istilah (`Wishlist` / `Dana Impian`), ganti `"Hampir Lunas!"` / `"Lunasi"` → `"95% terkumpul"` / `"Genapkan"`, hapus `"WebP Auto-Compress <200KB"`, `"Alokasi Sinking Fund"`, `"Penyelamatan Dana Otomatis:"`, dan tanda seru `!` berlebih.
  - Ganti `Sparkles` di `WishlistEditDialog` (`<Check />`), `WishlistCard` (`<Wallet />`), & `AllocateWishlistDrawer`; ubah empty state `<Card border-dashed>` → `<div>` dashed; hapus `.brutal-card-interactive` & `hover:scale-105` gambar statis; ganti overlay `backdrop-blur-md` ke surface solid kontras tinggi; naikkan tap target quick pills di `AllocateWishlistDrawer`; ganti `transition-all`.
- [x] Perbarui `src/components/features/savings/EmergencyVaultCard.tsx`:
  - Ubah H2 kartu ke `"Ringkasan Simpanan"` (tidak menduplikasi H1 halaman), hapus badge dekoratif `"Terproteksi"`, ganti `"Top-Up Bebas"` → `"Setor Bebas"`, ubah `"menu Settings"` jadi `<Link href="/dashboard/settings">Atur target di Pengaturan</Link>`, hilangkan colon reveal & pengulangan teks ketahanan, kurangi nested borders sub-kotak (`bg-muted/35` tanpa border ganda), ganti `transition-all duration-500` → `transition-[width] duration-200 motion-reduce:transition-none`, dan reset `allowOverTarget` + `amountRaw` saat dialog ditutup.
- [x] Perbarui `src/components/features/analytics/*.tsx` & `AnalyticsDashboard.test.tsx`:
  - Hapus `.brutal-card-interactive` dari 4 kartu KPI statis (`AnalyticsKpiGrid`); ganti 3 tooltip `backdrop-blur-md` → `bg-popover` solid; ganti `transition-all duration-300` → `transition-[width] duration-200 motion-reduce:transition-none`; perbaiki kepadatan 360px (pisah Masuk/Keluar & nama kategori agar tidak terpotong `truncate`, cek `margin.left >= 0` di Recharts).
  - Copy: hapus `"rapor KPI"`, seragamkan `"Rasio Tabungan"` (bukan `"Savings Rate"`), perbaiki `"Kemana"` → `"Ke Mana"` / `"Sebaran Pengeluaran"`, rapikan subtitle chart.
- [x] Perbarui `src/components/features/settings/*.tsx`:
  - **Bug kritis 360px:** tambah `whitespace-normal w-full` pada kedua `<Button>` ekspor di `DataExportPanel.tsx`; hapus badge `"Data Milik Anda"`; ganti `"snapshot tabungan"` → `"riwayat saldo tabungan"`.
  - `FinanceDefaultsPanel.tsx`: ganti en-dash `3–6x` → `3-6x`, selaraskan teks pengeluaran wajib vs tombol kelipatan gaji, ganti judul & label (`Pengaturan Dasar Keuangan`, `Gaji Pokok Bulanan (Rp)`), hapus badge dekoratif, naikkan tap target pill `%`.
  - `BudgetTemplateManager.tsx`: ganti judul `"Daftar Pos Anggaran Rutin"`, seragamkan 3 label ke `"Target Bawaan"`, ganti toggle `Rp/%` custom 22px ke `<SlidingSegmentedControl />` (sesuai `DESIGN-SYSTEM.md` §9), ganti `transition-all`.
- [x] Perbarui `src/components/features/ai/AiMonthlyReviewModal.tsx` & `src/lib/ai/gemini.ts`:
  - Ganti jargon teknis (`"AI Financial Advisor • Gemini"`, `"Gemini Live Insight"`, `"Deterministic Engine"`, `"Nihil Overbudget!"`, `"Rekomendasi Taktis"`, `"Sweep/disapu"`, `"Dynamic Freedom Buffer"`, `"di bawah 5 detik"` di fallback `gemini.ts`) ke bahasa Indonesia lugas.
  - Ganti 4 blok `animate-pulse` manual dengan `<Skeleton />`, kurangi nested border 3 lapis, naikkan tap target tombol teks link.
- [x] **Lead (berkas bersama):** selaraskan seluruh assertion copy di `src/components/features/__tests__/frontend-phases-f7-f18.test.tsx` & buat `src/components/features/__tests__/ui-antislop-guard.test.ts` (**R1 & R4**) untuk mengunci agar AI slop tidak kembali.
- [x] Verifikasi F5: `typecheck`, `lint`, seluruh unit test (`env -u TEST_DATABASE_URL bun test`), audit Tailwind v4.

---

### [ ] Fase 6 — Review Silang (3 Reviewer Paralel), Verifikasi Penuh & Penutupan
> Delegasi: review silang

- [x] Hitung ulang besar diff (`git diff --shortstat dcb611a..HEAD -- ':(exclude)docs/plans/*' ':(exclude).changelog/*' ':(exclude)laporan.md' ':(exclude)bun.lock'` → 102 file, 4.893 baris), lalu dispatch **3 reviewer paralel read-only** (Reviewer A: F1+F2; Reviewer B: F3+F4; Reviewer C: F5 + A11y/Mobile cross-check) dengan bekal `code-review`, `edge-case-hunter`, **serta audit sisa AI slop (`copywriting` + `design-taste-web`)**.
- [x] Triage & perbaiki seluruh temuan valid dengan commit `fix:` terpisah (`23040b1`).
- [x] Verifikasi akhir lengkap: `bun run typecheck`, `bun run lint` (0 error, 35 warning), `env -u TEST_DATABASE_URL bun test` (490 test, 0 fail), audit kanonikal Tailwind v4 (`nonCanon: 0, conflicts: 0`), dan `bun run build` (11/11 rute). *(Integration `kenzo_test`: `NOT RUN` — 0 perubahan skema/query/rumus mutasi DB.)*
- [x] Buat 1 entri `.changelog/2027-01-02_anti_slop_copy_ui.md`, perbarui `laporan.md` (Rolling Window ≤ 5 checkpoint), ubah status `PLANANTISLOP.md` menjadi `IMPLEMENTED — AWAITING APPROVAL` (heading fase & DoD tetap `[ ]`), commit `docs:`, dan sajikan **1 checklist uji UI manual gabungan** untuk Kenzo.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Pengubahan copy memecah assertion string di unit test lama (`frontend-phases-f7-f18.test.tsx`, `month-cycle.test.ts`, `WealthTrajectoryChart.test.tsx`, `AnalyticsDashboard.test.tsx`) | Unit test gagal di fase integrasi | `month-cycle.test.ts` diselaraskan di F1, `WealthTrajectoryChart.test.tsx` di F4, `AnalyticsDashboard.test.tsx` & `frontend-phases-f7-f18.test.tsx` di F5, lalu diverifikasi penuh sebelum F6 |
| Perubahan `.dark --primary-foreground: #141210` memengaruhi tombol atau badge khusus yang mengasumsikan teks putih di atas `bg-primary` | Kontras turun pada elemen yang menimpa teks jadi `text-white` | Audit seluruh pemakaian `bg-primary` & `text-primary-foreground` di F1 dan cek manual Dark Mode di checklist akhir |
| Rombak `BentoFeatures` & `ComparisonTable` memicu overflow baru di HP 360px | Horizontal scrollbar di mobile | Wajib `grid-cols-1` collapse di `< md`, `min-w` dalam `overflow-x-auto` untuk tabel, `<main className="overflow-x-clip">`, dan cek audit Tailwind v4 |
| Menambah `pointer-coarse:text-base` di `globals.css` membuat input kecil di bar sempit sedikit lebih tinggi di HP | Sedikit perubahan tinggi input | Seluruh input utama sudah `max-md:text-base`; verifikasi pada formulir `BudgetCategoryCard`, `IncomeSection`, `Onboarding`, dan `Settings` di checklist uji HP Kenzo |
| 3 worker paralel di Gelombang 2 tidak sengaja menyentuh berkas bersama (`frontend-phases-f7-f18.test.tsx` atau `globals.css`) | Konflik patch saat integrasi | Daftar file eksklusif di brief tiap worker; Lead memeriksa `git status` & diff tiap worktree sebelum `git apply` |

---

## 5. Definition of Done

- [ ] **Opsi B aktif:** `WealthHeroCard` & `CashflowCockpitCard` memperjelas batas Brankas 3 kantong vs Sisa Kas Bulan Ini (hint sisa kas hanya tampil saat `!isClosed && remainingCash > 0`).
- [ ] **Anti-AI-Slop Copy & Kejujuran Konten:** `0` em/en-dash di teks UI terlihat & `formatCycleRange`, `0` klaim `"Excel"` / `"< 5 Detik"` / angka kompetitor karangan / `"Sub-Second Quick Add"` / `"secara atomik"` / `"Dynamic Freedom Buffer"`, kamus istilah tunggal konsisten dari Landing sampai Pengaturan.
- [ ] **UI Anti-Slop & Bug Mobile 360px beres:** `BentoFeatures` berbentuk Bento Grid asimetris nyata (`grid-flow-dense`), eyebrow Landing ≤ 3, `LandingNavbar` solid tanpa blur/border-b, `MobileShowcase` & `AppCategoryIcon` 0 hardcoded colors, Dark Mode `--primary` lulus WCAG AA (`5.25:1`), `0` `.brutal-card-interactive` pada kartu statis, `DataExportPanel` & `OnboardingWizard` Step 3 tidak meluap di 360px, `ThemeToggle` hit-area 44px utuh, dan `FaqAccordion` border utuh.
- [ ] `typecheck`, `lint` (0 error, ≤ 42 warning), seluruh unit test (termasuk `ui-antislop-guard.test.ts` & `action-feedback-guard.test.ts`), audit Tailwind v4 (`nonCanon: 0, conflicts: 0, mono: 0`), dan `bun run build` PASS.

---

## 6. Log Eksekusi

| Fase | Pelaksana | Commit | Verifikasi |
|---|---|---|---|
| Audit & penyusunan plan | Lead + 3 scanner paralel read-only, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | - | Read-only audit menyeluruh lintas Landing, Auth, Onboarding, Dashboard & seluruh sub-halaman (`dcb611a`) |
| F1 Fondasi CSS, Kontras, Primitif & App Shell | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | `a789e3f` | typecheck PASS, lint 0 error / 41 warning, unit 481 pass / 0 fail, Tailwind v4 0 temuan |
| F2 Landing Page Anti-Slop & Bento Grid | Worker A, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | `efdfa55` | typecheck PASS, lint 0 error / 37 warning (-4), unit 481 pass / 0 fail, Tailwind v4 0 temuan |
| F3 Auth & Onboarding Polish | Worker B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | `6ef5ad2` | typecheck PASS, lint 0 error / 37 warning, F3 tests PASS, Tailwind v4 0 temuan (1 assertion legacy `frontend-phases-f7-f18.test.tsx` diselaraskan di F5) |
| F4 Dashboard Core, Opsi B & Arus Kas Harian | Worker C, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | `f8fe130` | typecheck PASS, lint 0 error / 35 warning (-2), F4 tests (incl. R3 Opsi B) PASS, Tailwind v4 0 temuan |
| F5 Sub-Halaman, AI Modal & Shared UI Tests | Worker D + Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | `c5b2ad5` | typecheck PASS, lint 0 error / 35 warning, unit 489 test (352 pass, 137 skip DB, 0 fail, incl. `ui-antislop-guard.test.ts`), Tailwind v4 0 temuan |
| F6 Review Silang (3 Reviewer Paralel) & Perbaikan | 3 Reviewer read-only + Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2027-01-02 | `23040b1` | 0 blocker, 24 major & 15 nit di-triage dan diperbaiki; typecheck PASS, lint 0 error / 35 warning (-7 vs baseline), unit 490 test (353 pass, 137 skip DB, 0 fail), Tailwind v4 0 temuan, `bun run build` PASS (11/11 rute) |
