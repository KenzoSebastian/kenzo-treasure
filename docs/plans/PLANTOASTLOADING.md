# PLANTOASTLOADING — Status "Sedang Menyimpan" di Semua Form & Hapus Refresh Dobel

> **Status:** COMPLETED ✅ — Approved by Kenzo (2026-12-25 22:14 WIB). Plan disetujui Ken 2026-12-25 21:52 WIB; F1 lulus gate STOP 21:56 WIB; F2–F6 selesai 22:09 WIB
> **Goal:** Begitu tombol simpan/hapus/bayar ditekan, toast "Menyimpan…" langsung muncul, lalu toast yang sama berubah jadi berhasil atau gagal, sehingga pengguna selalu tahu datanya masuk atau tidak. Halaman juga berhenti memuat ulang data dua kali setelah setiap simpan.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-25)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Permintaan Ken (2026-12-25):** toast loading berlaku di semua form, termasuk form yang tombolnya sudah punya spinner (Grup B); refresh dobel ikut dihapus.

---

## 0. Ringkasan Temuan & Baseline

### 0.1 Kenapa ada jeda

| Pemeriksaan | Hasil | Cara cek |
|---|---|---|
| Apakah toast menunggu halaman selesai disusun ulang? | **Tidak.** Jawaban aksi tiba di 0,54 detik, data halaman baru di 3,54 detik | Aplikasi mini Next 16.4.6 (aksi 0,5 detik, halaman 3 detik), build produksi |
| Lama satu bolak-balik ke database | Median 94 ms dari Mac Ken | 12 kali `select 1` di `kenzo_test` |
| Jumlah bolak-balik berurutan saat mencatat pengeluaran | 11 ke database (±1 detik) + 2 cek login ke Supabase Auth | Dibaca: `src/proxy.ts`, `src/actions/transactions.ts`, `src/lib/category-transaction-tx.ts` |

Jadi jeda sebelum toast berasal dari proses simpannya sendiri. Total nyata dari tombol sampai toast belum diukur. Mempercepat proses simpan **tidak** termasuk plan ini (lihat §1.3).

### 0.2 Kondisi 18 berkas form (35 aksi)

- **Grup A, tanpa tanda apa pun saat menunggu (5 aksi):** catat pengeluaran, batal dari toast (tersimpan dan antrean), hapus transaksi, undo hapus. Berkas: `QuickTransactionDrawer.tsx`, `TransactionSubList.tsx`.
- **Grup B, tombol sudah punya spinner tetapi toast baru muncul di akhir (30 aksi):** 16 berkas, dirinci di Fase 2–4.
- **Bug yang ikut ketemu:** bila koneksi putus saat menunggu, aksi melempar error. Di form ber-`startTransition`, error ini mengganti seluruh halaman dengan layar error. Di `TransactionSubList.tsx:82`, baris yang dihapus tetap hilang dari layar dan tombol hapus lain macet karena `pendingId` tidak pernah dikosongkan.

### 0.3 Refresh dobel

Setiap aksi simpan sudah memanggil `revalidateDashboardRoutes()`, dan Next 16 mengirim data halaman terbaru di respons yang sama. Dari **36** panggilan `router.refresh()` di `src/`, **24** mengulang pekerjaan itu, sehingga halaman disusun dua kali dan database dibaca dua kali per simpan. **12** sisanya tetap dibutuhkan (rincian di Fase 5).

### 0.4 Perilaku sonner 2.0.8 yang menentukan desain

| Perilaku | Bukti | Akibat bila diabaikan |
|---|---|---|
| Toast loading tidak hilang sendiri, tidak punya tombol tutup, dan tidak bisa digeser | Dibaca di `node_modules/sonner/dist/index.mjs` | Spinner menempel selamanya |
| Update dengan ID yang sama mewarisi isi lama | Diuji: tanpa reset, toast sukses mewarisi keterangan dan durasi `Infinity` dari toast loading | Toast sukses tidak pernah hilang |
| State toast bisa dibaca tanpa browser (`toast.getToasts()`) | Diuji dengan Bun | Helper bisa dites otomatis |

### 0.5 Baseline verifikasi

Commit awal `cb33795`. Angka terakhir (2026-12-25 14:24 WIB): typecheck PASS, lint 0 error / 44 warning, unit 308 pass / 91 skip / 0 fail, integration `kenzo_test` 83 pass / 0 fail, build PASS, Tailwind 0 non-kanonikal / 0 konflik. Dijalankan ulang di preflight.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | Cakupan toast loading | Semua 35 aksi di 18 berkas, Grup A dan B | **Diputuskan Ken (2026-12-25)** |
| K2 | Refresh dobel | Hapus 24 panggilan, pertahankan 12 | **Disetujui Ken (2026-12-25 21:52 WIB)** |
| K3 | Saat gagal dan form punya pesan merah sendiri | Toast berubah jadi "… belum tersimpan" (singkat), rincian kesalahan tetap di bawah kolom sesuai aturan desain §4. Toast tidak mengulang isi pesan merah | **Disetujui Ken (2026-12-25 21:52 WIB)** |
| K4 | Saat koneksi putus di tengah simpan | Toast: "Koneksi terputus. Muat ulang untuk mengecek apakah datanya sudah masuk sebelum mencoba lagi", tampil 10 detik dengan tombol **Muat ulang**. Alasannya: server bisa saja sudah menyimpan, jadi langsung mengulang berisiko mencatat dua kali. Khusus catat pengeluaran tetap masuk antrean offline seperti sekarang (aman dari dobel) | **Disetujui Ken (2026-12-25 21:52 WIB)** |
| K5 | Posisi toast di HP | Tetap di tengah atas, sama seperti keputusanmu 14:33 WIB. Untuk Grup B, judul dialog tertutup toast selama menunggu; kolom isian dan tombol tidak tertutup | **Disetujui Ken (2026-12-25 21:52 WIB)** |
| K6 | Spinner di tombol | Tetap ada, karena sekaligus mencegah tombol ditekan dua kali | **Disetujui Ken (2026-12-25 21:52 WIB)** |
| K7 | Aksi yang **tidak** diberi toast loading | (a) "Evaluasi AI": modalnya sudah punya tampilan loading sendiri dan prosesnya lama, toast justru menutupi modal; (b) pengiriman antrean offline di belakang layar: sudah punya toast sendiri; (c) cabut persetujuan AI: selesai seketika di perangkat | **Disetujui Ken (2026-12-25 21:52 WIB)** |

### 1.1 Batasan Global

- Tidak ada dependency baru, perubahan skema, atau migrasi. Tidak ada perubahan di `src/actions/**` dan `src/db/**`.
- `toast.loading` hanya dipanggil dari `src/lib/action-toast.ts`.
- Teks toast sukses yang sudah ada tidak diubah. Teks loading memakai pola "Kata kerja + benda…", dengan karakter elipsis `…`.
- Validasi di sisi form (kolom kosong, nominal 0) tetap tanpa toast loading, karena tidak ada yang dikirim ke server.
- Tidak ada `font-mono`. Kata "iPhone" tidak boleh ada di `src/` (dijaga test).
- Integration test hanya ke `kenzo_test`. Uji tampilan hanya oleh Ken.

### 1.2 Fokus Review

| # | Skenario | Yang diharapkan | Dites di |
|---|---|---|---|
| R1 | Koneksi putus saat menunggu, atau kode sesudahnya melempar error | Toast loading selalu selesai (gagal atau tertutup), tidak pernah menempel | F1, unit test helper |
| R2 | Toast loading berubah jadi sukses | Keterangan, tombol, ikon, dan durasi lama tidak terbawa | F1, unit test helper |
| R3 | Dua aksi transaksi berjalan bersamaan (dua drawer, atau simpan sambil hapus) | Tiap aksi punya toast sendiri, hasilnya tidak tertukar; tombol Batal/Undo tetap hanya satu yang aktif | F1, unit test helper |
| R4 | Pengguna pindah halaman atau bulan saat menyimpan | Toast hasil tetap muncul dan halaman menampilkan data terbaru tanpa `router.refresh()` | F5, checklist manual (di kode Next sudah dibaca: `needsRefresh` di `app-router-instance.js`) |
| R5 | `router.refresh()` yang masih dibutuhkan ikut terhapus, atau yang dobel ditambah lagi | Hanya berkas di daftar izin yang boleh memanggilnya | F5, test pemindai kode |

### 1.3 Di Luar Cakupan

- **Mempercepat proses simpan** (menggabungkan 11 query berurutan). Ini satu-satunya cara memperpendek jeda sebelum toast sukses, tetapi menyentuh kode uang dan penguncian baris, jadi layak plan sendiri.
- Bug lama temuan F7 PLANAUDITUI: tenor tidak direset, konfirmasi bayar tidak mengecek `isPending`, rumus Uang Bebas ditulis dua kali, log error tidak seragam.

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    P["Preflight & baseline"] --> F1["F1: Helper toast + form transaksi"]
    F1 --> G{{"STOP: Ken coba di HP"}}
    G --> F2["F2: Pemasukan, pos, cicilan, dana darurat"]
    G --> F3["F3: Barang impian, pengaturan, bulan"]
    G --> F4["F4: Login, daftar, logout, onboarding"]
    F2 --> F5["F5: Hapus 24 refresh dobel"]
    F3 --> F5
    F4 --> F5
    F5 --> F6["F6: Review silang, verifikasi akhir, dokumentasi"]
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Skill & Rules | Bergantung pada | Gate |
|---|---|---|---|---|---|---|
| 1 | F1 Helper + transaksi | Lead, Claude `claude-opus-5-6` | `src/lib/action-toast.ts` (baru), `src/lib/__tests__/action-toast.test.ts` (baru), `src/lib/offline-transaction-queue.ts` (konstanta toast), `transactions/QuickTransactionDrawer.tsx`, `transactions/TransactionSubList.tsx` | `feature-implementation`, `frontend-design.md` | Preflight | **STOP** setelah fase ini |
| 2 | F2 Form keuangan | Worker A, Claude `claude-opus-5-6` | `incomes/IncomeSection.tsx`, `categories/BudgetCategoryCard.tsx`, `categories/BudgetCategoryList.tsx`, `liabilities/LiabilityTrackerCard.tsx`, `savings/EmergencyVaultCard.tsx` | `feature-implementation`, `frontend-design.md`, `financial-domain.md` | F1, gate | Lanjut |
| 2 | F3 Barang impian, pengaturan, bulan | Worker B, Claude `claude-opus-5-6` | `wishlists/WishlistCard.tsx`, `wishlists/AllocateWishlistDrawer.tsx`, `settings/BudgetTemplateManager.tsx`, `settings/FinanceDefaultsPanel.tsx`, `settings/DataExportPanel.tsx`, `months/CreateMonthDialog.tsx`, `ai/AiMonthlyReviewModal.tsx` | sama dengan F2 | F1, gate | Lanjut |
| 2 | F4 Akun & onboarding | Worker C, Claude `claude-opus-5-6` | `src/app/(auth)/login/page.tsx`, `src/app/(auth)/register/page.tsx`, `src/components/layout/AppHeader.tsx`, `onboarding/use-onboarding-wizard.ts` | `feature-implementation`, `frontend-design.md` | F1, gate | Lanjut |
| 3 | F5 Refresh dobel | Lead, Claude `claude-opus-5-6` | 12 komponen di tabel Fase 5, `src/lib/wishlist-milestone.ts` (komentar), test pemindai baru | `query-cost.md` | F2, F3, F4 | Lanjut |
| 4 | F6 Penutupan | Lead + 2 reviewer Codex `gpt-6.2-astra` (read-only) | dokumen, perbaikan temuan | `quality-verification`, `change-documentation` | F5 | Review akhir Ken |

Path tanpa awalan berada di `src/components/features/`.

- **Kenapa F1 dan F5 tidak diparalelkan:** F1 menetapkan kontrak yang dipakai semua fase lain. F5 menyentuh berkas yang sama dengan F1–F3.
- **Effort agent:** `high`, mengikuti pilihan Ken di plan sebelumnya.
- **Worktree:** satu checkout sementara per worker di gelombang 2, dibuat dari commit F1 dan dibereskan setelah hasilnya di-commit.
- **Reviewer akhir (perkiraan diff di bawah 2.000 baris dan 40 berkas, jadi 2 reviewer), beda keluarga model dari penulis kode:**
  - Reviewer A: F1, F2, F5, dengan playbook `edge-case-hunter` `concurrency-payments-and-data-integrity.md`.
  - Reviewer B: F3, F4, dengan playbook `state-lifecycle-and-weird-user-actions.md` dan `web-ui-hydration-css-and-forms.md`.

---

## 3. Rincian Fase & Checklist Eksekusi

### [x] Preflight
> Delegasi: tidak

- [x] `git status --short` bersih pada berkas yang dipegang plan; catat commit awal.
- [x] Jalankan typecheck, lint, dan unit test; cocokkan dengan §0.5.

---

### [x] Fase 1 — Helper Toast & Form Transaksi (Grup A)
> Delegasi: tidak

**Kontrak `src/lib/action-toast.ts`:**

```ts
type ToastContent = {
  type: "success" | "info" | "warning" | "error" | "message";
  title: string;
  description?: string;
  duration?: number;
  action?: Action; // tipe bawaan sonner
  icon?: React.ReactNode;
  isUndo?: boolean; // toast ini menawarkan Batal/Undo; hanya satu yang aktif
};

/** Satu toast untuk satu aksi. ID-nya unik, jadi dua aksi bersamaan tidak saling menimpa. */
function createActionToast(): {
  loading(title: string, description?: string): void;
  settle(content: ToastContent): void;
  dismiss(): void;
};

/** Jalur standar Grup B: loading → jalankan → berhasil/gagal. Tidak pernah melempar error. */
function runWithActionToast<T>(options: {
  toast?: ActionToast; // lanjutkan toast yang sudah ada, misal saat Batal ditekan
  loading: string;
  loadingDescription?: string;
  run: () => Promise<ActionResponse<T>>;
  success: (data: T, actionToast: ActionToast) => ToastContent;
  failure: string | ((res: ActionFailure) => ToastContent | null); // null = tutup tanpa pesan
  isSafeToRetry?: boolean; // login, daftar, logout, ekspor: pesan koneksi putus cukup "coba lagi"
}): Promise<ActionResponse<T>>;
```

- [x] `settle` selalu menulis `description`, `action`, `icon`, dan `duration` secara eksplisit (R2). `loading` memakai durasi `Infinity` agar hitungan waktu dimulai ulang saat hasil tampil.
- [x] `runWithActionToast`: bila `run` melempar error, kembalikan `{ success: false, error }` berisi pesan K4 dan tampilkan toast K4 dengan tombol Muat ulang. Bila penyusun pesan yang melempar error, toast loading ditutup dan hasil aksi tetap dikembalikan (R1).
- [x] `failure` berupa teks menghasilkan toast gagal singkat tanpa rincian (untuk form yang punya pesan merah, K3).
- [x] Penjaga "hanya satu tombol Batal/Undo aktif": saat hasil baru tampil, toast Batal/Undo sebelumnya ditutup (R3). `TRANSACTION_UNDO_TOAST_ID` dan `TRANSACTION_UNDO_TOAST_RESET` dihapus karena digantikan helper.
- [x] Unit test helper memakai sonner asli: urutan loading → sukses, loading → gagal, `run` melempar error, callback melempar error, `failure` mengembalikan `null`, isi lama tidak terbawa, dua aksi bersamaan, dan satu Undo aktif.
- [x] `QuickTransactionDrawer.tsx`:

| Aksi | Loading | Berhasil | Gagal |
|---|---|---|---|
| Catat pengeluaran | "Menyimpan pengeluaran…" + "Kopi • Rp20.000" | tetap "Pengeluaran tersimpan" + Batal | drawer terbuka lagi dengan pesan merah, toast "Pengeluaran belum tersimpan" |
| Catat saat offline atau server tak terjangkau | tanpa loading bila perangkat jelas offline | tetap "Tersimpan di perangkat" + Batal | "Pengeluaran belum tersimpan" |
| Batal dari toast (2 jalur) | "Membatalkan pengeluaran…" | tetap "Pengeluaran dibatalkan." | "Pengeluaran belum dibatalkan" + alasan |

- [x] `TransactionSubList.tsx`: hapus ("Menghapus transaksi…") dan undo ("Memulihkan transaksi…"). Bila koneksi putus, baris kembali muncul dan `pendingId` dikosongkan. Bila undo gagal, baris yang sempat muncul ditarik lagi lewat `router.refresh()` yang sudah ada.
- [x] Tambahan saat eksekusi: konfirmasi hapus nonaktif selama penghapusan lain berjalan. Sebelumnya dialog menutup tanpa menghapus apa pun.
- [x] Verifikasi: typecheck, lint, unit test, build.
- [x] Commit fase, lalu **STOP**: kirim checklist uji HP ke Ken.

**Checklist uji Ken di gate STOP (Safari HP):** gate dinyatakan lulus oleh Ken 21:56 WIB, tanpa rincian per poin.

- [ ] Catat pengeluaran: drawer menutup, toast "Menyimpan pengeluaran…" langsung muncul, lalu berubah jadi "Pengeluaran tersimpan" dan hilang sendiri setelah 5 detik.
- [ ] Tekan **Batal** di toast itu: berubah jadi "Membatalkan pengeluaran…", lalu "Pengeluaran dibatalkan."
- [ ] Hapus transaksi, lalu tekan Undo: kedua langkah menampilkan status loading dan transaksinya kembali.
- [ ] Mode pesawat, lalu catat pengeluaran: langsung "Tersimpan di perangkat", tanpa spinner yang menempel.
- [ ] Posisi dan ukuran toast nyaman, di mode terang dan gelap.

---

### [x] Fase 2 — Pemasukan, Pos Anggaran, Cicilan, Dana Darurat (12 aksi)
> Delegasi: worker

Semua memakai `runWithActionToast`. Teks sukses tetap. Judul gagal memakai pola "<Benda> belum <selesai>" (misal "Pemasukan belum tersimpan") supaya tidak mengulang kalimat alasan dari server. `router.refresh()` belum disentuh (milik F5).

| Berkas | Aksi → teks loading | Saat gagal |
|---|---|---|
| `IncomeSection.tsx` | tambah → "Menyimpan pemasukan…"; hapus → "Menghapus pemasukan…" | tambah: pesan merah + toast singkat; hapus: toast + alasan. Bila hapus butuh konfirmasi defisit, toast ditutup karena dialog peringatan muncul |
| `BudgetCategoryCard.tsx` | ubah target → "Menyimpan target pos…"; hapus → "Menghapus pos…" (atau "Menghentikan pos…" untuk mode mulai bulan depan) | pesan merah + toast singkat |
| `BudgetCategoryList.tsx` | tambah → "Menambahkan pos…" | pesan merah + toast singkat |
| `LiabilityTrackerCard.tsx` | bayar → "Mencatat pembayaran…"; tambah → "Menyimpan cicilan…"; edit → "Menyimpan perubahan cicilan…"; hapus → "Menghapus cicilan…" | bayar: toast + alasan; lainnya: pesan merah + toast singkat |
| `EmergencyVaultCard.tsx` | setor → "Memindahkan ke Dana Darurat…"; tarik → "Menarik Dana Darurat…"; isi tabungan → "Menambah Tabungan Bebas…" | pesan merah + toast singkat |

- [x] Terapkan kelima berkas. `setDeletingId(null)` dan `setPayingId(null)` tetap jalan saat koneksi putus.
- [x] `EmergencyVaultCard.tsx`: `topUpRequestIdRef` hanya dikosongkan setelah sukses, sehingga kirim ulang setelah koneksi putus tidak menambah saldo dua kali.
- [x] Verifikasi: typecheck, lint, unit test.

---

### [x] Fase 3 — Barang Impian, Pengaturan, Bulan (13 aksi)
> Delegasi: worker

| Berkas | Aksi → teks loading | Saat gagal |
|---|---|---|
| `WishlistCard.tsx` | tambah → "Menyimpan barang impian…"; edit → "Menyimpan perubahan…"; hapus → "Menghapus barang impian…"; terbeli → "Menandai terbeli…" | terbeli: toast + alasan; lainnya: pesan merah + toast singkat |
| `AllocateWishlistDrawer.tsx` | alokasi → "Mengalokasikan dana…"; tarik → "Mengembalikan dana…" | pesan merah + toast singkat |
| `BudgetTemplateManager.tsx` | simpan → "Menyimpan template…"; hapus → "Menghapus template…" | simpan: pesan merah + toast singkat; hapus: toast + alasan |
| `FinanceDefaultsPanel.tsx` | simpan → "Menyimpan pengaturan…" | pesan merah + toast singkat |
| `DataExportPanel.tsx` | unduh → "Menyiapkan berkas…" | toast + alasan |
| `CreateMonthDialog.tsx` | buat → "Membuat siklus bulan…" | toast + alasan. Bila bulan lama belum ditutup, toast ditutup karena peringatannya muncul di dialog |
| `AiMonthlyReviewModal.tsx` | tutup buku → "Menutup buku…"; buka lagi → "Membuka kembali siklus…" | toast + alasan |

- [x] Terapkan ketujuh berkas. Confetti tetap hanya saat milestone terlewati.
- [x] `CreateMonthDialog.tsx`: toast peringatan "Gaji belum menutup semua pos" tetap toast kedua yang terpisah.
- [x] `DataExportPanel.tsx`: toast sukses baru muncul setelah berkas benar-benar dibuat di browser, bukan saat server selesai menjawab.
- [x] Verifikasi: typecheck, lint, unit test.

---

### [x] Fase 4 — Login, Daftar, Logout, Onboarding (5 aksi)
> Delegasi: worker

| Berkas | Aksi → teks loading | Saat gagal |
|---|---|---|
| `login/page.tsx` | masuk → "Memeriksa akun…" | toast + alasan, pesan merah per kolom tetap |
| `register/page.tsx` | daftar → "Mendaftarkan akun…" | toast "Pendaftaran belum selesai" + alasan, pesan merah per kolom tetap |
| `AppHeader.tsx` | logout → "Keluar dari akun…" | toast + alasan, tombol aktif lagi |
| `use-onboarding-wizard.ts` | selesai → "Menyimpan konfigurasi…"; lewati → "Melewati setup…" | pesan merah + toast singkat |

- [x] Terapkan keempat berkas. `broadcastLogout()` tetap hanya dipanggil setelah logout sukses.
- [x] Onboarding memakai pesan K4 (Muat ulang), bukan "coba lagi": bila yang pertama ternyata sudah tersimpan, pengulangan dijawab sukses padahal isian barunya dibuang (temuan Worker C).
- [x] Semua `router.push` dan `router.refresh` di berkas ini **tidak diubah**.
- [x] Verifikasi: typecheck, lint, unit test.

---

### [x] Fase 5 — Hapus 24 Refresh Dobel
> Delegasi: tidak

| Dihapus (24) | Jumlah |
|---|---|
| `QuickTransactionDrawer.tsx` | 3 |
| `TransactionSubList.tsx` (setelah hapus sukses, setelah undo sukses) | 2 |
| `LiabilityTrackerCard.tsx` | 4 |
| `WishlistCard.tsx` | 4 |
| `IncomeSection.tsx`, `BudgetCategoryCard.tsx`, `BudgetTemplateManager.tsx` | 2 + 2 + 2 |
| `BudgetCategoryList.tsx`, `EmergencyVaultCard.tsx`, `AllocateWishlistDrawer.tsx`, `FinanceDefaultsPanel.tsx`, `AiMonthlyReviewModal.tsx` | masing-masing 1 |

| Dipertahankan (12) | Alasan |
|---|---|
| `TransactionSubList.tsx` saat undo gagal | Menarik lagi baris yang sempat ditampilkan; aksi yang gagal tidak memperbarui halaman |
| `use-offline-sync.ts` (3) | Dipicu koneksi pulih dan antrean, bukan satu aksi; juga menutup kasus transaksi yang ternyata sudah tersimpan, yaitu jalur sukses yang tidak memanggil `revalidateDashboardRoutes()` |
| `use-auth-sync.ts`, `DashboardErrorBoundary.tsx` | Tidak didahului aksi simpan |
| `login`, `register`, `AppHeader.tsx` (logout), onboarding (2), `CreateMonthDialog.tsx` | Diikuti pindah halaman dan pergantian sesi atau bulan. Jarang dipakai, jadi hematnya kecil dibanding risikonya |

- [x] Hapus 24 panggilan beserta `useRouter` yang jadi tidak terpakai (11 berkas; `TransactionSubList.tsx` masih memakainya).
- [x] Koreksi setelah review: panggilan di `TransactionSubList.tsx` saat undo gagal diganti pemulihan lokal, karena `router.refresh()` saat offline bisa memindahkan browser ke halaman error. Sisa panggilan menjadi **11**.
- [x] Perbarui komentar yang menyebut `router.refresh()` di `AiMonthlyReviewModal.tsx` dan `wishlist-milestone.ts`.
- [x] Test pemindai kode: `router.refresh(` hanya boleh ada di berkas pada daftar izin, dan `toast.loading(` hanya di `action-toast.ts` (R5).
- [x] Cek biaya query sesuai `rules/query-cost.md`: hitung jumlah query satu kali render Dashboard, lalu catat selisih per simpan (dari 2 render menjadi 1). Hasil: satu render Dashboard menjalankan sampai 24 query (dihitung dari kode), jadi sebanyak itu yang dihemat per simpan.
- [x] Verifikasi: typecheck, lint, unit test, build.

---

### [x] Fase 6 — Penutupan
> Delegasi: review silang

- [x] Hitung ulang `git diff --shortstat <commit-awal>..HEAD`, lalu jalankan reviewer A dan B paralel. Temuan valid diperbaiki dengan commit `fix:`.
  - Diff 1.820 baris di 23 berkas → 2 reviewer.
  - Regresi yang diperbaiki: tombol Batal lama masih bisa ditekan saat toast-nya memudar, undo gagal saat offline, judul gagal "belum …" yang bertentangan dengan alasannya (diganti "Tidak bisa …" untuk hapus dan ubah status), pesan koneksi putus saat daftar, kilatan loading saat offline.
  - Bug lama di luar cakupan dicatat di changelog, menunggu keputusan Ken.
- [x] Verifikasi akhir: typecheck, lint, unit test, integration test ke `kenzo_test`, build, audit Tailwind.
- [x] Satu entri `.changelog/`, checkpoint baru di `laporan.md`, dan aturan "aksi simpan wajib lewat `action-toast.ts`" di `.agents/rules/frontend-design.md` §4 (satu tempat saja).
- [x] Status plan menjadi `IMPLEMENTED — AWAITING APPROVAL`, kirim checklist uji manual gabungan.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Ada jalur kode yang lupa menyelesaikan toast loading | Spinner menempel sampai halaman dimuat ulang | Semua lewat helper dengan `finally`; test pemindai melarang `toast.loading` di tempat lain |
| Koneksi putus padahal server sudah menyimpan, lalu pengguna mengulang | Data tercatat dua kali | Pesan K4 dengan tombol Muat ulang; catat pengeluaran dan isi tabungan sudah punya ID anti-dobel |
| Halaman tidak ter-update setelah `router.refresh()` dihapus | Angka lama masih tampil | Ke-24 titik sudah dicocokkan: aksinya memanggil `revalidateDashboardRoutes()` sebelum menjawab sukses. Ken menguji angka berubah di tiap halaman |
| Toast menutupi judul dialog di HP | Sedikit mengganggu selama menunggu | Diterima di K5; dinilai Ken di gate STOP |
| Biaya baca database | Turun: satu render halaman lebih sedikit per simpan | Angka query dicatat di F5 |
| Penulis dan reviewer punya blind spot sama | Bug lolos | Reviewer dari keluarga model berbeda |

---

## 5. Definition of Done

- [x] 35 aksi menampilkan toast loading yang berubah jadi hasil, dan tidak ada spinner yang bisa menempel.
- [x] Koneksi putus tidak lagi mengganti halaman dengan layar error dari form mana pun di plan ini.
- [x] Tinggal 11 panggilan `router.refresh()`, dijaga test.
- [x] Typecheck, lint, unit, integration, dan build PASS tanpa peringatan baru.
- [x] Ken menguji form transaksi di HP (gate STOP) dan menyetujui hasil akhir. Hasil per poin checklist form lain tidak dilaporkan.

---

## 6. Log Eksekusi

| Fase | Pelaksana | Commit | Verifikasi |
|---|---|---|---|
| Penyusunan plan | Lead, Claude `claude-opus-5-6`, 2026-12-25 | - | Read-only; aplikasi mini uji waktu sudah dihapus |
| Approval plan | Ken, 2026-12-25 21:52 WIB ("approve") | - | K3–K7 disetujui sesuai rekomendasi |
| Preflight | Lead | basis `cb33795` | typecheck PASS, lint 0 error / 44 warning, unit 308/91/0 |
| F1 | Lead | `4dee48c` | typecheck PASS, lint 0 error / 44 warning (tanpa warning baru), unit 318/91/0 (10 test baru), build PASS; uji HP menunggu gate STOP |
| Gate STOP lulus | Ken, 2026-12-25 21:56 WIB ("okee lanjut") | - | Lanjut gelombang 2 |
| Penyempurnaan helper | Lead | `43ea9e0` | Opsi `isSafeToRetry`; 11 test helper PASS |
| F2 | Worker Claude `claude-opus-5-6` (effort high), diverifikasi lead | `08ea5dd` | typecheck PASS, lint 44 warning, unit 319/91/0 (di checkout worker) |
| F3 | Worker Claude `claude-opus-5-6` (effort high), diverifikasi lead | `e546eb4` | sama |
| F4 | Worker Claude `claude-opus-5-6` (effort high) + lead (judul gagal daftar, pesan koneksi onboarding) | `ab87fbe` | sama |
| F5 | Lead | `f495814` | typecheck PASS, lint 0 error / 44 warning, unit 321/91/0, build PASS; sisa `router.refresh()` tepat 12 |
| Review silang | 2 reviewer Codex `gpt-6.2-astra` (effort high), read-only | - | A: 1 blocker (bug lama) / 5 major / 2 nit; B: 0 blocker / 5 major / 3 nit |
| Perbaikan review | Lead | `2cb126f` | typecheck PASS, lint 0 error / 44 warning, unit 324/91/0, build PASS, Tailwind 0/0 |
| Verifikasi akhir | Lead, 2026-12-25 | - | integration `kenzo_test` 83 pass / 0 fail (471 detik, pada `f495814`), build PASS |
| Approval | Ken, 2026-12-25 22:14 WIB ("approve") | - | Hasil akhir disetujui |
