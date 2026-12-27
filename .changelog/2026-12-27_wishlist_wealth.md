---
date: 2026-12-27
time: "21:19 WIB"
timezone: Asia/Jakarta
task: PLANWISHLISTWEALTH — Dana Wishlist Tetap di Total Simpanan Hingga Ditandai Terbeli
prompt: Menjaga dana wishlist aktif tetap dihitung di Total Simpanan dan grafik tren sampai pengguna menekan Tandai Terbeli, serta menampilkan 3 kantong (Tabungan Bebas, Dana Darurat, Dana Impian).
author: Antigravity
---

# PLANWISHLISTWEALTH — Total Simpanan 3 Kantong & Realisasi Pembelian Wishlist

## Ringkasan Perubahan

Melaksanakan seluruh fase `docs/plans/PLANWISHLISTWEALTH.md` (F1–F4) dalam mode **ORKESTRASI** tanpa migrasi database, tanpa kolom baru, dan tanpa dependency baru:

1. **F1 (`d3a4481`) — Kontrak, Snapshot Engine & Query 3-Kantong:**
   - Menambahkan `wishlistSavingsBalance` ke `SavingsVaultSummary` dan `wishlistSavings` ke `WealthSnapshotPoint`.
   - Menambahkan `getActiveWishlistSavingsSum` dan event `"wishlist_purchased"` di `src/lib/savings-snapshots.ts`; `recordSavingsSnapshot` menyimpan 3 kantong (`free + emergency + activeWishlist`) di `totalBalance`.
   - Memperbarui `getSavingsAccount`, `buildVaultSummaryInTx`, serta 4 builder time-series (`daily`, `weekly`, `monthly`, `yearly`) & cold start untuk menurunkan `wishlistSavings = Math.max(0, totalBalance - free - emergency)`.
2. **F2 (`c6d8e9f`) — Mutasi Wishlist & Snapshot Purchased (Worker A):**
   - Mengubah urutan update/hapus `wishlists` di `allocateSavings`, `withdrawFromWishlist`, dan `deleteWishlist` agar selalu dieksekusi sebelum `recordSavingsSnapshot` dengan `deltaAmount: 0` (R1).
   - Menambahkan guard idempotensi `isPurchased` (R2) dan pencatatan snapshot `sourceEvent: "wishlist_purchased"` (`deltaAmount: -savedAmount`) dengan urutan kunci kanonik `wishlists → savings_account` (R4) di `markWishlistAsPurchased`.
   - Menambahkan suite integration test `wishlist-wealth.integration.test.ts` (8 test case: R1–R4 & isolasi akun) dan menyelaraskan audit No 44 di `money-integrity.integration.test.ts`.
3. **F3 (`2f2003a`) — UI `WealthHeroCard` & Tooltip Grafik (Worker B):**
   - Menambahkan chip ke-3 **"Dana Impian"** (badge `"Wishlist"`, ikon `Target`, token semantik `chart-2`) dan memperbarui subtitle di `WealthHeroCard.tsx`.
   - Mengekspor `WealthChartCustomTooltip` dan menambahkan baris `"Dana Impian:"` di `WealthTrajectoryChart.tsx` serta uji unit 3-kantong di `WealthTrajectoryChart.test.tsx`.
4. **F4 (`43933d0`, `76d535f`, & penutupan docs) — Review Silang 2 Reviewer Paralel & Perbaikan:**
   - Menindaklanjuti temuan Worker A & Reviewer A: `clock_timestamp()` PostgreSQL untuk `createdAt` & `snapshotDate` (WIB), konsistensi baseline `allSorted[0]` sebelum snapshot pertama dan `delta = 0` pada bucket kosong (`weekly`/`monthly`/`yearly`), penghapusan 2 query fallback non-cold-start di `getAllTimeframeSnapshots`, serta pembacaan 1 MVCC statement di `getSavingsAccount` (anti torn read).
   - Menindaklanjuti temuan Reviewer B: menambahkan ringkasan **Total Simpanan (3 Kantong)** & pilar **Saldo Dana Impian** (grid 4 pilar responsif) di `EmergencyVaultCard.tsx` + `VaultSkeleton.tsx`, memperbaiki tabrakan `XAxis` 360px / kliping `YAxis` / reset crosshair `handleMouseMove` / aksesibilitas mobile `sr-only` + `ariaLabel` di `WealthTrajectoryChart.tsx`, menyelaraskan kontras badge WCAG AA ≥ 4.5:1 & `flex-wrap` di `WealthHeroCard.tsx`, memperbarui `DashboardSkeleton.tsx` menjadi 3 chip (anti-CLS), dan memperjelas dampak permanen pada Total Simpanan di `WishlistPurchaseDialog.tsx`.
   - Memperbarui `.agents/rules/financial-domain.md` §5 untuk mendokumentasikan invarian 3 kantong.

## Berkas yang Berubah

| Status | Path | Ringkasan |
|---|---|---|
| `[MODIFIED]` | `src/types/savings.ts` | Menambah `wishlistSavingsBalance` ke `SavingsVaultSummary`. |
| `[MODIFIED]` | `src/types/savings-snapshots.ts` | Menambah `wishlistSavings` ke `WealthSnapshotPoint`. |
| `[MODIFIED]` | `src/lib/savings-snapshots.ts` | Menambah `"wishlist_purchased"`, `getActiveWishlistSavingsSum`, total 3-kantong, dan `clock_timestamp()` PostgreSQL untuk `snapshotDate` (WIB) & `createdAt`. |
| `[MODIFIED]` | `src/lib/queries/savings.ts` | Membaca `savings_account` + `SUM(wishlists)` dalam 1 query MVCC dan menghitung `totalVaultBalance` 3-kantong. |
| `[MODIFIED]` | `src/lib/queries/savings-snapshots.ts` | Menurunkan `wishlistSavings`, memperbaiki baseline `allSorted[0]` + `delta = 0` di bucket kosong, dan melewati query fallback saat snapshot sudah ada. |
| `[MODIFIED]` | `src/actions/savings.ts` | Menyertakan `wishlistSavingsBalance` 1× per mutasi di `recordSavingsSnapshot` dan `buildVaultSummaryInTx`. |
| `[MODIFIED]` | `src/actions/wishlists.ts` | `deltaAmount: 0` pada alokasi/tarik/hapus belum dibeli; idempotensi & snapshot `wishlist_purchased` (`deltaAmount: -savedAmount`) pada `markWishlistAsPurchased`. |
| `[MODIFIED]` | `src/app/(dashboard)/dashboard/(overview)/page.tsx` | Menambah `wishlistSavingsBalance: 0` di fallback `emptyVault`. |
| `[MODIFIED]` | `src/app/(dashboard)/dashboard/vault/page.tsx` | Menambah `wishlistSavingsBalance: 0` di fallback `emptyVault`. |
| `[MODIFIED]` | `src/components/features/dashboard/WealthHeroCard.tsx` | Menambah chip 3 `"Dana Impian"`, subtitle 3 kantong, `flex-wrap` header, dan kontras badge WCAG AA ≥ 4.5:1. |
| `[MODIFIED]` | `src/components/features/dashboard/WealthTrajectoryChart.tsx` | Baris `"Dana Impian:"` di tooltip, perbaikan `XAxis`/`YAxis`/`handleMouseMove`, `sr-only`, dan `ariaLabel`. |
| `[MODIFIED]` | `src/components/features/savings/EmergencyVaultCard.tsx` | Menambah ringkasan Total Simpanan 3 kantong & pilar ke-3 `"Saldo Dana Impian"` dalam grid 4 pilar responsif. |
| `[MODIFIED]` | `src/components/layout/VaultSkeleton.tsx` | Menyelaraskan skeleton `/dashboard/vault` dengan ringkasan total & 4 pilar. |
| `[MODIFIED]` | `src/components/layout/DashboardSkeleton.tsx` | Menyelaraskan skeleton `WealthHeroCard` menjadi 3 chip + strip readout & `max-w-full`. |
| `[MODIFIED]` | `src/components/features/wishlists/WishlistPurchaseDialog.tsx` | Menegaskan pengurangan permanen Total Simpanan & grafik saat ditandai terbeli. |
| `[CREATED]` | `src/actions/__tests__/wishlist-wealth.integration.test.ts` | 8 integration test PostgreSQL (`kenzo_test`) untuk R1–R4 & isolasi akun. |
| `[MODIFIED]` | `src/actions/__tests__/money-integrity.integration.test.ts` | Penyelarasan audit No 44 (`totalBalance: 1_300_000`, `deltaAmount: 0`). |
| `[MODIFIED]` | `src/lib/queries/__tests__/savings-snapshots.test.ts` | Unit test R5 + regresi baseline `allSorted[0]` & `delta = 0` pada bucket kosong. |
| `[MODIFIED]` | `src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx` | Unit test 3-kantong `WealthHeroCard` & `WealthChartCustomTooltip`. |
| `[MODIFIED]` | `src/components/features/__tests__/frontend-phases-f7-f18.test.tsx` | Penyesuaian fixture & assert 3-kantong `EmergencyVaultCard`. |
| `[MODIFIED]` | `.agents/rules/financial-domain.md` | Mendokumentasikan invarian Total Simpanan 3 kantong & snapshot `wishlist_purchased` di §5. |
| `[MODIFIED]` | `docs/plans/PLANWISHLISTWEALTH.md` | Pembaruan log eksekusi dan status `IMPLEMENTED — AWAITING APPROVAL`. |
| `[MODIFIED]` | `laporan.md` | Penambahan Checkpoint 1 baru dan pengarsipan Checkpoint 5 lama (Rolling Window ≤ 5). |

## Verifikasi (pada `76d535f`)

- `bun run typecheck` (`tsc --noEmit`): **PASS** (0 error)
- `bun run lint` (`oxlint`): **PASS** (0 error, 42 warning — turun 2 dari baseline 44)
- `env -u TEST_DATABASE_URL bun test`: **PASS** (344 pass, 137 skip, 0 fail — 481 test di 42 file)
- `bun run build`: **PASS**
- Audit Tailwind CSS v4 (`__unstable__loadDesignSystem` pada 6 berkas `.tsx` berubah): **PASS** (`nonCanon: 0, conflicts: 0, mono: 0`)
- Integration test PostgreSQL `kenzo_test` (seluruh 13 berkas): **PASS** (**126/126** lulus — run batch 13 berkas 125 pass + 1 `ETIMEDOUT` koneksi jaringan pada `income-wishlist-idempotency.integration.test.ts`, langsung diverifikasi ulang 16/16 pass pada berkas tersebut)
- Uji interaksi UI manual (HP 360px, desktop, Light & Dark Mode): **NOT RUN** (menunggu uji manual Kenzo)

## Kendala & Tindak Lanjut Terpisah

- **K2 (Gerbang Izin Produksi Terpisah — Selesai `2026-12-27 21:59 WIB`):** Atas izin eksplisit Kenzo, 1 baris `savings_snapshots` (`4194c647-f55e-45dc-adfe-5f390af4be1f`, tanggal `2026-12-11`, `wishlist_allocate`, milik akun `testing`) pada DB produksi (`postgres`) telah diperbarui dalam transaksi terproteksi (`1 row updated`): `total_balance` `18.750.000` → `20.000.000` dan `delta_amount` `-1.250.000` → `0`. Akun utama (`Kenzo Sebastian`) memiliki 0 snapshot terdampak.

## Status

`COMPLETED ✅ — Approved by Kenzo (2026-12-27 21:51 WIB)`

- **Catatan Approval & K2:** Implementasi kode dan seluruh checklist `PLANWISHLISTWEALTH` disetujui pada `2026-12-27 21:51 WIB` (`docs/PROJECT-STRUCTURE.md` ikut disinkronkan). Eksekusi K2 pada 1 baris `savings_snapshots` akun `testing` selesai dengan izin eksplisit pada `2026-12-27 21:59 WIB`.
