import * as React from "react";
import { Check, X, AlertTriangle } from "lucide-react";

interface ComparisonRow {
  feature: string;
  kenzo: string;
  kenzoOk: boolean | "warn";
  apps: string;
  appsOk: boolean | "warn";
  sheet: string;
  sheetOk: boolean | "warn";
}

const ROWS: ComparisonRow[] = [
  {
    feature: "Formulir pencatatan di ponsel",
    kenzo: "Laci bawah satu tangan, pintasan nominal, dan papan angka khusus",
    kenzoOk: true,
    apps: "Umumnya melewati beberapa menu dan kolom tambahan",
    appsOk: "warn",
    sheet: "Perlu membuka lembar kerja dan memilih sel manual",
    sheetOk: false,
  },
  {
    feature: "Siklus sesuai tanggal gajian",
    kenzo: "Tanggal 1-31 fleksibel, tutup buku, dan buka kembali",
    kenzoOk: true,
    apps: "Umumnya terikat kalender tanggal 1 tiap bulan",
    appsOk: false,
    sheet: "Perlu menyalin sheet dan rumus tiap awal siklus",
    sheetOk: "warn",
  },
  {
    feature: "Pemasukan tambahan & cicilan",
    kenzo: "Bonus langsung ke Uang Bebas; cicilan punya Bayar Ekstra",
    kenzoOk: true,
    apps: "Pemasukan sering tercampur; cicilan seperti tagihan rutin",
    appsOk: false,
    sheet: "Perlu membuat rumus terpisah dan rawan salah edit",
    sheetOk: "warn",
  },
  {
    feature: "Antrean offline di HP",
    kenzo: "Pengeluaran tersimpan di perangkat dan sinkron saat online",
    kenzoOk: true,
    apps: "Bergantung pada koneksi server di sebagian aplikasi",
    appsOk: "warn",
    sheet: "Perlu pengaturan akses offline per dokumen",
    sheetOk: "warn",
  },
  {
    feature: "Tanpa iklan dan tawaran kredit",
    kenzo: "Layar bersih tanpa iklan atau promosi pinjaman",
    kenzoOk: true,
    apps: "Sebagian versi gratis menampilkan iklan atau promo",
    appsOk: false,
    sheet: "Bebas iklan",
    sheetOk: true,
  },
  {
    feature: "Ekspor CSV & cadangan JSON",
    kenzo: "Unduh CSV transaksi dan cadangan JSON lengkap kapan saja",
    kenzoOk: true,
    apps: "Sering dibatasi di paket berbayar",
    appsOk: false,
    sheet: "Dapat diunduh bebas",
    sheetOk: true,
  },
];

function renderStatusIcon(status: boolean | "warn") {
  if (status === true) {
    return (
      <div
        aria-hidden="true"
        className="flex size-5 shrink-0 aspect-square items-center justify-center rounded-full bg-success/15 p-px text-success"
      >
        <Check className="size-3 shrink-0" strokeWidth={2.5} />
      </div>
    );
  }
  if (status === "warn") {
    return (
      <div
        aria-hidden="true"
        className="flex size-5 shrink-0 aspect-square items-center justify-center rounded-full bg-warning/15 p-px text-warning"
      >
        <AlertTriangle className="size-3 shrink-0" strokeWidth={2.5} />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex size-5 shrink-0 aspect-square items-center justify-center rounded-full bg-destructive/15 p-px text-destructive"
    >
      <X className="size-3 shrink-0" strokeWidth={2.5} />
    </div>
  );
}

export function ComparisonTable() {
  return (
    <section id="perbandingan" className="border-t bg-muted/20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
            Perbandingan Mekanisme Pencatatan
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Ringkasan perbedaan alur kerja Kenzo Treasury dibanding aplikasi pencatat keuangan umum
            dan spreadsheet manual.
          </p>
        </div>

        {/* Tabel dengan scroll horizontal lokal terkalibrasi (min-w-170, total kolom 100%) */}
        <div className="brutal-surface mt-12 overflow-x-auto rounded-2xl bg-card">
          <table className="min-w-170 w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th scope="col" className="w-[28%] px-4 py-4 font-bold text-foreground sm:px-6">
                  Mekanisme
                </th>
                <th
                  scope="col"
                  className="w-[24%] border-x border-primary/20 bg-primary/5 px-4 py-4 font-extrabold text-foreground sm:px-6"
                >
                  Kenzo Treasury
                </th>
                <th
                  scope="col"
                  className="w-[24%] px-4 py-4 font-medium text-muted-foreground sm:px-6"
                >
                  Aplikasi Keuangan Umum
                </th>
                <th
                  scope="col"
                  className="w-[24%] px-4 py-4 font-medium text-muted-foreground sm:px-6"
                >
                  Spreadsheet Manual
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ROWS.map((row) => (
                <tr key={row.feature} className="transition-colors hover:bg-muted/20">
                  <th scope="row" className="px-4 py-3.5 font-medium text-foreground sm:px-6">
                    {row.feature}
                  </th>
                  <td className="border-x border-primary/20 bg-primary/5 px-4 py-3.5 font-semibold sm:px-6">
                    <div className="flex items-start gap-2">
                      {renderStatusIcon(row.kenzoOk)}
                      <span className="text-foreground">{row.kenzo}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground sm:px-6">
                    <div className="flex items-start gap-2">
                      {renderStatusIcon(row.appsOk)}
                      <span>{row.apps}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground sm:px-6">
                    <div className="flex items-start gap-2">
                      {renderStatusIcon(row.sheetOk)}
                      <span>{row.sheet}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
