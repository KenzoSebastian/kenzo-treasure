---
date: 2026-12-27
time: "19:58 WIB"
timezone: Asia/Jakarta
task: Eksekusi PLANINTEGRITASUANG (ORKESTRASI) — antrean offline dua tab, Batal eksplisit & idempotensi mutasi uang
prompt: "ganti ke model:antigravity/gemini-4-neon extra high semua, lg habis yg lain" → "oke mulai" → Gate STOP "ok" → F6 3 reviewer paralel
author: Antigravity
status: COMPLETED ✅ — Approved by Kenzo (2026-12-27 20:06 WIB)
---

# Changelog — PLANINTEGRITASUANG: Pengeluaran Tidak Hilang, Uang Tidak Tercatat Dobel

## Ringkasan

Seluruh temuan B1–B8 dan skenario fokus review R1–R5 diselesaikan **tanpa migrasi database, tanpa kolom baru, dan tanpa dependency baru**:

1. **Fondasi Anti-Dobel (F1):** Helper `createRequestIdKeeper()` di `src/lib/request-id.ts` mempertahankan ID pengiriman yang sama selama isian belum mendapat jawaban pasti (memakai fallback UUID v4 untuk akses LAN), serta penanda `isReplay?: boolean` di `ActionResponse<T>` dan toast info jujur `"Sudah tercatat sebelumnya"` di `runWithActionToast` (K4).
2. **Antrean Offline Lintas Tab & Batal Eksplisit (F2 — B1, B2, B3, R1, R2, R5):**
   - Pembatalan ditulis eksplisit sebagai `status: "cancelled"` (tidak lagi ditebak dari hilangnya key di `localStorage`). Hilangnya key berarti sudah diurus tab lain, sehingga dua tab yang mengirim antrean sama tidak pernah menghapus pengeluaran sah (R1).
   - Penanda `neverSent: true` hanya diberikan saat dicatat dalam keadaan jelas offline dan dihapus sebelum request pertama berangkat; entri versi lama tanpa `neverSent` (R5) diperlakukan sebagai mungkin sudah sampai server.
   - Server Action `cancelClientTransaction` melakukan soft-delete + rekonsiliasi cicilan bila baris sudah ada, atau menulis baris tombstone `isDeleted = true` tanpa menyentuh cicilan bila kiriman pertama belum tiba sehingga kiriman terlambat tidak mencatat transaksi aktif (R2).
   - `NetworkStatusBanner` memisahkan hitungan `"<n> pembatalan menunggu server"` (K2); `QuickTransactionDrawer` memakai `createRequestIdKeeper` lintas mount (FAB & Header) dengan pesan saran cek daftar transaksi untuk B3.
3. **Dana Darurat, Tabungan Bebas & Pengaturan (F3 — B4, B5, B8):**
   - `transferToEmergencyFund` dan `withdrawFromEmergencyFund` menerima `requestId` (cek PK `savings_snapshots.id` sesudah `lockSavingsAccount` dan sebelum validasi saldo/target).
   - Ketiga aksi tabungan menyusun `SavingsVaultSummary` dari dalam transaksi (`buildVaultSummaryInTx`), menghapus 3 query baca pasca-commit. `updateFinanceDefaults` mengembalikan hasil lewat `.returning()` di dalam transaksi (B8).
   - `EmergencyVaultCard` memakai `createRequestIdKeeper` untuk seluruh 3 mode (`deposit_emergency`, `withdraw_emergency`, `topup_free`).
4. **Bayar Cicilan Reguler & Bayar Ekstra (F4 — B6, R3, R4):**
   - `recordInstallmentPayment` menerima `clientId` (kolom lama `transactionId` tetap diabaikan), dicek di awal transaksi dan setelah `liabilities` terkunci `FOR UPDATE` sebelum validasi lunas/sisa/Uang Bebas (R3).
   - `LiabilityTrackerCard` memakai `createRequestIdKeeper` dengan signature `[liabilityId, amount, paymentMode, monthId]`.
5. **Pemasukan & Barang Impian (F5 — B7, B8, R4):**
   - `addIncome` menerima `clientId` (dicek sebelum guard bulan tertutup/tanggal dan di dalam `lockOpenMonthForUpdate`, menangani replay gaji pokok dan replay pasca-tutup buku).
   - `allocateSavings` dan `withdrawFromWishlist` menerima `requestId` sebagai `wishlist_allocations.id` bertanda (`+amount`/`-amount`), dicek sesudah `wishlists FOR UPDATE` dan sebelum validasi `isPurchased`/target 100%/saldo.
   - `markWishlistAsPurchased` memindahkan bacaan riwayat alokasi ke dalam transaksi (B8). `IncomeSection` & `AllocateWishlistDrawer` memakai `createRequestIdKeeper` dan menahan confetti saat `isReplay`.
6. **Perbaikan Review F6 (3 Reviewer Paralel — `621026a`):**
   - Guard ref sinkron pada `QuickTransactionDrawer` hingga animasi tutup Vaul selesai (anti double-tap offline), keeper dibagi per akun antar-mount FAB & Header, `revalidateDashboardRoutes()` di jalur replay Step 0 `createTransaction`, pengecekan ulang `cancelExistingRow()` saat race dengan `deleteCategory(permanent_delete)`, pembacaan ulang `isDeleted` saat catch `MONTH_CLOSED`, penulisan `status: "cancelled"` sebelum `cancelOnServer` walau entri sudah dihapus tab lain, loop `stripLiabilityRefTags` anti-tag bersarang, penerusan posisional `allowOverTarget` di `parseAmountAndUserArgs`, replay `addIncome` pasca-tutup buku, normalisasi UUID `.toLowerCase()` di `incomes.ts`/`wishlists.ts`, dan guard ref sinkron pada 4 form keuangan (anti double-tap 1 frame).
7. **Aturan Baru:** `.agents/rules/financial-domain.md` §7 mewajibkan ID pengiriman anti-dobel dan melarang baca ulang pasca-commit pada aksi yang menambah/memindahkan uang.

## Commit Lokal (`main`, pasca `6ae8bef`, belum di-push)

- `089b35f` — F1 fondasi `createRequestIdKeeper`, `isReplay`, toast K4 (Lead)
- `91ff730` — F2 antrean offline & `cancelClientTransaction` (Lead)
- `8c1027d` — F3 Dana Darurat & hapus baca pasca-commit (Worker A, worktree dihapus)
- `1d79345` — F4 bayar cicilan & Bayar Ekstra idempotent (Worker B, worktree dihapus)
- `92b6151` — F5 pemasukan & barang impian idempotent + B8 (Worker C, worktree dihapus)
- `621026a` — F6 perbaikan temuan 3 reviewer paralel (Lead)
- `f15ba9d` — F6 aturan baru `.agents/rules/financial-domain.md` §7 & dokumen penutupan (Lead)

## Berkas yang Berubah

| Area | Berkas | Alasan |
|---|---|---|
| Fondasi (F1) | `src/lib/request-id.ts`, `src/lib/__tests__/request-id.test.ts`, `src/types/index.ts`, `src/lib/action-toast.ts`, `src/lib/__tests__/action-toast.test.ts` | Keeper ID pengiriman, flag `isReplay`, toast K4 |
| Antrean & Transaksi (F2) | `src/lib/category-transaction-tx.ts`, `src/actions/transactions.ts`, `src/lib/offline-transaction-queue.ts`, `src/lib/__tests__/offline-transaction-queue.test.ts`, `src/hooks/use-offline-sync.ts`, `src/components/common/NetworkStatusBanner.tsx`, `src/components/features/transactions/QuickTransactionDrawer.tsx`, `src/actions/__tests__/offline-cancel.integration.test.ts` | Status `cancelled` eksplisit, `neverSent`, `cancelClientTransaction`, B1–B3, R1/R2/R5 |
| Tabungan & Pengaturan (F3) | `src/schemas/savings.schema.ts`, `src/actions/savings.ts`, `src/actions/settings.ts`, `src/components/features/savings/EmergencyVaultCard.tsx`, `src/actions/__tests__/savings-idempotency.integration.test.ts` | Idempotensi `requestId`, `buildVaultSummaryInTx` (B4), `.returning()` in-tx (B8) |
| Cicilan (F4) | `src/schemas/liability.schema.ts`, `src/lib/liability-installment-tx.ts`, `src/actions/liabilities.ts`, `src/components/features/liabilities/LiabilityTrackerCard.tsx`, `src/actions/__tests__/installment-idempotency.integration.test.ts` | Idempotensi `clientId` reguler & ekstra (B6, R3, R4) |
| Pemasukan & Impian (F5) | `src/schemas/income.schema.ts`, `src/actions/incomes.ts`, `src/components/features/incomes/IncomeSection.tsx`, `src/schemas/wishlist.schema.ts`, `src/actions/wishlists.ts`, `src/components/features/wishlists/AllocateWishlistDrawer.tsx`, `src/actions/__tests__/income-wishlist-idempotency.integration.test.ts` | Idempotensi `clientId`/`requestId`, tanpa confetti replay, B8 `markWishlistAsPurchased` |
| Aturan & Dokumen (F6) | `.agents/rules/financial-domain.md`, `docs/plans/PLANINTEGRITASUANG.md`, `laporan.md`, entri ini | Aturan SSOT idempotensi, log plan, changelog & laporan |

## Hasil K6 (Query Baca-Saja di Produksi)

Dijalankan setelah F2 dalam transaksi `READ ONLY` (tidak mengubah data). Ditemukan **2 transaksi terhapus** dengan jarak catat-hapus < 1 menit (Desember 2026: `Bensin (4) pertalite` Rp25.000 jarak 12,80 dtk; `pegangan 1 bulan (rencana traktir temen)` Rp500.000 jarak 34,07 dtk). Dilaporkan ke Ken untuk dinilai; pemulihan data butuh izin terpisah.

## Verifikasi (pada `621026a`)

- **PASS:** `bun run typecheck` (0 error).
- **PASS:** `bun run lint` (0 error, 44 warning — 0 warning baru dibanding baseline).
- **PASS:** `bun test` unit (466 test di 41 berkas, 0 fail; `action-feedback-guard.test.ts` PASS — `router.refresh()` tetap 11).
- **PASS:** `bun run build` (Next.js 16.4.6 build sukses).
- **PASS:** Audit Tailwind CSS v4 pada 6 `.tsx` berubah (0 non-kanonikal, 0 konflik) & 0 `font-mono` baru.
- **PASS:** Seluruh integration test PostgreSQL di `kenzo_test`: **118 pass / 0 fail** (777 assertions di 12 berkas, 717,81 dtk — naik dari 83 baseline).
- **PASS (Gate STOP):** Konfirmasi Ken setelah F2.
- **NOT RUN:** Uji manual gabungan Gelombang 2 (Dana Darurat, cicilan, pemasukan, barang impian) oleh Ken.

## Biaya Query (`query-cost.md`)

- Tambahan baca per mutasi ber-ID hanya 1–2 lookup primary key (`transactions.id`, `savings_snapshots.id`, `incomes.id`, `wishlist_allocations.id` — O(1), ≤ 1 baris).
- Aksi tabungan turun dari 3 query pasca-commit menjadi 0 query pasca-commit (1 agregasi in-tx); `updateFinanceDefaults` turun 2 query `SELECT` pasca-commit; `markWishlistAsPurchased` net 0 query tambahan.
- Pemantauan pasca-rilis: cek *Supabase Dashboard → Database → Query Performance* dalam 1–24 jam pertama pasca-deploy.

## Catatan Review yang Diterima sebagai Batasan / Backlog Terpisah

1. **Batasan desain §1.1 (tanpa migrasi/kolom baru):**
   - `savings_snapshots.delta_amount` pada `emergency_transfer`/`emergency_withdraw` wajib `0` demi `WealthTrajectoryChart`, sehingga perbedaan nominal pada `requestId` yang sama hanya dicegah di klien (`EmergencyVaultCard` signature `${mode}:${numericAmount}`), bukan di server.
   - `localStorage` tidak memiliki operasi CAS atomik lintas proses OS untuk jendela sub-milidetik antara `readSingleItem` dan penghapusan `neverSent` di `flushQueue`.
2. **Temuan lama di luar cakupan `PLANINTEGRITASUANG` (ditemukan Reviewer C, tidak diubah demi minimal diff — masuk backlog):**
   - `AllocateWishlistDrawer.tsx:89-96`: saat target wishlist sudah 100% (`remainingNeeded === 0`) tapi belum dibeli, fallback `maxAllocate` masih memakai `freeSavingsBalance` dan menampilkan tombol `"Lunasi"`.
   - `IncomeSection.tsx` & `AllocateWishlistDrawer.tsx`: input nominal belum memakai `onPaste` dengan `parseRupiah(..., { pasted: true })` (tempelan desimal bank `"500.00"` menjadi `50000`, tempelan ≥ 22 digit notasi ilmiah).
   - `IncomeSection.tsx:177-182`: error server `amount`/`date`/umum ikut menempel di `fieldErrors.source`; error lama di dialog belum di-reset saat tutup-buka; karakter zero-width (`\u200B`) lolos `.trim().min(2)`.
3. **Catatan deploy:** setelah deploy, muat ulang seluruh tab browser lama agar tidak ada tab yang masih menjalankan kode antrean offline versi sebelum plan ini.

## Status

`COMPLETED ✅ — Approved by Kenzo (2026-12-27 20:06 WIB)`. Push dilakukan Kenzo sendiri.
