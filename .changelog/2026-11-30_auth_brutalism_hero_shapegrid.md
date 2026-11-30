---
date: 2026-11-30
time: "20:54 WIB"
timezone: Asia/Jakarta
task: Auth Neo-Brutalism + DotGrid, Full-Viewport Hero Section & React Bits ShapeGrid Background
prompt: Terapkan tema Neo-Brutalism pada halaman login/register beserta background DotGrid, buat Hero Section full 1 layar penuh, dan pasang background interaktif React Bits ShapeGrid dengan warna dinamis dari globals.css.
author: Antigravity
---

# Auth Neo-Brutalism + DotGrid, Full-Viewport Hero Section & React Bits ShapeGrid Background

**Status:** `COMPLETED ✅ — Approved by Kenzo (2026-11-30 20:54 WIB)`

## Ringkasan Perubahan
1. **Perbaikan Native Binary Turbopack (`node_modules/@next/swc-darwin-arm64`):**
   - Memulihkan binary `next-swc.darwin-arm64.node` (`16.4.6`) via `bun install` sehingga `bun run dev` (Turbopack) kembali berjalan normal.
2. **Halaman Auth Neo-Brutalism & Background DotGrid (`/login` & `/register`):**
   - Menerapkan `.brutal-card`, `.brutal-input` (dengan preservasi `border-destructive` saat validasi error), `.brutal-btn` pada tombol submit, badge `primary`, serta `ThemeToggle` di pojok kanan atas.
   - Menambahkan komponen `DotGrid` (`src/components/ui/dot-grid.tsx`, WebGL2, 0 dependensi eksternal) dan `AuthBackground.tsx` yang membaca `--border` / `--sidebar-border` & `--primary` dari `globals.css` secara dinamis.
3. **Full-Viewport Hero & Interactive ShapeGrid Background (`/`):**
   - Membungkus intro Hero Section (`HeroSection.tsx`) dengan `min-h-[calc(100dvh-4rem)]` agar tampil penuh 1 layar tanpa kartu mockup terpotong di bawah viewport.
   - Menambahkan komponen `ShapeGrid` (`src/components/ui/shape-grid.tsx`, 0 dependensi eksternal) dan wrapper `HeroBackground.tsx` yang membaca `--border` dan `--primary` dari `globals.css` secara dinamis sesuai Light/Dark mode.

## Berkas yang Diubah
- `src/app/(auth)/login/page.tsx`
- `src/app/(auth)/register/page.tsx`
- `src/components/ui/dot-grid.tsx` *(Created)*
- `src/components/features/auth/AuthBackground.tsx` *(Created)*
- `src/components/ui/shape-grid.tsx` *(Created)*
- `src/components/features/landing/HeroBackground.tsx` *(Created)*
- `src/components/features/landing/HeroSection.tsx`

## Hasil Verifikasi
- `bun run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `bun test`: **PASS** (121 pass, 0 fail, 634 expect() calls across 11 files)
- `bun run build`: **PASS** (Next.js 16.4.6 Turbopack compiled & 11/11 routes generated)
