import * as React from "react";
import { CalendarCheck, Receipt, Layers, CheckCircle2 } from "lucide-react";

const STEPS = [
  {
    step: "01",
    icon: CalendarCheck,
    title: "Buka siklus sesuai tanggal gajian",
    desc: "Buat siklus baru dari daftar pos rutin Anda. Cicilan yang sudah lunas otomatis tidak dialokasikan pada periode berikutnya.",
  },
  {
    step: "02",
    icon: Receipt,
    title: "Catat pengeluaran harian",
    desc: "Buka formulir Catat Pengeluaran di ponsel, ketik nominal, pilih pos belanja, lalu simpan. Tombol Batal tersedia 5 detik jika keliru.",
  },
  {
    step: "03",
    icon: Layers,
    title: "Catat bonus, cicilan, dan analitik",
    desc: "Masukkan pemasukan tambahan untuk menambah Uang Bebas, percepat pelunasan lewat Bayar Ekstra, dan pantau tren kas di Analitik.",
  },
  {
    step: "04",
    icon: CheckCircle2,
    title: "Tutup buku dan evaluasi opsional",
    desc: "Di akhir siklus, tutup buku untuk memindahkan sisa kas ke Tabungan Bebas. Siklus bisa dibuka kembali bila perlu koreksi, dan Evaluasi AI hanya jalan saat Anda minta.",
  },
] as const;

export function WorkflowSection() {
  return (
    <section id="cara-kerja" className="border-t bg-muted/20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
            Empat Langkah Mengatur Uang per Siklus
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Alur berulang mengikuti tanggal gajian agar posisi kebutuhan wajib, cicilan, dan sisa kas
            selalu jelas hingga tutup buku.
          </p>
        </div>

        {/* 4 Kartu Langkah Statis Bernomor */}
        <ol className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.step}
                className="brutal-card flex flex-col rounded-2xl bg-card p-6"
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-2xl font-black tracking-tight tabular-nums text-primary/80">
                    {item.step}
                  </span>
                  <div className="flex size-9 items-center justify-center rounded-lg border bg-muted text-foreground">
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                </div>
                <h3 className="text-base font-bold tracking-tight text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {item.desc}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
