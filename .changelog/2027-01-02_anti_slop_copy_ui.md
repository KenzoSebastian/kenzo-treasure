---
date: 2027-01-02
time: "21:22 WIB"
timezone: Asia/Jakarta
task: PLANANTISLOP — Audit & Perombakan Copywriting dan UI Anti-AI-Slop + Opsi B Dashboard
prompt: Terapkan Opsi B batas Brankas vs Sisa Kas Bulan Ini di Dashboard, bersihkan seluruh AI slop copywriting dan UI dari Landing Page sampai seluruh workspace Dashboard mengacu design-taste-web & copywriting dalam identitas Neo-Brutalism Primary Orange, termasuk audit AI slop oleh reviewer paralel.
author: Antigravity
---

# PLANANTISLOP — Copywriting & UI Anti-AI-Slop + Opsi B Dashboard

## Status
- **Implementasi:** `COMPLETED ✅ — Approved by Kenzo (2027-01-02 21:28 WIB)` (catatan awal implementasi: `2027-01-02 21:22 WIB`)
- **Persetujuan:** Disetujui eksplisit oleh Kenzo pada `2027-01-02 21:28 WIB`.
- **Pelaksana (Mode ORKESTRASI):** Lead + 4 Worker terisolasi (F2–F5) + 3 Reviewer paralel read-only independen (F6, termasuk audit AI slop copy & UI), seluruhnya `antigravity/gemini-4-neon` (`thought_level: xhigh`).
- **Commit Lokal di `main` (belum di-push, baseline `dcb611a`):**
  1. `a789e3f` — `feat(ui): establish anti-slop CSS tokens, WCAG dark contrast, and app shell foundation` (F1, Lead)
  2. `efdfa55` — `feat(landing): eliminate AI slop copy, build asymmetric bento grid, and fix layout bugs` (F2, Worker A)
  3. `6ef5ad2` — `feat(auth,onboarding): unify copy, fix mobile 360px overflow, and improve accessibility` (F3, Worker B)
  4. `f8fe130` — `feat(dashboard): apply option B vault clarity, unify copy, and fix mobile ergonomics` (F4, Worker C)
  5. `c5b2ad5` — `feat(ui): clean up subpages, AI modal, skeletons, and add anti-slop guard` (F5, Worker D + Lead)
  6. `23040b1` — `fix(ui): address F6 review, contrast, mobile 360px, and anti-slop findings` (F6, Lead atas temuan 3 reviewer)
- **Worktree Sementara:** 4 worktree sementara (`t3-e8004d8b-*`, `t3-ac0c8562-*`, `t3-47995e1c-*`, `t3-ca482385-*`) beserta branch `t3/planantislop-*` sudah dibersihkan seluruhnya (`git worktree list` hanya menyisakan checkout utama).

## Ringkasan Perubahan
1. **Opsi B — Pemisahan Jelas Brankas 3 Kantong vs Sisa Kas Bulan Ini (F4 & F6):**
   - `WealthHeroCard` menegaskan batas Brankas 3 kantong (*Tabungan Bebas + Dana Darurat + Dana Impian*) di luar kas belanja bulan berjalan, dan menampilkan catatan mikro sisa kas bulan ini hanya saat `!isClosed && remainingCash > 0` tanpa mengubah angka headline `totalVaultBalance`.
   - `CashflowCockpitCard` memperjelas siklus `Aktif` / `Sudah Ditutup` / `Belum Ada Siklus` (saat `currentMonthDetail === null`), memperbaiki rasio `usageRatio = 100%` saat defisit dengan pemasukan `Rp 0`, dan menghilangkan jargon/badge kontradiktif.
2. **Fondasi CSS, Kontras WCAG AA, Primitif & App Shell (F1 & F6):**
   - Memperbaiki kontras Dark Mode pada `.dark --primary-foreground: #141210` (`5.25:1`) dan `.dark --destructive-foreground: #141210` (`6.05:1`), kontras `NetworkStatusBanner` Light Mode, kontras avatar `AppHeader`, dan permukaan kartu `Pos Lewat Batas` di `AiMonthlyReviewModal`.
   - Menambahkan token permukaan mockup (`--device-*`), `.brutal-card[data-state="overbudget"]`, `touch-action: manipulation`, `pointer-coarse:text-base` tanpa syarat pada `<Input>`, transisi Tailwind v4 eksplisit yang mencakup `rotate` dan `scale`, menghapus `animate-float` CSS mati & `transition-all` di seluruh `src/app/` dan `src/components/`, mengganti ikon `$` `AppHeader` ke `Wallet`, memperbaiki `ThemeToggle` (hapus `overflow-hidden` + guard `AbortError`), serta menghapus `interactiveWidget: "resizes-content"` agar `VisualViewportSync` dan `MobileBottomNav`/FAB tidak bentrok keyboard Android.
3. **Landing Page Anti-AI-Slop & Bento Grid Nyata (F2 & F6):**
   - Merombak `BentoFeatures` menjadi Bento Grid asimetris nyata (`grid-flow-dense`, `4+2 / 2+4 / 3+3`, 0 celah kosong), menjaga anggaran eyebrow menjadi 2 (`<= 3`), memvariasikan perataan header, membuat `LandingNavbar` solid `bg-background` (dengan scroll drawer & `onFocusCapture`), membersihkan hardcoded colors & `<Button>` mati di `MobileShowcase`, memperbaiki `ComparisonTable` (`min-w-170`, kolom `100%`), menghapus bug `not-last:border-b-0` di `FaqAccordion`, menaikkan tap target tautan `LandingFooter` + `getJakartaYear()`, serta menghapus klaim palsu (`< 5 Detik`, angka kompetitor karangan, `"100% Terencana/Privat"`, dan klaim auto-focus papan angka ponsel yang bertentangan dengan `QuickTransactionDrawer`).
4. **Auth, Onboarding, Arus Kas & Sub-Halaman (F3–F6):**
   - Menyeragamkan kamus istilah K4 di seluruh antarmuka, skema validasi (`auth.schema.ts`), fallback `gemini.ts`, serta pesan error `actions/auth.ts` & `actions/onboarding.ts` (0 perubahan rumus/mutasi keuangan dan 0 migrasi DB).
   - Mempertahankan `autoComplete="off"` pada `/login`, `/register`, dan `PasswordInput`; membenahi bug CTA redirect loop `DashboardSetupNotices` (`/onboarding` → `/dashboard/settings`); membenahi `aria-invalid` pada `.brutal-input` di 7 form; memperbaiki overflow/clipping 360px & 1024px (`DataExportPanel`, `BudgetCategoryCard` edit inline, `WishlistCard` footer 100%, `LiabilityItemCard`, `BudgetTemplateManager`, `EmergencyVaultCard`, `AnalyticsKpiGrid`, `ExpenseDonutSection`, 4 `*Skeleton.tsx`); memperbaiki reset state modal/dialog, double-tap Undo `TransactionSubList`, race `QuickTransactionDrawer`, `disableForReducedMotion` pada confetti, dan `OnboardingWizard` saat gaji kembali `0`.
5. **Pengujian & Guard Otomatis (F1, F4, F5, F6):**
   - Menambahkan [`src/components/features/__tests__/ui-antislop-guard.test.ts`](../src/components/features/__tests__/ui-antislop-guard.test.ts) untuk mengunci `0 transition-all`, `0` warna hardcoded, `0` em/en-dash, `0` klaim/jargon terlarang (`Excel`, `< 5 Detik`, `backdrop-blur`, dll.), kontras `.dark` (`--primary-foreground` & `--destructive-foreground`), Bento `grid-flow-dense`, kartu statis tanpa `.brutal-card-interactive`, dan invarian bug 360px.

## Berkas yang Berubah (Total 104 berkas kode/test/desain pada `dcb611a..23040b1`)
- **Fondasi & App Shell (20 berkas):** `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/{accordion,badge,button,dialog,input,shape-grid,skeleton}.tsx`, `src/components/common/{AppCategoryIcon,IconPicker,NetworkStatusBanner,PaydayField,SlidingSegmentedControl}.tsx`, `src/components/layout/{AppHeader,DashboardErrorBoundary,DashboardLayout,MobileBottomNav,ThemeToggle}.tsx`, `src/lib/month-cycle.ts`, `docs/DESIGN-SYSTEM.md`.
- **Landing Page (13 berkas):** `src/app/page.tsx`, `src/components/features/landing/{BentoFeatures,ComparisonTable,FaqAccordion,HeroBackground,HeroSection,LandingFooter,LandingNavbar,MetricsStrip,MobileShowcase,ProblemSolutionSection,SecuritySection,WorkflowSection}.tsx`.
- **Auth & Onboarding (14 berkas):** `src/app/(auth)/{layout.tsx,login/page.tsx,register/page.tsx}`, `src/components/features/auth/PasswordInput.tsx`, `src/schemas/auth.schema.ts`, `src/actions/{auth,onboarding}.ts` (hanya teks pesan error), `src/app/onboarding/{page,error}.tsx`, `src/components/features/onboarding/{OnboardingWizard,OnboardingStepSalary,OnboardingStepTemplates,OnboardingStepLiabilities,use-onboarding-wizard}.*`.
- **Dashboard Core, Arus Kas & Sub-Halaman (51 berkas):** `src/app/(dashboard)/layout.tsx`, `src/app/(dashboard)/dashboard/{(overview),analytics,settings,vault,wishlists}/page.tsx`, `src/components/layout/{Analytics,Dashboard,Settings,Vault,Wishlists}Skeleton.tsx`, `src/components/features/{dashboard,months,categories,transactions,incomes,liabilities,wishlists,savings,analytics,settings,ai}/*.tsx`, `src/lib/ai/gemini.ts`.
- **Unit & Guard Tests (6 berkas):** `src/lib/__tests__/month-cycle.test.ts`, `src/schemas/__tests__/schemas.test.ts`, `src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx`, `src/components/features/analytics/__tests__/AnalyticsDashboard.test.tsx`, `src/components/features/__tests__/frontend-phases-f7-f18.test.tsx`, `src/components/features/__tests__/ui-antislop-guard.test.ts` (baru).

## Hasil Verifikasi Aktual (Commit Final `23040b1`)
- `bun run typecheck`: **PASS** (0 error)
- `bun run lint`: **PASS** (0 error, **35 warning** — turun dari 42 warning baseline `dcb611a`)
- `env -u TEST_DATABASE_URL bun test`: **PASS** (**490 test** di 43 berkas: 353 pass, 137 skip [integration PostgreSQL], **0 fail**; mencakup `ui-antislop-guard.test.ts`, `frontend-phases-f7-f18.test.tsx`, `WealthTrajectoryChart.test.tsx`, `AnalyticsDashboard.test.tsx`, `action-feedback-guard.test.ts`, `month-cycle.test.ts`, `schemas.test.ts`)
- Audit kanonikal & CSS conflict Tailwind v4 (`__unstable__loadDesignSystem` di seluruh `src/**/*.{ts,tsx}`): **PASS** (`nonCanon: 0, conflicts: 0`)
- `bun run build`: **PASS** (11/11 rute Next.js 16.4.6 kompilasi bersih dalam 4.7s)
- Integration PostgreSQL (`kenzo_test`): **NOT RUN** (nol perubahan skema DB, query, dan logika mutasi finansial)
- Pengujian visual & interaksi UI manual (mobile 360px, Light/Dark Mode, keyboard): **NOT RUN** (menunggu uji manual Kenzo)

## Kendala & Catatan Terbuka
- Tidak ada blocker. Seluruh 39 temuan dari 3 reviewer paralel (`0 blocker`, `24 major`, `15 nit`) telah di-triage dan temuan valid telah diperbaiki di commit `23040b1`.
- Uji visual/interaksi manual (termasuk Safari iOS / HP 360px & Dark Mode) menunggu verifikasi Kenzo.
