import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Wallet, Home, Laptop, PiggyBank } from "lucide-react";
import { HeroBackground } from "@/components/features/landing/HeroBackground";

interface HeroSectionProps {
  isLoggedIn?: boolean;
}

export function HeroSection({ isLoggedIn = false }: HeroSectionProps) {
  return (
    <section className="relative overflow-hidden pb-16 sm:pb-24">
      {/* Hero Intro dengan ShapeGrid interaktif (stack ringkas <= 4 elemen) */}
      <div className="relative w-full pt-12 pb-10 sm:pt-16 sm:pb-12 lg:pt-20">
        <HeroBackground />
        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 text-center">
          <h1 className="mx-auto max-w-5xl text-3xl font-extrabold tracking-tight leading-[1.1] sm:text-5xl lg:text-6xl">
            Atur Anggaran Siklus Gajian{" "}
            <span className="underline decoration-primary/40 underline-offset-8">
              Tanpa Takut Uang Bocor
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Kunci pos kebutuhan wajib di awal siklus gajian, lalu pantau sisa anggaran
            harian langsung dari ponsel Anda.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              className="min-h-11 w-full px-6 font-semibold whitespace-nowrap sm:w-auto"
            >
              <Link href={isLoggedIn ? "/dashboard" : "/register"}>
                {isLoggedIn ? "Buka Dashboard" : "Mulai Gratis"}
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="min-h-11 w-full px-6 font-semibold whitespace-nowrap sm:w-auto"
            >
              <a href="#cara-kerja">Lihat Cara Kerja</a>
            </Button>
          </div>
        </div>
      </div>

      {/* Contoh Tampilan Dashboard */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="brutal-surface rounded-2xl bg-card p-4 sm:p-6">
          {/* Header Mockup */}
          <div className="flex flex-col justify-between gap-3 border-b pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted">
                <Wallet className="size-4 text-primary" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold tracking-tight">
                    Ringkasan Siklus Gajian
                  </span>
                  <Badge
                    variant="outline"
                    className="border-success/30 bg-success/10 text-xs font-semibold text-success"
                  >
                    Aktif
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Periode Gajian (Tgl 25-24)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="text-xs font-medium">
                Contoh Tampilan
              </Badge>
              <Badge variant="outline" className="text-xs font-medium">
                Dana Darurat: 6 Bulan
              </Badge>
            </div>
          </div>

          {/* 3 Ringkasan Angka Siklus */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-muted/30 p-4">
              <span className="text-xs font-medium text-muted-foreground">
                Total Pemasukan Siklus Ini
              </span>
              <div className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                Rp 12.500.000
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Gaji pokok dan pemasukan tambahan
              </p>
            </div>

            <div className="rounded-xl border bg-muted/30 p-4">
              <span className="text-xs font-medium text-muted-foreground">
                Pos Wajib Terkunci
              </span>
              <div className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl">
                Rp 6.200.000
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Kebutuhan pokok dan cicilan berjalan
              </p>
            </div>

            <div className="rounded-xl border border-success/25 bg-success/5 p-4">
              <span className="text-xs font-medium text-success">
                Uang Bebas & Tabungan
              </span>
              <div className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-success sm:text-2xl">
                Rp 6.300.000
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Bertambah otomatis dari pemasukan tambahan
              </p>
            </div>
          </div>

          {/* Daftar Pos Anggaran Preview */}
          <div className="mt-5 space-y-2.5">
            <div className="flex items-center justify-between px-1 text-xs font-medium text-muted-foreground">
              <span>Pos Anggaran Siklus</span>
              <span>Terpakai / Target</span>
            </div>

            {/* Baris 1: Kebutuhan Pokok */}
            <div className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/40 text-foreground">
                  <Home className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <span className="font-semibold text-foreground">
                    Kebutuhan Pokok & Rumah Tangga
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Alokasi wajib bulanan
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="font-medium tabular-nums">
                  Rp 3.500.000 / Rp 3.500.000
                </span>
                <Badge
                  variant="outline"
                  className="border-success/30 text-xs text-success"
                >
                  Aman
                </Badge>
              </div>
            </div>

            {/* Baris 2: Cicilan Laptop Kerja */}
            <div className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/40 text-foreground">
                  <Laptop className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <span className="font-semibold text-foreground">
                    Cicilan Laptop Kerja
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Cicilan ke-8 dari 12, berjalan sesuai jadwal
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="font-medium tabular-nums">
                  Rp 1.250.000 / bln
                </span>
                <Badge variant="outline" className="text-xs text-foreground">
                  Sisa 4 Bln
                </Badge>
              </div>
            </div>

            {/* Baris 3: Uang Bebas & Tabungan */}
            <div className="flex flex-col gap-2 rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                  <PiggyBank className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <span className="font-semibold text-foreground">
                    Uang Bebas & Tabungan
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Alokasi dasar ditambah pemasukan tambahan
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="font-semibold tabular-nums text-foreground">
                  Rp 6.300.000
                </span>
                <Badge className="text-xs">Termasuk Bonus</Badge>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
