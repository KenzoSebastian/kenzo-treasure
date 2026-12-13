import * as React from "react";
import {
  ShieldCheck,
  Lock,
  Download,
  WifiOff,
  KeyRound,
  FileCheck2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function SecuritySection() {
  const securityFeatures = [
    {
      icon: Lock,
      title: "Terpisah per Akun Tanpa Pelacak",
      desc: "Setiap baris data terikat ke akun Anda sendiri. Terpisah per akun, tanpa iklan dan pelacak sehingga catatan keuangan tidak bercampur antarpengguna.",
    },
    {
      icon: KeyRound,
      title: "Akses Akun & Koneksi HTTPS",
      desc: "Sesi masuk diamankan lewat autentikasi Supabase dan koneksi HTTPS yang terlindungi saat mengakses aplikasi dari browser komputer maupun ponsel.",
    },
    {
      icon: Download,
      title: "Unduh CSV & Cadangan Data (JSON)",
      desc: "Data milik Anda seutuhnya. Unduh rekap pos anggaran dan transaksi aktif sebagai CSV siap olah, atau unduh Cadangan Data (JSON) lengkap termasuk snapshot tabungan.",
    },
    {
      icon: WifiOff,
      title: "Antrean Offline Saat Sinyal Putus",
      desc: "Catat pengeluaran saat sinyal putus, tersimpan di perangkat dan terkirim otomatis saat online kembali.",
    },
  ];

  return (
    <section id="keamanan" className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="text-center max-w-3xl mx-auto">
          <Badge variant="outline" className="text-xs uppercase tracking-widest font-semibold">
            Privasi & Keamanan
          </Badge>
          <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold tracking-tight">
            Data Keuangan Anda Tetap Menjadi Milik Anda Sendiri
          </h2>
          <p className="mt-4 text-sm sm:text-base text-muted-foreground leading-relaxed">
            Tidak dijual atau dibagikan. Evaluasi AI hanya mengirim ringkasan anggaran ke Google Gemini
            setelah Anda menekan Kirim dengan persetujuan eksplisit.
          </p>
        </div>

        {/* 4 Security Cards */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 gap-6">
          {securityFeatures.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={idx}
                className="brutal-card-interactive rounded-2xl bg-card p-6 sm:p-8 flex items-start gap-4"
              >
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-muted text-foreground">
                  <Icon className="size-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
