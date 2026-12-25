# PLANAUDITUI — Tampilan, Aksesibilitas & Bersih-Bersih Kode (Audit 11 Des 2026)

> **Status:** COMPLETED ✅ — Approved by Kenzo (2026-12-25 14:33 WIB). Plan disetujui 12:52 WIB; semua fase & penutupan selesai 14:24 WIB.
> **Goal:** Form transaksi dan dialog tetap rapi dan bisa dipencet saat keyboard HP muncul maupun setelah ditutup (tanpa perlu refresh), form tidak tertutup tak sengaja, tombol mudah dipencet di HP, teks terbaca di mode gelap, aplikasi ramah aksesibilitas, kode mati dan library tak terpakai hilang, dan file raksasa dipecah tanpa mengubah perilaku.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-12)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Sumber temuan:** `docs/review/AUDIT_CODEBASE.md` (dihapus 2026-12-25 setelah keempat plan audit disetujui; isinya tetap ada di riwayat git), nomor 34–42, 55–64; ditambah **audit mobile 25 Des 2026** (M1–M9) atas laporan Ken: saat mengisi transaksi di HP dan keyboard muncul, tampilan rusak dan tidak bisa dipencet sampai halaman di-refresh.
> **Urutan antar-plan:** plan terakhir, dimulai setelah [`PLANAUDITLANDING.md`](PLANAUDITLANDING.md) di-review Ken. Pemecahan file besar (No 40) sengaja paling akhir supaya tidak bentrok dengan perbaikan bug di tiga plan sebelumnya.

---

## 0. Ringkasan Temuan & Baseline

| No | Temuan | Bukti | Lokasi utama |
|---|---|---|---|
| 34 | Menyentuh notifikasi bisa menutup form yang sedang diisi | Dibaca | `src/components/ui/dialog.tsx`, `src/components/ui/drawer.tsx` |
| 35 | Tombol edit dan hapus di kartu 20×20 px (aturan: minimal 44 px) | Dibaca | `BudgetCategoryCard.tsx:307,320`, `LiabilityTrackerCard.tsx:586,598`, `WishlistCard.tsx:237,249` |
| 36 | Tombol "Tetap Buat (Lompati Tutup Buku)" kontras 1,5:1 di mode gelap | Diuji | `CreateMonthDialog.tsx:269` |
| 37 | Kolom tenor dan tahun sulit diketik ulang ("124", muncul 0) | Dibaca | `LiabilityTrackerCard.tsx`, `OnboardingWizard.tsx` |
| 38 | Zoom HP diblokir, fokus FAQ hilang, pengelola kata sandi dimatikan | Dibaca | `src/app/layout.tsx:30`, `FaqAccordion.tsx:74`, form login dan daftar |
| 39 | Kode mati (7 komponen, 3 hook/klien, banyak aksi server) | Dibaca | lihat Fase 5 |
| 40 | Enam file > 600 baris | Dibaca | lihat Fase 7 |
| 41 | Batas status anggaran berbeda (80/100% vs 70/90%) | Dibaca | `BudgetCategoryCard.tsx`, `CashflowCockpitCard.tsx`, komponen Analitik |
| 42 | Paket `cn` ganda dengan `cn` buatan sendiri, `@tanstack/react-query` tak terpakai, font Inter dimuat tanpa dipakai | Dibaca | `package.json`, `src/lib/query-client.ts`, `src/app/layout.tsx` |
| 55 | Foto wishlist tidak bisa diganti saat edit | Dibaca | `WishlistCard.tsx` |
| 56 | Confetti "Milestone tercapai" muncul lagi di setiap setoran di atas 50% | Dibaca | `WishlistCard.tsx` |
| 57 | Bingkai input yang salah tetap oranye | Dibaca | `src/app/globals.css:214` |
| 58 | `?month=` yang salah diam-diam menampilkan bulan aktif | Dibaca | `DashboardMonthShell.tsx`, query bulan |
| 59 | Gerakan kartu belum ikut "kurangi animasi", hover tertinggal di layar sentuh | Dibaca | kartu fitur |
| 60 | Logout di satu tab, tab lain masih menampilkan angka | Belum diuji | `DashboardLayout.tsx`, `actions/auth.ts` |
| 61 | Fungsi baca diekspor dari `src/actions/`, ekspor menjalankan query langsung | Dibaca | `src/actions/*.ts` |
| 62 | Header blur transparan, aturan desain meminta latar solid; beberapa warna ditulis langsung | Sebagian dibaca | `AppHeader.tsx`, `MobileBottomNav.tsx`, `.agents/rules/frontend-design.md:72` |
| 63 | 7 tipe `any`, 2 `console.log`, folder `landing` dan `auth` tanpa `index.ts` | Dibaca | lihat Fase 5 |
| 64 | Singkatan Agustus "Ags" dan "Agu"; label "Tahunan (All)" hanya 3 tahun | Dibaca | komponen Analitik dan utilitas tanggal |

### 0.1 Audit Mobile & Keyboard HP (25 Des 2026)

Keluhan Ken: membuka form transaksi di HP → keyboard muncul → tampilan aneh/rusak, tombol tidak bisa dipencet, baru normal setelah refresh. Drawer transaksi memakai `vaul` 1.1.2 (di atas Radix Dialog). Semua temuan di bawah dibaca langsung dari kode aplikasi dan kode `vaul` di `node_modules`; efeknya di HP asli belum bisa diuji otomatis (uji UI manual oleh Ken).

| No | Temuan | Bukti | Lokasi utama |
|---|---|---|---|
| M1 | Kolom Nominal difokuskan otomatis (`autoFocus`) saat drawer masih meluncur naik. iPhone lalu menggeser halaman untuk "mengejar" kolom yang posisinya masih di bawah layar. Setelah drawer ditutup, geseran ini bisa tertinggal sehingga sentuhan meleset dari tombol yang terlihat | Dibaca; mekanisme iOS, perlu uji HP | `QuickTransactionDrawer.tsx:439` |
| M2 | `vaul` mengatur sendiri tinggi dan posisi drawer saat keyboard muncul, memakai saklar "keyboard terbuka/tertutup" yang **dibalik** setiap tinggi layar berubah > 60 px. Pindah dari keyboard angka (Nominal) ke keyboard huruf (Keterangan) mengubah tinggi keyboard dan bisa membalik saklar ini ke posisi salah. Nilai saklar disimpan di komponen induk drawer yang tidak pernah dilepas, jadi salahnya terbawa ke pembukaan berikutnya sampai halaman di-refresh | Dibaca di kode library | `node_modules/vaul/dist/index.mjs:916–922`, `1113–1160` |
| M3 | Tombol Simpan langsung menutup drawer saat keyboard masih terbuka, lalu memanggil `router.refresh()`. Keyboard baru menutup setelah drawer hilang, padahal pendengar `vaul` berhenti bila drawer sudah tidak ada (`!drawerRef.current`), sehingga status keyboardnya basi | Dibaca | `QuickTransactionDrawer.tsx:262`, `:373`; `vaul/dist/index.mjs:1115` |
| M4 | Di Safari iPhone (bukan aplikasi yang di-install), `vaul` mengunci `body` dengan `position: fixed` lalu memulihkan posisi scroll lewat `window.scrollTo`. `html` memakai `scroll-behavior: smooth` global, jadi pemulihan ini beranimasi dan bisa terpotong saat keyboard menutup. Dua drawer transaksi di Dashboard (tombol "Transaksi" dan tombol melayang) berbagi satu variabel global `vaul` untuk posisi `body` | Dibaca | `vaul/dist/index.mjs:770–878`; `globals.css:145`; `layout.tsx:64`; `dashboard/(overview)/page.tsx:383`, `:631` |
| M5 | 22 dialog form diletakkan di tengah layar (`top-1/2 -translate-y-1/2`) dengan tinggi maksimal `90dvh`. Keyboard HP tidak mengecilkan `dvh` (iPhone dan Chrome Android bawaan sama-sama hanya mengecilkan *visual viewport*), jadi bagian bawah dialog, termasuk tombol Simpan, tertutup keyboard. Radix juga langsung memfokuskan kolom pertama saat dialog dibuka, sehingga keyboard muncul sendiri di tengah animasi | Dibaca | `src/components/ui/dialog.tsx:63–64`, 22 pemakaian `DialogContent` |
| M6 | Batas tinggi drawer transaksi `max-h-[92dvh]` tidak pernah berlaku: aturan dasar `max-h-[80vh]` di `drawer.tsx` memakai selektor atribut yang lebih spesifik dan selalu menang | Dicek di CSS hasil build | `drawer.tsx:58`, `QuickTransactionDrawer.tsx:406` |
| M7 | Tombol melayang "Catat Pengeluaran" (`bottom-20` = 80 px) menimpa navigasi bawah di iPhone yang punya garis home: tinggi navigasi ±97 px (isi 52 px + padding + safe area 34 px) | Dihitung dari kelas | `QuickTransactionDrawer.tsx:389`, `MobileBottomNav.tsx:68` |
| M8 | 38 dari 52 kolom isian memakai teks 12–14 px di HP (`text-xs`/`text-sm` menimpa `text-base` bawaan `Input`). Sekarang tertutup oleh blok zoom (`maximumScale: 1`); begitu zoom diizinkan (K2), iPhone memperbesar layar setiap kali kolom disentuh dan tampilan melompat | Dipindai | daftar dicatat ulang di Fase 0 |
| M9 | Ukuran tombol dasar di bawah standar 48 px proyek (`.agents/rules/frontend-design.md:12`): `default` 32 px, `sm` 28 px, `icon-sm` 28 px, `icon-xs` 24 px. Tombol kecil lain di luar No 35: mata kata sandi 28 px, dua tombol peringatan di Buat Siklus 28 px, tombol ikon di Template Pos dan Onboarding 32 px, tombol simpan cepat dan target di kartu pos 28 px, tombol di kartu kekayaan 32 px | Dibaca | `button.tsx:24–34`, `PasswordInput.tsx:52`, `CreateMonthDialog.tsx:258,267`, `BudgetTemplateManager.tsx:274,285`, `OnboardingWizard.tsx:1039`, `BudgetCategoryCard.tsx:502,593`, `WealthHeroCard.tsx:91` |

Yang **sudah aman** dan tidak diubah: layout dashboard memakai `min-h-dvh`; navigasi bawah sudah memberi ruang safe area; isi drawer dan dialog sudah satu area scroll dengan footer tetap; tidak ada tombol yang hanya muncul saat hover; tidak ada tabel lebar di dashboard.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | No 62: header blur atau solid | **Ikuti aturan desain:** header dan navigasi bawah memakai latar solid `bg-background`. Aturannya tidak diubah | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K2 | No 38: zoom di HP | Izinkan zoom (hapus `maximumScale` dan `userScalable: false`). Agar iPhone tidak memperbesar otomatis saat mengetik, input di HP memakai ukuran teks minimal 16 px | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K3 | No 60: logout lintas tab | Saat logout, kirim pesan lewat `BroadcastChannel`; tab lain langsung pindah ke `/login`. Saat tab kembali aktif, sesi dicek ulang. `lib/supabase/client.ts` tetap dihapus sebagai kode mati | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K4 | No 41: batas status anggaran | Satu sumber: **80% hampir habis, 100% lewat**, mengikuti kartu pos yang paling sering dilihat. Kartu Arus Kas dan Analitik ikut | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K5 | No 42: library | Hapus paket `cn`, `@tanstack/react-query` beserta `query-client.ts` dan provider-nya, dan font Inter. Pola data tetap Server Components + Server Actions, tanpa `useOptimistic` dulu. PRD, `laporan.md` (stack), dan `AGENTS.md` disesuaikan | **Disetujui Ken (2026-12-12)** |
| K6 | No 39: `CashflowSummaryCard` | Dihapus. Rujukan di `AGENTS.md` §6 diganti ke primitive yang benar-benar dipakai (`DashboardHubCard`) | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K7 | No 58: `?month=` tidak valid | Tampilkan bulan aktif disertai pemberitahuan "Bulan tidak ditemukan, menampilkan bulan aktif" | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K8 | No 56: confetti milestone | Confetti hanya muncul saat setoran **melewati** 50% (sebelumnya di bawah, sesudahnya di atas), dan saat lunas | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K9 | No 40: pecah file besar | Hanya memindahkan kode ke file baru (subkomponen, hook, helper). Tidak mengubah perilaku, tampilan, atau API | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K10 | No 38: pengelola kata sandi di login dan daftar | **Pertahankan keputusanmu 1 Des 2026** (`autoComplete="off"`, Checkpoint 4 `laporan.md`). Bagian ini hanya diubah bila kamu menulis "aktifkan pengelola kata sandi" saat approve plan | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K11 | M2–M4, M6: cara drawer menghadapi keyboard | **Tetap pakai `vaul`** (geser ke bawah untuk menutup tetap ada), tetapi matikan pengatur keyboard bawaannya (`repositionInputs={false}`) dan kunci `body` versi Safari (`noBodyStyles`). Gantinya satu hook kecil yang membaca area layar yang benar-benar terlihat (`window.visualViewport`) setiap kali keyboard berubah dan menuliskannya ke variabel CSS. Drawer dan dialog memakai variabel itu, jadi tidak ada saklar yang bisa basi. **Bila uji HP di gate STOP masih gagal:** drawer form diganti bottom sheet berbasis Radix Dialog tanpa gestur geser (diputuskan ulang bersama Ken) | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K12 | M1: fokus otomatis kolom Nominal | Di layar sentuh, kolom Nominal **tidak** difokuskan otomatis; keyboard angka muncul begitu kolom Nominal disentuh (1 ketukan). Di laptop/desktop tetap fokus otomatis, tetapi baru setelah animasi drawer selesai | **Disetujui Ken (2026-12-25 12:52 WIB)** |
| K13 | M5: posisi dialog di HP | Di layar < 640 px dialog menempel di atas area yang terlihat dan tingginya mengikuti ruang di atas keyboard, sehingga kolom isian tetap terlihat di atas keyboard. **Diubah atas permintaan Ken (2026-12-25 13:15 WIB, uji HP):** selama keyboard terbuka, tombol Batal/Simpan di footer drawer dan dialog **tidak ikut naik** (ruangnya dipakai kolom isian) dan muncul lagi setelah keyboard ditutup. Di layar sentuh, dialog tidak memfokuskan kolom pertama otomatis. Di layar ≥ 640 px tampilan tetap di tengah seperti sekarang | **Disetujui Ken (2026-12-25 12:52 WIB)** |

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    F0["F0: Baseline & inventaris"] --> F1["F1: Keyboard HP, komponen dasar & aksesibilitas (M1–M8, 34, 36, 38, 57)"]
    F0 --> F2["F2: Tombol & gerak (35, 59, M9)"]
    F0 --> F4["F4: Logout lintas tab (60)"]
    F1 --> G{{"STOP: uji keyboard di HP Ken"}}
    F2 --> G
    F4 --> G
    G --> F3["F3: Input & wishlist (37, 55, 56, 58)"]
    G --> F6["F6: Konsistensi tampilan (41, 62, 64)"]
    F3 --> F5["F5: Kode mati, library & struktur (39, 42, 61, 63)"]
    F4 --> F5
    F6 --> F5
    F5 --> F7["F7: Pecah file besar (40)"]
    F7 --> R["Review silang + verifikasi akhir"]
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Bergantung pada | Gate |
|---|---|---|---|---|---|
| 1 | F0 Baseline & inventaris | Lead — Claude Code `claude-opus-5-5` | bagian inventaris di plan ini | - | Lanjut |
| 2 | F1 Keyboard HP, komponen dasar & aksesibilitas | Lead — Claude Code `claude-opus-5-5` | `src/components/ui/dialog.tsx`, `src/components/ui/drawer.tsx`, `src/components/ui/alert-dialog.tsx`, `src/components/ui/input.tsx`, `src/components/ui/select.tsx`, hook baru `src/hooks/use-visual-viewport.ts` (+ `src/hooks/index.ts`), `src/app/providers.tsx`, `src/app/globals.css`, `src/app/layout.tsx` (viewport), `src/components/features/transactions/QuickTransactionDrawer.tsx`, `src/components/features/landing/FaqAccordion.tsx`, `src/components/features/months/CreateMonthDialog.tsx`, form login dan daftar, `src/components/features/auth/PasswordInput.tsx` | F0 | Lanjut |
| 2 | F2 Tombol & gerak | Worker — Claude `claude-opus-5-5` | `src/components/ui/button.tsx`, `src/components/features/categories/BudgetCategoryCard.tsx`, `src/components/features/liabilities/LiabilityTrackerCard.tsx`, `src/components/features/wishlists/WishlistCard.tsx`, `src/components/features/settings/BudgetTemplateManager.tsx`, `src/components/features/dashboard/WealthHeroCard.tsx` | F0 | Lanjut |
| 2 | F4 Logout lintas tab | Worker — Claude `claude-opus-5-5` | `src/components/layout/DashboardLayout.tsx`, hook baru `src/hooks/use-auth-sync.ts`, komponen klien baru `src/components/layout/AuthSync.tsx`, `src/actions/auth.ts` (logout), `src/components/layout/AppHeader.tsx` (hanya handler logout; latar header tetap milik F6 di gelombang 3) | F0 | **STOP** setelah gelombang ini: Ken menguji keyboard di HP |
| 3 | F3 Input & wishlist | Worker — Claude `claude-opus-5-5` | `LiabilityTrackerCard.tsx`, `OnboardingWizard.tsx`, `WishlistCard.tsx`, `AllocateWishlistDrawer.tsx` (confetti, koreksi saat eksekusi), `src/actions/wishlists.ts` (ganti foto), `DashboardMonthShell.tsx`, Dashboard `page.tsx` (hanya pembacaan `?month=`) | F2, gate STOP | Lanjut |
| 3 | F6 Konsistensi tampilan | Worker — Claude `claude-opus-5-5` | `src/components/layout/AppHeader.tsx`, `src/components/layout/MobileBottomNav.tsx`, `src/components/layout/DashboardLayout.tsx` (ruang bawah konten), `src/lib/financial-calculations.ts` (konstanta batas), `BudgetCategoryCard.tsx`, `CashflowCockpitCard.tsx`, `src/components/features/analytics/**`, `WealthTrajectoryChart.tsx` (label "Tahunan (All)"), `src/lib/queries/analytics.ts` dan `src/lib/queries/savings-snapshots.ts` (singkatan bulan), `AuthBackground.tsx` dan `MobileShowcase.tsx` (hanya warna hex) | F1, F2, F4, gate STOP | Lanjut |
| 4 | F5 Kode mati, library & struktur | Lead — Claude Code | file kode mati, `package.json`, `bun.lock`, `src/app/layout.tsx` (font), `src/lib/query-client.ts`, `src/actions/*.ts` (pindah fungsi baca), `src/lib/queries/**`, `AGENTS.md`, `index.ts` baru | F3, F4, F6 | Lanjut |
| 5 | F7 Pecah file besar | Worker — Claude `claude-opus-5-5` | 6 file besar di Fase 7 beserta file pecahannya | F5 | Lanjut |

- **F3 dan F6 sama-sama tidak menyentuh file milik yang lain** di gelombang 3: F6 hanya mengubah konstanta batas di `BudgetCategoryCard.tsx`, F3 tidak menyentuh file itu.
- **Kenapa F1 dipegang lead, bukan worker:** F1 mengubah komponen dasar yang dipakai semua form (drawer, dialog, input) dan bergantung pada analisis kode `vaul` di §0.1. F2 dan F4 tetap jalan paralel sebagai worker di gelombang yang sama karena filenya terpisah. Kolom isian mentah di file milik fase lain ikut fasenya: `BudgetTemplateManager.tsx` di F2, `OnboardingWizard.tsx` di F3.
- **Gate STOP setelah gelombang 2:** perbaikan keyboard hanya bisa dibuktikan di HP asli, sedangkan uji UI otomatis tidak dipakai. Lead berhenti, Ken menguji checklist keyboard di F1, lalu gelombang 3 dimulai. Bila masih rusak, lead menyiapkan alternatif K11 (bottom sheet tanpa `vaul`) dan meminta keputusan Ken sebelum lanjut.
- **F0 dan F5 tetap dikerjakan lead secara berurutan:** F0 adalah baseline untuk semua fase, F5 menghapus file dan dependensi yang disentuh banyak fase sehingga harus menunggu semuanya.
- **Effort agent:** `high` untuk semua lead, worker, dan reviewer, sesuai permintaan Ken (2026-12-12).
- **Reviewer akhir:** 2 subagent Claude `claude-opus-5-5` baru, read-only:
  - Reviewer A: F1, F2, F6 (komponen dasar, tombol, tampilan), dengan playbook `edge-case-hunter`: `web-ui-hydration-css-and-forms.md` dan `mobile-os-media-and-gestures.md`.
  - Reviewer B: F3, F4, F5, F7 (input, logout, kode mati, pecah file), dengan playbook `state-lifecycle-and-weird-user-actions.md`. Fokus tambahan F7: tidak ada perubahan perilaku.
  - Semua pelaksana dan reviewer memakai `claudeAgent/claude-opus-5-5` sesuai pilihan Ken (2026-12-12). Karena tidak ada model lain, review silang dilakukan oleh subagent baru tanpa konteks lead dan tanpa riwayat fase yang di-review, sesuai `roles-routing.md` §2. Risikonya: blind spot penulis dan reviewer bisa sama, jadi lead tetap memverifikasi ulang setiap temuan dan menjalankan test.

---

## 3. Rincian Fase & Checklist Eksekusi

### [x] Fase 0 — Baseline & Inventaris
> Delegasi: tidak

- [x] `git status --short` bersih, catat commit awal.
- [x] Baseline lint, typecheck, unit, build, dan audit Tailwind kanonikal (`canonicalizeCandidates` + deteksi `cssConflict`).
- [x] Inventaris ulang dengan grep: daftar kode mati (pastikan 0 import), lokasi 7 `any`, 2 `console.log`, semua warna tertulis langsung (hex), dan semua pemakaian `backdrop-blur`. Tulis di bawah fase ini sebagai acuan F5 dan F6.
- [x] Inventaris mobile (acuan F1–F3): daftar kolom isian teks yang di layar < 768 px memakai teks < 16 px (per 25 Des: 38 dari 52), tombol dengan area sentuh < 44 px, dan 22 pemakaian `DialogContent`. Skrip pemindai disimpan di luar repo; hasilnya ditulis di bawah fase ini.
- [x] Catat versi `vaul` (1.1.2) dan perilaku yang diandalkan dari §0.1, sebagai bahan cek ulang bila `vaul` kelak di-upgrade.
- [x] Cek ulang kepemilikan file per fase terhadap kode setelah tiga plan sebelumnya.
- [x] Commit: `docs: record ui audit inventory`.

**Hasil Fase 0 (2026-12-25, commit awal `d31b934`):**
- **Baseline:** typecheck PASS; lint 0 error / 48 warning; unit 272 pass / 91 skip / 0 fail; build PASS. Audit Tailwind seluruh `src/**/*.tsx` (106 berkas): **0 konflik**, **42 kelas lama non-kanonikal**. Kelas itu tersebar di `analytics/*` (11, F6), `WealthHeroCard.tsx` (1, F2), `drawer.tsx` (1, F1), `ui/table` dan `ui/tabs` (4, ikut terhapus di F5), serta `WealthTrajectoryChart.tsx`, `MobileShowcase.tsx`, `TransactionSubList.tsx`, `dropdown-menu.tsx`, skeleton, dan Dashboard `page.tsx` (25, dirapikan lead di F5). Target akhir: 0 di seluruh `src/`.
- **Kode mati (acuan F5):**
  - Tanpa pemakai: `ui/progress`, `ui/table`, `ui/tabs`, `lib/supabase/client`, `actions/analytics`, `updateEmergencyFundTarget`, `backfillInitialSnapshots`, `hardDeleteExpiredTransactions`.
  - Hanya diekspor ulang dari `index.ts`: `CashflowSummaryCard`, `use-countdown`, `use-mobile`.
  - Hanya dipakai test miliknya sendiri (koreksi lead saat F1): `ExecutiveSummaryCard` dan `ExecutiveWealthBento` (`dashboard/__tests__/*.test.tsx`). F5 menghapus komponen beserta test khususnya; test yang menguji perilaku lain tidak disentuh.
  - **Masih dipanggil test:** `PageSectionSkeleton` (`frontend-phases-f7-f18.test.tsx`); `reorderCategories` (`locking`, `liability-budget` integration); `updateIncome` (`locking`, `ownership`, `money-integrity` integration). Sesuai aturan F5 (0 pemanggil termasuk test), ketiganya **tidak dihapus**; dicatat di laporan.
- **`any` (7):** `WealthTrajectoryChart.tsx:95,437`, `MonthlyCashflowChart.tsx:140`, `BudgetDisciplineSection.tsx:250`, `ExpenseDonutSection.tsx:272`, `query-client.ts:15,26`. **`console.log` (2):** `query-client.ts:17,27` (hilang bersama berkasnya).
- **Warna hex di `.tsx`:** `layout.tsx` (2, `themeColor` meta, wajib hex), `AuthBackground.tsx` (1), `MobileShowcase.tsx` (1), `dot-grid.tsx` (2, canvas). **`backdrop-blur`:** `AppHeader`, `MobileBottomNav` (F6, K1), overlay `dialog`/`alert-dialog`/`drawer`, tooltip Analitik dan grafik, `LandingNavbar`, `WishlistCard` (3).
- **Inventaris mobile:**
  - Kolom isian teks < 16 px di HP: 38 dari 52, yaitu login (1), daftar (2), `PaydayField` (1), `PasswordInput` (1), `BudgetCategoryCard` (1), `BudgetCategoryList` (2), `IncomeSection` (2), `LiabilityTrackerCard` (8), `OnboardingWizard` (8), `EmergencyVaultCard` (1), `BudgetTemplateManager` (3), `FinanceDefaultsPanel` (2), `QuickTransactionDrawer` (1), `AllocateWishlistDrawer` (1), `WishlistCard` (4). Semua yang memakai `Input`/`SelectTrigger` tertangani di primitive F1; kolom mentah tersisa: login/daftar/`PasswordInput` (F1), `BudgetTemplateManager.tsx:393` (F2), `OnboardingWizard.tsx:833,887` (F3).
  - Tombol < 44 px dan 22 pemakaian `DialogContent` sesuai §0.1 (M5, M9).
  - `vaul` 1.1.2: perilaku yang diandalkan adalah prop `repositionInputs`, `noBodyStyles`, dan `onAnimationEnd` (ada di `index.d.ts`). Bila `vaul` di-upgrade, cek ulang ketiganya.
- **Kepemilikan file:** semua berkas di tabel gelombang ada. Ukuran berkas F7 sekarang: `LiabilityTrackerCard` 1.201, `OnboardingWizard` 1.171, `actions/liabilities` 1.311, `actions/categories` 1.025, `WishlistCard` 904, Dashboard `page.tsx` 643 baris. Pencegah tutup toast yang sudah ada (No 34) ada di `BudgetCategoryCard.tsx:603`.

---

### [x] Fase 1 — Keyboard HP, Komponen Dasar & Aksesibilitas (M1–M8, No 34, 36, 38, 57)
> Delegasi: tidak (lead)

**A. Ukuran layar yang benar-benar terlihat (dasar K11–K13)**
- [x] Buat `src/hooks/use-visual-viewport.ts`, ekspor dari `src/hooks/index.ts`:
  - [x] Fungsi murni `computeViewportInsets({ layoutHeight, visualHeight, visualOffsetTop })` menghasilkan `{ height, top, keyboardInset }` dengan `keyboardInset = max(0, layoutHeight − visualHeight − visualOffsetTop)`. Dipisah dari hook agar bisa di-unit-test tanpa browser.
  - [x] Hook mendengarkan event `resize` dan `scroll` milik `window.visualViewport`, lalu menulis `--app-viewport-height`, `--app-viewport-top`, dan `--app-keyboard-inset` ke `document.documentElement` di dalam `requestAnimationFrame`. Listener dilepas saat unmount. Tanpa `visualViewport` (browser lama), variabel tidak diisi sehingga CSS memakai nilai cadangan (`100dvh`, `0px`).
  - [x] Dipasang sekali lewat komponen klien kecil tanpa tampilan di `src/app/providers.tsx`.

**B. Drawer (M2, M4, M6, Keputusan K11)**
- [x] `drawer.tsx`: komponen `Drawer` memberi nilai bawaan `repositionInputs={false}` dan `noBodyStyles` (tetap bisa ditimpa lewat props). Dengan ini `vaul` tidak lagi menulis tinggi/posisi drawer sendiri dan tidak lagi mengunci `body` dengan `position: fixed` + `window.scrollTo`, sehingga saklar keyboard yang bisa basi (M2) dan variabel global posisi `body` (M4) tidak terpakai lagi.
- [x] Konten drawer arah bawah: `bottom` mengikuti `--app-keyboard-inset` dan tinggi maksimal `calc(var(--app-viewport-height,100dvh)-3rem)` menggantikan `max-h-[80vh]`. Hanya ada satu aturan tinggi, jadi tidak ada aturan yang saling menimpa (M6).
- [x] Pastikan halaman di belakang drawer tetap tidak ikut ter-scroll (kunci scroll Radix Dialog di dalam `vaul` tetap aktif); masuk checklist HP.

**C. Drawer Catat Pengeluaran (M1, M3, M6, M7, Keputusan K12)**
- [x] Hapus `autoFocus` di kolom Nominal. Lewat `onAnimationEnd` drawer, Nominal difokuskan dengan `focus({ preventScroll: true })` hanya bila perangkat ber-pointer halus (`(pointer: fine)`, laptop/desktop).
- [x] Tombol Simpan dan Batal melepas fokus kolom yang aktif (`blur`) sebelum menutup drawer, supaya keyboard menutup selagi drawer masih ada (M3).
- [x] Hapus `max-h-[92dvh]` lokal; tinggi mengikuti `drawer.tsx` (M6).
- [x] Tombol melayang: jarak bawah = tinggi navigasi bawah + safe area, misalnya `bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)]`, sehingga tidak menimpa navigasi di iPhone (M7).
- [x] Kolom Keterangan memakai teks 16 px di HP (M8).
- [x] Dua drawer transaksi di Dashboard tetap dua; setelah `noBodyStyles`, keduanya tidak lagi berbagi status `body`. Tidak perlu menyentuh `page.tsx`.

**D. Dialog di HP (M5, Keputusan K13)**
- [x] `dialog.tsx`: di layar < 640 px dialog menempel di atas area terlihat (`top` = `--app-viewport-top` + 0,75 rem, tanpa `-translate-y-1/2`) dengan tinggi maksimal `calc(var(--app-viewport-height,100dvh)-1.5rem)`. Di layar ≥ 640 px tetap di tengah (`sm:top-1/2 sm:-translate-y-1/2`). Kelas `max-h-[90dvh]` di 22 pemakaian tidak diubah: aturan layar kecil di komponen dasar memakai varian sehingga tetap berlaku di HP.
- [x] Di layar sentuh (`(pointer: coarse)`), `onOpenAutoFocus` memindahkan fokus ke kotak dialog itu sendiri, bukan ke kolom pertama, supaya keyboard tidak muncul sendiri. Handler `onOpenAutoFocus` milik pemakai tetap dipanggil.
- [x] Baca ulang 22 pemakaian: tidak ada dialog yang rusak bila tidak lagi di tengah layar HP.

**E. Teks kolom isian 16 px & zoom (M8, No 38, Keputusan K2)**
- [x] `input.tsx` dan pemicu `select.tsx`: tambahkan `max-md:text-base` **setelah** `className` pemakai, sehingga teks kolom di HP selalu 16 px walau pemakai menulis `text-xs`/`text-sm`. Tampilan ≥ 768 px tidak berubah.
- [x] Kolom mentah di file milik F1 (`PasswordInput.tsx`, halaman login dan daftar) ikut 16 px di HP. Kolom mentah di file milik fase lain dikerjakan di fasenya (`BudgetTemplateManager.tsx` di F2, `OnboardingWizard.tsx` di F3).
- [x] Jalankan ulang pemindai Fase 0: 0 kolom isian teks < 16 px di file milik F1.
- [x] Baru setelah itu izinkan zoom (K2): hapus `maximumScale` dan `userScalable` di `layout.tsx`.

**F. Item lama F1**
- [x] **No 34:** pindahkan pencegah tutup saat menyentuh toast (dari satu dialog yang sudah punya) ke `dialog.tsx`, `drawer.tsx`, dan `alert-dialog.tsx`, lalu hapus salinan lokalnya.
- [x] **No 36:** beri warna teks berbasis token semantik pada tombol "Tetap Buat (Lompati Tutup Buku)" dengan kontras minimal 4,5:1 di mode terang dan gelap.
- [x] **No 38:** kembalikan penanda fokus FAQ (`focus-visible:ring-2`). Pengelola kata sandi mengikuti Keputusan K10 (default: tidak diubah).
- [x] **No 57:** input dengan `aria-invalid` memakai bingkai merah (`aria-invalid:border-destructive`), tanpa konflik kelas.
- [x] **M9 di file F1:** tombol mata kata sandi (`PasswordInput.tsx:52`) dan dua tombol peringatan di Buat Siklus (`CreateMonthDialog.tsx:258,267`) mendapat area sentuh ≥ 44 px di layar sentuh.

**G. Verifikasi & gate**
- [x] Unit test `computeViewportInsets`: keyboard tertutup, keyboard terbuka, layar digeser iPhone (`visualOffsetTop` > 0), dan nilai negatif dijepit ke 0.
- [x] Jalankan lint, typecheck, unit test, build, dan audit Tailwind (0 non-kanonikal, 0 `cssConflict`).
- [x] Checklist HP untuk gate STOP. **Lulus: dikonfirmasi Ken 2026-12-25 13:26 WIB ("okee udah sii") setelah 3 putaran uji di Safari iOS (dibuka lewat browser, bukan aplikasi yang di-install)**. Tombol kecil, kalender, dan logout dua tab masuk checklist uji manual akhir:
  - [x] Dashboard → tombol melayang → isi Nominal → pindah ke Keterangan → Simpan. Semua tombol halaman langsung bisa dipencet tanpa refresh. Ulangi 3 kali berturut-turut.
  - [x] Buka drawer, ketik Nominal, turunkan keyboard, lalu tutup drawer dengan geser ke bawah: halaman tidak bergeser dan tetap bisa di-scroll.
  - [x] Selama keyboard terbuka, tombol Batal/Simpan drawer **tidak** ikut naik; setelah keyboard ditutup tombolnya muncul lagi di bawah. Tombol Enter/Go di keyboard huruf tetap bisa menyimpan.
  - [x] Dialog form (misal Tambah Pemasukan) di HP: dialog di bagian atas, keyboard tidak muncul sendiri saat dialog dibuka, tombol footer menyingkir selama mengetik dan muncul lagi setelah keyboard ditutup.
  - [x] Tombol melayang tidak menimpa navigasi bawah.
  - [x] Menyentuh kolom isian tidak memperbesar layar sendiri; cubit-zoom berfungsi.
- [x] Commit: `fix(ui): keep drawers and dialogs usable with the mobile keyboard and restore zoom and focus cues`.

**Catatan pelaksanaan F1 (lead, 2026-12-25):**
- **Penyesuaian scope:**
  - `select.tsx` tidak diubah: pemicu Select adalah `<button>`, bukan kolom ketik, jadi tidak memicu zoom otomatis iOS.
  - `alert-dialog.tsx` tidak diubah: Radix AlertDialog sudah mengabaikan semua klik di luar (`node_modules/@radix-ui/react-alert-dialog`), sehingga toast tidak bisa menutupnya.
  - Pencegah tutup lokal di `BudgetCategoryCard.tsx` (No 34) dihapus di commit F2, karena file itu dipegang F2 di gelombang yang sama.
  - Area sentuh dua tombol peringatan di `CreateMonthDialog.tsx` (M9) tercakup aturan dasar `Button` dari F2.
  - Pengaman bersama ada di berkas baru `src/lib/overlay-guards.ts` (`isFromToast`, `prefersTouchInput`).
- **No 36:** token semantik baru `--warning-foreground` (terang `#111111`, gelap `#141210`). Kontras teks di atas latar warning 5,9:1 (terang) dan 11,2:1 (gelap). Sebelumnya `text-warning-foreground` dipakai tanpa token, jadi teksnya putih di atas kuning (1,6:1).
- **No 57:** `.brutal-input` memakai `border` `!important` di `@layer components`. Selektor `.brutal-input[aria-invalid="true"]` di layer yang sama memberi bingkai `--destructive`.
- **M8:** `Input` menambah `max-md:text-base` hanya bila `className` pemakai mengecilkan teks (`text-xs`, `text-sm`, `text-[≤15px]`), sehingga kolom Nominal `text-lg` tidak ikut mengecil.
- **Perbaikan setelah uji HP pertama (Ken, 2026-12-25 13:15 WIB):** keluhan "tombol Batal & Simpan ikut naik saat keyboard muncul, jadi sempit". `VisualViewportSync` kini memasang `<html data-keyboard="open">` bila sisipan keyboard ≥ 120 px (fungsi `isKeyboardOpen`, 2 test baru). `DrawerFooter` dan `DialogFooter` memakai `in-data-[keyboard=open]:sr-only`. Dipilih `sr-only`, bukan `hidden`, supaya tombol submit tetap ada untuk Enter/Go dan pembaca layar.
- **Perbaikan uji HP kedua (Ken, Safari iOS dari tautan Kamera, screenshot 13.16):** footer masih tampil dan drawer sempit. Penyebabnya, Safari iOS ikut mengecilkan `innerHeight` saat keyboard muncul, sehingga sisipan berbasis `innerHeight` tetap 0 dan tanda keyboard tidak pernah terpasang. Deteksi diganti menjadi: area terlihat menyusut ≥ 120 px dibanding tinggi terbesar pada lebar layar yang sama, di perangkat sentuh, saat kolom ketik fokus (`isKeyboardOpen`, `isEditableElement`, ditambah pendengar `focusin`/`focusout`). Saat keyboard terbuka, drawer juga dipadatkan: jarak atas 3 rem → 0,75 rem, label "Sub-Second Quick Add" disembunyikan, judul diperkecil, dan deskripsi menjadi `sr-only`.
- **Permintaan uji HP ketiga (Ken):** kolom "Keterangan Singkat" di bagian bawah tertutup setelah keyboard muncul, sehingga harus di-scroll manual. `VisualViewportSync` kini menggulir area scroll drawer/dialog supaya kolom aktif berada di tengah area terlihat (`computeRevealScroll`, 3 test baru). Guliran terjadi 150 ms setelah ukuran keyboard tenang, hanya saat keyboard baru terbuka, pindah kolom, atau tinggi keyboard berubah. Hanya kontainer scroll di dalam drawer/dialog yang digeser, dokumen tidak; guliran halus dimatikan bila pengguna memilih "kurangi animasi".
- **Verifikasi:**
  - typecheck PASS.
  - lint 0 error / 48 warning, dengan himpunan warning sama persis dengan baseline.
  - unit 286 pass / 91 skip / 0 fail, termasuk 6 test `computeViewportInsets`.
  - build PASS.
  - Audit Tailwind 9 berkas F1: 0 non-kanonikal, 0 konflik.
  - Uji HP: menunggu Ken di gate STOP.

---

### [x] Fase 2 — Tombol & Gerak (No 35, 59, M9)
> Delegasi: worker (Claude `claude-opus-5-5`, effort high), diverifikasi dan dilengkapi lead

- [x] **No 35:** area sentuh tombol edit dan hapus di tiga kartu minimal 44 px (`min-h-11 min-w-11`), ikon tetap kecil. Beri jarak cukup antara edit dan hapus.
- [x] **M9:** `button.tsx` ukuran `default`, `sm`, `xs`, `icon`, `icon-sm`, dan `icon-xs` mendapat area sentuh ≥ 44 px di layar sentuh (`pointer-coarse:`) tanpa mengubah tampilan di laptop. Pilih satu teknik (tinggi minimal di layar sentuh, atau area sentuh tak terlihat lewat pseudo-element `after:`), terapkan konsisten, lalu cek tidak ada area sentuh yang menumpuk tombol tetangga.
- [x] **M9:** tombol kecil di `BudgetTemplateManager.tsx:274,285`, `BudgetCategoryCard.tsx:502,593`, dan `WealthHeroCard.tsx:91` mengikuti aturan yang sama.
- [x] **M8:** kolom mentah `BudgetTemplateManager.tsx:393` memakai teks 16 px di HP.
- [x] **No 59:** animasi kartu memakai `motion-safe:` atau `motion-reduce:` sesuai kebutuhan; efek hover kustom (CSS atau JS di luar varian `hover:` Tailwind v4, yang sudah hanya aktif di perangkat ber-hover) diperiksa agar tidak tertinggal di layar sentuh.
- [x] Jalankan lint, typecheck, unit test, dan audit Tailwind.


**Catatan pelaksanaan F2:**
- **Teknik area sentuh:** konstanta `touchHitAreaClassName` di `button.tsx` membuat `::after` tak terlihat di tengah tombol berukuran `max(ukuran tombol, 44 px)`, hanya di `pointer-coarse`.
  - Dipasang di base `Button` (semua ukuran) dan di tombol mentah ketiga kartu.
  - Tampilan di laptop tidak berubah, dan tombol yang ukurannya ditimpa lewat `className` tetap mendapat area 44 px.
  - Area sentuh dimatikan di dalam kalender (`in-data-[slot=calendar]:after:hidden`) karena sel tanggal berdempetan.
  - Jarak antar-tombol di layar sentuh: `pointer-coarse:gap-6` (tombol 20 px) atau `pointer-coarse:gap-4` (tombol 28 px), supaya area sentuh tidak menumpuk.
- **No 59:** progress bar dan slider memakai `motion-reduce:transition-none`, dan zoom foto wishlist memakai `motion-safe:`.
  - Lead menambah perbaikan di `globals.css`: hover `.brutal-card-interactive` (kartu bergeser 4 px) dibungkus `@media (hover: hover) and (prefers-reduced-motion: no-preference)`. Sebelumnya hover ini tertinggal setelah kartu disentuh di HP. Kartu juga ikut blok "kurangi animasi".
- **No 34:** lead menghapus salinan pencegah tutup toast di `BudgetCategoryCard.tsx`, karena sudah ditangani `DialogContent` (F1).
- **M8:** kolom persen `BudgetTemplateManager.tsx` memakai `max-md:text-base`; lebarnya dihitung dalam `em` sehingga di desktop sama persis.
- **Sengaja tidak dikerjakan (masuk laporan):**
  - `ThemeToggle.tsx` (`overflow-hidden` memotong area sentuh, tetap 36 px).
  - Toggle Rp/% di Template Pos (±32×19 px, perlu desain ulang).
  - Kolom target `h-7 text-xs` di `BudgetCategoryCard`: sudah 16 px lewat `Input` F1. Tingginya tetap 28 px.
- **Verifikasi lead:**
  - typecheck PASS.
  - lint 0 error / 48 warning, himpunan sama dengan baseline.
  - unit 286 / 91 / 0.
  - Tailwind 6 berkas 0/0.
  - build PASS.
---

### [x] Fase 3 — Input & Wishlist (No 37, 55, 56, 58)
> Delegasi: worker (Claude `claude-opus-5-5`, effort high), diverifikasi dan dilengkapi lead

- [x] **No 37:** kolom tenor dan tahun menyimpan nilai sebagai teks selama diketik dan baru diubah ke angka saat validasi. Kolom kosong tetap kosong, bukan 0.
- [x] **M8, M9 di Onboarding:** kolom mentah `OnboardingWizard.tsx:833,887` memakai teks 16 px di HP; tombol ikon `OnboardingWizard.tsx:1039` mendapat area sentuh ≥ 44 px di layar sentuh.
- [x] **No 55:** form edit wishlist bisa mengganti foto (memakai kompresor yang sudah ada). Foto lama dihapus dari storage setelah yang baru tersimpan.
- [x] **No 56:** confetti milestone sesuai Keputusan K8.
- [x] **No 58:** `?month=` yang tidak valid atau milik orang lain menampilkan bulan aktif disertai pemberitahuan (Keputusan K7).
- [x] Unit test untuk logika milestone dan pembacaan `?month=`.
- [x] Jalankan lint, typecheck, unit test, dan audit Tailwind.


**Catatan pelaksanaan F3:**
- **No 37:**
  - Kolom tenor (form Cicilan tambah/ubah, Onboarding) kini `type="text"` + `inputMode="numeric"`, dibersihkan `sanitizeDigitInput` (`src/lib/numeric-input.ts`). Kolom kosong tetap kosong.
  - Saat submit, `parseTenorMonths` menampilkan "Tenor pelunasan wajib diisi minimal 1 bulan". Dulu kosong diam-diam dikirim sebagai 1.
  - Lead juga memperbaiki kolom **Tahun** di `CreateMonthDialog.tsx` dengan pola yang sama. `year` hanya diganti saat teks sudah 4 digit; saat kolom ditinggalkan dengan teks belum sah, kolom kembali ke tahun terakhir yang sah.
- **No 55 (penyimpangan dari rencana):** foto wishlist ternyata disimpan sebagai DataURL WebP di kolom `wishlists.image_url`, bukan di Supabase Storage. Tidak ada berkas lama yang perlu dihapus, jadi `src/actions/wishlists.ts` tidak diubah; `updateWishlist` sudah memfilter `userId` dan mempertahankan foto bila `imageUrl` tidak dikirim.
  - Form Ubah kini punya field foto bersama (`useWishlistPhotoCompressor` + `WishlistPhotoField`, dipakai juga form Tambah).
  - Foto hanya dikirim bila diganti, sehingga ±200 KB tidak terkirim ulang di setiap edit.
- **No 56:** `getWishlistMilestoneCrossing` (`src/lib/wishlist-milestone.ts`) memakai nominal, bukan persen bulat, sehingga 49,6% tidak terhitung 50%. Saldo sebelum setoran dihitung dari hasil server dikurangi setoran. Lunas mengalahkan 50%.
- **No 58:** `parseMonthSearchParam` (`src/lib/month-search-param.ts`) menolak format non-UUID sebelum query; sebelumnya kemungkinan berakhir di halaman error Postgres. Bulan tidak ada dan bulan akun lain memakai pesan yang sama.
  - Banner statis `role="status"` di `DashboardMonthShell`, tidak muncul bila akun belum punya bulan.
- **Verifikasi lead:**
  - typecheck PASS.
  - lint 0 error / 47 warning, tanpa warning baru.
  - unit 318 / 91 / 0 (19 test baru F3).
  - Tailwind 6 berkas 0/0.
  - build PASS.
  - `sm:w-[360px]` lama di Dashboard `page.tsx` dirapikan di F5.
---

### [x] Fase 4 — Logout Lintas Tab (No 60)
> Delegasi: worker (Claude `claude-opus-5-5`, effort high), diverifikasi lead

- [x] Buat `src/hooks/use-auth-sync.ts`: mendengarkan `BroadcastChannel("auth")` dan `visibilitychange` (Keputusan K3). Logika murni (`createLogoutMessage`, `isForeignLogoutMessage`, `shouldRefreshOnVisible`, `getTabId`) dipisah dan diuji; pesan asing atau pesan dari tab sendiri diabaikan. Dipasang lewat komponen klien `src/components/layout/AuthSync.tsx` di `DashboardLayout.tsx`.
- [x] Logout mengirim pesan ke channel (`broadcastLogout` di `AppHeader.tsx`, hanya bila `logout()` sukses) sebelum pindah ke `/login`. Tab penerima memakai `window.location.replace("/login")`, jadi cache angka di router klien ikut terbuang dan tombol Back tidak membukanya lagi.
- [x] Tab yang kembali aktif setelah tersembunyi ≥ 30 detik memanggil `router.refresh()`; bila sesi habis, proxy mengarahkan ke `/login`. Ambang 30 detik mencegah refresh setiap kali pindah aplikasi sebentar di HP.
- [x] Tab dengan form yang sedang diisi langsung diarahkan ke login tanpa menyimpan draft; isian yang belum disimpan hilang (dicatat di laporan untuk Ken).
- [x] Jalankan lint, typecheck, dan unit test: typecheck PASS, lint 0 error / 48 warning (sama dengan baseline), unit 8 test baru lulus. Antrean offline per akun dicek tidak terdampak.
---

### [x] Fase 5 — Kode Mati, Library & Struktur (No 39, 42, 61, 63)
> Delegasi: tidak (lead)

- [x] **No 39:** hapus komponen `ExecutiveSummaryCard`, `ExecutiveWealthBento`, `CashflowSummaryCard`, `PageSectionSkeleton`, `ui/progress`, `ui/table`, `ui/tabs`; hook `use-countdown`, `use-mobile`; `lib/supabase/client`; `src/actions/analytics.ts`; empat aksi onboarding lama; `reorderCategories`, `updateIncome`, `updateEmergencyFundTarget`, `backfillInitialSnapshots`, `hardDeleteExpiredTransactions`. Setiap penghapusan dicek ulang dengan grep (0 import, 0 pemanggil termasuk test).
- [x] **No 39:** perbarui `AGENTS.md` §6 (Keputusan K6).
- [x] **No 42:** ganti import `cn` dari paket `cn` di 16 komponen `src/components/ui/` ke `@/lib/utils`, lalu `bun remove cn`. Hapus `@tanstack/react-query` (`bun remove`), `src/lib/query-client.ts`, `QueryClientProvider` di `src/app/providers.tsx`, serta panggilan `resumePausedMutations`/`invalidateQueries` di `use-offline-sync.ts` (tidak berefek karena tidak ada query). Hapus font Inter di `layout.tsx` (Keputusan K5).
- [x] **No 42:** rapikan dokumen agar sesuai pola data aktual (Keputusan K5): `PRD.md` baris "Client Cache & State" (§stack) menjadi Server Components + Server Actions + `revalidatePath`, dan FR-15.2 menjadi antrean `localStorage` (`offline-transaction-queue.ts`); daftar stack di `laporan.md` ikut diperbarui. Riwayat fase yang sudah disetujui (`PLANFRONTEND.md`) tidak diubah.
- [x] **No 61:** pindahkan fungsi baca yang diekspor dari `src/actions/` ke `src/lib/queries/`, termasuk query di `actions/export.ts`. Server action hanya memanggilnya.
- [x] **No 63:** ganti 7 `any` dengan tipe yang tepat, hapus 2 `console.log`, tambah `index.ts` di `features/landing` dan `features/auth` sesuai pola folder lain.
- [x] Rapikan sisa kelas Tailwind non-kanonikal (Dashboard `page.tsx`, `TransactionSubList`, skeleton, `dropdown-menu`) dan sisa catatan F6: `AiMonthlyReviewModal` memakai `BUDGET_WARNING_PERCENT`, komentar "5 Tahun" di `queries/savings-snapshots.ts`.
- [x] Cek biaya query & kuota (`query-cost`): pemindahan query ekspor tidak mengubah jumlah atau bentuk query. Ada 10 query berfilter pemilik + 1 query pos per bulan milik akun, hanya saat tombol ekspor ditekan.
- [x] Jalankan lint, typecheck, unit, build, dan audit Tailwind.


**Catatan pelaksanaan F5 (lead):**
- **Dihapus (0 pemakai di aplikasi):**
  - `ui/progress`, `ui/table`, `ui/tabs`, `lib/supabase/client`, `actions/analytics`
  - `ExecutiveSummaryCard`, `ExecutiveWealthBento` (beserta test khususnya), `CashflowSummaryCard`
  - `PageSectionSkeleton`: test bersama diarahkan ke berkas skeleton per halaman
  - `use-countdown`, `use-mobile`, `query-client`
  - Aksi onboarding `saveOnboardingSalary`, `saveOnboardingTemplates`, `applyNeutralPresetTemplates`
  - `updateEmergencyFundTarget`, `backfillInitialSnapshots`, `hardDeleteExpiredTransactions`
  - `getCurrentUser` (aksi baca di `actions/auth.ts` tanpa pemakai, bagian dari No 61)
  - Yang ikut mati setelah penghapusan di atas: `ensureInitialSavingsSnapshots` dan `onboardingTemplatesStepSchema`.
- **Tidak dihapus karena masih dipanggil integration test** (aturan "0 pemanggil termasuk test"): `reorderCategories`, `updateIncome`, `saveOnboardingVaultAndLiability` (aksi onboarding ke-4 di plan). Begitu juga skema `onboardingSalaryStepSchema`/`updateEmergencyTargetSchema` (diuji `money-limits.test.ts`) dan `buildNeutralPresetTemplates` (diuji `months.test.ts`).
- **No 42:**
  - Hasil `cn` paket vs `cn` proyek (`@/lib/utils`, `tailwind-merge` 3.7.0) dibandingkan pada 9.200 pasangan kelas dasar × kelas pemakai: **0 perbedaan**, lalu 13 import diganti.
  - `bun remove cn @tanstack/react-query`. `cn@0.2.6` masih ada di `bun.lock` sebagai dependensi tidak langsung paket `shadcn` (CLI/CSS), bukan dari kode aplikasi.
  - Font Inter dihapus.
- **No 61:** query ekspor dipindah ke `src/lib/queries/export.ts` (`getUserExportData`); `exportFinancialData` hanya memeriksa sesi, memilih format, dan menyusun berkas.
- **No 63:**
  - 5 `any` di tooltip grafik diganti tipe bersama `ChartTooltipProps` (`src/types/chart.ts`); 2 `any` + 2 `console.log` lainnya hilang bersama `query-client.ts`.
  - **Temuan:** `handleMouseMove` grafik Kekayaan membaca `activePayload`, yang tidak lagi dikirim Recharts 3, sehingga crosshair/nilai sumbu Y saat hover tidak pernah muncul. Kini memakai `activeTooltipIndex`.
  - `index.ts` baru di `features/landing` dan `features/auth`.
- **Verifikasi:**
  - typecheck PASS.
  - lint 0 error / 44 warning, tanpa warning baru.
  - unit 308 / 91 / 0 (turun karena test komponen mati ikut terhapus).
  - Tailwind seluruh `src/` 0 non-kanonikal / 0 konflik.
  - integration `kenzo_test` 83 pass / 0 fail.
  - build PASS.
---

### [x] Fase 6 — Konsistensi Tampilan (No 41, 62, 64)
> Delegasi: worker (Claude `claude-opus-5-5`, effort high), diverifikasi dan dilengkapi lead

- [x] **No 41:** konstanta batas status anggaran di `lib/financial-calculations.ts`, dipakai `BudgetCategoryCard`, `CashflowCockpitCard`, dan Analitik (Keputusan K4).
- [x] **No 41:** periksa baris per baris klaim "form persen/rupiah dan form utang kembar". Bila memang kembar ≥ 80%, satukan; bila tidak, catat di laporan. **Hasil:** form tambah vs edit utang (`LiabilityTrackerCard.tsx`) ±86% kembar → disatukan di F7 saat file itu dipecah (file dipegang F3 di gelombang 3). Fungsi simpan tambah vs edit ±73%, form utang kartu vs onboarding ±39%, pilihan Rp/% template vs onboarding ±56%: tidak disatukan.
- [x] **No 62:** header dan navigasi bawah memakai latar solid `bg-background` (Keputusan K1). Warna yang tertulis langsung diganti token tema.
- [x] **M7 lanjutan:** ruang bawah konten dashboard di HP (`DashboardLayout.tsx`, sekarang `pb-24`) = tinggi navigasi bawah + tombol melayang + safe area, sehingga baris terakhir tidak tertutup tombol melayang. Tinggi navigasi tidak berubah oleh latar solid; bila berubah, jarak tombol melayang di F1 ikut dicek.
- [x] **No 64:** satu daftar singkatan bulan Indonesia ("Agu"); label "Tahunan (All)" diganti sesuai isi (misalnya "3 Tahun Terakhir") atau datanya diperluas ke semua tahun.
- [x] Jalankan lint, typecheck, unit test, dan audit Tailwind.


**Catatan pelaksanaan F6:**
- **No 41:** `BUDGET_WARNING_PERCENT = 80` (inklusif) dan `BUDGET_OVER_PERCENT = 100` (lewat bila > 100), dengan fungsi `getBudgetStatusFromPercent` di `financial-calculations.ts`.
  - Kartu Arus Kas sebelumnya 70/90% dan Analitik > 70%; keduanya kini mengikuti 80/100%. Belanja > pemasukan tetap "Defisit Kas".
  - Dampak terlihat: Arus Kas 71–79% kini hijau, 91–100% kini kuning.
  - `AiMonthlyReviewModal.tsx:135` masih menulis angka 80 langsung (nilainya sama); dirapikan di F5.
- **No 62:** header dan navigasi bawah `bg-background` solid tanpa blur. Lead juga menghapus garis bawah header (`border-b`) sesuai `.agents/rules/frontend-design.md` §7, karena K1 = ikuti aturan desain.
  - Hex di `AuthBackground.tsx` hanya ada di komentar (dihapus).
  - `bg-[#080914]` lensa kamera mockup di `MobileShowcase.tsx` dibiarkan: tidak ada token yang cocok, dan warnanya memang gelap di kedua mode.
- **No 64:** daftar bersama `src/lib/month-labels.ts` ("Agu"), dipakai `queries/analytics.ts` dan `queries/savings-snapshots.ts`.
  - Label grafik Kekayaan "Tahunan (All)" → "Tahunan (3Y)", karena datanya memang 3 tahun.
  - Komentar usang "5 Tahun" di `savings-snapshots.ts:263` dirapikan di F5.
- **M7:** `<main>` HP `pb-[calc(env(safe-area-inset-bottom,0px)+8.5rem)]`. Tinggi navigasi bawah tidak berubah.
- **Tailwind:** 25 kelas lama di berkas F6 dikanonikalkan, ukurannya sama persis.
- **Verifikasi lead:**
  - typecheck PASS.
  - lint 0 error / 47 warning, tanpa warning baru.
  - unit 318 pass / 0 fail (termasuk test F3 yang sedang berjalan).
  - Tailwind 11 berkas 0/0.
---

### [x] Fase 7 — Pecah File Besar (No 40)
> Delegasi: worker (Claude `claude-opus-5-5`, effort high), diverifikasi lead

- [x] Pecah tanpa mengubah perilaku (Keputusan K9):
  - [x] `LiabilityTrackerCard.tsx` (±1.201 baris) → kartu, form, dan dialog bayar sebagai subkomponen. Form tambah dan edit utang (±86% kembar, temuan F6) memakai satu komponen isian bersama.
  - [x] `OnboardingWizard.tsx` (±1.142) → satu komponen per langkah dan hook state wizard.
  - [x] `actions/liabilities.ts` (±1.104) → helper hitung dan kunci ke `src/lib/`, aksi tetap di file asal.
  - [x] `actions/categories.ts` (±925) → idem.
  - [x] `WishlistCard.tsx` (±904) → kartu, form, dan dialog setor.
  - [x] Halaman Dashboard (±630) → kartu-kartu ke `features/dashboard/`, `page.tsx` tetap orchestrator.
- [x] Ekspor publik dan nama fungsi server action tidak berubah.
- [x] Jalankan lint, typecheck, unit, integration lokal, build, dan audit Tailwind. Semua test lama lulus tanpa diubah.


**Catatan pelaksanaan F7:**

| Berkas | Sebelum → sesudah | Pecahan |
|---|---|---|
| `LiabilityTrackerCard.tsx` | 1.229 → 426 | `LiabilityItemCard`, `LiabilityFormFields` (isian bersama form tambah & ubah), `LiabilityPayDialog`, `LiabilityAddDialog`, `LiabilityEditDialog`, `LiabilityDeleteDialog` |
| `OnboardingWizard.tsx` | 1.187 → 265 | `use-onboarding-wizard.ts`, `OnboardingStepTemplates`, `OnboardingStepSalary`, `OnboardingStepLiabilities` |
| `actions/liabilities.ts` | 1.311 → 499 | `lib/liability-locks.ts`, `lib/liability-installment-tx.ts`, `lib/liability-mutations-tx.ts` (tanpa `"use server"`) |
| `actions/categories.ts` | 1.025 → 476 | `lib/category-target-tx.ts`, `lib/category-delete-tx.ts` |
| `WishlistCard.tsx` | 966 → 515 | `WishlistEditDialog`, `WishlistAddDialog`, `WishlistDeleteDialog`, `WishlistPhotoField`, `WishlistPurchaseDialog` |
| Dashboard `page.tsx` | 658 → 363 | `DashboardOverviewHeader`, `DashboardHubSection`, `DashboardSetupNotices` |

- **Bukti tanpa perubahan perilaku (worker):**
  - Kode dipindah lewat skrip pemotong rentang baris, lalu dibandingkan baris per baris.
  - HTML SSR versi lama dan baru identik untuk 6 skenario cicilan, 5 skenario wishlist, dan 2 skenario onboarding.
  - `LiabilityFormFields` identik dengan kedua form lama bila prop-nya diganti nama asli.
- **Lead:**
  - Urutan kunci baris `recordInstallmentPayment` sebelum/sesudah dicek sama persis: `lockOpenMonthForUpdate > lockOpenMonth > lockCategoriesWithLiability ×2 > verifyAndLockFreeBudgetForLiability`.
  - 0 berkas test berubah; 5 berkas `lib/` baru tanpa `"use server"`.
- **Keanehan lama yang sengaja tidak diperbaiki (masuk laporan):**
  - Kolom tenor tidak di-reset setelah menambah utang.
  - Tombol konfirmasi bayar tidak ikut mengecek `isPending` aksi lain.
  - Rumus sisa Uang Bebas ditulis dua kali (`category-target-tx.ts` vs `getEffectiveFreeRemainingTx`).
  - Log galat bisnis yang tidak seragam di `updateCategoryTarget`/`addCustomCategory`.
- **Verifikasi:**
  - Worker: integration `kenzo_test` 83 / 0 dan build PASS.
  - Lead: typecheck PASS, lint 0 error / 44 warning, unit 308 / 91 / 0, Tailwind seluruh `src/` (115 berkas) 0 / 0.
---

### [x] Penutupan
> Delegasi: review silang

- [x] Review silang `git diff d31b934..HEAD` oleh reviewer di §2, termasuk perburuan edge case.
  - Reviewer A (F1, F2, F6): 0 blocker, 3 major, 3 nit.
  - Reviewer B (F3, F4, F5, F7): 0 blocker, 1 major, 4 nit. F7 terbukti identik secara mekanis.
- [x] Lead memverifikasi temuan `blocker`/`major`, lalu memperbaiki yang valid dengan commit `fix:` (`421bff5`):
  - **A2/A3 (CONFIRMED, bug lama):** badge pos membandingkan status server huruf kecil dengan "Overbudget"/"Waspada", sehingga teks mentah bocor. Target 0 yang sudah terpakai kini dihitung lewat batas di kartu dan Analitik.
  - **A4–A6:** auto-scroll dibatasi area terlihat; acuan tinggi per lebar layar (rotasi); `pageshow` (bfcache).
  - **B1 (major, baru F4):** refresh saat tab kembali aktif dilewati bila offline.
  - **B2–B5:**
    - Kolom Tahun < 4 digit ditolak saat submit.
    - Tenor maksimal 4 digit.
    - Kompresi foto lama yang selesai setelah `reset()` diabaikan.
    - `/onboarding` memasang `AuthSync`.
  - **A1 (toast menutupi header dialog di HP, PLAUSIBLE):** tidak diubah, karena memindah posisi toast adalah keputusan desain. Opsinya diajukan ke Ken.
- [x] Verifikasi akhir: lint 0 error / 44 warning, typecheck PASS, unit 308/91/0, integration `kenzo_test` 83 pass / 0 fail, build PASS, audit Tailwind seluruh `src/` 0/0, `font-mono` baru = 0.
- [x] 1 entri changelog (`.changelog/2026-12-25_audit_ui.md`), `laporan.md` (termasuk stack), commit `docs:` terpisah. `docs/PROJECT-STRUCTURE.md` disinkronkan saat Ken approve, mengikuti aturan dokumentasi perubahan.
- [x] Laporan ke Ken beserta checklist uji manual gabungan: keyboard HP di drawer dan dialog (checklist F1), tombol melayang, dialog dan toast, tombol di HP, mode gelap, zoom, pengelola kata sandi, ketik tenor, ganti foto wishlist, confetti, `?month=` salah, logout dua tab, header solid.
- [x] Hapus `docs/review/` setelah keempat plan disetujui Ken (2026-12-25 14:33 WIB).
- [x] Status plan → `IMPLEMENTED — AWAITING APPROVAL`.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Pencegah tutup di komponen dasar mengubah dialog yang memang harus tertutup saat klik luar | Dialog tidak bisa ditutup | Hanya mengabaikan klik di area toast; klik luar lainnya tetap menutup |
| Menghapus kode "mati" yang ternyata dipakai lewat impor dinamis | Build atau fitur rusak | Grep termasuk string import dinamis dan test; build wajib lulus |
| Menghapus `@tanstack/react-query` menyalahi rencana pemakaian di masa depan | Perlu dipasang ulang | Mudah dipasang ulang; dicatat di laporan |
| Pemecahan file mengubah perilaku tanpa sengaja | Bug baru | Test lama tidak boleh diubah; reviewer fokus pada perilaku |
| Header solid tidak sesuai selera Ken | Perlu diubah lagi | Keputusan K1 bisa diganti saat approve plan |
| Izin zoom memicu zoom otomatis iPhone saat fokus input | Tampilan melompat | Input di HP minimal 16 px (F1 bagian E), zoom baru diizinkan setelah pemindai menunjukkan 0 kolom < 16 px |
| Hook ukuran layar terlihat tidak jalan di browser tertentu | Drawer dan dialog kembali tertutup keyboard seperti sekarang | Nilai cadangan `100dvh`/`0px` sama dengan perilaku tanpa keyboard; diuji di gate STOP; alternatif K11 (bottom sheet tanpa `vaul`) |
| `noBodyStyles` membuat halaman di belakang drawer ikut ter-scroll di Safari iPhone | Halaman bergeser di belakang drawer | Kunci scroll Radix tetap aktif; masuk checklist HP; bila gagal, kunci `body` milik `vaul` diaktifkan lagi khusus Safari browser (aplikasi yang di-install tidak terdampak karena `vaul` memang melewatinya di sana) |
| Perilaku keyboard berbeda antara iPhone, Android, browser, dan aplikasi yang di-install | Lulus di satu HP, gagal di HP lain | Rumus jarak keyboard memakai data `visualViewport` yang sama di semua platform; Ken menguji di HP yang dipakai sehari-hari, hasil per platform dicatat di laporan |
| Area sentuh tak terlihat menumpuk tombol tetangga | Ketukan mengenai tombol sebelah | Cek jarak antartombol di F2; reviewer A memakai playbook mobile |

---

## 5. Definition of Done

- [x] 28 temuan di plan ini selesai (19 dari audit 11 Des + M1–M9), dengan catatan penyimpangan di catatan tiap fase.
- [x] Checklist keyboard HP di F1 lulus di HP Ken (gate STOP, 13:26 WIB).
- [x] Tidak ada import ke file yang sudah dihapus; dependensi yang dihapus tidak dipakai di mana pun.
- [x] Tidak ada file fitur > 600 baris di daftar No 40.
- [x] Lint, typecheck, unit, integration lokal, build lulus; audit Tailwind 0 temuan dan 0 `cssConflict`.
- [x] Review silang selesai, changelog, `laporan.md`, dan `AGENTS.md` diperbarui.
- [x] `docs/review/` dihapus setelah keempat plan disetujui.

---

## 6. Log Eksekusi

| Fase | Pelaksana | Commit | Verifikasi |
|---|---|---|---|
| Approval plan | Ken, 2026-12-25 12:52 WIB | - | K1–K4, K6–K13 disetujui; K10 tetap default (pengelola kata sandi tidak diaktifkan) |
| F0 | Lead | `90c2d6f` | typecheck PASS, lint 0 error / 48 warning, unit 272/91/0, build PASS, Tailwind 0 konflik + 42 non-kanonikal lama |
| F4 | Worker Claude `claude-opus-5-5` (effort high), diverifikasi lead | `2c46f43` | typecheck PASS, lint 0 error / 48 warning, unit 8 test baru PASS; uji manual dua tab menunggu Ken |
| F1 | Lead | `988e5cf` | typecheck PASS, lint 0 error / 48 warning, unit 286/91/0, build PASS, Tailwind 0/0 di 9 berkas; uji HP menunggu gate STOP |
| F2 | Worker Claude `claude-opus-5-5` (effort high) + lead (`globals.css` hover, hapus guard lokal) | `deba841` | typecheck PASS, lint 0 error / 48 warning, unit 286/91/0, build PASS, Tailwind 0/0 di 6 berkas; uji HP menunggu Ken |
| Gate STOP | Lead, 2026-12-25 | - | Gelombang 2 (F1, F2, F4) selesai; menunggu Ken menguji checklist keyboard F1 di HP sebelum gelombang 3 |
| F1 (perbaikan uji HP) | Lead, 2026-12-25 13:15 WIB | `91ee87d` | Footer drawer/dialog menyingkir saat keyboard terbuka (permintaan Ken). typecheck PASS, lint = baseline, unit 288/91/0, build PASS, Tailwind 0/0 |
| F1 (perbaikan uji HP kedua) | Lead, 2026-12-25 | `11944c6` | Deteksi keyboard tidak lagi bergantung pada `innerHeight` (Safari iOS), drawer dipadatkan saat keyboard terbuka. typecheck PASS, lint = baseline, unit 292/91/0, build PASS, Tailwind 0/0 |
| F1 (permintaan uji HP ketiga) | Lead, 2026-12-25 | `ec93aaa` | Kolom aktif digulir otomatis ke area terlihat saat keyboard muncul. typecheck PASS, lint = baseline, unit 295/91/0, build PASS |
| Gate STOP lulus | Ken, 2026-12-25 13:26 WIB | - | Uji keyboard di Safari iOS lulus; lanjut gelombang 3 |
| F6 | Worker Claude `claude-opus-5-5` (effort high) + lead (hapus garis bawah header) | `2cfe736` | typecheck PASS, lint 0 error / 47 warning, unit 318/91/0, Tailwind 0/0 di 11 berkas |
| F3 | Worker Claude `claude-opus-5-5` (effort high) + lead (kolom Tahun Buat Siklus) | `abb9cf2` | typecheck PASS, lint 0 error / 47 warning, unit 318/91/0, build PASS, Tailwind 0/0 di 6 berkas |
| F5 | Lead | `0f7dfcd` | typecheck PASS, lint 0 error / 44 warning, unit 308/91/0, integration `kenzo_test` 83/0, build PASS, Tailwind seluruh src 0/0 |
| F7 | Worker Claude `claude-opus-5-5` (effort high), diverifikasi lead | `998ab73` | typecheck PASS, lint 0 error / 44 warning, unit 308/91/0, integration `kenzo_test` 83/0 (worker), build PASS (worker), Tailwind seluruh src 0/0 |
| Review silang | 2 reviewer Claude `claude-opus-5-5` (effort high), read-only | - | A: 0 blocker / 3 major / 3 nit; B: 0 blocker / 1 major / 4 nit |
| Perbaikan review | Lead | `421bff5` | typecheck PASS, lint 0 error / 44 warning, unit 308/91/0, Tailwind 0/0, build PASS |
| Verifikasi akhir | Lead, 2026-12-25 14:24 WIB | `3ea8e8c` | integration `kenzo_test` 83 pass / 0 fail (482 detik), build PASS, typecheck PASS, lint 0 error / 44 warning, unit 308/91/0, Tailwind seluruh `src/` 0/0 |
| Approval | Ken, 2026-12-25 14:33 WIB ("okee") | - | Hasil akhir disetujui. Posisi toast di HP dibiarkan (opsi rekomendasi). `docs/PROJECT-STRUCTURE.md` disinkronkan dan `docs/review/` dihapus |
