"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { DotGrid } from "@/components/ui/dot-grid";

/**
 * Latar belakang interaktif DotGrid yang tenang untuk halaman Auth (/login & /register).
 * Membaca warna dinamis dari CSS variables di `globals.css` (`--border`, `--sidebar-border`, `--primary`)
 * agar tetap selaras di Light Mode dan Dark Mode tanpa hardcoded hex.
 */
export function AuthBackground() {
  const { resolvedTheme } = useTheme();
  const [colors, setColors] = React.useState<{
    baseColor: string;
    activeColor: string;
  } | null>(null);

  React.useEffect(() => {
    const styles = getComputedStyle(document.documentElement);
    const borderToken = styles.getPropertyValue("--border").trim();
    const sidebarBorderToken = styles.getPropertyValue("--sidebar-border").trim();
    const activeColor = styles.getPropertyValue("--primary").trim();

    // DotGrid WebGL parser menerima hex 3/6 digit; saat Dark Mode --border berupa rgba(),
    // gunakan --sidebar-border (#44403c warm stone) yang berformat hex 6 digit.
    const isHex = (val: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(val);
    const baseColor = isHex(borderToken)
      ? borderToken
      : isHex(sidebarBorderToken)
      ? sidebarBorderToken
      : activeColor;

    if (baseColor && activeColor) {
      setColors({ baseColor, activeColor });
    }
  }, [resolvedTheme]);

  if (!colors) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
    >
      <DotGrid
        shape="square"
        dotSize={3}
        gap={22}
        baseColor={colors.baseColor}
        activeColor={colors.activeColor}
        proximity={110}
        strength={0.35}
        swell={0.3}
        stretch={0.15}
        glow={0}
        fade={0.35}
        opacity={0.75}
        clickShock={false}
        intro={false}
      />
    </div>
  );
}
