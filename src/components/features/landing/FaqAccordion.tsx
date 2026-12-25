import * as React from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";

export function FaqAccordion() {
  const faqs = [
    {
      id: "item-1",
      question: "Apakah aplikasi ini bisa dipasang langsung di layar utama HP?",
      answer:
        "Bisa. Buka situs ini melalui Safari di iOS lalu pilih 'Add to Home Screen', atau melalui Chrome di Android lalu pilih 'Install App'. Ikon aplikasi akan langsung terpasang di layar utama ponsel dan dapat dibuka layaknya aplikasi biasa tanpa perlu mengunduh dari toko aplikasi.",
    },
    {
      id: "item-2",
      question: "Apakah catatan keuangan saya aman dan tidak dibagikan ke pihak lain?",
      answer:
        "Setiap akun terpisah dalam ruang penyimpanan masing-masing dengan koneksi HTTPS dan tanpa iklan atau pelacak. Catatan Anda tidak dijual atau dibagikan untuk promosi. Untuk Evaluasi AI (opsional, maks. 5×/hari), ringkasan anggaran hanya dikirim ke Google Gemini setelah Anda menekan Kirim ke AI. Seperti layanan cloud pada umumnya, pengelola database memiliki akses administratif sistem.",
    },
    {
      id: "item-3",
      question: "Bagaimana jika saya mendapat uang bonus atau honor sampingan?",
      answer:
        "Pemasukan utama dipakai mengamankan pos kebutuhan pokok sesuai template anggaran siklus gajian Anda. Saat Anda mencatat bonus atau honor tambahan, 100% nilainya langsung menambah kuota Uang Bebas / Tabungan tanpa mengubah pos kebutuhan wajib.",
    },
    {
      id: "item-4",
      question: "Bagaimana sistem membantu saya melunasi cicilan tepat waktu?",
      answer:
        "Kenzo Treasury memantau setiap cicilan beserta nominal bulanan dan target pelunasannya. Anda juga bisa mempercepat pelunasan lewat fitur Bayar Ekstra dari Uang Bebas. Begitu cicilan lunas, pos cicilan tersebut tidak dialokasikan lagi pada siklus gajian berikutnya.",
    },
    {
      id: "item-5",
      question: "Bagaimana jika saya keliru mengetik nominal atau perlu koreksi siklus?",
      answer:
        "Setelah menyimpan pengeluaran (baik langsung ke server maupun saat masuk antrean offline), tombol 'Batal' muncul selama 5 detik untuk langsung membatalkan catatan. Anda juga bisa menghapus dan membatalkan hapus di daftar transaksi, atau membuka kembali siklus yang sudah ditutup buku jika ada koreksi.",
    },
    {
      id: "item-6",
      question: "Apakah saya bisa mengunduh riwayat keuangan ke CSV atau JSON?",
      answer:
        "Bisa kapan saja. Buka menu Pengaturan lalu pilih Unduh CSV untuk mengunduh rekap pos anggaran dan transaksi aktif yang siap dibuka di spreadsheet, atau pilih Cadangan Data (JSON) untuk menyimpan salinan lengkap termasuk riwayat snapshot tabungan dan transaksi yang pernah dihapus.",
    },
  ];

  return (
    <section id="faq" className="py-20 sm:py-28">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="text-center max-w-2xl mx-auto">
          <Badge variant="outline" className="text-xs uppercase tracking-widest font-semibold">
            Tanya Jawab
          </Badge>
          <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold tracking-tight">
            Pertanyaan yang Sering Diajukan
          </h2>
          <p className="mt-4 text-sm sm:text-base text-muted-foreground leading-relaxed">
            Semua hal yang perlu Anda ketahui mengenai kepraktisan pencatatan, keamanan data, dan cara kerja Kenzo Treasury.
          </p>
        </div>

        {/* Accordion Component */}
        <div className="mt-12">
          <Accordion type="single" collapsible className="w-full space-y-3">
            {faqs.map((faq) => (
              <AccordionItem
                key={faq.id}
                value={faq.id}
                className="rounded-xl border bg-card px-4 sm:px-6 py-1 shadow-xs not-last:border-b-0"
              >
                <AccordionTrigger className="text-left text-sm sm:text-base font-semibold hover:no-underline py-4 border-none outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-xs sm:text-sm text-muted-foreground leading-relaxed pb-4 pt-1">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
}
