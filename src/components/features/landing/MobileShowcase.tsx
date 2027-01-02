import * as React from "react";
import {
  Zap,
  RotateCcw,
  Check,
  CreditCard,
  QrCode,
  Banknote,
  Wifi,
  Signal,
  Fuel,
  ShoppingBag,
  PiggyBank,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

const MOBILE_STEPS = [
  {
    num: "1",
    title: "Formulir nyaman satu tangan",
    desc: "Laci pencatatan muncul dari bawah layar agar tombol utama mudah dijangkau ibu jari saat berdiri di kasir.",
  },
  {
    num: "2",
    title: "Papan angka langsung aktif",
    desc: "Kolom nominal langsung fokus membuka papan ketik angka tanpa perlu beralih dari keyboard huruf.",
  },
  {
    num: "3",
    title: "Tombol Batal selama 5 detik",
    desc: "Keliru mengetik nominal? Tekan Batal yang muncul selama 5 detik setelah simpan, baik online maupun antrean offline.",
  },
] as const;

export function MobileShowcase() {
  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Penjelasan Mekanisme Pencatatan di Ponsel */}
          <div className="space-y-6 lg:col-span-6">
            <p className="text-xs font-bold uppercase tracking-widest text-primary">
              Catat dari Ponsel
            </p>

            <h2 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
              Catat Pengeluaran di Kasir Tanpa Banyak Menu
            </h2>

            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Buka formulir dari bawah layar, ketik nominal dengan papan angka yang
              langsung aktif, pilih pos, lalu simpan.
            </p>

            <div className="space-y-4 pt-2">
              {MOBILE_STEPS.map((step) => (
                <div key={step.num} className="flex items-start gap-3">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted text-xs font-bold tabular-nums text-foreground">
                    {step.num}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Mockup Ponsel CSS Murni (Dekoratif non-interaktif, 0 hardcoded colors) */}
          <div
            aria-hidden="true"
            className="flex justify-center py-4 lg:col-span-6"
          >
            <div className="relative select-none">
              <div className="relative mx-auto w-72 sm:w-80">
                {/* Tombol Hardware Samping */}
                <div className="pointer-events-none absolute -left-1 top-24 h-7 w-1 rounded-l-xs bg-device-button" />
                <div className="pointer-events-none absolute -left-1 top-36 h-11 w-1 rounded-l-xs bg-device-button" />
                <div className="pointer-events-none absolute -left-1 top-48 h-11 w-1 rounded-l-xs bg-device-button" />
                <div className="pointer-events-none absolute -right-1 top-32 h-16 w-1 rounded-r-xs bg-device-button" />

                {/* Chassis Luar Perangkat */}
                <div className="relative rounded-[44px] border-[3px] border-device-bezel bg-device-chassis p-2.5 shadow-xl ring-1 ring-border/40">
                  {/* Layar Dalam */}
                  <div className="relative flex min-h-144 flex-col justify-between overflow-hidden rounded-[36px] border border-device-bezel bg-background p-3.5 pt-2 pb-2.5 text-xs font-sans">
                    {/* Status Bar */}
                    <div className="relative flex h-8 shrink-0 items-center justify-between px-1 text-xs font-semibold text-foreground">
                      <span className="pl-2 text-xs font-bold tracking-tight tabular-nums">
                        09:41
                      </span>

                      <div className="absolute top-1.5 left-1/2 flex h-6 w-24 -translate-x-1/2 items-center justify-between rounded-full bg-device-screen px-2.5">
                        <div className="size-2 rounded-full border border-device-bezel bg-device-chassis" />
                        <div className="flex size-2.5 items-center justify-center rounded-full bg-device-chassis ring-1 ring-device-bezel">
                          <div className="size-1 rounded-full bg-primary/40" />
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pr-1.5 text-foreground/80">
                        <Signal className="size-3" />
                        <Wifi className="size-3" />
                        <div className="flex items-center gap-0.5">
                          <div className="flex h-2.5 w-4 items-center rounded-xs border border-foreground/70 p-px">
                            <div className="h-full w-full bg-foreground/90" />
                          </div>
                          <div className="h-1 w-0.5 rounded-r-xs bg-foreground/70" />
                        </div>
                      </div>
                    </div>

                    {/* Isi Contoh Formulir Catat Pengeluaran */}
                    <div className="flex flex-1 flex-col justify-between space-y-3 pt-2">
                      <div className="flex items-center justify-between border-b pb-2">
                        <div>
                          <span className="block text-xs font-bold leading-tight text-foreground">
                            Catat Pengeluaran
                          </span>
                          <span className="text-xs text-muted-foreground">
                            Contoh Tampilan
                          </span>
                        </div>
                        <Badge variant="outline" className="px-2 py-0.5 text-xs font-medium">
                          3 Langkah
                        </Badge>
                      </div>

                      {/* Kolom Nominal */}
                      <div className="rounded-xl border bg-muted/40 p-2.5 text-center">
                        <span className="block text-xs text-muted-foreground">
                          Nominal Transaksi
                        </span>
                        <div className="mt-0.5 text-2xl font-extrabold tracking-tight tabular-nums text-foreground">
                          Rp 35.000
                        </div>
                      </div>

                      {/* Pilihan Pos */}
                      <div>
                        <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                          Pilih Pos Anggaran
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 text-xs">
                          <div className="flex items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary/10 px-2 py-1.5 font-semibold text-foreground">
                            <Fuel className="size-3.5 text-primary" />
                            <span>Bensin</span>
                          </div>
                          <div className="flex items-center justify-center gap-1.5 rounded-lg border bg-muted/30 px-2 py-1.5 text-muted-foreground">
                            <ShoppingBag className="size-3.5" />
                            <span>Belanja</span>
                          </div>
                          <div className="flex items-center justify-center gap-1.5 rounded-lg border bg-muted/30 px-2 py-1.5 text-muted-foreground">
                            <Zap className="size-3.5" />
                            <span>Listrik</span>
                          </div>
                          <div className="flex items-center justify-center gap-1.5 rounded-lg border bg-muted/30 px-2 py-1.5 text-muted-foreground">
                            <PiggyBank className="size-3.5" />
                            <span>Tabungan</span>
                          </div>
                        </div>
                      </div>

                      {/* Metode Pembayaran */}
                      <div>
                        <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                          Metode Pembayaran
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default" className="gap-1 px-2 py-0.5 text-xs">
                            <QrCode className="size-3" /> QRIS
                          </Badge>
                          <Badge variant="outline" className="gap-1 px-2 py-0.5 text-xs">
                            <Banknote className="size-3" /> Tunai
                          </Badge>
                          <Badge variant="outline" className="gap-1 px-2 py-0.5 text-xs">
                            <CreditCard className="size-3" /> Debit
                          </Badge>
                        </div>
                      </div>

                      {/* Pratinjau Tombol Simpan (non-interaktif) */}
                      <div className="flex h-9 w-full items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                        Simpan Transaksi
                      </div>

                      {/* Pratinjau Toast Batal 5 Detik */}
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-success/30 bg-card p-2 text-xs shadow-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Check className="size-3.5 shrink-0 text-success" />
                          <span className="font-medium text-foreground">
                            Tersimpan
                          </span>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 font-bold text-success">
                          <RotateCcw className="size-3" />
                          Batal (5d)
                        </span>
                      </div>
                    </div>

                    {/* Home Indicator */}
                    <div className="mt-1 flex h-4 shrink-0 items-center justify-center">
                      <div className="h-1 w-28 rounded-full bg-foreground/25" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
