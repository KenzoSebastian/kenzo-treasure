# PLANAUDITUANG — Perbaikan Angka & Data yang Salah (Audit 11 Des 2026)

> **Status:** COMPLETED ✅ — Approved by Kenzo (2026-12-13 01:15 WIB). Plan disetujui 2026-12-12 22:15 WIB; semua fase + review selesai 2026-12-13 01:14 WIB)
> **Goal:** Semua angka uang yang tampil dan tersimpan sesuai kenyataan pada pemakaian normal: cicilan tidak tertagih dobel, nominal tempelan terbaca benar, defisit tidak tampil sebagai "+Rp 0", dan kegagalan database tidak menyamar jadi Rp 0.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-12)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Sumber temuan:** [`docs/review/AUDIT_CODEBASE.md`](../review/AUDIT_CODEBASE.md), nomor 1–8, 17, 18, 21, 22, 24, 25, 27, 28, 44, 46, 47, 48.
> **Urutan antar-plan:** plan ini dikerjakan pertama, lalu [`PLANAUDITKEAMANAN.md`](PLANAUDITKEAMANAN.md), [`PLANAUDITLANDING.md`](PLANAUDITLANDING.md), dan [`PLANAUDITUI.md`](PLANAUDITUI.md). Plan berikutnya baru dimulai setelah plan sebelumnya di-review Ken.

---

## 0. Ringkasan Temuan & Baseline

| No | Temuan | Bukti | Lokasi utama |
|---|---|---|---|
| 1 | Tombol bayar menagih cicilan penuh walau sudah dibayar sebagian (tercatat 300 rb untuk cicilan 200 rb) | Diuji | `LiabilityTrackerCard.tsx:148`, `actions/liabilities.ts:501` |
| 2 | Ganti nama utang mengembalikan target pos ke cicilan penuh, bukan sisa utang | Diuji | `actions/liabilities.ts:831` |
| 3 | Utang gagal dihapus setelah transaksi pembayarannya dihapus | Diuji | `actions/liabilities.ts:1007` |
| 4 | Bayar cicilan tanpa bulan menaikkan "terbayar" tanpa transaksi | Diuji | `actions/liabilities.ts:541` |
| 5 | Memulihkan transaksi bisa membuat utang kelebihan bayar (400 dari 200 rb) | Diuji | `actions/transactions.ts:429` |
| 6 | `parseRupiah("Rp 50.000,00")` menjadi 5.000.000 | Diuji | `lib/financial-calculations.ts:128` |
| 7 | Kartu Arus Kas menampilkan "+Rp 0" hijau saat defisit, label menyesatkan | Dibaca | overview `page.tsx:164`, `CashflowCockpitCard.tsx` |
| 8 | Gagal baca DB tampil sebagai Rp 0, Simpan di Pengaturan menimpa nilai asli | Dibaca | `queries/settings.ts:49,114`, halaman settings/vault/overview, `actions/auth.ts:228` |
| 17 | Evaluasi AI menulis "Melebihi target sebesar Rp 0" | Diuji | `lib/ai/gemini.ts` |
| 18 | Angka konfirmasi Tutup Buku basi setelah menambah transaksi | Dibaca | `AiMonthlyReviewModal.tsx:146,432` |
| 21 | Uang Bebas dihitung beda di Dashboard, Bayar Ekstra, dan Analitik | Dibaca | `queries/analytics.ts:489`, `actions/liabilities.ts:374` |
| 22 | Pos persen tidak dihitung ulang saat gaji diubah di onboarding | Dibaca | `OnboardingWizard.tsx` |
| 24 | Tanggal pemasukan bebas (bonus 2031 diterima di Jan 2026) | Diuji | `actions/incomes.ts:231,387` |
| 25 | Batas siklus bergeser, transaksi offline yang tertunda ditolak | Dibaca | `use-offline-sync.ts`, `actions/transactions.ts:145` |
| 27 | Top up tampak gagal padahal tersimpan, diulang jadi dobel | Dibaca | `actions/savings.ts:318,340` |
| 28 | Grafik 30 hari memakai tanggal server (UTC), telat sampai 07.00 WIB | Dibaca | `lib/queries/savings-snapshots.ts` |
| 44 | Hapus wishlist tidak langsung memperbarui grafik tabungan | Dibaca | `actions/wishlists.ts:685` |
| 46 | Jalur lama `createMonthlyCycle` melewati validasi; `closeMonth` "simpan" mengembalikan angka sapuan keliru | Dibaca | `actions/months.ts:87,405` |
| 47 | Pesan error wishlist menulis "Rp Rp 100.000" | Dibaca | `actions/wishlists.ts:265,631` |
| 48 | Membaca tabungan bisa membuat baris baru di database | Dibaca | `lib/queries/savings.ts:42` |

**Baseline yang dicatat saat preflight:** commit awal, hasil `bun run lint`, `bun run typecheck`, `bun test` (unit), dan integration test di Postgres lokal.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

Menyetujui plan ini berarti menyetujui semua rekomendasi di bawah, kecuali Ken menulis lain.

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | No 24: tanggal pemasukan di luar siklus | **Tolak** dengan pesan "Tanggal harus di antara <awal> dan <akhir> siklus ini", sama seperti pengeluaran. Kalender di form pemasukan ikut membatasi pilihan. | Menunggu approval plan |
| K2 | No 25: transaksi offline yang siklusnya bergeser | Saat sinkron, server mencari bulan milik pengguna yang siklusnya memuat tanggal transaksi. Kalau ada dan masih terbuka, transaksi masuk ke pos dengan nama sama di bulan itu. Kalau tidak ada, tetap gagal dengan pesan jelas dan tetap di antrean. | Menunggu approval plan |
| K3 | No 1: kelebihan bayar cicilan | Tombol bayar hanya menagih **sisa cicilan bulan ini**. Server menolak pembayaran reguler yang melebihi sisa itu. Kelebihan hanya lewat Bayar Ekstra. | Menunggu approval plan |
| K4 | No 3: hapus utang yang punya riwayat transaksi terhapus | Lepas tautan utang dari pos (`liability_id` jadi kosong) dan pertahankan pos beserta riwayatnya. Pos tidak dihapus paksa. | Menunggu approval plan |
| K5 | No 7: label kartu Arus Kas | Label "Sisa Kas Bulan Ini", tampilkan selisih apa adanya (minus merah, plus hijau). | Menunggu approval plan |
| K6 | No 8: perilaku saat DB gagal dibaca | Halaman menampilkan kartu "Gagal memuat data, coba lagi" lewat `error.tsx`. Form tidak dirender tanpa data asli. | Menunggu approval plan |
| K7 | No 48: kapan rekening tabungan dibuat | Dibuat saat onboarding selesai (dan sebagai cadangan saat transaksi tabungan pertama). Fungsi baca tidak pernah menulis. | Menunggu approval plan |

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    F0["F0: Preflight & kontrak hitungan"] --> F1["F1: Cicilan (1-5)"]
    F0 --> F2["F2: Parser, kartu & AI (6, 7, 17, 18, 47)"]
    F1 --> F3["F3: Gagal baca jangan jadi Rp 0 (8, 48)"]
    F1 --> F4["F4: Hitungan Uang Bebas seragam (21, 22)"]
    F2 --> F3
    F3 --> F5["F5: Tanggal & siklus (24, 25, 28)"]
    F4 --> F6["F6: Sisa kecil (27, 44, 46)"]
    F3 --> F6
    F5 --> R["Review silang + verifikasi akhir"]
    F6 --> R
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Bergantung pada | Gate |
|---|---|---|---|---|---|
| 1 | F0 Preflight & kontrak hitungan | Lead — Claude Code `claude-opus-5-5` | `src/lib/financial-calculations.ts`, `src/lib/__tests__/financial-calculations*.test.ts` | - | Lanjut |
| 2 | F1 Cicilan | Worker — Claude `claude-opus-5-5` | `src/actions/liabilities.ts`, `src/actions/transactions.ts`, `src/components/features/liabilities/LiabilityTrackerCard.tsx`, `src/actions/__tests__/money-integrity.integration.test.ts` | F0 | Lanjut |
| 2 | F2 Parser, kartu & AI | Worker — Claude `claude-opus-5-5` | `src/components/features/dashboard/CashflowCockpitCard.tsx`, `src/app/(dashboard)/dashboard/(overview)/page.tsx`, `src/lib/ai/gemini.ts`, `src/components/features/ai/AiMonthlyReviewModal.tsx`, pesan error di `src/actions/wishlists.ts` | F0 | Lanjut |
| 3 | F3 Gagal baca jangan jadi Rp 0 | Lead — Claude Code | `src/lib/queries/settings.ts`, `src/lib/queries/savings.ts`, `src/app/(dashboard)/dashboard/**/error.tsx`, halaman settings/vault, `src/actions/auth.ts`, `src/actions/onboarding.ts` | F1, F2 | Lanjut |
| 3 | F4 Hitungan Uang Bebas seragam | Worker — Claude `claude-opus-5-5` | `src/lib/queries/analytics.ts`, `src/actions/liabilities.ts`, `src/components/features/onboarding/OnboardingWizard.tsx` | F1 | Lanjut |
| 4 | F5 Tanggal & siklus | Lead — Claude Code | `src/actions/incomes.ts`, `src/schemas/income.schema.ts`, `src/actions/transactions.ts`, `src/hooks/use-offline-sync.ts`, `src/lib/queries/savings-snapshots.ts`, form pemasukan | F3 | Lanjut |
| 4 | F6 Sisa kecil | Worker — Claude `claude-opus-5-5` | `src/actions/savings.ts`, `src/actions/wishlists.ts`, `src/actions/months.ts` | F3, F4 | Lanjut |

- **F2 hanya mengubah teks pesan** di `src/actions/wishlists.ts`. F6 mengubah bagian lain file itu di gelombang berikutnya, jadi tidak bentrok.
- **Effort agent:** `high` untuk semua lead, worker, dan reviewer, sesuai permintaan Ken (2026-12-12).
- **Reviewer akhir:** 2 subagent Claude `claude-opus-5-5` baru, read-only:
  - Reviewer A: F0, F1, F4, F6 (cicilan, Uang Bebas, tabungan), dengan playbook `edge-case-hunter`: `concurrency-payments-and-data-integrity.md`.
  - Reviewer B: F2, F3, F5 (parser, tampilan, gagal baca, tanggal), dengan playbook `input-boundary-encoding-and-search.md` dan `timezones-testing-and-env-traps.md`.
  - Semua pelaksana dan reviewer memakai `claudeAgent/claude-opus-5-5` sesuai pilihan Ken (2026-12-12). Karena tidak ada model lain, review silang dilakukan oleh subagent baru tanpa konteks lead dan tanpa riwayat fase yang di-review, sesuai `roles-routing.md` §2. Risikonya: blind spot penulis dan reviewer bisa sama, jadi lead tetap memverifikasi ulang setiap temuan dan menjalankan test.

---

## 3. Rincian Fase & Checklist Eksekusi

### [x] Fase 0 — Preflight & Kontrak Hitungan
> Delegasi: tidak

- [x] `git status --short` bersih, cabang `main`, catat `git rev-parse HEAD` di plan ini sebagai commit awal.
- [x] Jalankan baseline: `bun run lint`, `bun run typecheck`, `bun test` (unit). Catat yang sudah gagal sebelum plan dimulai.
- [x] Siapkan Postgres lokal untuk integration test. **`DATABASE_URL` dan `TEST_DATABASE_URL` wajib di-override ke Postgres lokal**, karena Bun otomatis memuat `.env.local` yang mengarah ke DB asli.
- [x] Kontrak hitungan bersama. Saat preflight ternyata sebagian besar fungsi sudah ada, jadi yang dipakai ulang (bukan dibuat baru):
  - [x] Target cicilan dibatasi sisa pokok: `calculateAllocatedInstallmentTarget` di `src/lib/month-generator.ts` (SC-05), dipakai F1 untuk No 2.
  - [x] Uang Bebas termasuk bonus: `calculateDynamicFreedomBuffer` di `src/lib/financial-calculations.ts`, dipakai F4 untuk No 21.
  - [x] Selisih kas bertanda: `calculateNetCashflow` di `src/lib/financial-calculations.ts`, dipakai F2 untuk No 7.
  - [x] **Baru:** `calculateInstallmentDueThisCycle({ monthlyPayment, remainingDebt, paidThisCycle })` untuk No 1.
- [x] Unit test fungsi baru: belum dibayar, bayar sebagian, bayar penuh/lebih, bulan terakhir, lunas, input negatif.
- [x] Commit: `feat(finance): add installment due helper for audit fixes`.

---

### [x] Fase 1 — Cicilan (No 1–5)
> Delegasi: worker (Claude)

- [x] **No 1:** tombol bayar di `LiabilityTrackerCard.tsx` memakai `resolveInstallmentDueThisMonth`. Bila sisa 0, tombol menampilkan status "Sudah dibayar bulan ini".
- [x] **No 1:** `payLiability` di `actions/liabilities.ts` membaca total terbayar bulan ini di dalam transaksi (setelah kunci baris), lalu menolak nominal di atas sisa dengan pesan yang menyarankan Bayar Ekstra.
- [x] **No 2:** edit utang (`actions/liabilities.ts:831`) menghitung target pos dengan `resolveInstallmentTarget`, sama dengan `month-generator.ts`. Ganti nama saja tidak mengubah target.
- [x] **No 3:** hapus utang: bila pos tertaut masih punya transaksi (termasuk yang terhapus lunak), set `liability_id` pos menjadi `null` dan pertahankan pos; bila tidak ada, hapus pos seperti sekarang (Keputusan K4).
- [x] **No 4:** bayar cicilan tanpa bulan aktif ditolak dengan pesan "Buat bulan dulu sebelum mencatat pembayaran". Tombol disembunyikan bila belum ada bulan.
- [x] **No 5:** `restoreTransaction` (`actions/transactions.ts:429`) mengecek sisa utang sebelum memulihkan transaksi cicilan; bila akan melebihi total utang, tolak dengan pesan jelas.
- [x] Tambah 5 skenario regresi di `money-integrity.integration.test.ts`, masing-masing mengulang contoh di audit, lalu pastikan semuanya lulus.
- [x] Jalankan lint, typecheck, unit, dan integration test lokal.

---

### [x] Fase 2 — Parser, Kartu & AI (No 6, 7, 17, 18, 47)
> Delegasi: worker (Claude)

- [x] **No 6:** `parseRupiah` membuang bagian sen (`,00` atau `,5`) sebelum membaca angka. Uji: `Rp 50.000,00` → 50000, `50.000` → 50000, `50,000.00` (format asing) → 50000, kosong → 0, teks acak → 0.
- [x] **No 7:** overview `page.tsx` mengirim selisih bertanda dari `computeCashBalance`; `CashflowCockpitCard.tsx` menampilkan minus merah dan plus hijau, dengan label "Sisa Kas Bulan Ini" (Keputusan K5). Warna memakai token semantik, angka `tabular-nums`.
- [x] **No 17:** `mostOverspentCategory` di `lib/ai/gemini.ts` hanya terisi bila terpakai > target. Bila tidak ada, kalimat "melebihi target" tidak muncul. Tambah unit test.
- [x] **No 18:** `AiMonthlyReviewModal.tsx` mengambil angka sisa dari data halaman terbaru setiap dialog konfirmasi dibuka, bukan dari hasil AI yang tersimpan.
- [x] **No 47:** pesan error wishlist memakai satu formatter Rupiah, tidak menambah "Rp" lagi.
- [x] Jalankan lint, typecheck, dan unit test.
- [ ] Uji manual (masuk checklist akhir): defisit tampil merah, AI tidak menulis "Rp 0".

---

### [x] Fase 3 — Gagal Baca Jangan Jadi Rp 0 (No 8, 48)
> Delegasi: tidak

- [x] **No 8:** `queries/settings.ts` dan query lain yang menelan error (`catch` → nilai default) diubah supaya melempar error. Nilai default hanya dipakai bila baris memang belum ada. *(Query lain yang mengembalikan `{ success: false }` dicek di halaman lewat `queries/assert-loaded.ts`.)*
- [x] **No 8:** tambah `error.tsx` di segmen dashboard dengan pesan "Gagal memuat data" dan tombol coba lagi (Keputusan K6). Form Pengaturan tidak dirender tanpa data asli. *(`dashboard/error.tsx` sudah ada; ditambah `onboarding/error.tsx`. `.catch(() => null)` dihapus dari Pengaturan, Dashboard, dan Onboarding.)*
- [x] **No 8:** periksa `actions/auth.ts:228` dan halaman vault/overview untuk pola yang sama, lalu terapkan perlakuan yang sama. *(Login yang gagal membaca profil kini mengembalikan error, bukan `onboardingCompletedAt: null` palsu. Brankas, Wishlist, Dashboard, dan Analitik memanggil `assertLoaded`.)*
- [x] **No 48:** `lib/queries/savings.ts` tidak lagi `insert`. Rekening tabungan dibuat di `completeOnboarding` dan sebagai cadangan di aksi tabungan pertama (Keputusan K7). Pengguna lama sudah punya baris, jadi tidak perlu migrasi data. *(Cadangan sudah ada di `lockSavingsAccount`.)*
- [x] Unit test: query yang gagal melempar error, bukan mengembalikan 0. *(`queries/__tests__/read-failures.test.ts`, 5 tes.)*
- [x] Jalankan lint, typecheck, unit, dan integration test. *(Lint 0 error, typecheck PASS, unit 170 pass / 27 skip / 0 fail; integration NOT RUN, tidak ada Postgres lokal.)* **Integration PASS 30/30 di database `kenzo_test` (2026-12-13 15:43 WIB).**

---

### [x] Fase 4 — Hitungan Uang Bebas Seragam (No 21, 22)
> Delegasi: worker (Claude)
> Disetujui Kenzo 2026-12-12 22:55 WIB. Integration test dilewati atas pilihan Kenzo (tidak ada Postgres lokal; menjalankannya ke DB asli akan menghapus seluruh data), diganti uji manual.

- [x] **No 21:** `queries/analytics.ts:489` dan Bayar Ekstra (`actions/liabilities.ts:374`) memakai `computeFreeMoney` yang sama dengan Dashboard. Contoh di audit (Uang Bebas 1 jt + bonus 3 jt, terpakai 2 jt) harus menghasilkan 50% di ketiga tempat. *(Helper `computeFreeMoney` tidak ada di repo; ketiganya memakai `calculateDynamicFreedomBuffer` dengan aturan Dashboard.)*
- [x] **No 21:** cek batas Bayar Ekstra ikut memakai rumus baru di dalam transaksi.
- [x] **No 22:** `OnboardingWizard.tsx` menghitung ulang nominal pos bertipe persen saat gaji diubah. Pos bernominal tetap tidak berubah.
- [x] Test: unit untuk Analitik, integration untuk Bayar Ekstra. *(Integration test ditulis, belum dijalankan.)*
- [x] Jalankan lint, typecheck, unit, dan integration test. *(Lint, typecheck, unit PASS; integration NOT RUN.)* **Integration PASS 30/30 di database `kenzo_test` (2026-12-13 15:43 WIB).**

---

### [x] Fase 5 — Tanggal & Siklus (No 24, 25, 28)
> Delegasi: tidak

- [x] **No 24:** `actions/incomes.ts` (buat dan edit) menolak tanggal di luar siklus bulan memakai `isDateWithinMonthCycle` (Keputusan K1). `DatePicker` di form pemasukan membatasi rentang yang sama.
- [x] **No 25:** jalur sinkron offline di `actions/transactions.ts` mencari bulan yang cocok dengan tanggal transaksi bila bulan asal tidak lagi memuatnya (Keputusan K2). `use-offline-sync.ts` menampilkan pesan gagal yang menyebut alasannya. *(Pemindahan hanya untuk kiriman ber-`clientId`, ke pos bernama & bergrup sama di bulan yang masih terbuka. Cek tanggal kini mendahului cek arsip.)*
- [x] **No 28:** `lib/queries/savings-snapshots.ts` menentukan "hari ini" dengan zona `Asia/Jakarta`, bukan zona server. *(`getJakartaReferenceDate`.)*
- [x] Test: tanggal tepat di awal dan akhir siklus, satu hari di luar, tahun kabisat, serta transaksi offline yang pindah siklus. *(Unit di `month-cycle.test.ts` dan `savings-snapshots.test.ts`; integration No 24/25 ditulis, belum dijalankan.)*
- [x] Jalankan lint, typecheck, unit, dan integration test. *(Lint 0 error, typecheck PASS, unit 175 pass / 29 skip / 0 fail; integration NOT RUN.)* **Integration PASS 30/30 di database `kenzo_test` (2026-12-13 15:43 WIB).**

---

### [x] Fase 6 — Sisa Kecil (No 27, 44, 46)
> Delegasi: worker (Claude) *(dikerjakan lead karena disk tinggal ~3,5 GB, tidak cukup untuk worktree baru)*

- [x] **No 27:** top up tabungan memakai kunci idempoten dari klien (UUID per pengiriman form). Pengiriman ulang dengan kunci yang sama tidak menambah saldo. Bila butuh kolom baru, **berhenti dan laporkan ke lead**, karena itu butuh migrasi. *(Tanpa migrasi: kunci disimpan sebagai `id` snapshot `top_up`. Form Brankas menyimpan kunci sampai setoran terkonfirmasi atau nominal diubah.)*
- [x] **No 44:** hapus wishlist yang mengembalikan uang ke tabungan ikut memperbarui snapshot hari ini lewat helper `lib/savings-snapshots.ts` yang sudah ada.
- [x] **No 46:** jalur lama `createMonthlyCycle` (`actions/months.ts:87`) memakai validasi yang sama dengan jalur baru, atau dihapus bila tidak dipanggil. `closeMonth` pilihan "simpan" mengembalikan angka sapuan yang benar (`actions/months.ts:405`). *(Jalur lama dihapus karena tidak dipanggil.)*
- [x] Integration test untuk ketiganya. *(Ditulis, belum dijalankan.)*
- [x] Jalankan lint, typecheck, unit, dan integration test. *(Lint 0 error, typecheck PASS, unit 175 pass / 32 skip / 0 fail; integration NOT RUN.)* **Integration PASS 30/30 di database `kenzo_test` (2026-12-13 15:43 WIB).**

---

### [x] Penutupan
> Delegasi: review silang

- [x] Review silang `git diff <commit-awal>..HEAD` oleh reviewer di §2, termasuk perburuan edge case. *(Reviewer A: 0 blocker, 2 major, 5 minor/nit. Reviewer B: 0 blocker, 2 major, 5 minor.)*
- [x] Lead memverifikasi setiap temuan `blocker`/`major`, lalu memperbaiki yang valid dengan commit `fix:`. *(4 major + 4 minor diperbaiki di `99de475`; sisanya dicatat di changelog penutupan.)*
- [x] Verifikasi akhir: lint, typecheck, unit, integration lokal, `bun run build`, audit Tailwind kanonikal 0 temuan, `font-mono` pada angka = 0. *(Semua PASS kecuali integration lokal NOT RUN.)* *(Integration lokal tidak tersedia sejak F3; F1 sempat lulus 24 tes di Postgres lokal.)* **Integration PASS 30/30 di database `kenzo_test` (2026-12-13 15:43 WIB).**
- [x] 1 entri changelog untuk seluruh plan di `.changelog/`, perbarui `laporan.md`, commit `docs:` terpisah.
- [x] Laporan ke Ken: daftar commit per fase, pelaksana, hasil verifikasi, temuan review, dan checklist uji UI manual gabungan.
- [x] Status plan → `IMPLEMENTED — AWAITING APPROVAL`.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Integration test berjalan ke DB asli karena Bun memuat `.env.local` | Data asli rusak | Override `DATABASE_URL` dan `TEST_DATABASE_URL` ke Postgres lokal setiap kali; lead mengecek host koneksi sebelum menjalankan test |
| Batas bayar cicilan baru menolak alur yang dulu diterima | Ken tidak bisa bayar lebih lewat tombol biasa | Pesan error mengarahkan ke Bayar Ekstra; dicek di uji manual |
| Rumus Uang Bebas berubah di Analitik | Angka historis di Analitik ikut berubah | Memang yang diinginkan (konsisten dengan Dashboard); disebut di laporan akhir |
| `error.tsx` menutupi error yang dulu diam | Ken melihat halaman error saat koneksi buruk | Lebih aman daripada form berisi 0; ada tombol coba lagi |
| No 27 butuh kolom baru | Harus migrasi | Fase 6 berhenti dan lapor; migrasi digabung ke fase STOP di `PLANAUDITKEAMANAN.md` |
| Perubahan manual Ken di file yang dipegang plan saat eksekusi | Tertimpa | Cek `git status` di awal tiap gelombang; berhenti bila ada |

---

## 5. Definition of Done

- [x] 20 temuan di plan ini selesai dan masing-masing punya test atau langkah uji manual.
- [x] Semua contoh di audit untuk nomor terkait tidak bisa diulang lagi. *(Integration 30/30 PASS di `kenzo_test`, 2026-12-13 15:43 WIB; uji UI manual tetap di checklist Ken.)*
- [x] Lint, typecheck, unit, integration lokal, dan build lulus. *(Integration 30/30 PASS di `kenzo_test`, 2026-12-13 15:43 WIB; uji UI manual tetap di checklist Ken.)*
- [x] Audit Tailwind kanonikal 0 temuan dan 0 `cssConflict`.
- [x] Tidak ada perubahan ke DB asli.
- [x] Review silang selesai dan temuannya ditangani.
- [x] Changelog dan `laporan.md` diperbarui.

---

## 6. Log Eksekusi

| Waktu (WIB) | Kejadian |
|---|---|
| 2026-12-12 22:15 | Plan disetujui Kenzo. Commit plan: `1a3b077` (commit awal review). |
| 2026-12-12 22:16 | Baseline: lint 0 error (48 baris peringatan lama), typecheck PASS, unit 154 pass / 21 skip / 0 fail, integration lokal 19 pass. |
| 2026-12-12 22:24 | F0 selesai: `54c7e52`. F1 dan F2 dikerjakan paralel oleh 2 worker Claude (worktree `.claude/worktrees/agent-a0497ad4d65f78636`, `agent-a525cd441cc2d154a`). |
| 2026-12-12 22:24 | F1 diintegrasikan. Tambahan lead: hapus utang yang hanya punya riwayat terhapus mengembalikan kuota pos ke Uang Bebas (temuan worker). Integration 24 pass, unit 0 fail, typecheck PASS, lint 0 error. Wiring `paidThisCycleByLiabilityId` di `page.tsx` menyusul setelah F2 (file milik F2). |
| 2026-12-12 22:24 | F1 di-commit: `dc6ba24`. F2 diintegrasikan + wiring `paidThisCycleByLiabilityId` di `page.tsx` (lead). Unit 184 tes 0 fail, typecheck PASS, lint 0 error (48 peringatan lama). Catatan worker: angka 0 di kartu Arus Kas netral (bukan hijau); ringkasan AI lain di modal tetap ter-cache sampai "Analisis Ulang". |
| 2026-12-13 01:00 | F4 di-commit: `a5ed446`. F3 selesai oleh lead (`assertLoaded` di halaman, `onboarding/error.tsx`, login tidak lagi pura-pura sukses). Lint 0 error, typecheck PASS, unit 170 pass / 27 skip / 0 fail; integration NOT RUN (tidak ada Postgres lokal). Temuan `incomes.ts:501-524` dicatat ke Fase 3 `PLANAUDITKEAMANAN`. |
| 2026-12-13 01:04 | F3 di-commit: `4d47aa7`. F5 selesai oleh lead. Lint 0 error, typecheck PASS, unit 175 pass / 29 skip / 0 fail; integration NOT RUN. |
| 2026-12-13 01:06 | F5 di-commit: `30d5f8e`. F6 selesai oleh lead (tanpa worktree karena disk). Lint 0 error, typecheck PASS, unit 175 pass / 32 skip / 0 fail; integration NOT RUN. |
| 2026-12-13 01:14 | F6 di-commit: `20c0e7e`. Review silang 2 subagent: 0 blocker, 4 major diperbaiki di `99de475`. Build PASS, Tailwind 0 temuan, unit 175 pass / 32 skip / 0 fail; integration NOT RUN. Status plan → IMPLEMENTED — AWAITING APPROVAL. |
| 2026-12-13 01:15 | Plan disetujui Kenzo ("approve"). Integration test tetap NOT RUN (tidak ada Postgres lokal), digantikan uji manual Kenzo. |
| 2026-12-13 15:43 | Atas instruksi Ken, integration test dijalankan ke database terpisah `kenzo_test` di instance Supabase (bukan database `postgres` berisi data asli): **30 pass / 0 fail**. Dicek read-only setelahnya: DB asli tetap 11 tabel, `auth.uid()` asli, 0 user test. |
