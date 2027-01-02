/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";

/**
 * Guard otomatis anti-AI-slop & kualitas UI (PLANANTISLOP R1, R2, R4).
 * Memastikan pola copywriting/UI slop, warna hardcoded, em/en-dash terlihat,
 * `transition-all`, serta bug struktural yang sudah dibenahi tidak muncul kembali.
 */

function listTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__") continue;
      out.push(...listTsxFiles(full));
    } else if (full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "");
}

describe("PLANANTISLOP Guard (R1, R2, R4)", () => {
  const appAndComponentFiles = [
    ...listTsxFiles("src/app"),
    ...listTsxFiles("src/components"),
  ];

  it("R1: nol transition-all di seluruh src/app dan src/components", () => {
    const hits: string[] = [];
    for (const file of appAndComponentFiles) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (/\btransition-all\b/.test(code)) {
        hits.push(file);
      }
    }
    expect(hits).toEqual([]);
  });

  it("R1: nol warna Tailwind mentah atau hex hardcoded di komponen fitur, common, layout, dan halaman", () => {
    const hardcodedColorRe =
      /\b(?:bg|text|border|ring|from|to|via)-(?:emerald|amber|rose|indigo|blue|green|red|neutral|slate|zinc|stone|gray|purple|violet|pink|cyan|teal|lime|yellow|orange|sky|fuchsia)-\d{2,3}\b|\b(?:bg|text|border)-\[#[0-9a-fA-F]{3,8}\]/;
    const targets = [
      ...listTsxFiles("src/app"),
      ...listTsxFiles("src/components/features"),
      ...listTsxFiles("src/components/common"),
      ...listTsxFiles("src/components/layout"),
    ];
    const hits: string[] = [];
    for (const file of targets) {
      const code = stripComments(readFileSync(file, "utf8"));
      const m = code.match(hardcodedColorRe);
      if (m) hits.push(`${file}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });

  it("R1: nol em-dash atau en-dash pada kode/teks UI terlihat (di luar komentar) & formatCycleRange", () => {
    const hits: string[] = [];
    for (const file of appAndComponentFiles) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (/[—–]/.test(code)) {
        hits.push(file);
      }
    }
    const monthCycleCode = stripComments(
      readFileSync("src/lib/month-cycle.ts", "utf8")
    );
    if (/[—–]/.test(monthCycleCode)) {
      hits.push("src/lib/month-cycle.ts");
    }
    expect(hits).toEqual([]);
  });

  it("R1: nol klaim tanpa bukti & jargon AI-slop terlarang di UI serta fallback AI", () => {
    const forbiddenPatterns: Array<[string, RegExp]> = [
      [
        "< 5 Detik",
        /<\s*5\s*detik|di\s+bawah\s+5\s+detik|(?:catat|pengeluaran|transaksi|kasir)[^.\n]{0,40}dalam\s+5\s+detik/i,
      ],
      ["15-30 Detik", /15-30\s*detik|>\s*30\s*detik/i],
      ["Sub-Second Quick Add", /Sub-Second Quick Add/i],
      ["secara atomik", /secara atomik/i],
      ["selebrasi Confetti", /selebrasi Confetti/i],
      ["WebP Auto-Compress", /WebP Auto-Compress/i],
      ["Dynamic Freedom Buffer", /Dynamic Freedom Buffer/i],
      ["Nihil Overbudget", /Nihil Overbudget/i],
      ["Terlunas", /\bTerlunas\b/],
    ];
    const files = [...appAndComponentFiles, "src/lib/ai/gemini.ts"];
    const hits: string[] = [];
    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      for (const [label, re] of forbiddenPatterns) {
        if (re.test(code)) hits.push(`${file} (${label})`);
      }
    }
    const settingsPage = stripComments(
      readFileSync("src/app/(dashboard)/dashboard/settings/page.tsx", "utf8")
    );
    if (/\bExcel\b/i.test(settingsPage)) {
      hits.push("settings/page.tsx (Excel)");
    }
    expect(hits).toEqual([]);
  });

  it("R2 & R4: menjaga invarian kontras Dark Mode, Bento grid-flow-dense, affordance statis, & bug 360px", () => {
    const globalsCss = readFileSync("src/app/globals.css", "utf8");
    expect(globalsCss).toContain("--primary-foreground: #141210");
    expect(globalsCss).toContain('.brutal-card[data-state="overbudget"]');
    expect(globalsCss).toContain("touch-action: manipulation");

    const bento = readFileSync(
      "src/components/features/landing/BentoFeatures.tsx",
      "utf8"
    );
    expect(bento).toContain("grid-flow-dense");
    expect(bento).not.toContain("brutal-card-interactive");

    const staticCardFiles = [
      "src/components/features/landing/WorkflowSection.tsx",
      "src/components/features/landing/SecuritySection.tsx",
      "src/components/features/analytics/AnalyticsKpiGrid.tsx",
      "src/components/features/categories/BudgetCategoryCard.tsx",
      "src/components/features/dashboard/DashboardHubCard.tsx",
      "src/components/features/liabilities/LiabilityItemCard.tsx",
      "src/components/features/wishlists/WishlistCard.tsx",
    ];
    for (const file of staticCardFiles) {
      expect(readFileSync(file, "utf8")).not.toContain("brutal-card-interactive");
    }

    const faq = readFileSync(
      "src/components/features/landing/FaqAccordion.tsx",
      "utf8"
    );
    expect(faq).not.toContain("not-last:border-b-0");

    const exportPanel = readFileSync(
      "src/components/features/settings/DataExportPanel.tsx",
      "utf8"
    );
    expect(exportPanel).toContain("whitespace-normal");

    const themeToggle = readFileSync(
      "src/components/layout/ThemeToggle.tsx",
      "utf8"
    );
    expect(themeToggle).not.toContain("overflow-hidden");

    const appHeader = readFileSync(
      "src/components/layout/AppHeader.tsx",
      "utf8"
    );
    expect(appHeader).not.toContain("M17 5H9.5");
  });
});
