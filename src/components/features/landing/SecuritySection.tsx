import * as React from "react";
import { Lock, Download, WifiOff, KeyRound } from "lucide-react";

const SECURITY_FEATURES = [
  {
    icon: Lock,
    title: "Terisolasi per Akun Tanpa Pelacak",
    desc: "Setiap baris data terikat langsung ke ID akun Anda dengan aturan akses terpisah, bebas iklan maupun skrip pelacak pihak ketiga.",
  },
  {
    icon: KeyRound,
    title: "Autentikasi Akun & Koneksi HTTPS",
    desc: "Sesi masuk dikelola melalui autentikasi Supabase dengan koneksi HTTPS yang terlindungi di browser komputer maupun ponsel.",
  },
  {
    icon: Download,
    title: "Unduh CSV & Cadangan Data (JSON)",
    desc: "Unduh rekap pos anggaran dan transaksi aktif dalam format CSV siap olah, atau simpan cadangan data JSON lengkap termasuk riwayat saldo tabungan.",
  },
  {
    icon: WifiOff,
    title: "Antrean Offline Saat Sinyal Putus",
    desc: "Saat koneksi terputus, pengeluaran baru tetap tersimpan di perangkat dan terkirim otomatis begitu perangkat kembali online.",
  },
] as const;

export function SecuritySection() {
  return (
    <section id="keamanan" className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
            Data Keuangan Anda Tetap Menjadi Milik Anda Sendiri
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Catatan pribadi tidak dijual atau dibagikan untuk promosi. Evaluasi AI hanya mengirim
            ringkasan anggaran ke Google Gemini setelah Anda menekan tombol kirim.
          </p>
        </div>

        {/* 4 Kartu Privasi & Keamanan (.brutal-card statis) */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {SECURITY_FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="brutal-card flex items-start gap-4 rounded-2xl bg-card p-6 sm:p-8"
              >
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-muted text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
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
