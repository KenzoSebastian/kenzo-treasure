import * as React from "react";
import { XCircle, CheckCircle2, X, Check } from "lucide-react";

const PROBLEMS = [
  {
    title: "Rumus spreadsheet mudah berubah di layar ponsel",
    desc: "Salah sentuh satu sel di layar kecil bisa merusak perhitungan pengeluaran satu siklus penuh.",
  },
  {
    title: "Terlalu banyak langkah untuk mencatat belanja harian",
    desc: "Menu berlapis dan layar yang lambat dibuka saat antre di kasir membuat transaksi sering terlewat.",
  },
  {
    title: "Pemasukan tambahan bercampur dengan biaya wajib",
    desc: "Bonus atau honor sampingan yang digabung ke gaji pokok membuat batas jatah belanja harian sulit dibaca.",
  },
  {
    title: "Cicilan tercatat seperti tagihan rutin tanpa akhir",
    desc: "Tanpa hitungan mundur sisa bulan dan opsi pelunasan ekstra, progres bebas cicilan sulit dipantau.",
  },
  {
    title: "Layar dipenuhi iklan dan tawaran pinjaman",
    desc: "Sebagian aplikasi keuangan gratis menampilkan banner promosi atau penawaran kredit di tengah catatan pribadi.",
  },
] as const;

const APPROACHES = [
  {
    title: "Siklus mengikuti tanggal gajian Anda",
    desc: "Setiap periode dibuat dari daftar pos rutin Anda, dapat ditutup buku di akhir siklus, dan dibuka kembali jika perlu koreksi.",
  },
  {
    title: "Catat pengeluaran dalam 3 langkah",
    desc: "Formulir terbuka dari bawah layar dengan pintasan nominal dan papan angka khusus, plus tombol Batal 5 detik setelah simpan.",
  },
  {
    title: "Pemasukan tambahan langsung masuk Uang Bebas",
    desc: "Bonus atau honor ekstra menambah jatah Uang Bebas dan Tabungan tanpa mengubah alokasi kebutuhan pokok.",
  },
  {
    title: "Pantau sisa cicilan dan Bayar Ekstra",
    desc: "Lihat progres cicilan tiap siklus atau percepat pelunasan via Bayar Ekstra. Setelah lunas, cicilan tidak muncul di siklus berikutnya.",
  },
  {
    title: "Unduh CSV dan cadangan JSON kapan saja",
    desc: "Catatan terisolasi per akun tanpa iklan. Ekspor rekap CSV atau simpan cadangan JSON lengkap termasuk riwayat saldo tabungan.",
  },
] as const;

export function ProblemSolutionSection() {
  return (
    <section id="masalah-solusi" className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
            Kenapa Spreadsheet dan Aplikasi Biasa Sering Ditinggalkan?
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Rumus yang mudah rusak di layar ponsel, formulir yang lambat dibuka saat berbelanja, dan
            batas anggaran yang campur aduk membuat catatan bulanan berhenti di tengah jalan.
          </p>
        </div>

        {/* Side-by-Side Comparison Cards (.brutal-card statis) */}
        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Kolom Kiri: Cara Lama */}
          <div className="brutal-card rounded-2xl bg-card p-6 sm:p-8">
            <div className="flex items-center gap-3 border-b pb-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                <XCircle className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Spreadsheet & Aplikasi Biasa
                </h3>
                <p className="text-xs text-muted-foreground">
                  Hambatan yang sering muncul saat dipakai harian
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              {PROBLEMS.map((item) => (
                <div key={item.title} className="flex items-start gap-3">
                  <div
                    aria-hidden="true"
                    className="mt-0.5 flex size-5 shrink-0 aspect-square items-center justify-center rounded-full bg-destructive/15 p-px text-destructive"
                  >
                    <X className="size-3 shrink-0" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">{item.title}</h4>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Kolom Kanan: Kenzo Treasury */}
          <div className="brutal-card rounded-2xl bg-primary/5 p-6 sm:p-8">
            <div className="flex items-center gap-3 border-b border-primary/20 pb-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success/15 text-success">
                <CheckCircle2 className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Cara Kerja Kenzo Treasury
                </h3>
                <p className="text-xs text-muted-foreground">
                  Pencatatan cepat yang terhubung ke siklus gajian
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              {APPROACHES.map((item) => (
                <div key={item.title} className="flex items-start gap-3">
                  <div
                    aria-hidden="true"
                    className="mt-0.5 flex size-5 shrink-0 aspect-square items-center justify-center rounded-full bg-success/20 p-px text-success"
                  >
                    <Check className="size-3 shrink-0" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">{item.title}</h4>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
