---
date: 2026-12-12
time: "22:55 WIB"
timezone: Asia/Jakarta
task: PLANAUDITUANG Fase 4 — Hitungan Uang Bebas seragam (audit No 21, 22)
prompt: "udahh, gas lagi" (lanjutkan F4 setelah disk penuh), lalu "approve"
author: Claude Code
status: COMPLETED ✅ — Approved by Kenzo (2026-12-12 22:55 WIB)
---

# Changelog — Fase 4: Hitungan Uang Bebas Seragam

## Ringkasan

1. **No 21, Bayar Ekstra:** sisa Uang Bebas yang dicek sekarang ikut menghitung bonus (pemasukan `isBaseSalary = false`), sama dengan Dashboard dan tombol Bayar Ekstra. Sebelumnya server hanya memakai `targetBudget − terpakai`, sehingga pembayaran yang ditutup bonus ditolak. Hitungannya ada di helper `getEffectiveFreeRemainingTx` dan dijalankan di dalam transaksi setelah pos Uang Bebas dikunci `FOR UPDATE`. Urutan kunci tidak berubah.
2. **No 21, Analitik:** target pos Uang Bebas di distribusi bulanan dan tahunan memakai `resolveAnalyticsCategoryTarget` (target + bonus, hanya bila bonus > 0, persis Dashboard). Contoh audit 1 jt + bonus 3 jt, terpakai 2 jt sekarang tampil 50%.
3. **No 22, Onboarding:** mengubah gaji (input maupun tombol preset) menghitung ulang nominal pos bertipe persen lewat `recalculatePercentTemplates`. Pos bernominal tetap tidak berubah.
4. Plan menyebut `computeFreeMoney`, tetapi fungsi itu tidak ada di repo. Ketiga tempat memakai `calculateDynamicFreedomBuffer` yang sudah ada.

## Berkas yang Berubah

| Berkas | Perubahan |
|---|---|
| `[MODIFIED] src/actions/liabilities.ts` | Helper `getEffectiveFreeRemainingTx`; dipakai Bayar Ekstra dan `verifyAndLockFreeBudgetForLiability` (duplikasi dihapus) |
| `[MODIFIED] src/lib/queries/analytics.ts` | `resolveAnalyticsCategoryTarget` + `getAdditionalIncomesByMonth`; dipakai di `getCategoryExpenseDistribution` dan `getYearCategoryDistributions` (termasuk total tahunan) |
| `[MODIFIED] src/components/features/onboarding/OnboardingWizard.tsx` | `recalculatePercentTemplates` + `applyBaseSalary` untuk input gaji dan preset |
| `[MODIFIED] src/actions/__tests__/money-integrity.integration.test.ts` | Test No 21: Bayar Ekstra lolos bila hanya bonus yang menutup, ditolak bila tidak cukup; Analitik 50% |
| `[CREATED] src/lib/queries/__tests__/analytics-target.test.ts` | Unit test target Analitik |
| `[CREATED] src/components/features/onboarding/__tests__/recalculate-percent-templates.test.ts` | Unit test hitung ulang pos persen |
| `[MODIFIED] docs/plans/PLANAUDITUANG.md` | Checklist Fase 4 dicentang, catatan integration NOT RUN |
| `[MODIFIED] docs/PROJECT-STRUCTURE.md` | Peta folder `__tests__/` baru dan helper baru |
| `[MODIFIED] laporan.md` | Checkpoint F4 |

Dikerjakan di worktree sementara `kenzo-treasure-wt-f4`, lalu digabung ke `main` (belum di-commit) dan worktree dihapus.

## Verifikasi

- **PASS:** `bun run typecheck` (exit 0), di worktree dan ulang di `main` setelah digabung.
- **PASS:** `bun test` 165 pass / 27 skip / 0 fail, di worktree dan di `main`.
- **PASS:** `oxlint` 6 berkas yang berubah; 1 warning lama di `liabilities.ts:744` (bukan baris yang diubah).
- **NOT RUN:** integration test PostgreSQL. Tidak ada Postgres lokal; Kenzo memilih uji manual. Test ini tidak boleh dijalankan ke DB asli karena menghapus skema `public`.
- **Uji manual UI:** oleh Kenzo.

## Temuan di Luar Scope (belum diperbaiki)

- `src/actions/incomes.ts:501-524`: cek defisit saat hapus pemasukan berjalan di luar transaksi, sehingga bisa balapan dengan Bayar Ekstra yang bergantung pada bonus itu.
- `getCategoryExpenseDistribution` membaca pos berdasarkan `monthId` tanpa filter `userId` (perlu dicek apakah nama pos akun lain bisa terbaca).

## Status

`COMPLETED ✅ — Approved by Kenzo (2026-12-12 22:55 WIB)`. Commit dilakukan Kenzo.
