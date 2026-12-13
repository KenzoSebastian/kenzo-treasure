# PLANAUDITLANDING — Landing Page Jujur & Fitur yang Dijanjikan (Audit 11 Des 2026)

> **Status:** IN PROGRESS
> **Goal:** Setiap klaim di landing page benar untuk aplikasi saat ini, fitur yang memang layak dijanjikan dibuat sungguhan, dan pilihan form yang tidak berfungsi dihapus.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-12)
> **Persetujuan & Baseline:** K1 disetujui Kenzo (2026-12-12); K2–K8 serta pelaksanaan & 2 reviewer oleh Antigravity disetujui Kenzo pada 2026-12-13 18:33 WIB (baseline `4976b54`).
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Sumber temuan:** [`docs/review/AUDIT_CODEBASE.md`](../review/AUDIT_CODEBASE.md), nomor 9, 13–16, 29, 31–33, 53, 54.
> **Urutan antar-plan:** dimulai setelah [`PLANAUDITKEAMANAN.md`](PLANAUDITKEAMANAN.md) di-review Ken. Fase 3 memakai kuota AI dari plan itu.

---

## 0. Ringkasan Temuan & Baseline

| No | Klaim atau masalah | Kenyataan | Lokasi utama |
|---|---|---|---|
| 9 | Pilihan "Aktifkan pos ini pada pembuatan siklus baru" dan "Sapu Sisa Anggaran Bebas" | Tidak dibaca server, pesan sukses palsu | `BudgetTemplateManager.tsx:544`, `CreateMonthDialog.tsx:411`, `schemas/settings.schema.ts:49`, `schemas/onboarding.schema.ts:47`, `schemas/month.schema.ts:45` |
| 13 | "Tombol Batal muncul 5 detik setelah simpan" | Batal hanya ada setelah menghapus | FAQ, Cara Kerja, contoh HP, Masalah & Solusi |
| 14 | "Tidak pernah dibagikan ke pihak ketiga" | Evaluasi AI mengirim ringkasan anggaran ke Google Gemini, langsung saat dialog dibuka | `SecuritySection.tsx`, `AiMonthlyReviewModal.tsx`, `actions/ai-review.ts` |
| 15 | "Bisa Dipakai Tanpa Sinyal" | Antrean offline berfungsi, tetapi membuka aplikasi dari nol tanpa sinyal gagal. `public/sw.js` diabaikan Git | `.gitignore:29`, `hooks/use-offline-sync.ts:97` |
| 16 | "Unduh ke Excel atau CSV, termasuk tabungan" | Tombol bertulisan `.xlsx` menghasilkan `.csv` berisi pos dan transaksi saja | `actions/export.ts`, `DataExportPanel.tsx` |
| 29 | "Backup Penuh" | Riwayat grafik tabungan dan transaksi terhapus tidak ikut; belum ada fitur pulihkan | `actions/export.ts:152` |
| 31 | Menu "Cara Kerja" | Menuju Masalah & Solusi, bukan 4 Langkah | `ProblemSolutionSection.tsx`, `WorkflowSection.tsx` |
| 32 | "Di awal bulan", "di akhir bulan" | Siklus mengikuti tanggal gajian | Beberapa section landing |
| 33 | "Independen untuk Kenzo Sebastian", "7 pos anggaran wajib" | Siapa pun bisa daftar, pos bebas; warna tema dan ikon versi lama | `src/app/layout.tsx`, `public/manifest.json`, `public/icons/*.svg` |
| 53 | "Enkripsi modern", "tidak ada orang lain yang dapat melihat" | Terpisah per akun, tetapi pengelola database bisa membaca | `SecuritySection.tsx` |
| 54 | Bonus dibagi "proporsional", ringkasan AI "otomatis" | Bonus 100% ke Uang Bebas, AI dibuka manual | Beberapa section landing |

**Fitur yang sudah ada tetapi belum disebut di landing:** siklus gajian, halaman Analitik, template anggaran, Bayar Ekstra cicilan, buka kembali bulan.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | No 9: dua pilihan form yang tidak berfungsi | **Hapus keduanya** beserta field skemanya | **Disetujui Ken (2026-12-12)** |
| K2 | No 13: tombol Batal setelah simpan | **Buat di aplikasi.** Setelah pengeluaran tersimpan, toast menampilkan tombol "Batal" selama 5 detik yang menghapus transaksi itu lewat `softDeleteTransaction`. Untuk transaksi yang masih di antrean offline, Batal mengeluarkannya dari antrean | **Disetujui Ken (2026-12-13)** |
| K3 | No 14: data ke Google Gemini | Dialog Evaluasi AI **tidak lagi mengirim otomatis**. Ada layar penjelasan (data apa yang dikirim ke Google Gemini) dan tombol "Kirim ke AI". Persetujuan diingat di perangkat. Landing ditulis terus terang | **Disetujui Ken (2026-12-13)** |
| K4 | No 15: offline | Teks diubah menjadi "Catat pengeluaran saat sinyal putus, terkirim otomatis saat online kembali". `public/sw.js` dicek di Fase 0: bila ditulis tangan, dikeluarkan dari `.gitignore` agar ikut ter-deploy | **Disetujui Ken (2026-12-13)** |
| K5 | No 16: Excel | Label tombol jadi "Unduh CSV", teks landing menyebut CSV untuk pos dan transaksi serta JSON untuk cadangan lengkap. Tidak membuat file Excel asli | **Disetujui Ken (2026-12-13)** |
| K6 | No 29: Backup Penuh | Ganti nama jadi "Cadangan Data (JSON)", tambahkan riwayat snapshot tabungan dan transaksi terhapus. Fitur pulihkan **di luar cakupan** plan ini | **Disetujui Ken (2026-12-13)** |
| K7 | No 33: ikon aplikasi | Buat ikon PNG 192, 512, dan `apple-touch-icon` dari SVG yang ada **hanya bila** alat konversi sudah tersedia tanpa dependensi baru. Bila tidak, lapor ke Ken | **Disetujui Ken (2026-12-13)** |
| K8 | No 32: siklus gajian | Ditampilkan sebagai salah satu fitur utama di landing | **Disetujui Ken (2026-12-13)** |

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    F0["F0: Inventaris klaim & sw.js"] --> F1["F1: Hapus pilihan palsu (9)"]
    F0 --> F2["F2: Batal setelah simpan (13)"]
    F0 --> F3["F3: Persetujuan sebelum ke AI (14)"]
    F0 --> F4["F4: Ekspor & cadangan (16, 29)"]
    F1 --> F5["F5: Teks landing, metadata & ikon (13-16, 31-33, 53, 54)"]
    F2 --> F5
    F3 --> F5
    F4 --> F5
    F5 --> R["Review silang + verifikasi akhir"]
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Bergantung pada | Gate |
|---|---|---|---|---|---|
| 1 | F0 Inventaris klaim & sw.js | Lead — Claude Code `claude-opus-5-5` | `.gitignore`, `public/sw.js`, bagian inventaris di plan ini | - | Lanjut |
| 2 | F1 Hapus pilihan palsu | Worker — Claude `claude-opus-5-5` | `src/components/features/settings/BudgetTemplateManager.tsx`, `src/components/features/months/CreateMonthDialog.tsx`, `src/schemas/settings.schema.ts`, `src/schemas/onboarding.schema.ts`, `src/schemas/month.schema.ts`, `src/actions/settings.ts`, `src/actions/months.ts` | F0 | Lanjut |
| 2 | F2 Batal setelah simpan | Worker — Claude `claude-opus-5-5` | `src/components/features/transactions/QuickTransactionDrawer.tsx`, `src/lib/offline-transaction-queue.ts` | F0 | Lanjut |
| 2 | F3 Persetujuan sebelum ke AI | Lead — Claude Code | `src/components/features/ai/AiMonthlyReviewModal.tsx`, `src/actions/ai-review.ts` | F0 | Lanjut |
| 2 | F4 Ekspor & cadangan | Worker — Claude `claude-opus-5-5` (worktree kedua) | `src/actions/export.ts` (atau `src/lib/queries/export.ts` bila sudah dipindah), `src/components/features/settings/DataExportPanel.tsx` | F0 | Lanjut |
| 3 | F5 Teks landing, metadata & ikon | Worker — Claude `claude-opus-5-5` | `src/components/features/landing/**`, `src/app/layout.tsx` (metadata), `public/manifest.json`, `public/icons/**` | F1–F4 | Lanjut |

- **Gelombang 2 berisi 4 fase paralel** (3 worker di worktree terpisah, 1 dikerjakan lead).
- **Effort agent:** `high` untuk semua lead, worker, dan reviewer, sesuai permintaan Ken (2026-12-12).
- **Reviewer akhir:** 2 subagent Claude `claude-opus-5-5` baru, read-only:
  - Reviewer A: F1, F5 (form dan teks landing), dengan playbook `edge-case-hunter`: `web-ui-hydration-css-and-forms.md`. Fokus tambahan: setiap kalimat landing dicocokkan dengan perilaku aplikasi.
  - Reviewer B: F0, F2, F3, F4 (Batal, AI, ekspor), dengan playbook `state-lifecycle-and-weird-user-actions.md` dan `async-realtime-cron-and-ai.md`.
  - Semua pelaksana dan reviewer memakai `claudeAgent/claude-opus-5-5` sesuai pilihan Ken (2026-12-12). Karena tidak ada model lain, review silang dilakukan oleh subagent baru tanpa konteks lead dan tanpa riwayat fase yang di-review, sesuai `roles-routing.md` §2. Risikonya: blind spot penulis dan reviewer bisa sama, jadi lead tetap memverifikasi ulang setiap temuan dan menjalankan test.

---

## 3. Rincian Fase & Checklist Eksekusi

### [ ] Fase 0 — Inventaris Klaim & sw.js
> Delegasi: tidak (Baseline `4976b54`, 2026-12-13 18:37 WIB: typecheck PASS, lint 0 error / 49 warning lama, unit test 263 pass / 90 skip / 0 fail, Tailwind v4 106 file `.tsx`: 0 non-kanonikal / 0 konflik)

- [x] `git status --short` bersih, catat commit awal (`4976b54`).
- [x] Baseline lint, typecheck, unit test, dan audit Tailwind kanonikal.
- [x] Inventaris semua kalimat landing yang menyebut: Batal/undo, pihak ketiga, offline/sinyal, Excel/CSV/backup, awal/akhir bulan, proporsional, otomatis, enkripsi, "tidak ada orang lain", nama Kenzo, "7 pos". Tulis tabelnya (file, baris, kalimat lama, kalimat baru) di bawah fase ini sebagai acuan F5.
- [x] Cek `public/sw.js`: ditulis tangan (29 baris), jadi dikeluarkan dari `.gitignore` agar ikut ter-deploy; file `public/sw.js` tidak diubah isinya.
- [x] Commit: `chore: track service worker and inventory landing claims`.

#### Tabel Inventaris Klaim, Anchor & Metadata (14 Berkas Acuan F5)

| # | Berkas | Baris | Klaim / Bagian Lama | Arah Perbaikan F5 |
|---|---|---|---|---|
| 1 | `src/components/features/landing/LandingNavbar.tsx` | 61, 87–89 | Menu `Cara Kerja -> #cara-kerja` (menuju Masalah & Solusi) | Tetap `#cara-kerja`, target `id="cara-kerja"` dipindah ke `WorkflowSection.tsx` |
| 2 | `src/components/features/landing/HeroSection.tsx` | 47–48, 194 | "di awal bulan", "secara otomatis", cicilan "Selesai otomatis" | Ganti ke siklus gajian, hitung sisa langsung, dan cicilan dibayar & ditandai lunas sesuai progres (K8) |
| 3 | `src/components/features/landing/MetricsStrip.tsx` | 10, 22 | "di awal bulan", "tidak pernah dibagikan ke pihak ketiga" | Ganti ke awal siklus gajian, tanpa pelacak iklan, dan AI opsional ke Google Gemini hanya saat disetujui |
| 4 | `src/components/features/landing/ProblemSolutionSection.tsx` | 35, 39, 43, 47, 52 | `id="cara-kerja"`, janji Excel/CSV, kalimat bonus & cicilan implisit | Ubah `id` ke `masalah-solusi`, jujur soal CSV/JSON & Bayar Ekstra cicilan + template anggaran |
| 5 | `src/components/features/landing/WorkflowSection.tsx` | 16–34, 39, 49–50 | Belum punya `id="cara-kerja"`, "di awal/akhir bulan", bonus "otomatis", AI langsung | Tambah `id="cara-kerja"`, pakai siklus gajian, template anggaran, Bayar Ekstra, buka kembali bulan, dan AI atas permintaan |
| 6 | `src/components/features/landing/BentoFeatures.tsx` | 19–22, 30, 41, 74, 93 | "awal/akhir bulan", bonus "proporsional", AI otomatis | Jelaskan siklus gajian, bonus 100% ke Uang Bebas, tab Analitik, AI atas permintaan & persetujuan (5×/hari) |
| 7 | `src/components/features/landing/MobileShowcase.tsx` | 76–79, 206–214 | Contoh HP Batal 5 detik (kini nyata lewat F2) | Pertahankan & selaraskan copy Batal 5 detik untuk online dan antrean offline |
| 8 | `src/components/features/landing/SecuritySection.tsx` | 22, 27, 32, 47–48 | "enkripsi ketat", "Excel atau CSV", "tanpa sinyal", "tanpa campur tangan pihak ketiga" | Jujur: HTTPS + autentikasi Supabase & akses terisolasi per akun, unduh CSV & cadangan JSON, antrean offline saat sinyal putus, tanpa pelacak iklan + Google Gemini hanya atas persetujuan |
| 9 | `src/components/features/landing/ComparisonTable.tsx` | 37, 73, 91 | "Otomatis menambah belanja & tabungan", "Excel / CSV", "AI otomatis tersedia" | Sesuaikan ke siklus gajian + bonus 100% Uang Bebas, ekspor CSV & JSON, dan AI atas persetujuan + Analitik |
| 10 | `src/components/features/landing/FaqAccordion.tsx` | 22, 28, 34, 40, 44–46 | "tidak ada orang lain yang dapat melihat", "Excel atau CSV" | Isolasi akun aplikasi + HTTPS (pengelola DB tetap memiliki akses administratif), Batal 5 detik, CSV + cadangan JSON |
| 11 | `src/components/features/landing/LandingFooter.tsx` | 60, 67, 90 | "setiap bulan", "Privasi Terenkripsi", `#cara-kerja` | Sesuaikan ke siklus gajian dan "Privasi Terisolasi per Akun", `#cara-kerja` tetap ke `WorkflowSection` |
| 12 | `src/app/page.tsx` | 15–18 | Metadata landing: "bulanan", "menabung otomatis" | Sesuaikan copy metadata agar menyebut siklus gajian & bebas iklan tanpa klaim berlebihan |
| 13 | `src/app/layout.tsx` | 16–37 | "independen untuk Kenzo Sebastian", themeColor lama, tanpa ikon PNG | Copy umum untuk semua pengguna, themeColor `#faf9f6`/`#141210`, tambah `icons` PNG & `apple-touch-icon` |
| 14 | `public/manifest.json` & `public/icons/*` | 2–26 | "7 pos anggaran wajib", warna `#09090b`, hanya ikon SVG | Hapus "7 pos anggaran wajib", pakai warna tema baru `#faf9f6`/`#c2410c`, tambah ikon PNG 192/512 & selaraskan warna SVG |

---

### [ ] Fase 1 — Hapus Pilihan Palsu (No 9)
> Delegasi: worker (Claude)

- [ ] Hapus checkbox "Aktifkan pos ini pada pembuatan siklus bulan baru" di `BudgetTemplateManager.tsx` beserta state dan field `isActive` di `settings.schema.ts` dan `onboarding.schema.ts`.
- [ ] Hapus checkbox "Sapu Sisa Anggaran Bebas" di `CreateMonthDialog.tsx` beserta field `rolloverSavings` di `month.schema.ts` dan parameter yang tidak terpakai di `actions/months.ts`.
- [ ] Pastikan tidak ada pemanggil lain yang mengirim field tersebut (grep), dan test lama yang menyebutnya ikut diperbarui.
- [ ] Jalankan lint, typecheck, unit test, dan audit Tailwind.

---

### [ ] Fase 2 — Batal Setelah Simpan (No 13)
> Delegasi: worker (Claude)

- [ ] Setelah `createTransaction` sukses, toast "Pengeluaran tersimpan" menampilkan aksi "Batal" selama 5 detik (Keputusan K2).
- [ ] "Batal" memanggil `softDeleteTransaction` dengan ID transaksi baru. Bila gagal, tampilkan pesan gagal tanpa menutup toast lain.
- [ ] Transaksi yang masuk antrean offline: "Batal" mengeluarkannya dari antrean sebelum terkirim. Bila sudah terkirim, pakai jalur hapus biasa.
- [ ] Hormati aturan toast tunggal yang sudah ada (toast tidak menumpuk).
- [ ] Unit test untuk pengeluaran dari antrean offline.
- [ ] Jalankan lint, typecheck, dan unit test.

---

### [ ] Fase 3 — Persetujuan Sebelum ke AI (No 14)
> Delegasi: tidak

- [ ] `AiMonthlyReviewModal.tsx` tidak memanggil `ai-review` saat dibuka. Tampilkan layar penjelasan: data yang dikirim (total pemasukan, pengeluaran, rincian pos) dan tujuannya (Google Gemini), lalu tombol "Kirim ke AI".
- [ ] Persetujuan disimpan di `localStorage` per pengguna. Setelah setuju, layar penjelasan diganti tautan kecil "Data apa yang dikirim?".
- [ ] Tutup buku dan angka sisa tetap bisa dipakai tanpa memanggil AI.
- [ ] Pesan kuota habis dari `PLANAUDITKEAMANAN.md` Fase 5 ditampilkan dengan jelas.
- [ ] Jalankan lint, typecheck, dan unit test.

---

### [ ] Fase 4 — Ekspor & Cadangan (No 16, 29)
> Delegasi: worker (Claude)

- [ ] **No 16:** label tombol dan nama file di `DataExportPanel.tsx` jujur: "Unduh CSV" menghasilkan `.csv` (Keputusan K5).
- [ ] **No 29:** cadangan JSON berganti nama menjadi "Cadangan Data (JSON)" dan memuat `savings_snapshots` serta transaksi terhapus lunak (ditandai) (Keputusan K6).
- [ ] Pertahankan escape sel CSV dari `PLANAUDITKEAMANAN.md` Fase 6.
- [ ] Unit test isi JSON memuat bagian baru dan hanya data milik pengguna.
- [ ] Jalankan lint, typecheck, dan unit test.

---

### [ ] Fase 5 — Teks Landing, Metadata & Ikon (No 13–16, 31–33, 53, 54)
> Delegasi: worker (Claude)

- [ ] Ganti setiap kalimat sesuai tabel inventaris Fase 0:
  - [ ] **No 13:** Batal 5 detik disebut untuk pencatatan pengeluaran, sesuai F2.
  - [ ] **No 14:** "Tidak dijual atau dibagikan. Evaluasi AI hanya mengirim ringkasan anggaran ke Google Gemini setelah kamu menekan Kirim."
  - [ ] **No 15:** kalimat offline sesuai Keputusan K4.
  - [ ] **No 16:** CSV untuk pos dan transaksi, JSON untuk cadangan lengkap.
  - [ ] **No 53:** "Terpisah per akun, tanpa iklan dan pelacak."
  - [ ] **No 54:** bonus masuk Uang Bebas; Evaluasi AI dibuka saat kamu butuh.
- [ ] **No 31:** pindahkan `id="cara-kerja"` ke `WorkflowSection.tsx` dan pastikan tautan menu mengarah ke sana.
- [ ] **No 32:** ganti "awal bulan" dan "akhir bulan" dengan bahasa siklus gajian, dan tambahkan siklus gajian sebagai fitur utama (Keputusan K8).
- [ ] Tambahkan fitur yang sudah ada tetapi belum disebut: Analitik, template anggaran, Bayar Ekstra, buka kembali bulan. Hanya di tempat yang sudah ada (FAQ atau Bento), tanpa section baru.
- [ ] **No 33:** perbarui `metadata` di `src/app/layout.tsx` dan `description`, `theme_color`, `background_color` di `public/manifest.json` sesuai token warna saat ini. Hapus "Kenzo Sebastian" dan "7 pos".
- [ ] **No 33:** ikon PNG dan `apple-touch-icon` sesuai Keputusan K7.
- [ ] Tidak ada `font-mono` pada angka; semua kelas Tailwind kanonikal.
- [ ] Jalankan lint, typecheck, build, dan audit Tailwind.

---

### [ ] Penutupan
> Delegasi: review silang

- [ ] Review silang `git diff <commit-awal>..HEAD` oleh reviewer di §2, termasuk perburuan edge case.
- [ ] Lead mencocokkan ulang setiap kalimat landing yang berubah dengan perilaku aplikasi.
- [ ] Verifikasi akhir: lint, typecheck, unit, build, audit Tailwind 0 temuan.
- [ ] 1 entri changelog, perbarui `laporan.md`, commit `docs:` terpisah.
- [ ] Laporan ke Ken beserta checklist uji manual gabungan (Batal setelah simpan, dialog AI, unduh CSV/JSON, menu Cara Kerja, pasang PWA di iPhone dan Android).
- [ ] Status plan → `IMPLEMENTED — AWAITING APPROVAL`.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Batal setelah simpan bentrok dengan toast Urungkan hapus | Dua toast berbeda membingungkan | Pakai aturan toast tunggal yang sudah ada; uji manual berurutan simpan → hapus |
| Persetujuan AI di `localStorage` hilang saat ganti perangkat | Layar penjelasan muncul lagi | Dapat diterima; tidak mengirim data tanpa persetujuan |
| `sw.js` yang mulai dilacak Git berbeda dengan yang ter-deploy sekarang | Perilaku cache berubah | Cek isinya di F0 sebelum melacaknya; tidak mengubah isinya di plan ini |
| Ikon PNG butuh alat yang belum ada | Ikon iPhone tetap tidak tampil | Lapor ke Ken, tidak menambah dependensi tanpa izin |
| Worker landing mengubah gaya di luar teks | Desain berubah tanpa diminta | Brief F5 membatasi ke teks, `id`, metadata, manifest, dan ikon; reviewer mengecek diff |

---

## 5. Definition of Done

- [ ] 11 temuan di plan ini selesai.
- [ ] Tidak ada klaim landing yang bertentangan dengan aplikasi (dicek ulang lead).
- [ ] Dua pilihan form palsu hilang dan tidak ada field sisa di skema.
- [ ] Data tidak terkirim ke Gemini sebelum pengguna menekan "Kirim ke AI".
- [ ] Lint, typecheck, unit, build, dan audit Tailwind lulus.
- [ ] Review silang selesai, changelog dan `laporan.md` diperbarui.
