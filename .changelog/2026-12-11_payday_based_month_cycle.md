---
date: 2026-12-11
time: "20:36 WIB"
timezone: Asia/Jakarta
task: Siklus Bulanan Berdasarkan Tanggal Gajian
prompt: Gajian tanggal 28, tetapi siklus bulan baru dimulai tanggal 1; transaksi tanggal 29-30 yang memakai gaji baru harus masuk siklus mana? Setuju opsi tanggal mulai per siklus, migrasi diizinkan, commit oleh Kenzo.
author: Claude Code
---

# Siklus Bulanan Berdasarkan Tanggal Gajian

**Status:** `COMPLETED ✅ — Approved by Kenzo (2026-12-11 21:14 WIB)`

## Ringkasan Perubahan
1. **Logika tanggal (`src/lib/month-cycle.ts`, `src/lib/queries/month-cycles.ts`):** siklus berjalan dari gajian ke gajian. Gajian 28 Des membuka siklus Januari (28 Des–27 Jan). Fungsi tanggal siklus dipindah dari `financial-calculations.ts`.
2. **Database (`0006_add_payday_cycle.sql`):** `users.payday` (default 1) dan `months.start_date` (boleh kosong = tanggal 1). Siklus lama tidak berubah.
3. **Buat bulan (`createMonthlyCycle`, `CreateMonthDialog`):** tanggal mulai terisi dari jadwal gajian dan bisa digeser maksimal 15 hari. Gaji pokok dicatat pada tanggal mulai siklus.
4. **Batas tanggal transaksi & cicilan:** mengikuti rentang siklus. Hari gajian diterima di siklus lama dan baru. Siklus lama tetap menerima transaksi sampai 7 hari setelah hari gajian selama siklus baru belum dibuat.
5. **UI:** tanggal gajian di Pengaturan, dan rentang siklus di pemilih bulan. Toast simpan konfigurasi tidak lagi merinci nominal.
6. **Kalender Shadcn (`DatePicker`, 20:56 WIB):** ketiga field tanggal (catat pengeluaran, buat bulan, pemasukan tambahan) memakai `Calendar` + `Popover` Shadcn berbahasa Indonesia. Ini juga memperbaiki kalender di drawer Catat Pengeluaran yang tidak bisa ditekan, karena klik ikon bawaan browser tertangkap gestur geser drawer. Tanggal yang akan ditolak server tampil abu-abu di form catat pengeluaran dan buat bulan. Kalender memakai border tanpa bayangan oranye, sama seperti modal.
7. **Tanggal gajian di onboarding (21:13 WIB):** Langkah 1 menanyakan tanggal gajian lewat `PaydayField` yang juga dipakai Pengaturan. Siklus pertama dan tanggal gaji pokoknya mengikuti jadwal gajian, bukan selalu bulan kalender.

## Hasil Verifikasi
- `bun run typecheck`: **PASS**
- `bun test`: **PASS** (154 pass, 21 skip, 0 fail)
- Test integrasi PostgreSQL lokal: **PASS** (19 pass, 0 fail)
- `bun run lint`: **PASS** (0 error)
- Audit kelas Tailwind kanonikal pada berkas UI yang diubah: **PASS** (0 temuan)
- `bun run build` (salinan terpisah, env tiruan): **PASS** (11/11 rute)
- Migrasi `0006` di database asli: **PASS** (2026-12-11 20:35 WIB, atas izin Kenzo). Jumlah baris dan total uang identik sebelum dan sesudah.
- Uji manual UI oleh Kenzo: **NOT RUN**
