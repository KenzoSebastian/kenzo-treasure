import * as React from "react";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getJakartaYear } from "@/lib/month-cycle";

interface LandingFooterProps {
  isLoggedIn?: boolean;
}

const FOOTER_LINKS = [
  { label: "Fitur Utama", href: "#fitur" },
  { label: "Cara Kerja", href: "#cara-kerja" },
  { label: "Keamanan", href: "#keamanan" },
  { label: "Perbandingan", href: "#perbandingan" },
  { label: "Tanya Jawab", href: "#faq" },
] as const;

export function LandingFooter({ isLoggedIn = false }: LandingFooterProps) {
  const currentYear = getJakartaYear();
  return (
    <footer className="border-t bg-muted/30">
      {/* Final Conversion CTA Banner */}
      <div className="border-b bg-card">
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-20">
          <h2 className="mx-auto max-w-2xl text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
            Atur Siklus Gajian Berikutnya Lebih Rapi
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Buat akun, tentukan tanggal gajian dan pos wajib Anda, lalu mulai catat pengeluaran
            harian langsung dari ponsel.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              className="min-h-11 w-full px-8 font-semibold whitespace-nowrap sm:w-auto"
            >
              <Link href={isLoggedIn ? "/dashboard" : "/register"}>
                {isLoggedIn ? "Buka Dashboard" : "Mulai Gratis"}
              </Link>
            </Button>
            {!isLoggedIn && (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="min-h-11 w-full px-6 font-semibold whitespace-nowrap sm:w-auto"
              >
                <Link href="/login">Masuk</Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Informasi & Navigasi Footer */}
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          {/* Info Brand */}
          <div className="space-y-3 md:col-span-2">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg border bg-card">
                <Wallet className="size-4 text-primary" aria-hidden="true" />
              </div>
              <span className="text-base font-bold tracking-tight">Kenzo Treasury</span>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Aplikasi keuangan pribadi berbasis siklus gajian untuk mencatat pengeluaran harian,
              mengunci kebutuhan pokok, dan memantau tabungan di Brankas.
            </p>
          </div>

          {/* Navigasi */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Navigasi
            </h3>
            <ul className="space-y-1 text-xs text-muted-foreground sm:text-sm">
              {FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="inline-flex items-center py-1 pointer-coarse:min-h-11 transition-colors hover:text-foreground"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Akses Akun */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Akses Akun
            </h3>
            <ul className="space-y-1 text-xs text-muted-foreground sm:text-sm">
              <li>
                <Link
                  href="/login"
                  className="inline-flex items-center py-1 pointer-coarse:min-h-11 transition-colors hover:text-foreground"
                >
                  Masuk
                </Link>
              </li>
              <li>
                <Link
                  href="/register"
                  className="inline-flex items-center py-1 pointer-coarse:min-h-11 transition-colors hover:text-foreground"
                >
                  Mulai Gratis
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center py-1 pointer-coarse:min-h-11 transition-colors hover:text-foreground"
                >
                  Buka Dashboard
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Copyright */}
        <div className="mt-10 border-t pt-6 text-xs text-muted-foreground">
          <p>Copyright {currentYear} Kenzo Treasury. Seluruh hak cipta dilindungi.</p>
        </div>
      </div>
    </footer>
  );
}
