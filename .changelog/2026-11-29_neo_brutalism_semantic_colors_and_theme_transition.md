---
date: 2026-11-29
time: "08:08 WIB"
timezone: Asia/Jakarta
task: Neo-Brutalism Theme, Sentralisasi Warna Semantic CSS Variables & Circular Theme Reveal
prompt: Terapkan tema Neo-Brutalism berbasis Primary Orange pada card/button/modal, sentralisasikan seluruh warna frontend & landing page ke semantic CSS variables di globals.css, dan tambahkan transisi Circular Theme Reveal pada ThemeToggle.
author: Antigravity
---

# Neo-Brutalism Theme, Sentralisasi Warna CSS Variables & Circular Theme Reveal

**Status:** `COMPLETED ✅ — Approved by Kenzo (2026-11-29 08:08 WIB)`

## Ringkasan Perubahan
1. **Sistem Neo-Brutalism Berbasis Primary Orange (`src/app/globals.css` & UI Primitives):**
   - Menambahkan kelas utilitas global `.brutal-card`, `.brutal-card-interactive`, `.brutal-btn`, `.brutal-surface`, dan `.brutal-input` dengan token `--brutal-border` & `--brutal-shadow` (`#c2410c` Light / `#ea580c` Dark).
   - Card besar statis tanpa efek hover; card interaktif tertekan presisi `translate(4px, 4px)` saat hover; tombol tertekan `translate(3px, 3px)` hanya saat `:active`; teks tombol berlatar `primary` menggunakan putih (`#ffffff`).
   - Modal/sheet (`DialogContent`) menggunakan border `primary` tanpa shadow brutalism pada kontainer luar, dengan tombol Close tetap memakai `.brutal-btn`.
2. **Sentralisasi Penuh Semantic Color Tokens (`globals.css` → Fitur, Dashboard, Analytics, Settings, Onboarding, & Landing Page):**
   - Menambahkan token semantik `--success`, `--success-foreground`, `--warning`, `--chart-1..5`, dan `--chart-muted` (dikalibrasi untuk Light Mode dan Dark Mode berlatar `#1a1d24`) beserta `@theme inline`.
   - Menghapus warna hardcoded (`emerald-*`, `amber-*`, `rose-*`, `blue-*`, hex) dari komponen dashboard, analytics, categories, savings, wishlists, liabilities, incomes, months, settings, AI modal, onboarding, serta seluruh seksi landing page.
   - Memperbarui assertion unit test terkait pada `WealthTrajectoryChart.test.tsx`, `ExecutiveSummaryCard.test.tsx`, dan `ExecutiveWealthBento.test.tsx`.
3. **Circular Theme Reveal (`ThemeToggle.tsx` & `globals.css`):**
   - Mengimplementasikan `document.startViewTransition` dengan `flushSync` + animasi `clipPath` lingkaran dari koordinat klik tombol (`480ms`, `cubic-bezier(0.2, 0, 0, 1)`), lengkap dengan rotasi ikon `Sun`/`Moon` dan fallback `prefers-reduced-motion`.
4. **Pembaruan Dokumentasi & Aturan Desain:**
   - Memperbarui `docs/DESIGN-SYSTEM.md` (v1.2.0) dan `.agents/rules/frontend-design.md` untuk mengunci aturan Zero Hardcoded Colors, Tailwind v4 `@layer` cascade, Neo-Brutalism surfaces, dan Circular Theme Reveal.

## Berkas yang Diubah
- `src/app/globals.css`
- `src/components/layout/ThemeToggle.tsx`
- `src/components/ui/*` (`button.tsx`, `card.tsx`, `dialog.tsx`, `input.tsx`)
- `src/components/features/dashboard/*` (`CashflowCockpitCard.tsx`, `WealthHeroCard.tsx`, `WealthTrajectoryChart.tsx`, `ExecutiveSummaryCard.tsx`, `ExecutiveWealthBento.tsx`)
- `src/components/features/analytics/*` (`MonthlyCashflowChart.tsx`, `ExpenseDonutSection.tsx`, `BudgetDisciplineSection.tsx`, `AnalyticsKpiGrid.tsx`)
- `src/components/features/categories/BudgetCategoryCard.tsx`, `savings/EmergencyVaultCard.tsx`, `wishlists/WishlistCard.tsx`, `wishlists/AllocateWishlistDrawer.tsx`, `liabilities/LiabilityTrackerCard.tsx`, `incomes/IncomeSection.tsx`
- `src/components/features/months/*`, `settings/*`, `ai/AiMonthlyReviewModal.tsx`, `onboarding/OnboardingWizard.tsx`, `landing/*`
- `src/components/features/dashboard/__tests__/*`
- `docs/DESIGN-SYSTEM.md`, `.agents/rules/frontend-design.md`

## Hasil Verifikasi
- `bun run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `bun test`: **PASS** (121 pass, 0 fail, 634 expect() calls across 11 files)
- `bun run build`: **PASS** (Next.js 16.4.6 Turbopack compiled & 11/11 routes generated)
