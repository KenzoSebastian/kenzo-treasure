"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — Data Export & Sovereign Backup Panel (Fase F17 & R1)
 * ==============================================================================
 *
 * ── Kenapa komponen ini ada ───────────────────────────────────────────────────
 *
 * Menyediakan antarmuka kedaulatan data mandiri (Data Sovereignty) dengan
 * 2 tombol unduhan jujur menggunakan ikon Lucide semantik (tanpa emoji literal):
 * 1. `Unduh CSV` (rekap pos anggaran & transaksi aktif dalam format `.csv`)
 * 2. `Cadangan Data (JSON)` (salinan lengkap data akun termasuk snapshot tabungan & transaksi terhapus)
 * Dilengkapi indikator status unduhan yang jelas bagi pengguna.
 */

import * as React from "react";
import {
  Download,
  FileJson,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { exportFinancialData } from "@/actions/export";
import { runWithActionToast } from "@/lib/action-toast";
import type { ExportFormat } from "@/types/ai-review";

interface DataExportPanelProps {
  monthId?: string;
}

export function DataExportPanel(_props: DataExportPanelProps) {
  const [downloadingFormat, setDownloadingFormat] =
    React.useState<ExportFormat | null>(null);
  const [lastDownloaded, setLastDownloaded] = React.useState<{
    format: ExportFormat;
    fileName: string;
    recordCount: number;
  } | null>(null);

  const handleDownload = async (format: ExportFormat) => {
    setDownloadingFormat(format);
    const res = await runWithActionToast({
      loading: "Menyiapkan berkas…",
      isSafeToRetry: true,
      run: async () => {
        const exported = await exportFinancialData(format);
        if (!exported.success) return exported;

        // Datanya sudah diterima: kesalahan di sini berasal dari browser, jadi jangan
        // sampai terlempar ke helper dan terbaca sebagai koneksi putus.
        try {
          const blob = new Blob([exported.data.content], {
            type: exported.data.mimeType,
          });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = exported.data.filename;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          URL.revokeObjectURL(url);
          return exported;
        } catch {
          return {
            success: false,
            error: "Gagal mengunduh berkas ekspor data.",
          };
        }
      },
      success: (data) => ({
        type: "success",
        title: `Berkas "${data.filename}" berhasil diunduh!`,
      }),
      failure: (failed) => ({
        type: "error",
        title: "Berkas belum terunduh",
        description: failed.error,
      }),
    });
    setDownloadingFormat(null);

    if (!res.success) return;
    setLastDownloaded({
      format,
      fileName: res.data.filename,
      recordCount: res.data.recordCount,
    });
  };

  return (
    <Card className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 space-y-5 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-foreground">
              Ekspor &amp; Backup Data
            </h2>
            <p className="text-xs text-muted-foreground">
              Unduh riwayat transaksi dan cadangan data keuangan Anda kapan saja.
            </p>
          </div>
        </div>

        <Badge variant="secondary" className="rounded-full text-[10px] self-start sm:self-auto">
          Data Milik Anda
        </Badge>
      </div>

      {/* 2 Tombol Aksi Unduhan */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <Button
          type="button"
          variant="outline"
          disabled={downloadingFormat !== null}
          onClick={() => handleDownload("csv")}
          className="h-auto min-h-14 py-3.5 px-4 rounded-xl flex flex-col items-start gap-1 text-left justify-center border-border/80 hover:border-foreground/40"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            {downloadingFormat === "csv" ? (
              <Loader2 className="size-4 animate-spin text-primary" />
            ) : (
              <Download className="size-4 text-success" />
            )}
            <span>Unduh CSV</span>
          </div>
          <span className="text-[11px] text-muted-foreground font-normal">
            Rekap pos anggaran dan transaksi aktif (.csv), siap dibuka di spreadsheet
          </span>
        </Button>

        <Button
          type="button"
          variant="outline"
          disabled={downloadingFormat !== null}
          onClick={() => handleDownload("json")}
          className="h-auto min-h-14 py-3.5 px-4 rounded-xl flex flex-col items-start gap-1 text-left justify-center border-border/80 hover:border-foreground/40"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            {downloadingFormat === "json" ? (
              <Loader2 className="size-4 animate-spin text-primary" />
            ) : (
              <FileJson className="size-4 text-warning" />
            )}
            <span>Cadangan Data (JSON)</span>
          </div>
          <span className="text-[11px] text-muted-foreground font-normal">
            Salinan lengkap seluruh data akun termasuk snapshot tabungan &amp; transaksi terhapus (.json)
          </span>
        </Button>
      </div>

      {/* Feedback Status Unduhan */}
      {lastDownloaded && (
        <div
          className="flex items-center justify-between gap-2 rounded-xl border border-success/30 bg-success/10 px-4 py-2.5 text-xs text-success"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-success" />
            <span>
              Unduhan terakhir berhasil:{" "}
              <strong>{lastDownloaded.fileName}</strong>
            </span>
          </div>
          <span className="font-semibold tabular-nums">
            {lastDownloaded.recordCount} Entri Data
          </span>
        </div>
      )}
    </Card>
  );
}
