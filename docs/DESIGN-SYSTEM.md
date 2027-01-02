---
version: "1.2.0"
status: "approved"
name: "Kenzo Treasury — Neo-Brutalism Functional Minimalism"
description: "Sistem desain mobile-first untuk aplikasi keuangan pribadi: border & shadow Neo-Brutalism berbasis Primary Orange, tipografi tegas, semantic CSS variables terpusat di globals.css, dan interaksi taktil."
scope: "Kenzo Treasury web/PWA & Landing Page"
language: "id-ID"
density: "5/10 — ringkas tetapi lapang"
variance: "2/10 — konsisten dan terstruktur"
motion: "3/10 — taktil dan responsif (View Transitions + micro-press)"
---

# Design System — Kenzo Treasury

## 1. Arah Desain

**Swiss Functional Minimalism:** tenang, rasional, grid-based, typography-led, dan mengutamakan keterbacaan nominal keuangan. Kejelasan dan kecepatan pencatatan lebih penting daripada tampilan dekoratif.

- Karakter: profesional, personal, presisi, tidak terasa seperti landing page SaaS generik.
- Karakter Landing Page (`/`): bersih, tipografi editorial yang tegas, navigasi sticky tenang, preview antarmuka nyata (mockup dashboard), dan ajakan aksi yang transparan tanpa elemen dekoratif berlebihan (bebas gradient mencolok, glassmorphism liar, atau marketing buzzwords).
- Prinsip: setiap elemen memiliki fungsi; ruang kosong membentuk hierarki, bukan sekadar memperluas halaman.
- Kepadatan: sedang pada dashboard, lapang pada landing page dan formulir penting; tidak memaksakan whitespace kosong tanpa informasi.
- Jangan mengubah desain yang sudah disetujui secara sepihak. Gunakan existing components/tokens sebagai acuan sebelum menambah pola baru.

## 2. Palet Warna Semantik (Single Source of Truth: `src/app/globals.css`)

Seluruh warna UI, angka surplus, progress bar, badge status, dan grafik **wajib** bersumber dari CSS variables di `src/app/globals.css` (`:root` dan `.dark`) yang diekspos melalui `@theme inline`. **Dilarang keras men-hardcode** warna Tailwind mentah (`emerald-*`, `amber-*`, `rose-*`, `blue-*`) atau kode hex di komponen frontend.

| Peran token | Light (`:root`) | Dark (`.dark`) | Pemakaian |
|---|---|---|---|
| `background` | `#faf9f6` | `#141210` | Kanvas aplikasi (warm off-white / warm charcoal) |
| `foreground` | `#111111` | `#fafaf9` | Teks utama |
| `card` | `#ffffff` | `#1c1917` | Panel data, modal |
| `card-foreground` | `#111111` | `#fafaf9` | Teks dalam panel |
| `primary` | `#c2410c` | `#ea580c` | Aksi utama, aksen brand, border brutalism |
| `primary-foreground` | `#ffffff` | `#141210` | Teks kontras pada tombol/badge `bg-primary` (5.35:1 Light, 5.25:1 Dark — WCAG AA) |
| `success` | `#c2410c` | `#fb923c` | Angka surplus, progress bar sehat, status lunas/aktif |
| `success-foreground` | `#ffffff` | `#141210` | Teks kontras pada latar `bg-success` |
| `warning` | `#d97706` | `#fbbf24` | Status waspada, cicilan berjalan, alert perhatian |
| `destructive` | `#dc2626` | `#f87171` | Overbudget, defisit, aksi hapus/batal |
| `muted-foreground` | `#4b5563` | `#a8a29e` | Keterangan sekunder |
| `brutal-border` / `brutal-shadow` | `#c2410c` | `#ea580c` | Border & offset shadow Neo-Brutalism |
| `chart-1..5`, `chart-muted` | `#c2410c`..`#64748b` | `#fb923c`..`#a8a29e` | Seri grafik Recharts & Donut |

- Status keuangan memakai warna semantik yang konsisten (`success`, `warning`, `destructive`, `primary`); jangan gunakan warna saja untuk menyampaikan makna — sertakan teks atau ikon yang jelas.
- Hindari pure-black luas, gradient dekoratif, glassmorphism, neon, dan glow.

## 3. Typography & Format Data

- Gunakan **Geist** yang sudah terpasang di `src/app/layout.tsx`. Jangan memasang font baru hanya untuk mengikuti tren.
- Display/heading menggunakan weight 600–700 dan tracking rapat yang tetap terbaca.
- Body default `1rem` dengan line-height sekitar 1.5–1.6; label `0.875rem`; metadata `0.75rem` hanya bila kontras dan ukurannya tetap nyaman dibaca.
- Skala desktop referensi: H1 `2.25rem`, H2 `1.5rem`, H3 `1.125rem`; skala mobile mengikuti konteks, bukan memaksa headline hero pada dashboard.
- **Larangan Mutlak Monospace pada Angka:** Dilarang keras menggunakan kelas `font-mono` untuk angka, nominal Rupiah, saldo, persentase, rasio, metrik, KPI, kuota, atau penomoran langkah di antarmuka (UI). Semua angka dan nominal finansial wajib menggunakan font sans-serif standar proporsional aplikasi (`Geist`).
- Untuk semua nominal dan kolom angka: gunakan `tabular-nums` (`font-variant-numeric: tabular-nums`) untuk perataan vertikal digit angka yang rapi dan rata kanan saat berbentuk tabel, dengan format `id-ID` Rupiah secara konsisten.
- Monospace (`font-mono`) hanya diperbolehkan secara terbatas untuk kode pemrograman, UUID teknis, atau identitas sistem debug bila benar-benar diperlukan.
- Label harus eksplisit: bedakan **Saldo tabungan**, **Sisa anggaran**, **Terpakai**, **Target**, dan **Total pemasukan**. Jangan memberi label "Total tabungan" pada hasil pemasukan minus pengeluaran tanpa aturan bisnis yang jelas.
- Gunakan microcopy ringkas dan manusiawi dalam Bahasa Indonesia; hindari jargon promosi seperti “Elevate”, “Unleash”, “Next-Gen”, “Seamless”.

## 4. Grid, Spacing & Layout

- Basis spacing `4px`; gunakan ritme utama `8/12/16/24/32/48px` dari token yang konsisten. Spacing 4–8rem hanya untuk halaman marketing atau pemisahan seksi besar jika memang diperlukan.
- Konten desktop maksimal sekitar `1280px`, menyesuaikan kepadatan data; padding horizontal mobile `16px` dan desktop `24–32px` jika ruang memungkinkan.
- Gunakan CSS Grid atau Flex sesuai struktur; pada desktop boleh memakai grid 2–4 kolom jika berguna untuk overview. **Larangan tiga kolom setara hanya relevan untuk section marketing generik, bukan data dashboard.**
- Mobile: utamakan ringkasan saldo, bulan aktif, pos anggaran, dan aksi cepat; sekunder seperti analitik panjang boleh berada lebih bawah/di halaman tersendiri.
- Jangan ada horizontal overflow pada halaman. Tabel lebar boleh memakai scroll horizontal **lokal dan disengaja** jika transformasi menjadi kartu tidak masuk akal.
- Gunakan `min-h-[100dvh]` atau solusi viewport yang sesuai; perhatikan safe-area, sticky action, keyboard virtual, dan posisi toast/drawer.
- Hindari kartu bersarang berlapis, terlalu banyak divider, dan ruang kosong besar yang menghambat scanning.
- Kontrak z-index jika diperlukan: `base: 0`, `sticky: 100`, `overlay: 200`, `modal: 300`, `toast: 500`; sesuaikan dengan portal/komponen bawaan agar tidak bentrok.

## 5. Bentuk, Permukaan, Elevasi (Neo-Brutalism Tactile Surfaces)

- Sudut tegas terstruktur (`--radius: 0.75rem`) dengan kelas utilitas Neo-Brutalism terpusat di `src/app/globals.css`:
  - **`.brutal-card`**: Card besar statis (`2px solid var(--brutal-border)`, `box-shadow: 4px 4px 0px 0px var(--brutal-shadow)`), **tanpa** efek hover.
  - **`.brutal-card-interactive`**: Card interaktif dengan efek tertekan presisi saat `:hover` (`transform: translate(4px, 4px)` dan shadow menjadi `0px`).
  - **`.brutal-btn`**: Tombol taktil (`2px solid var(--brutal-border)`, `box-shadow: 3px 3px 0px 0px var(--brutal-shadow)`) dengan efek tertekan **hanya saat `:active:not(:disabled)`** (`translate(3px, 3px)`), bukan saat hover.
  - **`.brutal-surface`**: Permukaan showcase besar (offset shadow `6px 6px`).
  - **`.brutal-input`**: Input dengan border `2px solid var(--brutal-border)` dan focus shadow `2px 2px`.
- **Modal & Sheet (`DialogContent`):** Kontainer luar modal cukup menggunakan border `primary` (`border-2 border-primary`) tanpa shadow brutalism agar tetap bersih, sedangkan tombol Close (`X`) di sudut modal menggunakan `.brutal-btn`.
- Card data: satu permukaan, satu hierarki judul, satu fokus informasi.
- Button: primary (`bg-primary text-primary-foreground`), secondary outline/ghost, destructive eksplisit. Hover/focus/disabled/loading harus mudah dibedakan.
- Input: label tetap terlihat di atas field, focus ring jelas. Jangan mengandalkan placeholder sebagai label. **Saat input salah:** jangan memunculkan toast melayang di atas; wajib mengubah border input menjadi merah (`border-destructive focus:ring-destructive`) dan menampilkan pesan error merah kecil (`text-xs text-destructive`) persis di bawah field yang bermasalah. Toast hanya dipakai untuk status aksi global/sukses/undo.

## 6. Komponen & Interaksi

- Gunakan komponen shadcn yang **benar-benar terpasang**, lalu perluas dengan variants bila pola berulang. Tidak semua kesamaan class perlu dipindahkan ke `globals.css`.
- `globals.css`: token light/dark, theme mapping, base typography, dan global styles. JSX: utilities lokal. `components/ui`: primitive reusable. `components/features`: komposisi spesifik domain.
- Tampilan daftar pos: nominal target/terpakai/sisa dan status memiliki hierarki konsisten; progress bar mendukung teks, bukan menggantikan teks.
- Quick Add transaksi: jumlah nominal menjadi fokus pertama, keyboard numerik nyaman, kategori mudah dipilih, jumlah langkah minimal, aksi submit terlindung dari duplikasi.
- Gunakan dialog/alert dialog aplikasi dan toast untuk feedback; hindari browser `alert/confirm/prompt`.
- State wajib: loading, empty, error, disabled, saving, success, offline/pending sync, dan rollback mutasi gagal; tampilkan hanya jika relevan.
- Tidak boleh menampilkan saldo palsu ketika query gagal. Gunakan placeholder/skeleton atau pesan error jelas tanpa mengarang angka.
- Untuk transaksi offline, bedakan **tersimpan di perangkat** dari **berhasil tersinkronisasi**.
- Untuk angka risiko: warna status, label, dan progress tidak boleh bertentangan.
- **Smart Navbar & Header Mengambang:**
  - Latar belakang wajib solid (`bg-background`), bukan transparan/blur yang mengacaukan kontras baca teks di bawahnya saat di-scroll.
  - Hilangkan garis pemisah bawah (`border-b`) untuk tampilan yang menyatu dan tenang.
  - Perilaku scroll cerdas: otomatis meluncur naik dan bersembunyi (`-translate-y-full transition-transform duration-300 ease-in-out`) saat scroll ke bawah untuk memaksimalkan fokus baca pengguna, dan seketika meluncur turun (`translate-y-0`) saat pengguna melakukan scroll ke atas sedikit saja.
  - Wajib menyertakan spacer statis dengan tinggi yang sama (misal `h-16`) di bawah header fixed/sticky untuk mencegah layout shift.
- **Geometri Simbol Status & Indikator (1:1 Aspect Ratio):**
  - Seluruh ikon status melingkar (centang, warning, silang, badge status) wajib memakai kelas `shrink-0 aspect-square rounded-full` dengan padding mikro internal (misal `p-[1px]`) agar tetap bulat sempurna 1:1 dan bebas dari distorsi bentuk lonjong saat berada di dalam sel tabel, flexbox, atau grid.
- **Device Mockup Vektor Murni (CSS Native):**
  - Hindari penggunaan file gambar raster eksternal (PNG/JPEG) untuk membingkai antarmuka produk. Bangun chassis perangkat menggunakan CSS murni (border, dynamic island, status bar, hardware buttons) agar tajam di layar Retina, ringan, dan tidak berisiko broken-asset.

## 7. Grafik & Data Visualization

- Label sumbu, tooltip, periode, unit Rupiah, dan rentang angka harus terbaca di mobile.
- Minimalkan gridlines dan dekorasi; utamakan nilai serta perbandingan yang bermakna.
- Warna grafik memakai palet semantik dengan kontras yang memadai dan pembeda selain warna (label, pola/garis, tooltip yang aksesibel).
- Gunakan format nilai konsisten antar card, tabel, grafik, dan ekspor; hindari grafik yang menyesatkan karena skala sumbu tidak dijelaskan.
- Render grafik hanya ketika membantu keputusan pengguna; jangan menambah chart sebagai pengisi halaman.

## 8. Motion & Accessibility

- Default transisi interaksi singkat sekitar `90–200ms`; animasi besar hanya untuk momen produk yang memang bermakna dan tidak mengganggu pekerjaan.
- **Circular Theme Reveal (View Transitions API):** Peralihan Light ↔ Dark mode pada `ThemeToggle` menggunakan `document.startViewTransition` dengan animasi `clipPath` lingkaran yang menyebar dari titik klik tombol (`duration: 480ms`, `cubic-bezier(0.2, 0, 0, 1)` pada `::view-transition-new(root)`), serta fallback langsung bila browser tidak mendukung atau `prefers-reduced-motion: reduce` aktif.
- **Global Smooth Scroll:** Aktifkan `scroll-smooth` pada tag `<html>` layout aplikasi dan layer `html` CSS agar perpindahan navigasi anchor halaman berjalan mulus dan nyaman.
- Jangan memakai entrance animation bertingkat untuk seluruh daftar transaksi atau setiap navigasi halaman.
- Hormati `prefers-reduced-motion`; jangan menggantungkan pemahaman UI pada animasi.
- Target kontras teks minimum WCAG AA: `4.5:1` untuk teks normal dan `3:1` untuk teks besar; komponen grafis/interaktif yang relevan minimal `3:1` terhadap warna bersebelahan. AAA dapat menjadi aspirasi untuk teks penting, tetapi jangan mengklaim kepatuhan tanpa audit nyata.
- Ukuran target sentuh ideal minimal `48×48px` pada aksi utama mobile; pastikan label, navigasi keyboard, focus indicator, dan error form bisa dipahami.
- Jangan memaksa shimmer animasi jika skeleton statis sudah cukup.

## 9. Anti-Pattern: Hindari Tampilan AI Generik

- Jangan membuat hero besar, gradient, glassmorphism, floating blobs, atau kartu statistik 3 kolom hanya karena lazim pada template SaaS.
- Jangan menggunakan ikon untuk setiap kalimat atau menambah badge tanpa makna.
- Jangan memakai ilustrasi stock, foto acak, atau placeholder gambar eksternal sebagai dekorasi dashboard finansial.
- Jangan pakai lorem ipsum atau nominal fiktif pada UI produksi; gunakan empty state atau fixture yang jelas hanya di development.
- Hindari copywriting hiperbolik dan teks yang membuat aplikasi terasa seperti iklan.
- Jangan mengubah desain semua halaman hanya demi konsistensi visual jika pengguna hanya meminta satu perubahan kecil.
- **Sistem Ikon Vektor Semantik (Zero Emoji Policy — Fase R1 & R2):** Seluruh antarmuka produksi, nama pos anggaran, cicilan, milestone wishlist, lencana status, dan landing page **dilarang menggunakan literal karakter emoji**. Gunakan 24 ikon kurasi `lucide-react` dari `src/lib/category-icons.ts` yang dirender melalui primitif `<AppCategoryIcon />` dan dipilih melalui `<IconPicker />`. Data historis di database yang masih menyimpan karakter emoji dinormalisasi secara transparan ke key Lucide yang sesuai.
- **Sliding Segmented Control & Navigasi Taktil (Fase R6 & R10):** Seluruh selector tab, grup pos, metode pembayaran, dan toggle grafik wajib menggunakan `<SlidingSegmentedControl />` berbasis hook `useSlidingIndicator` (`ResizeObserver` + `window.resize` + `recalculateTrigger`) dengan indikator latar yang bergeser mulus (`transition-[transform,width,background-color] duration-200 ease-out`).
- **Grid Kontrol Siklus Desktop 2x2 (Fase R5):** Pada viewport desktop (`lg:`), area kontrol kanan header dashboard ditata dalam grid simetris 2 kolom × 2 baris (`lg:grid lg:grid-cols-2 lg:gap-2.5 lg:w-[440px]`) agar keempat tombol aksi siklus memiliki proporsi tinggi dan lebar yang seragam.

## 10. Kriteria Pemeriksaan Sebelum UI Dinyatakan Selesai

1. Konsisten dengan token dan komponen aktual; tidak ada class Tailwind yang dikarang.
2. Angka Rupiah, label, dan perbandingan keuangan benar dan konsisten; tidak menampilkan data palsu.
3. Layout dapat dipakai di mobile dan desktop; tidak ada overflow halaman tidak disengaja.
4. Light/dark, focus, error, disabled, loading, dan empty state ditangani sesuai konteks.
5. Aksi cepat, keyboard virtual, dan aksesibilitas tidak dikorbankan untuk dekorasi.
6. Motion punya tujuan dan menghormati reduced motion.
7. Pemeriksaan otomatis non-UI dijalankan jika relevan; **hasil uji visual/UI dilaporkan sebagai belum terverifikasi** sampai pengujian manual Ken dilakukan.
8. Tipografi angka: pastikan tidak ada kelas `font-mono` pada nominal mata uang, saldo, rasio, metrik, atau penomoran langkah antarmuka.

## 11. Implementasi & Sumber Kebenaran

- Dokumen ini adalah **spesifikasi visual**, bukan kode CSS yang sudah terpasang.
- Gunakan `src/app/globals.css` untuk menerapkan semantic CSS variables light/dark dan `@theme inline` Tailwind v4 sesuai setup shadcn yang **sebenarnya**. Baca CSS yang ada sebelum melakukan perubahan; jangan menulis ulang seluruhnya.
- `frontend-design.md` mengatur cara mengimplementasikan; dokumen ini menjelaskan target hasil visual.
- Jika spesifikasi bertentangan dengan PRD atau UI yang sudah disetujui, laporkan konflik dan pilih perubahan terkecil sampai ada keputusan.
- Referensi visual/screenshot produk yang disetujui dapat ditambahkan ke `docs/design-references/` tanpa memasukkan gambar atau narasi panjang ke Global Rules.

**Prinsip:** *Functional clarity over decorative novelty. Konsisten tanpa terasa generik.*
