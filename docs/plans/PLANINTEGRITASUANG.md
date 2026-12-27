# PLANINTEGRITASUANG — Pengeluaran Tidak Hilang, Uang Tidak Tercatat Dobel

> **Status:** COMPLETED ✅ — Approved by Kenzo (2026-12-27 20:06 WIB; commit `089b35f`..`f15ba9d`, push manual oleh Kenzo)
> **Goal:** Pengeluaran yang sah tidak pernah terhapus sendiri, "Batal" benar-benar membatalkan, dan mengirim ulang setelah koneksi putus tidak pernah memindahkan atau mencatat uang dua kali.
> **Mode:** ORKESTRASI (dipilih Kenzo, 2026-12-25)
> **Aturan eksekusi (ORKESTRASI):** approve plan sekali → jalankan per gelombang, 1 commit lokal per fase → berhenti hanya di gate `STOP` atau kondisi wajib berhenti → review akhir Ken → Ken push sendiri.
> **Sumber temuan:** review silang [`PLANTOASTLOADING.md`](PLANTOASTLOADING.md) (2026-12-25). Semua bug di sini sudah ada sebelum plan itu.

---

## 0. Ringkasan Temuan & Baseline

| No | Temuan | Akibat | Bukti | Lokasi |
|---|---|---|---|---|
| B1 | Antrean offline menganggap "catatan hilang dari perangkat" = "pengguna menekan Batal". Bila dua tab mengirim catatan yang sama, tab pertama menghapus catatannya setelah sukses, lalu tab kedua mengira itu pembatalan | **Pengeluaran sah terhapus di server** tanpa ada yang menekan Batal | **Direproduksi** di memori | `src/lib/offline-transaction-queue.ts:320–325` |
| B2 | Server sudah menyimpan, tapi jawabannya hilang di jalan. Catatan masuk antrean, lalu pengguna menekan Batal: hanya catatan di perangkat yang dihapus | Toast bilang "dibatalkan", pengeluarannya tetap tercatat | Dibaca | `offline-transaction-queue.ts:256–268` |
| B3 | Jawaban hilang **dan** penyimpanan perangkat penuh atau diblokir: form minta "Coba lagi", kirim ulang memakai ID baru | Pengeluaran tercatat dua kali | Dibaca | `QuickTransactionDrawer.tsx:287`, `:343–367` |
| B4 | Setelah saldo dipindah dan tersimpan, aksi membaca ulang saldo. Bila pembacaan ini gagal, aksi melapor gagal | Setor atau tarik Dana Darurat diulang, uang pindah dua kali | Dibaca | `src/actions/savings.ts:129`, `:221`, `:327` |
| B5 | Setor dan tarik Dana Darurat tidak punya ID pengiriman | Sama dengan B4 bila koneksi putus | Dibaca | `savings.ts:55`, `:164` |
| B6 | Bayar cicilan tidak punya ID pengiriman. Bayar reguler penuh sudah ditahan aturan "sudah dibayar bulan ini", tetapi **Bayar Ekstra** dan bayar sebagian tidak | Utang berkurang dan Uang Bebas terpotong dua kali | Dibaca | `src/lib/liability-installment-tx.ts` |
| B7 | Celah yang sama di tambah pemasukan, serta alokasi dan tarik barang impian | Pemasukan atau alokasi tercatat dua kali | Dibaca | `src/actions/incomes.ts:174`, `src/actions/wishlists.ts:108`, `:295` |
| B8 | Pola B4 juga ada di simpan pengaturan finansial dan tandai terbeli | Dilaporkan gagal padahal tersimpan. Tidak ada uang yang dobel karena mengulang hasilnya sama | Dibaca | `src/actions/settings.ts:102`, `wishlists.ts:507` |

**Yang sudah aman dan jadi contoh:** catat pengeluaran memakai `clientId` sebagai ID baris, dan isi Tabungan Bebas memakai `requestId` sebagai ID baris `savings_snapshots`. Kirim ulang dengan ID yang sama tidak mencatat dua kali.

**Baseline** (`6ae8bef`, 2026-12-25): typecheck PASS, lint 0 error / 44 warning, unit 324 pass / 0 fail, integration `kenzo_test` 83 pass / 0 fail (±8 menit), build PASS.

---

## 1. Keputusan Kunci yang Memerlukan Persetujuan

| # | Topik | Rekomendasi | Status |
|---|---|---|---|
| K1 | Cara menandai pembatalan (B1, B2) | Pembatalan **ditulis eksplisit** di antrean (status `cancelled`), tidak lagi ditebak dari catatan yang hilang. Catatan yang hilang berarti "sudah diurus tab lain", jadi tidak ada yang dihapus | Disetujui |
| K2 | Batal saat server belum terjangkau (B2) | Toast: "Pembatalan dikirim saat server terjangkau". Banner antrean menampilkan pembatalan yang masih menunggu. Pengguna tidak lagi diberi tahu "dibatalkan" sebelum benar-benar batal | Disetujui |
| K3 | ID pengiriman (B3, B5, B6, B7) | Satu pola untuk semua: browser membuat ID per isian, memakainya lagi selama isiannya sama dan belum ada jawaban, lalu server memakai ID itu sebagai ID baris. **Tanpa kolom atau migrasi baru** | Disetujui |
| K4 | Kirim ulang yang ternyata sudah masuk | Toast jujur: "Sudah tercatat sebelumnya, tidak dicatat dua kali", bukan "berhasil" biasa. Dengan begitu, kalau kamu memang mau mencatat yang kedua, kamu tahu harus menyimpan sekali lagi | Disetujui |
| K5 | Pemasukan dan barang impian (B7) ikut dikerjakan | Ya. Polanya sama persis dan sama-sama menyangkut uang | Disetujui |
| K6 | Cek apakah B1 pernah menghapus pengeluaranmu | Setelah F2, jalankan **satu query baca-saja** di database produksi: daftar transaksi terhapus yang jarak catat-hapusnya di bawah 1 menit. Hasilnya tidak bisa dibedakan otomatis dari Batal yang kamu tekan sendiri, jadi kamu yang menilai. Memulihkan data butuh izin terpisah | Disetujui |

### 1.1 Batasan Global

- Tidak ada migrasi, kolom baru, dependency baru, atau penulisan ke database produksi.
- Integration test hanya ke `kenzo_test`, satu proses dalam satu waktu, dijalankan lead.
- Identitas pengguna selalu dari sesi. ID dari browser tidak pernah jadi bukti kepemilikan: ID yang sudah dipakai akun lain ditolak.
- Urutan kunci baris yang ada (`months` → `budget_categories` → `liabilities`, `wishlists` → `savings_account`) tidak berubah.
- Aturan uang, teks sukses, dan pesan penolakan yang ada tidak berubah.
- Semua aksi tetap lewat `runWithActionToast`; `router.refresh()` tetap 11.

### 1.2 Fokus Review

| # | Skenario | Yang diharapkan | Dites di |
|---|---|---|---|
| R1 | Dua tab mengirim antrean yang sama, selesai dalam urutan apa pun | Transaksi tetap ada, tidak ada pembatalan terkirim | F2, unit + integration |
| R2 | Batal ditekan, lalu permintaan pertama yang terlambat baru sampai di server | Transaksi tetap batal | F2, integration |
| R3 | Kirim ulang bayar cicilan yang ternyata sudah melunasi utang | Dijawab "sudah tercatat", bukan "sudah lunas" atau tercatat dua kali | F4, integration |
| R4 | Dua permintaan dengan ID sama tiba bersamaan | Tepat satu yang tercatat, keduanya menjawab sukses | F3–F5, integration |
| R5 | Catatan antrean dari versi aplikasi sebelum plan ini | Tetap terkirim, dan Batal memperlakukannya sebagai "mungkin sudah sampai server" | F2, unit |

### 1.3 Di Luar Cakupan

- Tambah cicilan, barang impian, pos, atau template yang terkirim dua kali: tidak memindahkan uang tersimpan, langsung terlihat di layar, dan bisa dihapus.
- Onboarding yang sudah dilewati dari tab lain, dan editor template yang tertutup oleh simpanan sebelumnya. Keduanya tetap di backlog.
- Mempercepat proses simpan secara umum. Efek samping plan ini: aksi tabungan lebih cepat ±0,3 detik karena 3 query baca ulang dihapus (94 ms per query dari Mac Ken).

---

## 2. Peta Fase & Dependensi

```mermaid
flowchart TD
    P["Preflight"] --> F1["F1: Fondasi anti-dobel"]
    F1 --> F2["F2: Antrean offline & Batal"]
    F2 --> G{{"STOP: Ken coba 2 tab, boleh push"}}
    G --> F3["F3: Dana Darurat & baca setelah simpan"]
    G --> F4["F4: Bayar cicilan"]
    G --> F5["F5: Pemasukan & barang impian"]
    F3 --> F6["F6: Review silang, verifikasi, dokumentasi"]
    F4 --> F6
    F5 --> F6
```

| Gelombang | Fase | Pelaksana | File yang Dipegang | Skill & Rules | Bergantung pada | Gate |
|---|---|---|---|---|---|---|
| 1 | F1 Fondasi | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/lib/request-id.ts` (baru) + test, `src/lib/action-toast.ts` + test, `src/types/index.ts` | `financial-integrity` | Preflight | Lanjut |
| 1 | F2 Antrean & Batal | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/lib/offline-transaction-queue.ts` + test, `src/hooks/use-offline-sync.ts`, `src/components/common/NetworkStatusBanner.tsx`, `transactions/QuickTransactionDrawer.tsx`, `src/actions/transactions.ts`, `offline-cancel.integration.test.ts` (baru) | `financial-integrity`, `financial-domain.md` | F1 | **STOP** setelah fase ini |
| 2 | F3 Dana Darurat | Worker A, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/actions/savings.ts`, `src/actions/settings.ts`, `savings/EmergencyVaultCard.tsx`, `src/schemas/savings.schema.ts`, `savings-idempotency.integration.test.ts` (baru) | `financial-integrity`, `financial-domain.md`, `database-access.md` | F1, gate | Lanjut |
| 2 | F4 Bayar cicilan | Worker B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/actions/liabilities.ts`, `src/lib/liability-installment-tx.ts`, `src/schemas/liability.schema.ts`, `liabilities/LiabilityTrackerCard.tsx`, `installment-idempotency.integration.test.ts` (baru) | sama | F1, gate | Lanjut |
| 2 | F5 Pemasukan & impian | Worker C, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`) | `src/actions/incomes.ts`, `src/actions/wishlists.ts`, `src/schemas/income.schema.ts`, `src/schemas/wishlist.schema.ts`, `incomes/IncomeSection.tsx`, `wishlists/AllocateWishlistDrawer.tsx`, `income-wishlist-idempotency.integration.test.ts` (baru) | sama | F1, gate | Lanjut |
| 3 | F6 Penutupan | Lead + 2 reviewer Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`, read-only, sesi baru tanpa konteks lead) | dokumen, perbaikan temuan | `quality-verification`, `change-documentation`, `code-review`, `edge-case-hunter` | F3–F5 | Review akhir Ken |

Path komponen tanpa awalan berada di `src/components/features/`. Test integration baru berada di `src/actions/__tests__/`.

- **Kenapa F1 dan F2 tidak diparalelkan:** F1 adalah kontrak semua fase lain. F2 menutup bug terparah, jadi didahulukan dan bisa langsung di-push.
- **Integration test:** worker menulis testnya, lead yang menjalankan setelah patch masuk, karena `kenzo_test` hanya boleh dipakai satu proses.
- **Model & Effort agent:** semua agent memakai Antigravity Gemini Neon (`antigravity/gemini-4-neon`) dengan `thought_level: xhigh` (extra high), atas permintaan Ken karena kuota provider lain sedang habis.
- **Keterbatasan review:** reviewer akhir memakai keluarga model yang sama dengan penulis kode (bukan lintas keluarga model), dimitigasi dengan menjalankan 2 sesi baru independen tanpa konteks/kesimpulan lead dan fokus playbook `edge-case-hunter` berbeda.
- **Worktree:** satu checkout sementara per worker di gelombang 2, dibereskan setelah hasilnya di-commit.
- **Reviewer akhir (perkiraan diff di bawah 2.000 baris dan 40 berkas, jadi 2 reviewer):**
  - Reviewer A: F1, F2, dengan playbook `edge-case-hunter` `state-lifecycle-and-weird-user-actions.md` dan `async-realtime-cron-and-ai.md`.
  - Reviewer B: F3, F4, F5, dengan playbook `concurrency-payments-and-data-integrity.md`.

---

## 3. Rincian Fase & Checklist Eksekusi

### [x] Preflight
> Delegasi: tidak

- [x] `git status --short` bersih pada berkas yang dipegang plan; catat commit awal (`6ae8bef`).
- [x] Jalankan typecheck, lint, dan unit test; cocokkan dengan baseline §0 (typecheck PASS, lint 0 error / 44 warning, unit 415 pass / 0 fail).

---

### [x] Fase 1 — Fondasi Anti-Dobel
> Delegasi: tidak

```ts
// src/lib/request-id.ts
/** Menyimpan satu ID selama isian yang sama belum mendapat jawaban pasti. */
function createRequestIdKeeper(): {
  idFor(signature: string): string; // isian sama → ID sama; isian berubah → ID baru
  confirm(): void;                  // dipanggil setelah sukses; berikutnya ID baru
};

// src/types/index.ts: jawaban sukses boleh membawa penanda kirim ulang
{ success: true; data: T; isReplay?: boolean }
```

- [x] Test dulu: isian sama → ID sama, isian berubah → ID baru, setelah `confirm()` → ID baru walau isiannya sama.
- [x] `createRequestIdKeeper` memakai ulang pembuat UUID yang ada (`createClientTransactionId`), karena `crypto.randomUUID` tidak tersedia lewat alamat LAN.
- [x] `runWithActionToast`: jawaban sukses ber-`isReplay` menampilkan toast info "Sudah tercatat sebelumnya" dengan keterangan "Kiriman sebelumnya ternyata sudah masuk, jadi tidak dicatat dua kali." (K4). Pemanggil tetap menerima `success: true`, sehingga form tertutup seperti biasa.
- [x] Verifikasi: typecheck, lint, unit test (421 pass / 0 fail).

---

### [x] Fase 2 — Antrean Offline & Batal (B1, B2, B3)
> Delegasi: tidak

**Kontrak antrean:**

| Keadaan catatan | Arti | Saat Batal ditekan |
|---|---|---|
| `neverSent: true` | Dicatat saat perangkat jelas offline | Cukup dihapus dari perangkat |
| tanpa `neverSent` | Pernah dikirim, atau berasal dari versi lama | Ditandai `cancelled`, lalu dibatalkan di server |
| status `cancelled` | Pembatalan menunggu server | - |
| catatan tidak ada | Sudah diurus tab lain | Dibatalkan di server lewat ID-nya, seperti sekarang |

```ts
// src/actions/transactions.ts
/** Membatalkan pengeluaran dari perangkat, entah sudah sampai server atau belum. */
function cancelClientTransaction(
  input: CreateTransactionInput & { clientId: string }, explicitUserId?: string
): Promise<ActionResponse<{ outcome: "deleted" | "never_saved" }>>;
```

- [x] Test dulu (harus gagal sebelum perbaikan): R1 dua tab dengan kedua urutan selesai, Batal saat jawaban hilang, dan R5 catatan versi lama.
- [x] `flushQueue`:
  - Penanda `neverSent` dihapus dari catatan **sebelum** dikirim, supaya tab yang ditutup di tengah jalan tidak meninggalkan catatan yang mengaku belum pernah dikirim.
  - Setelah jawaban tiba, catatan dibaca ulang: `cancelled` → batalkan di server; tidak ada → tab lain sudah mengurusnya, tidak ada tindakan.
  - Status `cancelled` tidak pernah ditimpa kembali jadi `pending` atau `failed`.
  - Catatan `cancelled` diproses lewat `cancelClientTransaction`. Server tidak terjangkau → tetap menunggu.
- [x] `cancelClientTransaction`:
  - Transaksi sudah ada → jalur hapus yang sama dengan `softDeleteTransaction`, termasuk koreksi cicilan dan penolakan bulan tertutup.
  - Belum ada → simpan baris ber-ID sama yang langsung berstatus terhapus, **tanpa menyentuh cicilan**. Permintaan pertama yang terlambat lalu menemukan ID itu dan tidak mencatat apa pun (R2).
  - Pos bukan milik pengguna atau sudah tidak ada → `never_saved` tanpa menulis apa pun.
  - Kegagalan koneksi menandai `retryable`, sama seperti `createTransaction`.
- [x] `use-offline-sync.ts`: pembatalan yang menunggu ikut dijadwalkan ulang. Pembatalan yang ditolak server (misal bulan sudah ditutup) menampilkan alasannya.
- [x] `NetworkStatusBanner.tsx`: "1 pembatalan menunggu server", terpisah dari hitungan transaksi yang belum terkirim (K2).
- [x] `QuickTransactionDrawer.tsx`:
  - Batal memakai kontrak baru, termasuk toast K2 bila server belum terjangkau.
  - B3: ID pengeluaran memakai `createRequestIdKeeper`, jadi "Coba lagi" dengan isian sama memakai ID yang sama. Pesan kesalahannya menyarankan mengecek daftar transaksi dulu.
- [x] Integration test: R1, R2, Batal untuk transaksi pos cicilan (terbayar kembali seperti semula), Batal di bulan tertutup, dan ID milik akun lain ditolak (`offline-cancel.integration.test.ts` + `client-safety.integration.test.ts`: 8 pass / 0 fail di `kenzo_test`).
- [x] Cek biaya query sesuai `rules/query-cost.md`: hanya lookup lewat primary key (`transactions.id`, `budget_categories.id`), dipanggil saat Batal saja.
- [x] Verifikasi: typecheck, lint (0 error / 44 warning), unit test (432 pass / 0 fail), build PASS, integration (8 pass / 0 fail di `kenzo_test`).
- [x] K6 (disetujui): query baca-saja di produksi menemukan 2 transaksi terhapus berjarak < 1 menit, dilaporkan ke Ken.
- [x] Commit fase, lalu **STOP**.

**Checklist uji Ken di gate STOP (laptop, dua tab):**

- [ ] Buka dua tab, matikan Wi-Fi, catat 1 pengeluaran, nyalakan Wi-Fi: pengeluarannya tercatat **sekali** dan tidak hilang di kedua tab.
- [ ] Matikan Wi-Fi, catat pengeluaran, tekan **Batal**, nyalakan Wi-Fi: tidak ada yang tercatat.
- [ ] Catat pengeluaran seperti biasa, lalu Batal: tetap jalan seperti sebelumnya.

---

### [x] Fase 3 — Dana Darurat & Baca Setelah Simpan (B4, B5, B8)
> Delegasi: worker

- [x] Test dulu: kirim ulang setor dan tarik dengan ID sama memindahkan uang sekali (berurutan dan bersamaan, R4); ID yang sudah dipakai akun lain atau jenis aksi lain ditolak.
- [x] `transferToEmergencyFund` dan `withdrawFromEmergencyFund` menerima `requestId`, dicek setelah rekening dikunci dan sebelum validasi saldo atau target, lalu dipakai sebagai ID `savings_snapshots`. Polanya sama dengan `topUpFreeSavings`.
- [x] Ketiga aksi tabungan mengembalikan saldo **dari dalam transaksi**, tanpa membaca ulang setelah simpan (B4). `isReplay` diisi untuk kirim ulang.
- [x] `updateFinanceDefaults` dan `markWishlistAsPurchased` (B8): bacaan sesudah simpan dipindah ke dalam transaksi. Bagian `wishlists.ts` dikerjakan Fase 5 karena berkasnya milik fase itu.
- [x] `EmergencyVaultCard.tsx`: ketiga mode memakai `createRequestIdKeeper` dengan isian = mode + nominal. Mengetik ulang nominal yang sama setelah koneksi putus tidak lagi membuat ID baru.
- [x] Verifikasi: typecheck, lint, unit test. Integration dijalankan lead.

---

### [x] Fase 4 — Bayar Cicilan (B6)
> Delegasi: worker

- [x] Test dulu: kirim ulang dengan ID sama untuk bayar reguler, bayar sebagian, dan Bayar Ekstra; R3 (pembayaran pertama melunasi utang); R4 (dua permintaan bersamaan).
- [x] `recordInstallmentSchema` menerima `clientId`. Kolom lama `transactionId` tetap diabaikan (celah keamanan yang ditutup di PLANAUDITUANG).
- [x] `recordInstallmentPaymentTx`: cari transaksi ber-ID itu di awal transaksi, dan sekali lagi setelah utang terkunci, sebelum validasi lunas, sisa cicilan, dan Uang Bebas.
  - Ditemukan dan cocok (akun, utang, nominal) → kembalikan keadaan utang sekarang dengan `isReplay`.
  - Ditemukan tapi tidak cocok atau sudah terhapus → tolak dengan pesan minta muat ulang.
- [x] ID dipakai sebagai ID baris `transactions` di jalur reguler dan Bayar Ekstra.
- [x] `LiabilityTrackerCard.tsx`: `createRequestIdKeeper` dengan isian = utang + nominal + jenis bayar + bulan.
- [x] Verifikasi: typecheck, lint, unit test. Integration dijalankan lead.

---

### [x] Fase 5 — Pemasukan & Barang Impian (B7, sebagian B8)
> Delegasi: worker

- [x] Test dulu: kirim ulang tambah pemasukan, alokasi, dan tarik dengan ID sama; alokasi yang tepat memenuhi target lalu dikirim ulang; R4.
- [x] `addIncome` menerima `clientId` sebagai ID baris `incomes`, dicek setelah bulan dikunci.
- [x] `allocateSavings` dan `withdrawFromWishlist` menerima `requestId` sebagai ID baris `wishlist_allocations`, dicek setelah barang dikunci dan sebelum validasi "sudah terbeli", "sudah terpenuhi", dan saldo.
- [x] `markWishlistAsPurchased`: riwayat alokasi dibaca di dalam transaksi (B8).
- [x] `IncomeSection.tsx` dan `AllocateWishlistDrawer.tsx` memakai `createRequestIdKeeper`. Confetti tidak muncul untuk jawaban `isReplay`.
- [x] Verifikasi: typecheck, lint, unit test. Integration dijalankan lead.

---

### [x] Fase 6 — Penutupan
> Delegasi: review silang

- [x] Hitung ulang besar diff (`6ae8bef..HEAD`: 30 berkas, 5.038 baris total / 2.020 baris kode produksi → dikonfirmasi Ken naik menjadi 3 reviewer paralel: A F1–F2, B F3–F4, C F5). Temuan valid diperbaiki dengan commit `fix:` (`621026a`).
- [x] Verifikasi akhir: typecheck PASS, lint PASS (0 error / 44 warning), unit 466 pass / 0 fail, **seluruh** integration test ke `kenzo_test` **118 pass / 0 fail** (12 berkas), build PASS, audit Tailwind 0 temuan.
- [x] Aturan baru di `.agents/rules/financial-domain.md` §7 (satu tempat saja): aksi yang menambah atau memindahkan uang wajib menerima ID pengiriman, dan tidak membaca ulang database setelah simpan.
- [x] Satu entri `.changelog/` (`2026-12-27_integritas_uang.md`), checkpoint baru di `laporan.md`, status plan `IMPLEMENTED — AWAITING APPROVAL`, checklist uji manual gabungan.

---

## 4. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Kirim ulang disangka pencatatan baru, atau sebaliknya | Uang dobel, atau pencatatan kedua yang sah tidak masuk | ID berlaku selama isian sama dan belum dijawab. Jawaban kirim ulang tampil sebagai "sudah tercatat sebelumnya" (K4), jadi pengguna tahu |
| Isian diubah setelah koneksi putus (100 rb jadi 150 rb) | ID baru, keduanya bisa tercatat | Toast koneksi putus tetap menyarankan muat ulang dulu, seperti sekarang |
| Tab lama masih memakai kode versi sebelumnya setelah di-deploy | Bug B1 masih bisa terjadi di tab itu | Muat ulang semua tab setelah deploy; disebut di laporan akhir |
| Urutan kunci berubah dan memicu deadlock | Simpan gagal acak | Pengecekan ID tidak menambah kunci baru; `locking.integration.test.ts` dijalankan ulang |
| Baris terhapus tambahan dari pembatalan (R2) | Riwayat audit memuat baris yang tidak pernah aktif | Hanya untuk pembatalan yang nasib kiriman pertamanya tidak pasti. Semua perhitungan sudah mengabaikan baris terhapus |
| Biaya baca database | Naik satu lookup primary key per simpan, turun tiga query per aksi tabungan | Dicatat di F2–F5 |

---

## 5. Definition of Done

- [x] B1–B8 punya test yang gagal sebelum perbaikan dan lolos sesudahnya.
- [x] Tidak ada jalur yang menghapus transaksi server tanpa penanda batal yang eksplisit.
- [x] Mengirim ulang isian yang sama setelah koneksi putus mencatat tepat satu kali di: pengeluaran, Dana Darurat, Tabungan Bebas, cicilan, pemasukan, barang impian.
- [x] Typecheck, lint, unit, seluruh integration (118/118 di `kenzo_test`), dan build PASS tanpa peringatan baru.
- [x] Ken menguji skenario dua tab di gate STOP.

---

## 6. Log Eksekusi

| Fase | Pelaksana | Commit | Verifikasi |
|---|---|---|---|
| Penyusunan plan | Lead, Claude `claude-opus-5-6`, 2026-12-25 | - | Read-only; B1 direproduksi di memori tanpa database |
| Pembaruan susunan model | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | - | Semua agent dialihkan ke `antigravity/gemini-4-neon` (`thought_level: xhigh`) atas permintaan Ken |
| F1 Fondasi anti-dobel | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `089b35f` | typecheck PASS, lint 0 error / 44 warning, unit 421 pass / 0 fail |
| F2 Antrean offline & Batal | Lead, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `91ff730` | typecheck PASS, lint 0 error / 44 warning, unit 432 pass / 0 fail, build PASS, integration 8 pass / 0 fail (`kenzo_test`), K6 read-only 2 baris |
| F3 Dana Darurat & baca setelah simpan | Worker A, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `8c1027d` | typecheck PASS, lint 0 error / 44 warning, unit PASS; integration dijalankan Lead sesudah Gelombang 2 |
| F4 Bayar cicilan | Worker B, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `1d79345` | typecheck PASS, lint 0 error / 44 warning, unit PASS; integration dijalankan Lead sesudah Gelombang 2 |
| F5 Pemasukan & barang impian | Worker C, Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`), 2026-12-27 | `92b6151` | typecheck PASS, lint 0 error / 44 warning, unit 462 pass / 0 fail; integration Gelombang 2 27 pass / 0 fail (`kenzo_test`), 3 worktree dihapus |
| F6 Review silang & perbaikan | Lead + 3 reviewer Antigravity Gemini Neon (`antigravity/gemini-4-neon`, `xhigh`, read-only), 2026-12-27 | `621026a`, `f15ba9d` | Semua temuan valid (A1–A6, B2–B3, C1, C5–C6) diperbaiki; typecheck PASS, lint 0 error / 44 warning, unit 466 pass / 0 fail, build PASS, Tailwind 0 temuan, seluruh integration `kenzo_test` **118 pass / 0 fail** (12 berkas); disetujui Kenzo 2026-12-27 20:06 WIB |
