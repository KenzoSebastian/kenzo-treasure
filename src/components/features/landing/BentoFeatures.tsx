import * as React from "react";
import {
  CalendarDays,
  Coins,
  CreditCard,
  ShieldAlert,
  Target,
  Bot,
} from "lucide-react";
import { cn } from "@/lib/utils";

const FEATURES = [
  {
    icon: CalendarDays,
    title: "Siklus Gajian Mandiri",
    desc: "Atur awal periode mengikuti tanggal gajian (1-31) dengan daftar pos rutin Anda. Saat tutup buku, sisa kas yang belum terpakai dipindahkan ke Tabungan Bebas, dan siklus dapat dibuka kembali jika perlu koreksi.",
    previewLabel: "Alur Siklus",
    previewText: "Tanggal gajian 1-31, Tutup Buku, dan Buka Kembali",
    spanClass: "md:col-span-2 lg:col-span-4",
    surfaceClass: "bg-primary/5",
    previewSurfaceClass: "bg-background/85",
  },
  {
    icon: Coins,
    title: "Pemasukan Tambahan",
    desc: "Gaji pokok mengamankan pos wajib. Bonus atau honor ekstra langsung menambah kuota Uang Bebas dan Tabungan tanpa mengubah batas kebutuhan pokok.",
    previewLabel: "Aturan Alokasi",
    previewText: "Pemasukan tambahan langsung masuk Uang Bebas",
    spanClass: "md:col-span-1 lg:col-span-2",
    surfaceClass: "bg-card",
    previewSurfaceClass: "bg-muted/45",
  },
  {
    icon: CreditCard,
    title: "Cicilan & Bayar Ekstra",
    desc: "Pantau sisa bulan cicilan tiap siklus dan percepat pelunasan lewat Bayar Ekstra dari Uang Bebas. Setelah lunas, pos cicilan tidak dialokasikan lagi di siklus berikutnya.",
    previewLabel: "Hitung Mundur",
    previewText: "Pantau sisa tenor dan percepat pelunasan",
    spanClass: "md:col-span-1 lg:col-span-2",
    surfaceClass: "bg-card",
    previewSurfaceClass: "bg-muted/45",
  },
  {
    icon: ShieldAlert,
    title: "Tolok Ukur Dana Darurat",
    desc: "Lihat berapa bulan biaya hidup yang sudah tertutup oleh saldo Dana Darurat di Brankas, dihitung langsung dari total kebutuhan pokok bulanan Anda.",
    previewLabel: "Ketahanan Dana",
    previewText: "Perbandingan saldo Dana Darurat terhadap biaya pokok bulanan",
    spanClass: "md:col-span-2 lg:col-span-4",
    surfaceClass: "bg-muted/35",
    previewSurfaceClass: "bg-background/85",
  },
  {
    icon: Target,
    title: "Wishlist & Dana Impian",
    desc: "Sisihkan dana bertahap ke kantong Dana Impian untuk barang atau rencana tertentu. Progres tiap target terlihat jelas sebelum Anda membelinya.",
    previewLabel: "Progres Target",
    previewText: "Pisahkan dana impian dari kas belanja harian",
    spanClass: "md:col-span-1 lg:col-span-3",
    surfaceClass: "bg-card",
    previewSurfaceClass: "bg-muted/45",
  },
  {
    icon: Bot,
    title: "Analitik & Evaluasi AI",
    desc: "Periksa tren pemasukan, pengeluaran, dan rasio tabungan di halaman Analitik. Jika butuh ringkasan tambahan, kirim data secara manual ke Google Gemini (maks. 5 kali/hari).",
    previewLabel: "Analitik Lokal & AI Opsional",
    previewText: "Grafik arus kas bulanan dan evaluasi Gemini atas persetujuan Anda",
    spanClass: "md:col-span-1 lg:col-span-3",
    surfaceClass: "bg-primary/5",
    previewSurfaceClass: "bg-background/85",
  },
] as const;

export function BentoFeatures() {
  return (
    <section id="fitur" className="border-t bg-muted/20 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            Fitur Utama
          </p>
          <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">
            Enam Alat Utama untuk Mengelola Siklus Gajian
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Setiap bagian saling terhubung dari alokasi gaji pokok sampai tutup buku, tanpa rumus manual.
          </p>
        </div>

        {/* Bento Grid Asimetris Nyata (grid-flow-dense, 0 celah kosong di sm/md/lg) */}
        <div className="mt-12 grid grid-flow-dense grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-6">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className={cn(
                  "brutal-card flex flex-col justify-between rounded-2xl p-6 sm:p-7",
                  feature.spanClass,
                  feature.surfaceClass
                )}
              >
                <div>
                  <div className="flex size-10 items-center justify-center rounded-lg border bg-background text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-bold tracking-tight text-foreground sm:text-lg">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {feature.desc}
                  </p>
                </div>

                {/* Highlight Mekanisme (wrap natural tanpa truncate) */}
                <div
                  className={cn(
                    "mt-6 rounded-xl p-3.5 text-xs",
                    feature.previewSurfaceClass
                  )}
                >
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {feature.previewLabel}
                  </div>
                  <div className="mt-1 font-semibold leading-snug text-foreground">
                    {feature.previewText}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
