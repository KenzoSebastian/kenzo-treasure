---
date: 2026-12-01
time: "21:50 WIB"
timezone: Asia/Jakarta
task: Penyederhanaan Onboarding, Fix Premature Submit, Template Hydration & Redirect Guard
prompt: Hilangkan opsi grup Uang Bebas & kartu duplikat pada Langkah 2 Onboarding, perbaiki bug tombol Lanjut Langkah 2 ke 3, hydrate initialTemplates, dan redirect otomatis /onboarding ke /dashboard bila user sudah melewati onboarding.
author: Antigravity
---

# Penyederhanaan Onboarding, Fix Premature Submit, Template Hydration & Redirect Guard

**Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-01 21:51 WIB)`

## Ringkasan Perubahan
1. **Onboarding Langkah 2 & Fix Button Node Reuse (`src/components/features/onboarding/OnboardingWizard.tsx`):**
   - Menyederhanakan `GROUP_OPTIONS` menjadi hanya **`Pos Wajib`** dan **`Kebutuhan`**.
   - Menambahkan `key` unik (`btn-next-step` vs `btn-submit-onboarding`) pada footer wizard dan guard `if (step < 3)` di `handleComplete` agar React tidak me-reuse DOM `<button type="button">` menjadi `type="submit"` saat berpindah dari Langkah 2 ke Langkah 3.
   - Menambahkan prop `initialTemplates` untuk menghidrasi daftar pos dari database apabila user belum menyelesaikan onboarding.
2. **Redirect Guard & Idempotensi Onboarding (`src/app/onboarding/page.tsx`, `src/actions/onboarding.ts`):**
   - Menambahkan redirect otomatis `/onboarding` → `/dashboard` apabila `setup?.onboardingCompletedAt` sudah terisi, dan meneruskan `initialTemplates`.
   - Menjadikan `skipOnboarding` dan `completeOnboarding` idempoten saat `onboardingCompletedAt` sudah terisi agar saldo simpanan & cicilan tidak pernah ter-overwrite/dobel.
3. **Pengaturan Template Pos (`src/components/features/settings/BudgetTemplateManager.tsx`):**
   - Menyelaraskan `TEMPLATE_GROUP_OPTIONS` agar hanya menampilkan **`Pos Wajib`** dan **`Kebutuhan`**.

## Berkas yang Diubah
- `src/app/onboarding/page.tsx`
- `src/actions/onboarding.ts`
- `src/components/features/onboarding/OnboardingWizard.tsx`
- `src/components/features/settings/BudgetTemplateManager.tsx`

## Hasil Verifikasi
- `bun run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `bun test`: **PASS** (122 pass, 0 fail, 637 expect() calls across 11 files)
- `bun run build`: **PASS** (Next.js 16.4.6 Turbopack compiled & 11/11 routes generated)
