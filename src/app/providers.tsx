"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/query-client";
import { VisualViewportSync } from "@/hooks/use-visual-viewport";

/**
 * Root Providers:
 * 1. TanStack QueryClientProvider menggunakan konfigurasi singleton terpusat di src/lib/query-client.ts.
 * 2. NextThemesProvider untuk Dark / Light mode tanpa flicker (FOUC).
 * 3. VisualViewportSync menulis ukuran area layar yang terlihat (di atas keyboard HP) ke
 *    variabel CSS yang dipakai drawer dan dialog (PLANAUDITUI F1, Keputusan K11).
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <NextThemesProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        <VisualViewportSync />
        {children}
      </NextThemesProvider>
    </QueryClientProvider>
  );
}
