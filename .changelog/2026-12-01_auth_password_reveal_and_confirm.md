---
date: 2026-12-01
time: "21:27 WIB"
timezone: Asia/Jakarta
task: Reveal Password Toggle, Konfirmasi Password & Disable Autocomplete Halaman Auth
prompt: Tambahkan ikon mata reveal password di dalam input password sebelah kanan pada /login dan /register dengan padding kanan aman agar password panjang tidak menabrak ikon, tambahkan field konfirmasi password pada /register, dan matikan browser suggestion pada inputan.
author: Antigravity
---

# Reveal Password Toggle, Konfirmasi Password & Disable Autocomplete Halaman Auth

**Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-01 21:51 WIB)`

## Ringkasan Perubahan
1. **Reusable `PasswordInput` (`src/components/features/auth/PasswordInput.tsx`):**
   - Menambahkan komponen input password Neo-Brutalism dengan tombol toggle reveal (`Eye` / `EyeOff` dari `lucide-react`) di sisi kanan dalam input, padding kanan `pr-11` (`44px`) agar teks password panjang tidak bertabrakan dengan ikon, serta default `autoComplete="off"`, `autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`.
2. **Validasi Konfirmasi Password (`src/schemas/auth.schema.ts` & `src/schemas/__tests__/schemas.test.ts`):**
   - Menambahkan `registerFormSchema` yang memperluas `registerSchema` dengan field `confirmPassword` wajib diisi dan cocok dengan `password`, sambil tetap mempertahankan kontrak `registerSchema` eksisting pada Server Action `register`.
3. **Halaman `/login` & `/register`:**
   - Mengganti input password pada `login/page.tsx` dan `register/page.tsx` memakai `<PasswordInput />`, menambahkan field **Konfirmasi Password** di `register/page.tsx`, serta menonaktifkan suggestion/autofill browser (`autoComplete="off"`, `autoCorrect="off"`, `spellCheck={false}`) pada form dan seluruh inputan.

## Berkas yang Diubah
- `src/components/features/auth/PasswordInput.tsx` *(Created)*
- `src/schemas/auth.schema.ts`
- `src/app/(auth)/login/page.tsx`
- `src/app/(auth)/register/page.tsx`
- `src/schemas/__tests__/schemas.test.ts`

## Hasil Verifikasi
- `bun run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `bun test`: **PASS** (122 pass, 0 fail, 637 expect() calls across 11 files)
- `bun run build`: **PASS** (Next.js 16.4.6 Turbopack compiled & 11/11 routes generated)
