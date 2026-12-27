---
date: 2026-12-25
time: "22:09 WIB"
timezone: Asia/Jakarta
task: Eksekusi PLANTOASTLOADING (ORKESTRASI) — status "Menyimpan…" di semua form & hapus refresh dobel
prompt: "begitu aku klik simpan, hrs ada status loadingnya, mungkin tambahin aja di toastnya, nnti pas udah masuk, langsung berubah toast nya ... ini belaku di semua form yaa", lalu "bikin plannya, grup B ikut, hapus refresh dobel juga"
author: Claude Code
status: COMPLETED ✅ — Approved by Kenzo (2026-12-25 22:14 WIB)
---

# Changelog — PLANTOASTLOADING: Status Aksi di Toast & Refresh Dobel

## Ringkasan

1. **Status aksi di toast:** 35 aksi di 18 berkas menampilkan toast loading begitu tombol ditekan. Toast yang sama lalu berubah jadi berhasil atau gagal. Semuanya lewat satu helper, `src/lib/action-toast.ts`, yang menjamin spinner selalu berhenti.
2. **Koneksi putus saat menyimpan:** form tetap terbuka dan toast menyarankan "Muat ulang" untuk mengecek datanya dulu. Sebelumnya, error seperti ini di banyak form mengganti halaman dengan layar error. Login, logout, dan ekspor cukup menyarankan coba lagi. Daftar menyarankan coba masuk dulu, karena akunnya mungkin sudah dibuat.
3. **Refresh dobel:** panggilan `router.refresh()` turun dari 36 menjadi 11. Tiap simpan kini menyusun halaman sekali, bukan dua kali (hemat sampai 24 query per simpan di Dashboard, dihitung dari kode).
4. **Bug daftar transaksi yang ikut beres:**
   - Koneksi putus saat menghapus tidak lagi menghilangkan baris dan memacetkan tombol hapus lain.
   - Menghapus transaksi kedua saat yang pertama masih diproses tidak lagi diam-diam diabaikan.
   - Undo yang gagal menarik lagi barisnya di layar tanpa butuh koneksi.
5. **Tombol Batal/Undo:** hanya tawaran terbaru yang bisa dijalankan, dan hanya sekali.

## Commit

`4dee48c` F1 · `43ea9e0` opsi `isSafeToRetry` · `08ea5dd` F2 · `e546eb4` F3 · `ab87fbe` F4 · `f495814` F5 · `2cb126f` perbaikan review · (commit docs penutupan)

## Berkas yang Berubah

| Area | Berkas | Alasan |
|---|---|---|
| Helper (baru) | `src/lib/action-toast.ts`, `src/lib/__tests__/action-toast.test.ts` | Satu pintu status aksi, 14 test |
| Penjaga (baru) | `src/lib/__tests__/action-feedback-guard.test.ts` | Menolak `router.refresh()` dobel dan `toast.loading` di luar helper |
| Transaksi | `QuickTransactionDrawer.tsx`, `TransactionSubList.tsx`, `src/lib/offline-transaction-queue.ts` | Status simpan, batal, hapus, undo; dua konstanta toast lama dihapus |
| Keuangan | `IncomeSection.tsx`, `BudgetCategoryCard.tsx`, `BudgetCategoryList.tsx`, `LiabilityTrackerCard.tsx`, `EmergencyVaultCard.tsx` | 12 aksi |
| Impian, pengaturan, bulan | `WishlistCard.tsx`, `AllocateWishlistDrawer.tsx`, `BudgetTemplateManager.tsx`, `FinanceDefaultsPanel.tsx`, `DataExportPanel.tsx`, `CreateMonthDialog.tsx`, `AiMonthlyReviewModal.tsx` | 13 aksi |
| Akun | `login/page.tsx`, `register/page.tsx`, `AppHeader.tsx`, `use-onboarding-wizard.ts` | 5 aksi |
| Komentar | `src/lib/wishlist-milestone.ts` | Menyesuaikan perilaku refresh baru |
| Dokumen | `docs/plans/PLANTOASTLOADING.md`, `.agents/rules/frontend-design.md` §4, `laporan.md`, entri ini | Plan, aturan status aksi, laporan |

## Verifikasi (setelah `2cb126f`)

- **PASS:** `bun run typecheck`.
- **PASS:** `bun run lint`, 0 error / 44 warning (sama dengan baseline).
- **PASS:** `bun test` unit, 324 pass / 91 skip / 0 fail (baseline 308 pass).
- **PASS:** integration `kenzo_test`, 83 pass / 0 fail (471 detik), dijalankan pada `f495814`. Perbaikan sesudahnya (`2cb126f`) hanya mengubah kode sisi browser.
- **PASS:** `bun run build`.
- **PASS:** audit Tailwind 17 `.tsx` yang berubah: 0 non-kanonikal, 0 konflik.
- **PASS (uji Ken):** gate STOP form transaksi di HP, 21:56 WIB.
- **NOT RUN:** uji manual form lain dan jalur koneksi putus oleh Ken.

## Risiko & Sisa

- **Jeda simpan tidak berubah.** Mencatat pengeluaran butuh ±11 bolak-balik berurutan ke database. Mempercepatnya perlu plan sendiri.
- **Bug lama yang ditemukan review dan sengaja tidak diubah (di luar cakupan plan):**
  - **Kritis:** dua tab yang mengirim antrean offline bersamaan bisa menghapus pengeluaran yang sah (`offline-transaction-queue.ts:326`). Sudah direproduksi di memori.
  - Batal pada pengeluaran yang masuk antrean karena jawaban server hilang hanya menghapus catatan di perangkat; transaksi di server tetap ada.
  - Pengeluaran bisa dobel bila jawaban server hilang dan penyimpanan perangkat penuh, karena kirim ulang memakai ID baru.
  - Setor atau tarik Dana Darurat bisa dilaporkan gagal padahal saldo sudah berubah, bila pembacaan saldo sesudahnya gagal (`savings.ts:129`, `:221`).
  - Bayar cicilan tidak punya ID pengiriman anti-dobel.
  - Onboarding yang sudah dilewati dari tab lain menjawab sukses padahal isian barunya dibuang.
  - Menutup editor template saat menyimpan lalu membuka editor lain: hasil simpan pertama menutup editor kedua.

## Status

`COMPLETED ✅ — Approved by Kenzo (2026-12-25 22:14 WIB)`. Bug lama yang menyangkut uang dilanjutkan di plan terpisah atas permintaan Ken. Push dilakukan Ken sendiri.
