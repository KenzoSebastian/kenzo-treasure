# PLANAUDITUI — Tampilan, Aksesibilitas & Bersih-Bersih Kode (Audit 11 Des 2026)

> **Status:** PROPOSED
> **Goal:** Form tidak tertutup tak sengaja, tombol mudah dipencet di HP, teks terbaca di mode gelap, aplikasi ramah aksesibilitas, kode mati dan library tak terpakai hilang, dan file raksasa dipecah tanpa mengubah perilaku.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-12)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Sumber temuan:** [`docs/review/AUDIT_CODEBASE.md`](../review/AUDIT_CODEBASE.md), nomor 34–42, 55–64.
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

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | No 62: header blur atau solid | **Ikuti aturan desain:** header dan navigasi bawah memakai latar solid `bg-background`. Aturannya tidak diubah | Menunggu approval plan |
| K2 | No 38: zoom di HP | Izinkan zoom (hapus `maximumScale` dan `userScalable: false`). Agar iPhone tidak memperbesar otomatis saat mengetik, input di HP memakai ukuran teks minimal 16 px | Menunggu approval plan |
| K3 | No 60: logout lintas tab | Saat logout, kirim pesan lewat `BroadcastChannel`; tab lain langsung pindah ke `/login`. Saat tab kembali aktif, sesi dicek ulang. `lib/supabase/client.ts` tetap dihapus sebagai kode mati | Menunggu approval plan |
| K4 | No 41: batas status anggaran | Satu sumber: **80% hampir habis, 100% lewat**, mengikuti kartu pos yang paling sering dilihat. Kartu Arus Kas dan Analitik ikut | Menunggu approval plan |
| K5 | No 42: library | Hapus paket `cn`, `@tanstack/react-query` beserta `query-client.ts` dan provider-nya, dan font Inter. Pola data tetap Server Components + Server Actions, tanpa `useOptimistic` dulu. PRD, `laporan.md` (stack), dan `AGENTS.md` disesuaikan | **Disetujui Ken (2026-12-12)** |
| K6 | No 39: `CashflowSummaryCard` | Dihapus. Rujukan di `AGENTS.md` §6 diganti ke primitive yang benar-benar dipakai (`DashboardHubCard`) | Menunggu approval plan |
| K7 | No 58: `?month=` tidak valid | Tampilkan bulan aktif disertai pemberitahuan "Bulan tidak ditemukan, menampilkan bulan aktif" | Menunggu approval plan |
| K8 | No 56: confetti milestone | Confetti hanya muncul saat setoran **melewati** 50% (sebelumnya di bawah, sesudahnya di atas), dan saat lunas | Menunggu approval plan |
| K9 | No 40: pecah file besar | Hanya memindahkan kode ke file baru (subkomponen, hook, helper). Tidak mengubah perilaku, tampilan, atau API | Menunggu approval plan |
| K10 | No 38: pengelola kata sandi di login dan daftar | **Pertahankan keputusanmu 1 Des 2026** (`autoComplete="off"`, Checkpoint 4 `laporan.md`). Bagian ini hanya diubah bila kamu menulis "aktifkan pengelola kata sandi" saat approve plan | Menunggu approval plan |

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    F0["F0: Baseline & inventaris"] --> F1["F1: Komponen dasar & aksesibilitas (34, 36, 38, 57)"]
    F0 --> F2["F2: Tombol kartu & gerak (35, 59)"]
    F0 --> F4["F4: Logout lintas tab (60)"]
    F2 --> F3["F3: Input & wishlist (37, 55, 56, 58)"]
    F1 --> F6["F6: Konsistensi tampilan (41, 62, 64)"]
    F2 --> F6
    F3 --> F5["F5: Kode mati, library & struktur (39, 42, 61, 63)"]
    F4 --> F5
    F6 --> F5
    F5 --> F7["F7: Pecah file besar (40)"]
    F7 --> R["Review silang + verifikasi akhir"]
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Bergantung pada | Gate |
|---|---|---|---|---|---|
| 1 | F0 Baseline & inventaris | Lead — Claude Code `claude-opus-5-5` | bagian inventaris di plan ini | - | Lanjut |
| 2 | F1 Komponen dasar & aksesibilitas | Worker — Claude `claude-opus-5-5` | `src/components/ui/dialog.tsx`, `src/components/ui/drawer.tsx`, `src/components/ui/alert-dialog.tsx`, `src/app/globals.css`, `src/app/layout.tsx` (viewport), `src/components/features/landing/FaqAccordion.tsx`, `src/components/features/months/CreateMonthDialog.tsx`, form login dan daftar, `src/components/features/auth/PasswordInput.tsx` | F0 | Lanjut |
| 2 | F2 Tombol kartu & gerak | Worker — Claude `claude-opus-5-5` | `src/components/features/categories/BudgetCategoryCard.tsx`, `src/components/features/liabilities/LiabilityTrackerCard.tsx`, `src/components/features/wishlists/WishlistCard.tsx` | F0 | Lanjut |
| 2 | F4 Logout lintas tab | Lead — Claude Code | `src/components/layout/DashboardLayout.tsx`, hook baru `src/hooks/use-auth-sync.ts`, `src/actions/auth.ts` (logout) | F0 | Lanjut |
| 3 | F3 Input & wishlist | Worker — Claude `claude-opus-5-5` | `LiabilityTrackerCard.tsx`, `OnboardingWizard.tsx`, `WishlistCard.tsx`, `src/actions/wishlists.ts` (ganti foto), `DashboardMonthShell.tsx` | F2 | Lanjut |
| 3 | F6 Konsistensi tampilan | Worker — Claude `claude-opus-5-5` | `src/components/layout/AppHeader.tsx`, `src/components/layout/MobileBottomNav.tsx`, `src/lib/financial-calculations.ts` (konstanta batas), `BudgetCategoryCard.tsx`, `CashflowCockpitCard.tsx`, `src/components/features/analytics/**`, utilitas format tanggal | F1, F2 | Lanjut |
| 4 | F5 Kode mati, library & struktur | Lead — Claude Code | file kode mati, `package.json`, `bun.lock`, `src/app/layout.tsx` (font), `src/lib/query-client.ts`, `src/actions/*.ts` (pindah fungsi baca), `src/lib/queries/**`, `AGENTS.md`, `index.ts` baru | F3, F4, F6 | Lanjut |
| 5 | F7 Pecah file besar | Worker — Claude `claude-opus-5-5` | 6 file besar di Fase 7 beserta file pecahannya | F5 | Lanjut |

- **F3 dan F6 sama-sama tidak menyentuh file milik yang lain** di gelombang 3: F6 hanya mengubah konstanta batas di `BudgetCategoryCard.tsx`, F3 tidak menyentuh file itu.
- **Effort agent:** `high` untuk semua lead, worker, dan reviewer, sesuai permintaan Ken (2026-12-12).
- **Reviewer akhir:** 2 subagent Claude `claude-opus-5-5` baru, read-only:
  - Reviewer A: F1, F2, F6 (komponen dasar, tombol, tampilan), dengan playbook `edge-case-hunter`: `web-ui-hydration-css-and-forms.md` dan `mobile-os-media-and-gestures.md`.
  - Reviewer B: F3, F4, F5, F7 (input, logout, kode mati, pecah file), dengan playbook `state-lifecycle-and-weird-user-actions.md`. Fokus tambahan F7: tidak ada perubahan perilaku.
  - Semua pelaksana dan reviewer memakai `claudeAgent/claude-opus-5-5` sesuai pilihan Ken (2026-12-12). Karena tidak ada model lain, review silang dilakukan oleh subagent baru tanpa konteks lead dan tanpa riwayat fase yang di-review, sesuai `roles-routing.md` §2. Risikonya: blind spot penulis dan reviewer bisa sama, jadi lead tetap memverifikasi ulang setiap temuan dan menjalankan test.

---

## 3. Rincian Fase & Checklist Eksekusi

### [ ] Fase 0 — Baseline & Inventaris
> Delegasi: tidak

- [ ] `git status --short` bersih, catat commit awal.
- [ ] Baseline lint, typecheck, unit, build, dan audit Tailwind kanonikal (`canonicalizeCandidates` + deteksi `cssConflict`).
- [ ] Inventaris ulang dengan grep: daftar kode mati (pastikan 0 import), lokasi 7 `any`, 2 `console.log`, semua warna tertulis langsung (hex), dan semua pemakaian `backdrop-blur`. Tulis di bawah fase ini sebagai acuan F5 dan F6.
- [ ] Cek ulang kepemilikan file per fase terhadap kode setelah tiga plan sebelumnya.
- [ ] Commit: `docs: record ui audit inventory`.

---

### [ ] Fase 1 — Komponen Dasar & Aksesibilitas (No 34, 36, 38, 57)
> Delegasi: worker (Claude)

- [ ] **No 34:** pindahkan pencegah tutup saat menyentuh toast (dari satu dialog yang sudah punya) ke `dialog.tsx`, `drawer.tsx`, dan `alert-dialog.tsx`, lalu hapus salinan lokalnya.
- [ ] **No 36:** beri warna teks berbasis token semantik pada tombol "Tetap Buat (Lompati Tutup Buku)" dengan kontras minimal 4,5:1 di mode terang dan gelap.
- [ ] **No 38:** izinkan zoom (Keputusan K2); kembalikan penanda fokus FAQ (`focus-visible:ring-2`). Pengelola kata sandi mengikuti Keputusan K10 (default: tidak diubah).
- [ ] **No 57:** input dengan `aria-invalid` memakai bingkai merah (`aria-invalid:border-destructive`), tanpa konflik kelas.
- [ ] Jalankan lint, typecheck, unit test, dan audit Tailwind.

---

### [ ] Fase 2 — Tombol Kartu & Gerak (No 35, 59)
> Delegasi: worker (Claude)

- [ ] **No 35:** area sentuh tombol edit dan hapus di tiga kartu minimal 44 px (`min-h-11 min-w-11`), ikon tetap kecil. Beri jarak cukup antara edit dan hapus.
- [ ] **No 59:** animasi kartu memakai `motion-safe:` atau `motion-reduce:` sesuai kebutuhan; efek hover kustom (CSS atau JS di luar varian `hover:` Tailwind v4, yang sudah hanya aktif di perangkat ber-hover) diperiksa agar tidak tertinggal di layar sentuh.
- [ ] Jalankan lint, typecheck, unit test, dan audit Tailwind.

---

### [ ] Fase 3 — Input & Wishlist (No 37, 55, 56, 58)
> Delegasi: worker (Claude)

- [ ] **No 37:** kolom tenor dan tahun menyimpan nilai sebagai teks selama diketik dan baru diubah ke angka saat validasi. Kolom kosong tetap kosong, bukan 0.
- [ ] **No 55:** form edit wishlist bisa mengganti foto (memakai kompresor yang sudah ada). Foto lama dihapus dari storage setelah yang baru tersimpan.
- [ ] **No 56:** confetti milestone sesuai Keputusan K8.
- [ ] **No 58:** `?month=` yang tidak valid atau milik orang lain menampilkan bulan aktif disertai pemberitahuan (Keputusan K7).
- [ ] Unit test untuk logika milestone dan pembacaan `?month=`.
- [ ] Jalankan lint, typecheck, unit test, dan audit Tailwind.

---

### [ ] Fase 4 — Logout Lintas Tab (No 60)
> Delegasi: tidak

- [ ] Buat `src/hooks/use-auth-sync.ts`: mendengarkan `BroadcastChannel("auth")` dan `visibilitychange` (Keputusan K3).
- [ ] Logout mengirim pesan ke channel sebelum pindah ke `/login`.
- [ ] Tab yang kembali aktif memanggil `router.refresh()`; bila sesi habis, proxy mengarahkan ke `/login`.
- [ ] Tab dengan form yang sedang diisi tidak kehilangan input tanpa peringatan; cukup diarahkan ke login.
- [ ] Jalankan lint, typecheck, dan unit test.

---

### [ ] Fase 5 — Kode Mati, Library & Struktur (No 39, 42, 61, 63)
> Delegasi: tidak

- [ ] **No 39:** hapus komponen `ExecutiveSummaryCard`, `ExecutiveWealthBento`, `CashflowSummaryCard`, `PageSectionSkeleton`, `ui/progress`, `ui/table`, `ui/tabs`; hook `use-countdown`, `use-mobile`; `lib/supabase/client`; `src/actions/analytics.ts`; empat aksi onboarding lama; `reorderCategories`, `updateIncome`, `updateEmergencyFundTarget`, `backfillInitialSnapshots`, `hardDeleteExpiredTransactions`. Setiap penghapusan dicek ulang dengan grep (0 import, 0 pemanggil termasuk test).
- [ ] **No 39:** perbarui `AGENTS.md` §6 (Keputusan K6).
- [ ] **No 42:** ganti import `cn` dari paket `cn` di 16 komponen `src/components/ui/` ke `@/lib/utils`, lalu `bun remove cn`. Hapus `@tanstack/react-query` (`bun remove`), `src/lib/query-client.ts`, `QueryClientProvider` di `src/app/providers.tsx`, serta panggilan `resumePausedMutations`/`invalidateQueries` di `use-offline-sync.ts` (tidak berefek karena tidak ada query). Hapus font Inter di `layout.tsx` (Keputusan K5).
- [ ] **No 42:** rapikan dokumen agar sesuai pola data aktual (Keputusan K5): `PRD.md` baris "Client Cache & State" (§stack) menjadi Server Components + Server Actions + `revalidatePath`, dan FR-15.2 menjadi antrean `localStorage` (`offline-transaction-queue.ts`); daftar stack di `laporan.md` ikut diperbarui. Riwayat fase yang sudah disetujui (`PLANFRONTEND.md`) tidak diubah.
- [ ] **No 61:** pindahkan fungsi baca yang diekspor dari `src/actions/` ke `src/lib/queries/`, termasuk query di `actions/export.ts`. Server action hanya memanggilnya.
- [ ] **No 63:** ganti 7 `any` dengan tipe yang tepat, hapus 2 `console.log`, tambah `index.ts` di `features/landing` dan `features/auth` sesuai pola folder lain.
- [ ] Jalankan lint, typecheck, unit, build, dan audit Tailwind.

---

### [ ] Fase 6 — Konsistensi Tampilan (No 41, 62, 64)
> Delegasi: worker (Claude)

- [ ] **No 41:** konstanta batas status anggaran di `lib/financial-calculations.ts`, dipakai `BudgetCategoryCard`, `CashflowCockpitCard`, dan Analitik (Keputusan K4).
- [ ] **No 41:** periksa baris per baris klaim "form persen/rupiah dan form utang kembar". Bila memang kembar ≥ 80%, satukan; bila tidak, catat di laporan.
- [ ] **No 62:** header dan navigasi bawah memakai latar solid `bg-background` (Keputusan K1). Warna yang tertulis langsung diganti token tema.
- [ ] **No 64:** satu daftar singkatan bulan Indonesia ("Agu"); label "Tahunan (All)" diganti sesuai isi (misalnya "3 Tahun Terakhir") atau datanya diperluas ke semua tahun.
- [ ] Jalankan lint, typecheck, unit test, dan audit Tailwind.

---

### [ ] Fase 7 — Pecah File Besar (No 40)
> Delegasi: worker (Claude)

- [ ] Pecah tanpa mengubah perilaku (Keputusan K9):
  - [ ] `LiabilityTrackerCard.tsx` (±1.175 baris) → kartu, form, dan dialog bayar sebagai subkomponen.
  - [ ] `OnboardingWizard.tsx` (±1.142) → satu komponen per langkah dan hook state wizard.
  - [ ] `actions/liabilities.ts` (±1.104) → helper hitung dan kunci ke `src/lib/`, aksi tetap di file asal.
  - [ ] `actions/categories.ts` (±925) → idem.
  - [ ] `WishlistCard.tsx` (±904) → kartu, form, dan dialog setor.
  - [ ] Halaman Dashboard (±630) → kartu-kartu ke `features/dashboard/`, `page.tsx` tetap orchestrator.
- [ ] Ekspor publik dan nama fungsi server action tidak berubah.
- [ ] Jalankan lint, typecheck, unit, integration lokal, build, dan audit Tailwind. Semua test lama lulus tanpa diubah.

---

### [ ] Penutupan
> Delegasi: review silang

- [ ] Review silang `git diff <commit-awal>..HEAD` oleh reviewer di §2, termasuk perburuan edge case.
- [ ] Lead memverifikasi temuan `blocker`/`major`, lalu memperbaiki yang valid dengan commit `fix:`.
- [ ] Verifikasi akhir: lint, typecheck, unit, integration lokal, build, audit Tailwind 0 temuan, `font-mono` pada angka = 0.
- [ ] 1 entri changelog, perbarui `laporan.md` (termasuk stack), perbarui `docs/PROJECT-STRUCTURE.md` bila ada, commit `docs:` terpisah.
- [ ] Laporan ke Ken beserta checklist uji manual gabungan: dialog dan toast, tombol di HP, mode gelap, zoom, pengelola kata sandi, ketik tenor, ganti foto wishlist, confetti, `?month=` salah, logout dua tab, header solid.
- [ ] Hapus `docs/review/` setelah keempat plan disetujui Ken.
- [ ] Status plan → `IMPLEMENTED — AWAITING APPROVAL`.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Pencegah tutup di komponen dasar mengubah dialog yang memang harus tertutup saat klik luar | Dialog tidak bisa ditutup | Hanya mengabaikan klik di area toast; klik luar lainnya tetap menutup |
| Menghapus kode "mati" yang ternyata dipakai lewat impor dinamis | Build atau fitur rusak | Grep termasuk string import dinamis dan test; build wajib lulus |
| Menghapus `@tanstack/react-query` menyalahi rencana pemakaian di masa depan | Perlu dipasang ulang | Mudah dipasang ulang; dicatat di laporan |
| Pemecahan file mengubah perilaku tanpa sengaja | Bug baru | Test lama tidak boleh diubah; reviewer fokus pada perilaku |
| Header solid tidak sesuai selera Ken | Perlu diubah lagi | Keputusan K1 bisa diganti saat approve plan |
| Izin zoom memicu zoom otomatis iPhone saat fokus input | Tampilan melompat | Input di HP minimal 16 px |

---

## 5. Definition of Done

- [ ] 19 temuan di plan ini selesai.
- [ ] Tidak ada import ke file yang sudah dihapus; dependensi yang dihapus tidak dipakai di mana pun.
- [ ] Tidak ada file fitur > 600 baris di daftar No 40.
- [ ] Lint, typecheck, unit, integration lokal, build lulus; audit Tailwind 0 temuan dan 0 `cssConflict`.
- [ ] Review silang selesai, changelog, `laporan.md`, dan `AGENTS.md` diperbarui.
- [ ] `docs/review/` dihapus setelah keempat plan disetujui.
