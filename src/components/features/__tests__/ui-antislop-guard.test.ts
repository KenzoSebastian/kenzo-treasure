/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";

/**
 * Guard otomatis anti-AI-slop & kualitas UI (PLANANTISLOP R1, R2, R4).
 * Memastikan pola copywriting/UI slop, warna hardcoded, em/en-dash terlihat,
 * `transition-all`, serta bug struktural yang sudah dibenahi tidak muncul kembali.
 */

function listSourceFiles(dir: string, exts: string[] = [".tsx"]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__") continue;
      out.push(...listSourceFiles(full, exts));
    } else if (exts.some((ext) => full.endsWith(ext))) {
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
  const appAndComponentTsxFiles = [
    ...listSourceFiles("src/app", [".tsx"]),
    ...listSourceFiles("src/components", [".tsx"]),
  ];
  const uiAndSchemaSourceFiles = [
    ...listSourceFiles("src/app", [".ts", ".tsx"]),
    ...listSourceFiles("src/components", [".ts", ".tsx"]),
    ...listSourceFiles("src/schemas", [".ts"]),
  ];

  it("R1: nol transition-all di seluruh src/app dan src/components", () => {
    const hits: string[] = [];
    for (const file of appAndComponentTsxFiles) {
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
      ...listSourceFiles("src/app", [".tsx"]),
      ...listSourceFiles("src/components/features", [".tsx"]),
      ...listSourceFiles("src/components/common", [".tsx"]),
      ...listSourceFiles("src/components/layout", [".tsx"]),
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
    for (const file of uiAndSchemaSourceFiles) {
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

  it("R1: nol klaim tanpa bukti, backdrop-blur, animate-in, & jargon AI-slop terlarang di UI serta fallback AI", () => {
    const forbiddenPatterns: Array<[string, RegExp]> = [
      [
        "< 5 Detik",
        /<\s*5\s*detik|di\s+bawah\s+5\s+detik|(?:catat|pengeluaran|transaksi|kasir)[^.\n]{0,40}dalam\s+5\s+detik/i,
      ],
      ["15-30 Detik", /15-30\s*detik|>\s*30\s*detik/i],
      ["papan angka langsung aktif/fokus", /papan\s+angka\s+langsung\s+(?:aktif|fokus)/i],
      ["Sub-Second Quick Add", /Sub-Second Quick Add/i],
      ["secara atomik", /secara atomik/i],
      ["selebrasi Confetti", /selebrasi Confetti/i],
      ["WebP Auto-Compress", /WebP Auto-Compress/i],
      ["Dynamic Freedom Buffer", /Dynamic Freedom Buffer/i],
      ["Nihil Overbudget", /Nihil Overbudget/i],
      ["Sinking Fund", /Sinking\s+Fund/i],
      ["Savings Rate", /Savings\s+Rate/i],
      ["Deterministic Engine", /Deterministic\s+Engine/i],
      ["rapor KPI", /rapor\s+KPI/i],
      ["Terlunas", /\bTerlunas\b/],
    ];
    const files = [...uiAndSchemaSourceFiles, "src/lib/ai/gemini.ts"];
    const hits: string[] = [];
    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      for (const [label, re] of forbiddenPatterns) {
        if (re.test(code)) hits.push(`${file} (${label})`);
      }
    }

    // Pastikan tidak ada klaim ekspor Excel di seluruh halaman & pengaturan
    const exportRelatedFiles = [
      ...listSourceFiles("src/app", [".tsx"]),
      ...listSourceFiles("src/components/features/settings", [".tsx"]),
      ...listSourceFiles("src/components/features/landing", [".tsx"]),
    ];
    for (const file of exportRelatedFiles) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (/\bExcel\b/i.test(code)) {
        hits.push(`${file} (Excel)`);
      }
    }

    // Pastikan tidak ada backdrop-blur di komponen fitur/layout/halaman
    const featureAndLayoutFiles = [
      ...listSourceFiles("src/app", [".tsx"]),
      ...listSourceFiles("src/components/features", [".tsx"]),
      ...listSourceFiles("src/components/layout", [".tsx"]),
    ];
    for (const file of featureAndLayoutFiles) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (/\bbackdrop-blur\b/.test(code)) {
        hits.push(`${file} (backdrop-blur)`);
      }
    }

    expect(hits).toEqual([]);
  });

  it("R2 & R4: menjaga invarian kontras Dark Mode, Bento grid-flow-dense, affordance statis, & bug 360px", () => {
    const globalsCss = stripComments(readFileSync("src/app/globals.css", "utf8"));
    const darkBlockMatch = globalsCss.match(/\.dark\s*\{[\s\S]*?\}/);
    expect(darkBlockMatch).not.toBeNull();
    const darkBlock = darkBlockMatch?.[0] ?? "";
    expect(darkBlock).toContain("--primary-foreground: #141210");
    expect(darkBlock).toContain("--destructive-foreground: #141210");
    expect(globalsCss).toContain('.brutal-card[data-state="overbudget"]');
    expect(globalsCss).toContain("touch-action: manipulation");
    expect(globalsCss).not.toContain("animate-float");

    const bento = stripComments(
      readFileSync("src/components/features/landing/BentoFeatures.tsx", "utf8")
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
      "src/components/features/savings/EmergencyVaultCard.tsx",
      "src/components/features/settings/FinanceDefaultsPanel.tsx",
    ];
    for (const file of staticCardFiles) {
      expect(stripComments(readFileSync(file, "utf8"))).not.toContain(
        "brutal-card-interactive"
      );
    }

    const faq = stripComments(
      readFileSync("src/components/features/landing/FaqAccordion.tsx", "utf8")
    );
    expect(faq).not.toContain("not-last:border-b-0");

    const exportPanel = stripComments(
      readFileSync("src/components/features/settings/DataExportPanel.tsx", "utf8")
    );
    expect((exportPanel.match(/whitespace-normal/g) ?? []).length).toBeGreaterThanOrEqual(2);

    const themeToggle = stripComments(
      readFileSync("src/components/layout/ThemeToggle.tsx", "utf8")
    );
    expect(themeToggle).not.toContain("overflow-hidden");

    const appHeader = stripComments(
      readFileSync("src/components/layout/AppHeader.tsx", "utf8")
    );
    expect(appHeader).not.toContain("M17 5H9.5");
  });
});
