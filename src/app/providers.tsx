"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { VisualViewportSync } from "@/hooks/use-visual-viewport";

/**
 * Root Providers:
 * 1. NextThemesProvider untuk Dark / Light mode tanpa flicker (FOUC).
 * 2. VisualViewportSync menulis ukuran area layar yang terlihat (di atas keyboard HP) ke
 *    variabel CSS yang dipakai drawer dan dialog (PLANAUDITUI F1, Keputusan K11).
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <VisualViewportSync />
      {children}
    </NextThemesProvider>
  );
}
