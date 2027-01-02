"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { ShapeGrid } from "@/components/ui/shape-grid";

/**
 * Latar belakang interaktif Neo-Brutalist ShapeGrid untuk Hero Section.
 * Seluruh warna diambil dinamis dari CSS variables di `globals.css` (`--border` & `--primary`),
 * sehingga otomatis selaras dengan Light Mode maupun Dark Mode tanpa hardcoded hex.
 * `speed={0}` menahan loop 60fps saat idle sambil tetap merespons hover dan klik.
 */
export function HeroBackground() {
  const { resolvedTheme } = useTheme();
  const [colors, setColors] = React.useState<{
    lineColor: string;
    hoverColor: string;
  } | null>(null);

  React.useEffect(() => {
    const readTokens = () => {
      const styles = getComputedStyle(document.documentElement);
      const lineColor = styles.getPropertyValue("--border").trim();
      const hoverColor = styles.getPropertyValue("--primary").trim();
      if (lineColor && hoverColor) {
        setColors({ lineColor, hoverColor });
      }
    };

    readTokens();
  }, [resolvedTheme]);

  if (!colors) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-75"
    >
      <ShapeGrid
        shape="square"
        direction="diagonal"
        speed={0}
        cellSize={48}
        lineWidth={1}
        lineColor={colors.lineColor}
        hoverColor={colors.hoverColor}
        hoverFillColor={colors.hoverColor}
        fillOpacity={0.14}
        rainbow={false}
        glow={0}
        fade={0.85}
        clickCascade
        intro={false}
      />
    </div>
  );
}
