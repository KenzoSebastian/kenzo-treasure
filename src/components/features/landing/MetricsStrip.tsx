import * as React from "react";
import { Lock, ListChecks, Shield, WifiOff } from "lucide-react";

const MECHANISMS = [
  {
    icon: Lock,
    label: "Pos Wajib Terkunci",
    title: "Sesuai Tanggal Gajian",
    desc: "Sewa, makan, dan cicilan dialokasikan di awal siklus dari daftar pos rutin Anda.",
  },
  {
    icon: ListChecks,
    label: "Catat 3 Langkah",
    title: "Dari Bawah Layar HP",
    desc: "Pilih pintasan atau ketik nominal di papan angka, pilih pos belanja, lalu simpan. Tombol Batal muncul 5 detik.",
  },
  {
    icon: Shield,
    label: "Data Terisolasi per Akun",
    title: "Tanpa Iklan & Pelacak",
    desc: "Catatan hanya terikat ke akun Anda. Evaluasi AI hanya dikirim setelah Anda menekan tombol kirim.",
  },
  {
    icon: WifiOff,
    label: "Antrean Offline",
    title: "Tersimpan di Perangkat",
    desc: "Tetap bisa mencatat pengeluaran saat sinyal putus, lalu terkirim otomatis saat koneksi kembali.",
  },
] as const;

export function MetricsStrip() {
  return (
    <section className="border-y bg-muted/40 py-10 sm:py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {MECHANISMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="flex flex-col">
                <div className="mb-2 flex items-center gap-2 text-primary">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    {item.label}
                  </span>
                </div>
                <div className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  {item.title}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
