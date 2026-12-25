/**
 * Kartu peringatan setup belum lengkap dan banner bulan pertama di Dashboard (dipindah apa adanya
 * dari `page.tsx`, F7). Dirender sebagai Fragment agar kedua kartu tetap anak langsung kontainer
 * `space-y-8` halaman (jarak antarkartu tidak berubah). Tanpa hook, tetap dirender di server.
 */

import Link from "next/link";
import { AlertTriangle, Plus, Settings, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateMonthDialog } from "@/components/features/months";

interface DashboardSetupNoticesProps {
  isSetupIncomplete: boolean;
  /** Jumlah bulan milik pengguna; banner bulan pertama tampil bila 0. */
  monthsCount: number;
  defaultSalary: number;
  payday?: number;
}

export function DashboardSetupNotices({
  isSetupIncomplete,
  monthsCount,
  defaultSalary,
  payday,
}: DashboardSetupNoticesProps) {
  return (
    <>
      {isSetupIncomplete && (
        <div className="rounded-2xl border border-warning/40 bg-warning/5 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-warning">
              <AlertTriangle className="size-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-foreground">
                Setup Keuangan Belum Lengkap
              </h3>
              <p className="text-xs text-muted-foreground max-w-xl leading-relaxed">
                Anda belum mengatur gaji pokok default atau template pos
                anggaran rutin. Lengkapi setup awal agar pembuatan siklus
                bulanan terisi otomatis sesuai profil Anda.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              asChild
              size="sm"
              className="h-9 px-3.5 rounded-xl text-xs font-semibold gap-1.5"
            >
              <Link href="/onboarding">
                <Sparkles className="size-3.5" />
                <span>Lengkapi via Wizard</span>
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 px-3.5 rounded-xl text-xs font-medium gap-1.5"
            >
              <Link href="/dashboard/settings">
                <Settings className="size-3.5" />
                <span>Buka Settings</span>
              </Link>
            </Button>
          </div>
        </div>
      )}

      {monthsCount === 0 && (
        <div className="rounded-2xl border border-dashed border-border/80 p-6 bg-muted/20 text-center space-y-3">
          <div className="mx-auto size-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
            <Sparkles className="size-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground">
              Mulai Siklus Anggaran Pertama Anda
            </h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Belum ada lembar kerja siklus bulanan di database. Klik tombol di
              bawah untuk membuat siklus bulan pertama Anda.
            </p>
          </div>
          <CreateMonthDialog
            defaultBaseSalary={defaultSalary}
            payday={payday}
            trigger={
              <Button
                size="sm"
                className="h-9 px-4 rounded-xl gap-1.5 font-medium"
              >
                <Plus className="size-4" />
                <span>Buat Lembar Bulan Pertama</span>
              </Button>
            }
          />
        </div>
      )}
    </>
  );
}
