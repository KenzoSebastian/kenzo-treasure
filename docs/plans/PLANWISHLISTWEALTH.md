# PLANWISHLISTWEALTH — Dana Wishlist Tetap di Total Simpanan Hingga Ditandai Terbeli

> **Status:** COMPLETED ✅ — Approved by Kenzo (2026-12-27 21:51 WIB; commit implementasi `d3a4481..53c79fc`; K2 selesai dieksekusi dengan izin pada 2026-12-27 21:59 WIB)
> **Goal:** Dana yang disisihkan ke wishlist (`is_purchased = false`) tetap dihitung sebagai bagian dari **Total Simpanan** dan **Grafik Tren Simpanan**, tidak berkurang saat alokasi/tarik/hapus wishlist belum dibeli, dan baru berkurang tepat ketika pengguna menekan **"Tandai Terbeli"**.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-27)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.

---

## 0. Ringkasan Temuan & Baseline

| Area | Perilaku Saat Ini | Dampak | Lokasi |
|---|---|---|---|
| Headline & chip Dashboard | `totalVaultBalance = freeSavingsBalance + emergencyFundBalance` | Dana yang baru diparkir di wishlist aktif hilang dari "Total simpanan Anda saat ini" | `src/lib/queries/savings.ts:91`, `src/actions/savings.ts:182`, `src/components/features/dashboard/WealthHeroCard.tsx:105` |
| Alokasi / tarik / hapus wishlist | `allocateSavings` mencatat `deltaAmount: -amount`; `withdrawFromWishlist` & `deleteWishlist` mencatat `deltaAmount: +amount` | Grafik turun saat menabung ke wishlist padahal uangnya belum keluar | `src/actions/wishlists.ts:295`, `:522`, `:878` |
| Tandai terbeli | `markWishlistAsPurchased` hanya set `isPurchased = true`, tanpa mencatat snapshot | Total simpanan & grafik tidak turun pada momen uang benar-benar dibelanjakan | `src/actions/wishlists.ts:637-674` |
| Time-series builder | `buildDaily/Weekly/Monthly/YearlyPoints` menghitung `totalWealth = free + emergency` saat forward-fill dan di 3 timeframe non-harian | Nilai `totalBalance` yang mencakup dana wishlist tidak ikut di-carry-forward | `src/lib/queries/savings-snapshots.ts:141-285` |
| Tooltip grafik | Hanya menampilkan `Tabungan Bebas` + `Dana Darurat` → `Total Simpanan` | Dua sub-baris tidak menjumlah ke `Total Simpanan` bila dana wishlist ikut dihitung | `src/components/features/dashboard/WealthTrajectoryChart.tsx:450-476` |

**Kondisi data produksi (cek baca-saja 2026-12-27):**
- `savings_snapshots`: 4 baris total (1 baris `wishlist_allocate`).
- `wishlists`: 3 total, **1 wishlist aktif berisi Rp 1.250.000**, 0 wishlist terbeli.

**Baseline** (`f15ba9d`, 2026-12-27): typecheck PASS, lint 0 error / 44 warning, unit 466 pass / 0 fail, integration `kenzo_test` 118 pass / 0 fail, build PASS.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | Penyimpanan dana wishlist pada `savings_snapshots` | **Tanpa migrasi / kolom baru:** `total_balance` menyimpan `Tabungan Bebas + Dana Darurat + Dana Wishlist Aktif`, dan nilai dana impian di titik historis diturunkan deterministik sebagai `Math.max(0, totalBalance - freeSavingsBalance - emergencyFundBalance)`. Nol DDL, nol perubahan RLS/grants | Disetujui |
| K2 | Penyelarasan 1–2 baris snapshot historis di DB produksi | **Terpisah lewat Gerbang Izin Produksi:** tidak diubah otomatis saat eksekusi kode. Setelah F4 selesai, Lead tampilkan isi 4 baris `savings_snapshots` (baca-saja) beserta perintah SQL exact + cara rollback, lalu tunggu izin eksplisit Ken sebelum menyentuh data produksi | Disetujui (terpisah) |
| K3 | Label kantong ke-3 di `WealthHeroCard` & tooltip grafik | Menampilkan **"Dana Impian"** (badge `"Wishlist"`) berdampingan dengan **"Tabungan Bebas"** (`Likuid`) dan **"Dana Darurat"** (`% Target`), sehingga 3 chip & 3 baris tooltip selalu menjumlah persis ke angka **Total Simpanan** | Disetujui |

### 1.1 Batasan Global

- Tidak ada migrasi database, kolom baru, dependency baru, atau penulisan ke database produksi selama eksekusi F1–F4.
- `savings_account.balance` (Tabungan Bebas) **tetap berkurang** saat alokasi ke wishlist agar dana yang diparkir tetap terkunci dan tidak bisa dialokasikan dua kali ke wishlist lain atau Dana Darurat.
- Urutan kunci baris kanonik (`users` → `months` → `wishlists` → `savings_account`) tidak berubah. Seluruh aksi yang menulis `savings_snapshots` memegang `lockSavingsAccount(tx, userId)` sebelum menghitung `SUM(wishlists.saved_amount)` sehingga snapshot selalu konsisten dan bebas race antar-wishlist.
- `router.refresh()` tetap 11 (`action-feedback-guard.test.ts` tetap hijau); `font-mono` baru = 0; seluruh nominal memakai `tabular-nums`.
- Semua aksi tetap melewati `runWithActionToast` dan kontrak `requestId` dari `PLANINTEGRITASUANG` tetap utuh.

### 1.2 Fokus Review

| # | Skenario | Yang diharapkan | Dites di |
|---|---|---|---|
| R1 | Alokasi → tarik sebagian → hapus wishlist belum dibeli | `totalVaultBalance` & `totalBalance` di setiap snapshot tetap konstan (`deltaAmount === 0`), sementara `freeSavingsBalance` & `wishlistSavingsBalance` bergeser seimbang | F2, integration |
| R2 | Klik **"Tandai Terbeli"** dua kali beruntun atau bersamaan (`runConcurrently`) | Tepat **1** snapshot `wishlist_purchased` ber-`deltaAmount: -savedAmount` tercatat; klik kedua idempoten tanpa snapshot ganda | F2, integration |
| R3 | Aksi non-wishlist (`topUpFreeSavings`, `transferToEmergencyFund`, `closeMonth`) dijalankan saat ada wishlist aktif berisi dana | `totalVaultBalance` dan `savings_snapshots.totalBalance` tetap menyertakan saldo wishlist aktif, tidak tiba-tiba turun | F1 & F2, integration |
| R4 | Mutasi dua wishlist berbeda secara bersamaan (`allocateSavings(W1)` vs `markWishlistAsPurchased(W2)`) | Keduanya terserialisasi lewat `lockSavingsAccount`; snapshot terakhir mencatat `totalBalance` eksak tanpa lost update dan tanpa deadlock | F2, integration |
| R5 | Forward-fill 4 timeframe (`daily`, `weekly`, `monthly`, `yearly`) dengan snapshot ber-dana impian & cold start tanpa snapshot | `wishlistSavings` ikut diteruskan di hari/minggu/bulan/tahun kosong; `freeSavings + emergencyFund + wishlistSavings === totalWealth` | F1, unit |

### 1.3 Di Luar Cakupan

- Menambahkan fitur "batalkan pembelian wishlist" (*un-purchase*). Invarian SC-07 (hard freeze setelah terbeli) tetap berlaku.
- Perbaikan temuan form lama Reviewer C dari `PLANINTEGRITASUANG` (`IncomeSection` / `AllocateWishlistDrawer` paste & error routing) — tetap di backlog terpisah.

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    P["Preflight"] --> F1["F1: Kontrak, Snapshot Engine & Query 3-Kantong"]
    F1 --> F2["F2: Mutasi Wishlist & Snapshot Purchased"]
    F1 --> F3["F3: UI WealthHeroCard & Tooltip Grafik"]
    F2 --> F4["F4: Review Silang, Verifikasi Penuh & Penutupan"]
    F3 --> F4
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Skill & Rules | Bergantung pada | Gate |
|---|---|---|---|---|---|---|
| 1 | F1 Kontrak, Snapshot & Query | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/types/savings.ts`, `src/types/savings-snapshots.ts`, `src/lib/savings-snapshots.ts`, `src/lib/queries/savings.ts`, `src/lib/queries/savings-snapshots.ts`, `src/lib/queries/__tests__/savings-snapshots.test.ts`, `src/actions/savings.ts`, `src/app/(dashboard)/dashboard/(overview)/page.tsx`, `src/app/(dashboard)/dashboard/vault/page.tsx`, fixture tipe di `WealthTrajectoryChart.test.tsx` & `frontend-phases-f7-f18.test.tsx` | `financial-integrity`, `financial-domain.md`, `query-cost.md` | Preflight | Lanjut |
| 2 | F2 Mutasi Wishlist & Test | Worker A, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/actions/wishlists.ts`, `src/actions/__tests__/money-integrity.integration.test.ts`, `src/actions/__tests__/wishlist-wealth.integration.test.ts` (baru) | `financial-integrity`, `financial-domain.md`, `database-access.md`, `query-cost.md` | F1 | Lanjut |
| 2 | F3 UI Kartu & Grafik | Worker B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/components/features/dashboard/WealthHeroCard.tsx`, `src/components/features/dashboard/WealthTrajectoryChart.tsx`, `src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx`, `src/components/features/__tests__/frontend-phases-f7-f18.test.tsx` | `design-taste-web`, `recharts`, `frontend-design.md` | F1 | Lanjut |
| 3 | F4 Penutupan | Lead + 2 reviewer Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`, read-only, sesi baru tanpa konteks lead) | `.agents/rules/financial-domain.md`, perbaikan temuan, dokumen changelog & laporan | `quality-verification`, `change-documentation`, `code-review`, `edge-case-hunter` | F2, F3 | Review akhir Ken |

- **Kenapa F1 tidak diparalelkan:** F1 memegang tipe bersama (`SavingsVaultSummary`, `WealthSnapshotPoint`) dan helper `recordSavingsSnapshot` yang menjadi kontrak F2 dan F3.
- **Paralel Gelombang 2:** F2 (server actions & integration test) dan F3 (UI kartu & grafik + unit test UI) memiliki kepemilikan file 100% terpisah, sehingga berjalan paralel di 2 worktree sementara.
- **Integration test:** worker menulis testnya, lead yang menjalankan di `kenzo_test` setelah integrasi.
- **Model & Effort agent:** semua agent memakai Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `thought_level: xhigh`) sesuai kesepakatan Ken.
- **Keterbatasan review:** reviewer akhir memakai keluarga model sama (kuota provider lain habis), dimitigasi dengan 2 sesi baru independen tanpa konteks Lead dan playbook `edge-case-hunter` berbeda:
  - Reviewer A (F1 + F2): `concurrency-payments-and-data-integrity.md` & `state-lifecycle-and-weird-user-actions.md`.
  - Reviewer B (F3 + kesesuaian tampilan/angka): `web-ui-hydration-css-and-forms.md` & `input-boundary-encoding-and-search.md`.
- **Worktree:** 2 checkout sementara untuk Worker A & B di Gelombang 2, dibereskan setelah hasil di-commit.

---

## 3. Rincian Fase & Checklist Eksekusi

### [x] Preflight
> Delegasi: tidak

- [x] `git status --short` bersih pada berkas yang dipegang plan; catat commit awal (`01ed713`).
- [x] Pastikan baseline typecheck, lint, dan unit test PASS (466 pass / 0 fail, 44 warning).

---

### [x] Fase 1 — Kontrak, Snapshot Engine & Query 3-Kantong
> Delegasi: tidak

```ts
// src/types/savings.ts
interface SavingsVaultSummary {
  // ...field lama tetap
  wishlistSavingsBalance: number; // SUM(wishlists.saved_amount WHERE is_purchased = false)
  totalVaultBalance: number;      // freeSavingsBalance + emergencyFundBalance + wishlistSavingsBalance
}

// src/types/savings-snapshots.ts
interface WealthSnapshotPoint {
  date: string;
  label: string;
  freeSavings: number;
  emergencyFund: number;
  wishlistSavings: number;
  totalWealth: number; // freeSavings + emergencyFund + wishlistSavings
  delta: number;
}
```

- [x] Test dulu (`src/lib/queries/__tests__/savings-snapshots.test.ts`): R5 — forward-fill 4 timeframe menjaga `wishlistSavings` & `totalWealth = free + emergency + wishlist`, termasuk cold start tanpa snapshot dan kompatibilitas snapshot lama (`wishlistSavings = 0`).
- [x] Perbarui `src/types/savings.ts` dan `src/types/savings-snapshots.ts`, 2 fallback `emptyVault` di `src/app/(dashboard)/dashboard/(overview)/page.tsx` & `src/app/(dashboard)/dashboard/vault/page.tsx`, serta fixture tipe di `WealthTrajectoryChart.test.tsx` & `frontend-phases-f7-f18.test.tsx` agar typecheck F1 lulus penuh.
- [x] Perbarui `src/lib/savings-snapshots.ts`:
  - Tambah `"wishlist_purchased"` pada `SnapshotSourceEvent`.
  - Tambah helper `getActiveWishlistSavingsSum(txOrDb, userId)` (`SELECT coalesce(sum(saved_amount), 0) FROM wishlists WHERE user_id = $1 AND is_purchased = false`).
  - `recordSavingsSnapshot` menerima opsional `wishlistSavingsBalance?: number`; bila tidak diisi, otomatis membaca `getActiveWishlistSavingsSum(txOrDb, userId)` di dalam `tx` yang sama, lalu menyimpan `totalBalance = freeSavings + emergencyFund + wishlistSavings`.
- [x] Perbarui `src/lib/queries/savings.ts` (`getSavingsAccount`) dan `src/actions/savings.ts` (`buildVaultSummaryInTx`): sertakan `wishlistSavingsBalance` dan hitung `totalVaultBalance = free + emergency + wishlist` secara identik (tetap 0 baca pasca-commit di `savings.ts`!).
- [x] Perbarui `src/lib/queries/savings-snapshots.ts`:
  - Turunkan `wishlistSavings = Math.max(0, snap.totalBalance - snap.freeSavingsBalance - snap.emergencyFundBalance)`.
  - Perbarui `buildDailyPoints`, `buildWeeklyPoints`, `buildMonthlyPoints`, `buildYearlyPoints` (parameter `fallbackWishlist = 0` opsional agar kompatibel mundur) dan `getAllTimeframeSnapshots` (membaca `getActiveWishlistSavingsSum` secara paralel dengan `snapshots` & `savingsAccount`).
- [x] Cek biaya query sesuai `rules/query-cost.md`: 1 query agregasi per pengguna pada tabel `wishlists` (skala puluhan baris per akun pribadi; di `savings.ts` hasil dibaca sekali per mutasi lalu diteruskan ke snapshot dan ringkasan).
- [x] Verifikasi: typecheck, lint, unit test (468 pass / 0 fail). Commit fase.

---

### [x] Fase 2 — Mutasi Wishlist & Snapshot Purchased
> Delegasi: worker

- [x] Test dulu (`src/actions/__tests__/wishlist-wealth.integration.test.ts` & pembaruan No 44 di `money-integrity.integration.test.ts`):
  - R1: alokasi → tarik sebagian → hapus wishlist belum dibeli menjaga `totalVaultBalance` & `totalBalance` tetap konstan (`deltaAmount === 0`).
  - R2: `markWishlistAsPurchased` mencatat 1 snapshot `wishlist_purchased` dengan `deltaAmount: -savedAmount` dan menurunkan `totalVaultBalance` sebesar `savedAmount`; panggilan ulang (berurutan maupun paralel via `runConcurrently`) bersifat idempoten dan tidak menulis snapshot kedua.
  - R3: `topUpFreeSavings`, `transferToEmergencyFund`, dan `closeMonth` saat ada wishlist aktif tetap menyertakan saldo wishlist di `totalVaultBalance` dan `savings_snapshots.totalBalance`.
  - R4: `allocateSavings(W1)` dan `markWishlistAsPurchased(W2)` bersamaan terserialisasi aman lewat `lockSavingsAccount` tanpa lost update atau deadlock.
  - Isolasi akun: wishlist akun B tidak ikut terhitung di `totalVaultBalance` maupun snapshot akun A.
- [x] Perbarui `src/actions/wishlists.ts`:
  - `allocateSavings`: pindahkan update `wishlists.savedAmount` **sebelum** `recordSavingsSnapshot`, lalu catat `deltaAmount: 0`, `sourceEvent: "wishlist_allocate"`.
  - `withdrawFromWishlist`: pastikan update `wishlists.savedAmount` sudah dilakukan sebelum `recordSavingsSnapshot`, lalu catat `deltaAmount: 0`, `sourceEvent: "wishlist_withdraw"`.
  - `deleteWishlist`: hapus/rekonsiliasi baris `wishlists` (dan `wishlist_allocations`) sebelum `recordSavingsSnapshot` (atau teruskan sisa sum setelah pengurangan `refundedAmount`), lalu catat `deltaAmount: 0`, `sourceEvent: "wishlist_withdraw"`.
  - `markWishlistAsPurchased`:
    - Setelah kunci `wishlists FOR UPDATE`, bila `targetWishlist.isPurchased === true` langsung kembalikan hasil dengan riwayat alokasi (idempoten, tanpa snapshot kedua — R2).
    - Kunci `savings_account` lewat `lockSavingsAccount(tx, userId)` (urutan kanonik `wishlists` → `savings_account`).
    - Update `isPurchased = true`, lalu catat `recordSavingsSnapshot` dengan `deltaAmount: -targetWishlist.savedAmount`, `sourceEvent: "wishlist_purchased"` (hanya bila `targetWishlist.savedAmount > 0`, atau selalu dengan `-savedAmount` karena `savedAmount >= targetAmount > 0`).
    - Pertahankan pembacaan `wishlist_allocations` di dalam transaksi (B8).
- [x] Cek biaya query sesuai `rules/query-cost.md`.
- [x] Verifikasi: typecheck, lint, unit test. Integration test dijalankan Lead setelah integrasi.

---

### [x] Fase 3 — UI Kartu `WealthHeroCard` & Tooltip Grafik
> Delegasi: worker

- [x] Perbarui `src/components/features/dashboard/WealthHeroCard.tsx`:
  - Subtitle header: `"Tabungan bebas, dana darurat & dana impian"`.
  - Tambah chip ke-3 **"Dana Impian"** (ikon `Target` dari `lucide-react`, warna semantik `bg-muted/20` / aksen `info` atau `accent` sesuai `DESIGN-SYSTEM.md` — tanpa warna hardcoded Tailwind, tanpa `font-mono`, wajib `tabular-nums`) yang menampilkan `formatRupiah(vault.wishlistSavingsBalance)` + badge `"Wishlist"`.
  - Pastikan tata letak 3 chip rapi di mobile (wrap bersih tanpa overflow) maupun desktop.
- [x] Perbarui `src/components/features/dashboard/WealthTrajectoryChart.tsx`:
  - Di `WealthChartCustomTooltip`, tampilkan baris **"Dana Impian"** (`formatRupiah(data.wishlistSavings)`) di bawah `"Dana Darurat"` (sebelum garis pemisah `"Total Simpanan"`), sehingga 3 baris selalu menjumlah ke `"Total Simpanan"`.
- [x] Perbarui & tambah unit test di `src/components/features/dashboard/__tests__/WealthTrajectoryChart.test.tsx` dan `src/components/features/__tests__/frontend-phases-f7-f18.test.tsx`:
  - Pastikan semua fixture menyertakan `wishlistSavings` / `wishlistSavingsBalance`.
  - Verifikasi `WealthHeroCard` menampilkan label `"Dana Impian"`, nominal 3 kantong, dan headline 3-kantong tanpa `font-mono`.
- [x] Verifikasi: typecheck, lint, unit test (`WealthTrajectoryChart.test.tsx`, `frontend-phases-f7-f18.test.tsx`, `action-feedback-guard.test.ts`).

---

### [x] Fase 4 — Penutupan, Review Silang & Opsi K2 Produksi
> Delegasi: review silang

- [x] Hitung ulang besar diff (`01ed713..43933d0`: 16 file, +1.032/-94 baris), lalu jalankan 2 reviewer paralel (Reviewer A: F1+F2; Reviewer B: F3). Perbaiki temuan valid dengan commit `fix:` (`76d535f`).
- [x] Verifikasi akhir: typecheck, lint (0 error, 42 warning), unit test (481 test / 0 fail), **seluruh** 13 suite integration test di `kenzo_test` (126/126 pass), production build, dan audit kanonikal Tailwind v4 + `font-mono` = 0.
- [x] Perbarui `.agents/rules/financial-domain.md` §5 (mencatat bahwa dana wishlist aktif tetap bagian dari Total Simpanan hingga `is_purchased = true`, dan `markWishlistAsPurchased` mencatat snapshot pengeluaran kekayaan).
- [x] Buat 1 entri `.changelog/2026-12-27_wishlist_wealth.md`, perbarui `laporan.md` (Rolling Window ≤ 5 checkpoint), ubah status plan ke `IMPLEMENTED — AWAITING APPROVAL`, dan sertakan checklist uji manual.
- [x] K2 (opsional, terpisah): tampilkan 4 baris `savings_snapshots` produksi (baca-saja) + rencana SQL update 1 kali + rollback untuk minta izin eksplisit Kenzo bila ingin merapikan titik grafik lama. *(Dieksekusi atas izin eksplisit Kenzo `2026-12-27 21:59 WIB`: 1 baris `4194c647-f55e-45dc-adfe-5f390af4be1f` milik akun `testing` diperbarui dari `total_balance=18.750.000, delta_amount=-1.250.000` → `20.000.000, 0`.)*

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Snapshot historis lama di produksi belum memuat Rp 1.250.000 dana wishlist | Grafik terlihat naik Rp 1.250.000 pada mutasi berikutnya | K2: setelah F4, tampilkan 4 baris snapshot aktual & tawarkan SQL perbaikan 1 kali dengan izin eksplisit (Gerbang Izin Produksi) |
| Klik ganda "Tandai Terbeli" menulis 2 snapshot `-savedAmount` | Grafik turun dua kali padahal barang cuma dibeli sekali | Guard `if (targetWishlist.isPurchased) return` di bawah `FOR UPDATE` sebelum menulis snapshot (R2, dites paralel) |
| Race mutasi 2 wishlist berbeda bersamaan membaca `SUM(wishlists)` yang basi | `totalBalance` di snapshot meleset | Semua aksi yang menulis `savings_snapshots` memegang `lockSavingsAccount(tx, userId)` sebelum menghitung `SUM(wishlists)` (R4, dites paralel) |
| Biaya baca database naik karena query `SUM(wishlists)` | Tambahan 1 query agregasi per pemanggilan `getSavingsAccount` / `recordSavingsSnapshot` | Tabel `wishlists` per pengguna pribadi sangat kecil (satuan–puluhan baris); dicatat & dipantau sesuai `query-cost.md` |
| Chip ke-3 di `WealthHeroCard` meluber di layar HP 360px | Layout kartu berantakan / CLS | `flex-wrap` yang sudah dipakai container chip + cek audit Tailwind v4 + checklist uji HP untuk Ken |

---

## 5. Definition of Done

- [x] Mengalokasi, menarik, atau menghapus wishlist yang belum dibeli **tidak mengubah** angka "Total simpanan Anda saat ini" maupun garis `totalWealth` di grafik (`deltaAmount = 0`).
- [x] Menekan **"Tandai Terbeli"** menurunkan "Total simpanan Anda saat ini" & grafik sebesar `savedAmount` tepat sekali (`sourceEvent: "wishlist_purchased"`), idempoten saat diklik ulang.
- [x] `WealthHeroCard` dan tooltip `WealthTrajectoryChart` menampilkan 3 kantong (*Tabungan Bebas*, *Dana Darurat*, *Dana Impian*) yang jumlahnya persis sama dengan *Total Simpanan*.
- [x] Typecheck, lint (0 warning baru), unit test, seluruh integration test di `kenzo_test`, build produksi, dan audit Tailwind v4 PASS.

---

## 6. Log Eksekusi

| Fase | Pelaksana | Commit | Verifikasi |
|---|---|---|---|
| Penyusunan plan | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | - | Read-only + cek baca-saja DB produksi (4 snapshot, 1 wishlist aktif Rp 1.250.000) |
| F1 Kontrak, Snapshot & Query | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `d3a4481` | typecheck PASS, lint 0 error / 43 warning (-1 unused type), unit 468 pass / 0 fail |
| F2 Mutasi Wishlist & Test | Worker A, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `c6d8e9f` | typecheck PASS, lint 0 error / 43 warning, unit 340 pass / 137 skip / 0 fail (integration dijalankan Lead setelah integrasi) |
| F3 UI Kartu & Grafik | Worker B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `2f2003a` | typecheck PASS, lint 0 error / 43 warning, unit 343 pass / 137 skip / 0 fail, audit Tailwind v4 PASS |
| F1/F2 Fix `clock_timestamp()` + Uji Integrasi Terarah | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `43933d0` | typecheck PASS, lint 0 error / 43 warning, 4 suite `kenzo_test` (`wishlist-wealth`, `money-integrity`, `savings-idempotency`, `income-wishlist-idempotency`): 60 pass / 0 fail |
| F4 Review Silang (2 Reviewer Paralel) & Fix | Lead + Reviewer A & B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `76d535f` | typecheck PASS, lint 0 error / 42 warning, unit 481 test / 0 fail, build PASS, Tailwind v4 0 temuan, 13 suite `kenzo_test` 126/126 PASS (125 pass + 1 `ETIMEDOUT` diulang 16/16 pass) |
| F4 Penutupan Dokumen & Preview K2 | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `53c79fc` | `.agents/rules/financial-domain.md` §5, `.changelog/2026-12-27_wishlist_wealth.md`, `laporan.md`, `PLANWISHLISTWEALTH.md` (`IMPLEMENTED — AWAITING APPROVAL`); K2 read-only preview siap |
| Persetujuan Akhir | Approved by Kenzo (2026-12-27 21:51 WIB) | *(commit manual Ken)* | Checklist plan, changelog, `laporan.md`, dan `docs/PROJECT-STRUCTURE.md` disinkronkan |
| K2 Penyelarasan 1 Baris Snapshot Produksi | Lead atas izin eksplisit Kenzo (2026-12-27 21:59 WIB) | - | `UPDATE savings_snapshots` (`4194c647-f55e-45dc-adfe-5f390af4be1f`, akun `testing`): tepat 1 baris terbarui (`18.750.000 / -1.250.000` → `20.000.000 / 0`) |
