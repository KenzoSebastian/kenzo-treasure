# Audit Codebase Kenzo Treasury

> **Tanggal:** 11 Desember 2026, 21.41 WIB
> **Kode yang diaudit:** commit `1c0f80e`
> **Pelaksana:** Codex `gpt-6.2-sol` (server, database, keamanan), Antigravity `gemini-4-carbon` (landing page, struktur kode, tampilan), Claude Code (lead, pemeriksa ulang)
> **Status:** menunggu Kenzo memilih temuan yang mau diperbaiki. Belum ada kode yang diubah.

## Cara membaca

- **Diuji** = kejadiannya berhasil diulang dengan menjalankan kodenya, memakai database lokal sementara atau fungsi terkait langsung. DB asli tidak disentuh.
- **Dibaca** = alur kodenya sudah ditelusuri lead dan memang begitu, tetapi tidak dijalankan.
- Tingkat keparahan adalah keputusan lead, jadi bisa berbeda dari laporan asli Codex atau Gemini.
- Setiap temuan punya nomor. Untuk memilih, cukup sebut nomornya, misalnya "kerjakan 1–8".

## Ringkasan

| Bagian | Tinggi | Sedang | Rendah |
|---|---|---|---|
| Uang & data | 11 | 11 | 6 |
| Keamanan | 1 | 1 | 4 |
| Landing page | 4 | 3 | 2 |
| Tampilan | 2 | 5 | 6 |
| Struktur kode | 0 | 4 | 4 |

**Jawaban singkat untuk pertanyaanmu**

- **Keamanan:** dasarnya bagus. Identitas selalu diambil dari sesi dan RLS aktif di semua tabel. Ada satu celah yang perlu ditutup (nomor 12).
- **Edge case:** ini bagian terlemah. Beberapa bug membuat catatan uang salah pada pemakaian normal.
- **Best practice:** fondasinya sesuai. Yang kurang adalah pemeriksaan di dalam transaksi database, error yang disamarkan jadi data kosong, dan batas nominal.
- **Clean code:** cukup rapi, tetapi ada kode mati dan beberapa file terlalu besar.
- **Landing page:** belum sesuai. Ada empat klaim yang salah atau terlalu jauh dari aplikasi sekarang.

---

## 1. TINGGI

### Uang dan data

- [ ] **1. Cicilan yang sudah dibayar sebagian ditagih penuh lagi** — Codex, Diuji
  - **Contoh:** cicilan 200 rb. Kamu sudah mencatat 100 rb lewat pos cicilan, lalu menekan tombol bayar di kartu cicilan. Tercatat 100 rb + 200 rb = **300 rb**.
  - **Lokasi:** `src/components/features/liabilities/LiabilityTrackerCard.tsx:148`, `src/actions/liabilities.ts:501`
  - **Saran:** tombol hanya menagih sisa cicilan bulan ini, dan server menolak kelebihannya kecuali lewat Bayar Ekstra.

- [ ] **2. Ganti nama utang mengubah target cicilan** — Codex, Diuji
  - **Contoh:** sisa utang 50 rb, jadi target pos cicilan 50 rb. Setelah namanya diganti, target kembali ke **200 rb** dan Uang Bebas turun dari 1,95 jt ke 1,8 jt.
  - **Lokasi:** `src/actions/liabilities.ts:831`
  - **Saran:** pakai perhitungan target yang sama dengan pembuatan bulan, yaitu dibatasi sisa utang.

- [ ] **3. Utang tidak bisa dihapus setelah pembayarannya dibatalkan** — Codex, Diuji
  - **Contoh:** bayar cicilan, hapus transaksinya, lalu hapus utangnya. Selalu muncul "Terjadi kesalahan saat menghapus data cicilan."
  - **Lokasi:** `src/actions/liabilities.ts:1007`
  - **Saran:** tangani pos yang masih punya riwayat transaksi terhapus, misalnya lepas tautan utangnya, bukan menghapus posnya.

- [ ] **4. Bayar cicilan tanpa bulan aktif tidak mencatat transaksi** — Codex, Diuji
  - **Contoh:** akun punya utang tetapi belum punya bulan. Tekan bayar: terbayar naik 200 rb, transaksinya **0**.
  - **Lokasi:** `src/actions/liabilities.ts:541`
  - **Saran:** tolak dengan pesan "buat bulan dulu" dan sembunyikan tombolnya.

- [ ] **5. Memulihkan transaksi bisa membuat utang kelebihan bayar** — Codex, Diuji
  - **Contoh:** utang 200 rb dibayar, transaksinya dihapus, dibayar lagi, lalu tombol Urungkan pada penghapusan pertama ditekan. Terbayar **400 rb dari 200 rb**.
  - **Lokasi:** `src/actions/transactions.ts:429`
  - **Saran:** cek sisa utang sebelum memulihkan.

- [ ] **6. Salin-tempel nominal dengan ",00" jadi 100 kali lipat** — Gemini, Diuji
  - **Contoh:** tempel `Rp 50.000,00` dari mutasi bank. Terbaca **Rp 5.000.000**.
  - **Lokasi:** `src/lib/financial-calculations.ts:128`
  - **Saran:** buang bagian sen di belakang koma sebelum membaca angkanya.

- [ ] **7. Kartu Arus Kas menampilkan "+Rp 0" hijau saat kamu defisit** — Gemini, Dibaca
  - **Contoh:** pemasukan 4 jt, pengeluaran 5 jt. Yang tampil **+Rp 0** hijau, padahal minus 1 jt. Labelnya juga "Sisa Kuota Uang Bebas", padahal isinya seluruh sisa kas, termasuk jatah tagihan wajib yang belum dibayar.
  - **Lokasi:** `src/app/(dashboard)/dashboard/(overview)/page.tsx:164`, `src/components/features/dashboard/CashflowCockpitCard.tsx`
  - **Saran:** tampilkan selisih apa adanya dan ganti label jadi "Sisa Kas Bulan Ini".

- [ ] **8. Database gagal dibaca, tetapi aplikasi menampilkan Rp 0** — Codex + Gemini, Dibaca
  - **Contoh:** koneksi DB putus sebentar saat kamu membuka Pengaturan. Gaji dan target dana darurat tampil 0, tanggal gajian tampil 1. Kalau kamu menekan Simpan setelah DB pulih, nilai aslinya **tertimpa**. Di Dashboard dan Brankas, saldo tampak hilang tanpa pesan error.
  - **Lokasi:** `src/lib/queries/settings.ts:49,114`, `src/app/(dashboard)/dashboard/settings/page.tsx`, `.../vault/page.tsx`, `.../(overview)/page.tsx`, `src/actions/auth.ts:228`
  - **Saran:** tampilkan halaman "gagal memuat, coba lagi" dan jangan tampilkan form sampai datanya terbaca.

- [ ] **9. Dua pilihan di form tidak melakukan apa-apa** — Gemini, Dibaca
  - **Contoh A:** centang "Aktifkan pos ini pada pembuatan siklus bulan baru" dilepas lalu disimpan. Muncul pesan berhasil, tetapi posnya tetap aktif. Tidak ada kolomnya di database.
  - **Contoh B:** centang "Sapu Sisa Anggaran Bebas" saat membuat bulan. Server tidak pernah membacanya, jadi kalau bulan lama dilompati tanpa tutup buku, sisa uangnya tidak masuk tabungan.
  - **Lokasi:** `src/components/features/settings/BudgetTemplateManager.tsx:544`, `src/components/features/months/CreateMonthDialog.tsx:411`
  - **Saran:** hapus kedua pilihan itu. Kalau fiturnya memang mau ada, perlu dibuat sungguhan. **Perlu keputusanmu.**

- [ ] **10. Nonaktifkan pos dari beberapa tab menggandakan anggaran** — Codex, Diuji
  - **Contoh:** pos 500 rb yang sudah punya transaksi dinonaktifkan 3 kali bersamaan. Total anggaran naik dari 2 jt ke **3 jt**.
  - **Lokasi:** `src/actions/categories.ts:684,781`
  - **Saran:** baca ulang dan kunci pos di dalam transaksi sebelum mengembalikan kuotanya.

- [ ] **11. Onboarding dari dua tab mencatat utang dua kali** — Codex, Diuji
  - **Contoh:** tombol selesai ditekan bersamaan di dua tab. Utang Motor tercatat **2 kali**. Kalau dikirim bergantian, aman.
  - **Lokasi:** `src/actions/onboarding.ts:419,459`
  - **Saran:** pindahkan cek "sudah selesai onboarding" ke dalam transaksi dengan baris pengguna dikunci.

### Keamanan

- [ ] **12. Akun lain bisa menyisipkan pemasukan ke bulanmu** — Codex, Diuji dengan syarat
  - **Contoh:** akun B menulis pemasukan 5 jt langsung lewat API Supabase dengan ID bulan milik A. Total pemasukan A berubah dari 2 jt ke **7 jt**, dan bisa ikut tersapu ke tabungan.
  - **Syarat:** pelaku harus tahu ID bulan korban (acak dan sulit ditebak) dan akses API Supabase untuk tabel itu terbuka. Uji lokal memakai akses tiruan. **Pengaturan di DB asli belum dicek.**
  - **Lokasi:** `src/lib/queries/months.ts:152`, `src/actions/months.ts:357`, kebijakan RLS `incomes`, `transactions`, dan alokasi wishlist
  - **Saran:** saring pemasukan berdasarkan pemilik (perbaikan kecil di kode), lalu perketat RLS agar memeriksa pemilik bulannya. Bagian RLS butuh migrasi, jadi perlu izinmu.

### Landing page

Detailnya ada di [bagian 4](#4-landing-page-dibanding-aplikasi-sekarang).

- [ ] **13. Janji tombol "Batal 5 detik" setelah simpan** — Gemini, Dibaca. Tombol itu tidak ada.
- [ ] **14. Janji "tidak pernah dibagikan ke pihak ketiga"** — Gemini, Dibaca. Evaluasi AI mengirim ringkasan anggaran ke Google Gemini.
- [ ] **15. Janji "Bisa Dipakai Tanpa Sinyal"** — Codex + Gemini, Dibaca. Hanya benar kalau aplikasinya sudah terbuka sebelum sinyal hilang.
- [ ] **16. Janji unduh tabungan ke Excel** — Gemini, Dibaca. File-nya CSV dan tidak berisi tabungan.

### Tampilan

- [ ] **17. Evaluasi AI menuduh "overbudget Rp 0"** — Gemini, Diuji
  - **Contoh:** pos Makan terpakai 100 rb dari 600 rb (17%). Kartunya menulis "Melebihi target sebesar Rp 0 (17%)".
  - **Lokasi:** `src/lib/ai/gemini.ts` (pemilihan `mostOverspentCategory`)
  - **Saran:** isi hanya bila pengeluaran benar-benar melebihi target.

- [ ] **18. Angka di konfirmasi Tutup Buku bisa basi** — Gemini, Dibaca
  - **Contoh:** buka Evaluasi AI (sisa 2 jt), tutup, catat belanja 500 rb, lalu buka lagi. Konfirmasi masih menulis 2 jt. Uang yang disapu server tetap benar, hanya angka di layar yang salah.
  - **Lokasi:** `src/components/features/ai/AiMonthlyReviewModal.tsx:146,432`
  - **Saran:** hitung ulang setiap dibuka, atau ambil angkanya dari data halaman.

---

## 2. SEDANG

### Uang dan data

- [ ] **19. Dua gaji pokok bisa tercatat dalam satu bulan** — Codex, Diuji. Dua permintaan bersamaan sama-sama lolos karena ceknya di luar transaksi. `src/actions/incomes.ts:209,501`
- [ ] **20. Nominal di atas Rp 2,147 miliar gagal dengan pesan umum** — Codex + Gemini, Diuji. Batas tipe angka di database tidak dicek di form. Transaksi offline dengan nominal sebesar itu terus ditolak. Saran: beri batas maksimum dan pesan yang jelas di semua skema nominal.
- [ ] **21. Uang Bebas berbeda antara Dashboard, server, dan Analitik** — Codex + Gemini, Dibaca. Dashboard menghitung bonus, sedangkan Bayar Ekstra dan Analitik tidak. Contoh: Uang Bebas 1 jt ditambah bonus 3 jt, terpakai 2 jt. Dashboard menulis 50%, Analitik menulis 200%. `src/lib/queries/analytics.ts:489`, `src/actions/liabilities.ts:374`
- [ ] **22. Pos persen tidak ikut berubah saat gaji diubah di onboarding** — Gemini, Dibaca. Gaji 10 jt dengan pos 20% menjadi 2 jt. Setelah gaji diganti 5 jt, pos tetap 2 jt. `src/components/features/onboarding/OnboardingWizard.tsx`
- [ ] **23. Bayar, catat, dan edit cicilan bersamaan bisa saling mengunci** — Codex, Diuji. Pada uji beban buatan, database membatalkan banyak permintaan. Datanya tidak rusak, tetapi muncul pesan gagal. Samakan urutan pengunciannya. `src/lib/category-transaction-tx.ts:66`, `src/actions/liabilities.ts:328,522`
- [ ] **24. Tanggal pemasukan bebas** — Codex, Diuji. Bonus bertanggal 2031 diterima di Januari 2026. `src/actions/incomes.ts:231,387` **Perlu keputusanmu:** tolak, atau cukup beri peringatan?
- [ ] **25. Batas bulan bergeser setelah bulan baru dibuat atau tanggal gajian diganti** — Codex, Dibaca. Transaksi offline yang belum terkirim bisa ditolak. **Perlu keputusanmu:** tetap ditolak, atau dipindahkan ke bulan yang cocok?
- [ ] **26. Edit target dan urutan pos tidak mengunci bulan** — Codex, Dibaca. Edit yang berbarengan dengan tutup buku bisa mengubah arsip. `src/actions/categories.ts:80,593`
- [ ] **27. Top up bisa tampak gagal padahal berhasil** — Codex, Dibaca. Kalau DB putus tepat setelah tersimpan, muncul error. Kalau diulang, saldonya dobel. Jarang terjadi. `src/actions/savings.ts:318,340`
- [ ] **28. Grafik 30 hari telat sampai jam 07.00 WIB** — Codex + Gemini, Dibaca. Grafik memakai tanggal server. Terjadi kalau servernya memakai UTC. `src/lib/queries/savings-snapshots.ts`
- [ ] **29. "Backup Penuh" belum penuh** — Codex + Gemini, Dibaca. Riwayat grafik tabungan dan transaksi terhapus tidak ikut, dan belum ada fitur untuk memulihkan file-nya. `src/actions/export.ts:152`

### Keamanan

- [ ] **30. Evaluasi AI tanpa batas pemakaian** — Codex, Dibaca. Siapa pun yang login bisa memanggilnya berulang kali dan menghabiskan kuota Gemini-mu. Isi jawaban AI juga tidak divalidasi, dan data dikirim begitu dialog dibuka. `src/actions/ai-review.ts:71`

### Landing page

- [ ] **31. Menu "Cara Kerja" menuju bagian yang salah** — Gemini, Dibaca
- [ ] **32. Siklus gajian belum disebut, teksnya masih "awal bulan" dan "akhir bulan"** — Gemini, Dibaca
- [ ] **33. Deskripsi aplikasi sudah usang** — Gemini, Dibaca

### Tampilan

- [ ] **34. Menyentuh notifikasi bisa menutup form yang sedang diisi** — Gemini, Dibaca. Baru satu dialog yang punya pencegahnya. Pindahkan ke komponen dasar `dialog.tsx` dan `drawer.tsx`.
- [ ] **35. Tombol edit dan hapus di kartu terlalu kecil** — Gemini, Dibaca. Ukurannya 20×20 px, sedangkan aturan proyek minimal 44 px. Tombol hapus gampang salah pencet. `BudgetCategoryCard.tsx:307,320`, `LiabilityTrackerCard.tsx:586,598`, `WishlistCard.tsx:237,249`
- [ ] **36. Tombol "Tetap Buat (Lompati Tutup Buku)" sulit dibaca di mode gelap** — Gemini, Diuji. Kontrasnya sekitar 1,5:1, sedangkan minimal 4,5:1. Warna teksnya belum didefinisikan. `src/components/features/months/CreateMonthDialog.tsx:269`
- [ ] **37. Kolom tenor dan tahun sulit diketik ulang** — Gemini, Dibaca. Menghapus "1" untuk mengetik 24 menghasilkan "124". Menghapus isi kolom tahun memunculkan 0.
- [ ] **38. Aksesibilitas dasar** — Gemini, Dibaca. Zoom di HP diblokir, penanda fokus FAQ dihapus, dan pengelola kata sandi dimatikan di login dan daftar. `src/app/layout.tsx:30`, `FaqAccordion.tsx:74`

### Struktur kode

- [ ] **39. Kode mati** — Gemini, Dibaca. Tidak dipakai aplikasi:
  - Komponen: `ExecutiveSummaryCard`, `ExecutiveWealthBento`, `CashflowSummaryCard`, `PageSectionSkeleton`, `ui/progress`, `ui/table`, `ui/tabs`
  - Hook dan klien: `use-countdown`, `use-mobile`, `lib/supabase/client`
  - Aksi server: seluruh `src/actions/analytics.ts`, empat aksi onboarding lama, `reorderCategories`, `updateIncome`, `updateEmergencyFundTarget`, `backfillInitialSnapshots`, `hardDeleteExpiredTransactions`
  - Catatan: `CashflowSummaryCard` masih disebut sebagai standar di `AGENTS.md`, jadi aturannya perlu ikut diubah.
- [ ] **40. File terlalu besar** — Gemini, Dibaca. `LiabilityTrackerCard` 1.175 baris, `OnboardingWizard` 1.142, `actions/liabilities` 1.104, `actions/categories` 925, `WishlistCard` 904, halaman Dashboard 630. Pecah saat filenya memang sedang dikerjakan, jangan sekaligus.
- [ ] **41. Logika ganda** — Gemini, sebagian Dibaca. Batas status anggaran berbeda: kartu pos memakai 80% dan 100%, kartu Arus Kas dan Analitik memakai 70% dan 90%. Laporan Gemini juga menyebut form persen/rupiah dan form utang punya salinan kembar; bagian ini belum dicek baris per baris.
- [ ] **42. Library ganda atau tidak terpakai** — Gemini, Dibaca. Paket `cn` dipakai bersamaan dengan `cn` buatan sendiri, `@tanstack/react-query` terpasang tanpa satu pun query, dan font Inter dimuat tanpa dipakai.

---

## 3. RENDAH

### Uang dan data

- [ ] **43.** Pos anggaran bisa ditautkan ke utang akun lain lewat permintaan buatan. Utang korban tidak berubah, tetapi pos itu jadi tidak bisa dipakai. Codex, Diuji. `src/actions/categories.ts:486`
- [ ] **44.** Hapus wishlist mengembalikan uang dengan benar, tetapi grafik tabungan tidak langsung ikut. Codex, Dibaca. `src/actions/wishlists.ts:685`
- [ ] **45.** Ganti akun di tab lain membuat antrean offline akun lama berstatus gagal. Masih bisa dikirim ulang selama tidak dibuang. Codex, Dibaca. `src/hooks/use-offline-sync.ts`
- [ ] **46.** Jalur lama pada `createMonthlyCycle` melewati validasi, dan `closeMonth` pilihan "simpan" mengembalikan angka sapuan yang keliru. Codex, Dibaca. `src/actions/months.ts:87,405`
- [ ] **47.** Pesan error wishlist menulis "Rp Rp 100.000". Gemini, Dibaca. `src/actions/wishlists.ts:265,631`
- [ ] **48.** Membaca tabungan bisa sekaligus membuat baris baru di database. Sebaiknya dibuat saat daftar. Gemini, Dibaca. `src/lib/queries/savings.ts:42`

### Keamanan

- [ ] **49.** Pesan error pembuatan bulan menampilkan SQL mentah dan ID pengguna ke layar. Muncul saat dua permintaan bersamaan. Data tetap aman karena yang kedua ditolak. Codex, Diuji. `src/actions/months.ts:299`
- [ ] **50.** Belum ada header keamanan (CSP, larangan iframe, nosniff). Codex, Dibaca. `next.config.ts`
- [ ] **51.** Isi CSV yang diawali `=` bisa dibaca Excel sebagai rumus. Risikonya kecil karena datanya milik sendiri. Codex, Dibaca. `src/actions/export.ts:36`
- [ ] **52.** `bun audit` menemukan 33 peringatan (1 kritis, 11 tinggi, 18 sedang, 3 rendah). Yang kritis hanya berlaku di Windows. Dari yang diperiksa, semuanya berasal dari paket turunan `shadcn`, `@google/genai`, dan alat build. Belum diteliti satu per satu. Lead.

### Landing page

- [ ] **53.** "Enkripsi modern" dan "tidak ada orang lain yang dapat melihat" terlalu mutlak. Pengelola database tetap bisa membacanya. Gemini, Dibaca.
- [ ] **54.** Bonus disebut dibagi "proporsional", padahal 100% masuk ke pos Uang Bebas. Ringkasan AI disebut otomatis, padahal harus dibuka sendiri. Gemini, Dibaca.

### Tampilan

- [ ] **55.** Foto wishlist tidak bisa diganti saat edit. Gemini, Dibaca.
- [ ] **56.** Setiap setoran wishlist di atas 50% memunculkan "Milestone tercapai" dan confetti lagi. Gemini, Dibaca.
- [ ] **57.** Bingkai input yang salah tetap oranye. Penanda merah tipis di luarnya masih ada. Gemini, Dibaca. `src/app/globals.css:214`
- [ ] **58.** Tautan `?month=` yang salah diam-diam menampilkan bulan aktif. Gemini, Dibaca.
- [ ] **59.** Gerakan kartu belum mengikuti pengaturan "kurangi animasi" sepenuhnya, dan tampilan hover bisa tertinggal di layar sentuh. Gemini, Dibaca.
- [ ] **60.** Setelah logout di satu tab, tab lain masih menampilkan angka sampai dimuat ulang. Gemini, belum diuji di browser.

### Struktur kode

- [ ] **61.** Fungsi baca masih diekspor dari `src/actions/`, dan ekspor menjalankan query langsung. Ini melanggar aturan proyek. Gemini, Dibaca.
- [ ] **62.** Header memakai latar transparan blur, padahal aturan desain meminta latar solid. Beberapa warna masih ditulis langsung. Gemini, sebagian Dibaca. Pilih ubah tampilannya atau ubah aturannya.
- [ ] **63.** Masih ada 7 tipe `any`, 2 `console.log`, dan folder `landing` serta `auth` tanpa `index.ts`. Gemini, Dibaca.
- [ ] **64.** Singkatan Agustus tidak seragam ("Ags" dan "Agu"), dan label grafik "Tahunan (All)" hanya memuat 3 tahun. Gemini, Dibaca.

---

## 4. Landing page dibanding aplikasi sekarang

| No | Yang ditulis | Kenyataannya | Saran |
|---|---|---|---|
| 13 | "Setiap kali menekan simpan, tombol Batal muncul 5 detik" (FAQ, Cara Kerja, contoh HP, Masalah & Solusi) | Setelah simpan hanya muncul pesan berhasil. Tombol Urungkan baru ada setelah **menghapus** transaksi | Tambahkan tombol Batal di aplikasi. Kecil dan memang berguna |
| 14 | "Tidak pernah dibagikan ke pihak ketiga" | Saat Evaluasi AI dibuka dan kunci API terpasang, pemasukan, pengeluaran, dan rincian pos dikirim ke Google Gemini | Tulis terus terang, dan minta persetujuan sebelum mengirim |
| 15 | "Bisa Dipakai Tanpa Sinyal", "Dukungan Offline" | Antrean offline berfungsi, tetapi membuka aplikasi dari nol tanpa sinyal gagal. `public/sw.js` juga diabaikan Git, jadi tidak ikut ter-deploy dari repo | Ubah teksnya, atau buat offline yang sungguhan (pekerjaan lebih besar) |
| 16 | "Unduh seluruh pengeluaran, anggaran, dan tabungan ke Excel atau CSV" | Tombol bertulisan `.xlsx` menghasilkan `.csv`, isinya pos dan transaksi saja. Tabungan hanya ada di JSON | Perbaiki label dan teks, atau buat Excel asli |
| 31 | Menu "Cara Kerja" | Menuju bagian Masalah & Solusi, bukan 4 Langkah | Pindahkan `id="cara-kerja"` ke `WorkflowSection.tsx` |
| 32 | "Di awal bulan", "di akhir bulan" | Siklus sekarang mengikuti tanggal gajian | Tambahkan sebagai fitur utama, ini nilai jualmu |
| 33 | "Independen untuk Kenzo Sebastian", "7 pos anggaran wajib" | Siapa pun bisa mendaftar dan posnya bebas. Warna tema dan ikon juga masih versi lama | Perbarui `src/app/layout.tsx` dan `public/manifest.json` |
| 53 | "Tidak ada orang lain yang dapat melihat" | Antar-akun memang terpisah, tetapi pengelola database bisa membaca | "Terpisah per akun, tanpa iklan dan pelacak" |
| 54 | "Secara proporsional", "otomatis dirangkum AI" | Semua bonus ke Uang Bebas, AI dibuka manual | Sesuaikan kalimatnya |

**Sudah sesuai:** pembagian pos, pelacak cicilan, dana darurat, wishlist, tutup buku, saran AI, serta tautan daftar, masuk, dan menu lainnya.

**Belum disebut padahal sudah ada:** siklus gajian, halaman Analitik, template anggaran, Bayar Ekstra cicilan, dan buka kembali bulan.

---

## 5. Belum terbukti

- **Akses API Supabase di DB asli** (nomor 12). Butuh izinmu untuk dicek, cukup baca saja.
- **Pemasangan di HP** (Gemini). Ikonnya hanya SVG tanpa ikon khusus iPhone, jadi ikon di layar utama mungkin tidak tampil benar. Coba pasang di iPhone dan Android.
- **Ketuk dua kali tombol simpan transaksi** (Gemini). Secara teori bisa dobel, tetapi jedanya sangat sempit karena form langsung tertutup. Pengaman kecil tetap layak ditambahkan.
- **Layar loading macet saat ganti bulan** (Gemini). Kodenya sudah punya pemulihan sendiri, jadi kecil kemungkinannya.

## 6. Temuan yang gugur atau dikoreksi

- **Menghapus pos kosong menggandakan kuota** (Codex). Sudah diuji, tidak terjadi. Hanya pos yang punya transaksi (nomor 10).
- **Gagal login membuat onboarding menimpa data lama** (Gemini). Tidak terjadi, karena server menolak onboarding kedua. Pengguna hanya salah diarahkan.
- **Foto wishlist tidak dikecilkan bertahap** (Gemini). Salah, kodenya sudah melakukannya.
- **Evaluasi AI bulan lain ikut terbawa saat ganti bulan** (Gemini). Datanya terhapus saat layar loading muncul. Yang basi hanya setelah menambah transaksi (nomor 18).
- **`.DS_Store` ikut di repo** (Gemini). Tidak, Git sudah mengabaikannya.

## 7. Sudah baik

- Identitas selalu dari sesi, dan ID pengguna lain ditolak.
- RLS aktif di semua tabel.
- Tutup buku, buka buku, setor, dan tarik tabungan aman dari klik ganda.
- Transaksi offline tidak dobel saat dikirim ulang.
- Hitungan siklus gajian lintas bulan dan tahun kabisat benar.
- Tidak ada `font-mono` pada angka, dan tidak ditemukan nominal cicilan yang ditulis langsung di kode.

## 8. Saran urutan pengerjaan

| Tahap | Nomor | Isi | Migrasi DB |
|---|---|---|---|
| A | 1–8, 17, 18 | Angka salah pada pemakaian normal | Tidak |
| B | 10–12, 19–21, 23, 26, 49 | Aksi bersamaan dan celah pemasukan | Hanya RLS nomor 12 |
| C | 9, 13–16, 31–33, 53, 54 | Landing page dan pilihan form palsu | Tergantung keputusan nomor 9 |
| D | 22, 30, 34–38, 47, 50 | Tampilan, batas AI, header keamanan | Mungkin, untuk kuota AI |
| E | 39, 42, 61, 63 | Bersih-bersih kode mati | Tidak |

Sisanya bisa menyusul. Nomor 24 dan 25 menunggu keputusanmu.

## 9. Batas audit

- Uji database memakai salinan kode di folder sementara dan PostgreSQL lokal. File dan data aslimu tidak berubah.
- Tampilan tidak diuji di browser atau HP, hanya dibaca dari kode.
- Laporan penuh kedua agent lebih panjang. Sebagian temuan kecil digabung di sini, dan beberapa detail aksesibilitas serta komentar usang tidak dimasukkan.
- File ini sementara dan dihapus setelah temuan yang dipilih selesai, terverifikasi, dan disetujui.
