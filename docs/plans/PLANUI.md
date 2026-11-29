# PLANUI — Cold Swiss Mineral UI & Theme Overhaul

> **Status:** COMPLETED ✅  
> **Goal:** Merombak tampilan visual Kenzo Treasury di Light Mode dan Dark Mode menggunakan sistem **Cold Swiss Mineral** (Kanvas `#F4F5F7` + Kartu `#FFFFFF` di Light Mode; Obsidian Slate `#0B0D10` + Kartu `#13161B` di Dark Mode; aksen tunggal Emerald `#059669`), menyempurnakan seluruh primitives (`Card`, `Button`, `Input`, `Dialog`), navbar, chart, serta menyelaraskan Landing, Onboarding, Dashboard, Wishlists, Vault, Analytics, dan Settings.  
> **Aturan eksekusi:** 1 fase per iterasi → `IMPLEMENTED — AWAITING APPROVAL` → approve Ken (ceklis kotak) → lanjut ke fase berikutnya hanya bila diinstruksikan. (Batch authorization executed for Fase U1–U4).

---

## 1. Peta Fase

```mermaid
flowchart TD
    U1["Fase U1: Foundation Tokens (globals.css) & UI Primitives (Card, Button, Input, Dialog)"] --> U2["Fase U2: AppHeader, Dashboard Cards (Zero Blur Blobs) & Chart Calibration"]
    U2 --> U3["Fase U3: Audit Visual Landing, Onboarding, Wishlists, Vault, Settings"]
    U3 --> U4["Fase U4: Copywriting Simplification (Anti-Jargon & Ringkas), Tests & Docs"]
```

---

## 2. Rincian Fase & Checklist Eksekusi

### [x] Fase U1 — Foundation Design Tokens & Core UI Primitives
- [x] Perbarui `src/app/globals.css` (`:root` Cold Swiss Mineral Light Mode & `.dark` Obsidian Slate Dark Mode).
- [x] Perbarui `src/components/ui/card.tsx` (elevasi halus Light Mode + hairline crisp).
- [x] Perbarui `src/components/ui/button.tsx` (`cursor-pointer`, `active:scale-[0.98]`, kontras `outline` & `default`).
- [x] Perbarui `src/components/ui/input.tsx` (`bg-card` Light Mode + focus ring Emerald).
- [x] Perbarui `src/components/ui/dialog.tsx` (backdrop `bg-black/40 dark:bg-black/65`, shadow & border tegas).
- [x] Verifikasi `bun run typecheck` PASS.

### [x] Fase U2 — Navigation, Dashboard Cards & Chart Calibration
- [x] Perbarui `src/components/layout/AppHeader.tsx` (surface `bg-card/95`, active pill contrast di Light Mode).
- [x] Perbarui `src/components/features/dashboard/WealthHeroCard.tsx` & `CashflowCockpitCard.tsx` (hapus decorative `blur-3xl` corner blobs).
- [x] Kalibrasi warna garis & gradien `src/components/features/dashboard/WealthTrajectoryChart.tsx` untuk Light & Dark Mode.
- [x] Verifikasi `bun run typecheck` & `bun test` PASS.

### [x] Fase U3 — Visual Audit Halaman Lain
- [x] Audit dan rapikan warna/surface/kontras pada `src/components/features/landing/*`, `onboarding/`, `wishlists/`, `savings/`, dan `settings/`.

### [x] Fase U4 — Copywriting Simplification (Anti-Jargon & Ringkas), Tests & Docs
- [x] Pangkas teks bertele-tele dan hapus istilah teknis (`Database-First Setup`, `Zero-Based Budgeting`, `Sinking Fund`, `Dynamic Freedom Buffer`, `Safety Months Meter`, `Kedaulatan Data`, dll.) menjadi bahasa sehari-hari yang singkat dan jelas di seluruh halaman & modal.
- [x] Selaraskan unit test yang terpengaruh perubahan copy, lalu jalankan `bun run typecheck && bun test && bun run build` (semua PASS).
- [x] Perbarui `.changelog/` dan `laporan.md`.
