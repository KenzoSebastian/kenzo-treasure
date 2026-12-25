"use client";

/**
 * Foto barang impian: hook kompresi WebP dan field unggah yang dipakai bersama form Tambah
 * (`WishlistAddDialog`) dan Ubah (`WishlistEditDialog`). Dipindah apa adanya dari
 * `WishlistCard.tsx` (F7); perilaku kompresi dan teks tidak berubah (audit UI No 55).
 */

import * as React from "react";
import { UploadCloud } from "lucide-react";
import { Label } from "@/components/ui/label";
import { compressImageToWebP } from "@/lib/image-compressor";

export type WishlistPhotoState = ReturnType<typeof useWishlistPhotoCompressor>;

/**
 * State foto wishlist + kompresi WebP, dipakai bersama form Tambah dan Ubah agar
 * aturan kompresi (maks. 1200 px, < 200 KB) hanya ditulis sekali.
 *
 * Foto disimpan sebagai DataURL di kolom `wishlists.image_url` (tidak ada unggahan
 * ke Supabase Storage di kode ini), jadi mengganti foto cukup menimpa nilai kolom;
 * foto lama ikut hilang bersama baris lama tanpa berkas yatim di storage.
 */
export function useWishlistPhotoCompressor(onError: (message: string | null) => void) {
  const [photoUrl, setPhotoUrl] = React.useState<string | null>(null);
  const [compressedInfo, setCompressedInfo] = React.useState<string | null>(
    null
  );
  const [isCompressing, setIsCompressing] = React.useState(false);
  // Nomor urut kompresi: hasil kompresi lama yang selesai setelah `reset()` (dialog ditutup
  // lalu dibuka lagi) diabaikan, supaya tidak diam-diam menimpa foto (temuan review).
  const requestIdRef = React.useRef(0);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Kosongkan agar memilih berkas yang sama lagi tetap memicu `onChange`.
    e.target.value = "";
    if (!file) return;

    const requestId = ++requestIdRef.current;
    setIsCompressing(true);
    onError(null);
    try {
      const result = await compressImageToWebP(file, {
        maxDimension: 1200,
        maxSizeBytes: 200 * 1024,
      });
      if (requestId !== requestIdRef.current) return;
      setPhotoUrl(result.dataUrl);
      const kb = (result.sizeBytes / 1024).toFixed(1);
      setCompressedInfo(
        `Teroptimasi ke WebP (${result.width}x${result.height}px • ${kb} KB)`
      );
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      onError(err instanceof Error ? err.message : "Gagal mengompres foto.");
    } finally {
      if (requestId === requestIdRef.current) setIsCompressing(false);
    }
  };

  const reset = (initialUrl: string | null) => {
    requestIdRef.current += 1;
    setIsCompressing(false);
    setPhotoUrl(initialUrl);
    setCompressedInfo(null);
  };

  return { photoUrl, compressedInfo, isCompressing, handleFileChange, reset };
}

interface WishlistPhotoFieldProps {
  id: string;
  label: string;
  photo: WishlistPhotoState;
}

export function WishlistPhotoField({ id, label, photo }: WishlistPhotoFieldProps) {
  const { photoUrl, compressedInfo, isCompressing, handleFileChange } = photo;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <label
        htmlFor={id}
        className="relative flex flex-col items-center justify-center h-36 w-full rounded-xl border border-dashed border-border/80 bg-muted/20 hover:bg-muted/40 cursor-pointer overflow-hidden transition-colors"
      >
        {photoUrl ? (
          <>
            <img
              src={photoUrl}
              alt="Preview Barang Impian"
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-background/85 px-3 py-1.5 text-center text-[11px] font-semibold text-foreground">
              {isCompressing ? "Mengompres ke WebP..." : "Ketuk untuk ganti foto"}
            </span>
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-muted-foreground p-4 text-center">
            <UploadCloud className="size-6" />
            <span className="text-xs font-medium">
              {isCompressing
                ? "Mengompres ke WebP..."
                : "Klik untuk pilih foto barang"}
            </span>
            <span className="text-[10px]">
              Otomatis dioptimasi ke WebP (maks. 1200px, &lt;200KB)
            </span>
          </div>
        )}
        <input
          id={id}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="sr-only"
        />
      </label>
      {compressedInfo && (
        <p className="text-[11px] font-medium text-success tabular-nums">
          {compressedInfo}
        </p>
      )}
    </div>
  );
}
