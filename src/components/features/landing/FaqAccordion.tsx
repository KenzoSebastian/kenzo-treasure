import * as React from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQS = [
  {
    id: "item-1",
    question: "Apakah aplikasi ini bisa dipasang langsung di layar utama HP?",
    answer:
      "Bisa. Buka situs ini melalui Safari di iOS lalu pilih 'Add to Home Screen', atau melalui Chrome di Android lalu pilih 'Install App'. Ikon aplikasi langsung terpasang di layar utama ponsel tanpa perlu mengunduh dari toko aplikasi.",
  },
  {
    id: "item-2",
    question: "Apakah catatan keuangan saya aman dan tidak dibagikan ke pihak lain?",
    answer:
      "Setiap akun terpisah dalam ruang penyimpanan masing-masing dengan koneksi HTTPS, bebas iklan, dan tanpa pelacak. Catatan Anda tidak dijual atau dibagikan untuk promosi. Untuk Evaluasi AI (opsional, maks. 5 kali/hari), ringkasan anggaran hanya dikirim ke Google Gemini setelah Anda menekan Kirim ke AI. Seperti layanan cloud pada umumnya, pengelola database memiliki akses administratif sistem.",
  },
  {
    id: "item-3",
    question: "Bagaimana jika saya mendapat bonus atau pemasukan tambahan?",
    answer:
      "Gaji pokok dipakai mengamankan pos kebutuhan wajib sesuai daftar pos rutin siklus gajian Anda. Saat Anda mencatat bonus atau pemasukan tambahan, nilainya langsung menambah kuota Uang Bebas dan Tabungan tanpa mengubah batas kebutuhan pokok.",
  },
  {
    id: "item-4",
    question: "Bagaimana sistem membantu memantau pelunasan cicilan?",
    answer:
      "Kenzo Treasury mencatat setiap cicilan beserta nominal bulanan dan target pelunasannya. Anda juga bisa mempercepat pelunasan lewat fitur Bayar Ekstra dari Uang Bebas. Begitu cicilan lunas, pos cicilan tersebut tidak dialokasikan lagi pada siklus gajian berikutnya.",
  },
  {
    id: "item-5",
    question: "Bagaimana jika saya keliru mengetik nominal atau perlu koreksi siklus?",
    answer:
      "Setelah menyimpan pengeluaran (baik langsung ke server maupun saat masuk antrean offline), tombol 'Batal' muncul selama 5 detik untuk langsung membatalkan catatan. Anda juga bisa menghapus dan membatalkan hapus di daftar transaksi, atau membuka kembali siklus yang sudah ditutup buku bila ada koreksi.",
  },
  {
    id: "item-6",
    question: "Apakah saya bisa mengunduh riwayat keuangan ke CSV atau JSON?",
    answer:
      "Bisa kapan saja. Buka menu Pengaturan lalu pilih Unduh CSV untuk mengunduh rekap pos anggaran dan transaksi aktif yang siap dibuka di spreadsheet, atau pilih Cadangan Data (JSON) untuk menyimpan salinan lengkap termasuk riwayat saldo tabungan dan transaksi yang pernah dihapus.",
  },
] as const;

export function FaqAccordion() {
  return (
    <section id="faq" className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
              Pertanyaan yang Sering Diajukan
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Detail praktis seputar pemasangan di ponsel, isolasi akun, siklus gajian, dan ekspor data.
            </p>
          </div>

          <div className="lg:col-span-8">
            <Accordion type="single" collapsible className="w-full space-y-3">
              {FAQS.map((faq) => (
                <AccordionItem
                  key={faq.id}
                  value={faq.id}
                  className="rounded-xl border bg-card px-4 py-1 shadow-xs sm:px-6"
                >
                  <AccordionTrigger className="rounded-md py-4 text-left text-sm font-semibold hover:no-underline focus-visible:ring-2 focus-visible:ring-ring sm:text-base">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="pt-1 pb-4 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </div>
    </section>
  );
}
