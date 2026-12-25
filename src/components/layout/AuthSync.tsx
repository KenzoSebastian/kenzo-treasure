"use client";

import { useAuthSync } from "@/hooks/use-auth-sync";

/**
 * Komponen klien tanpa tampilan untuk memasang `useAuthSync` di `DashboardLayout`
 * (Server Component tidak bisa memanggil hook). Lihat audit No 60, Keputusan K3.
 */
export function AuthSync() {
  useAuthSync();
  return null;
}
