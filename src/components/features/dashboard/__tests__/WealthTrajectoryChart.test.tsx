/// <reference types="bun-types" />
import { describe, expect, it, mock } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";

// Mock next/navigation
mock.module("next/navigation", () => ({
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    refresh: () => {},
    back: () => {},
  }),
}));

import {
  WealthTrajectoryChart,
  WealthChartCustomTooltip,
} from "../WealthTrajectoryChart";
import { WealthHeroCard } from "../WealthHeroCard";
import { CashflowCockpitCard } from "../CashflowCockpitCard";
import type { SavingsVaultSummary } from "@/types/savings";
import type {
  AllTimeframeSnapshots,
  WealthSnapshotPoint,
} from "@/types/savings-snapshots";

const mockSnapshots: AllTimeframeSnapshots = {
  daily: [
    {
      date: "2026-11-01",
      label: "01 Nov",
      freeSavings: 4_000_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_000_000,
      delta: 0,
    },
    {
      date: "2026-11-15",
      label: "15 Nov",
      freeSavings: 4_500_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_500_000,
      delta: 500_000,
    },
  ],
  weekly: [
    {
      date: "2026-11-03",
      label: "W45",
      freeSavings: 4_000_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_000_000,
      delta: 0,
    },
    {
      date: "2026-11-10",
      label: "W46",
      freeSavings: 4_500_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_500_000,
      delta: 500_000,
    },
  ],
  monthly: [
    {
      date: "2026-10-01",
      label: "Okt",
      freeSavings: 4_000_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_000_000,
      delta: 0,
    },
    {
      date: "2026-11-01",
      label: "Nov",
      freeSavings: 4_500_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_500_000,
      delta: 500_000,
    },
  ],
  yearly: [
    {
      date: "2025-01-01",
      label: "2025",
      freeSavings: 2_000_000,
      emergencyFund: 3_000_000,
      wishlistSavings: 0,
      totalWealth: 5_000_000,
      delta: 0,
    },
    {
      date: "2026-01-01",
      label: "2026",
      freeSavings: 4_500_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 0,
      totalWealth: 9_500_000,
      delta: 4_500_000,
    },
  ],
};

const mockVault: SavingsVaultSummary = {
  id: "vault-test-1",
  userId: "user-test-1",
  freeSavingsBalance: 4_500_000,
  emergencyFundBalance: 5_000_000,
  wishlistSavingsBalance: 0,
  emergencyFundTarget: 15_000_000,
  totalVaultBalance: 9_500_000,
  percentageOfTarget: 33,
  isTargetReached: false,
  safetyMonths: 3.5,
  monthlyFixedExpense: 1_420_000,
  updatedAt: new Date(),
};

function stripHtmlComments(str: string): string {
  return str.replace(/<!--.*?-->/g, "");
}

describe("WealthTrajectoryChart (Interactive Recharts)", () => {
  it("renders SSR chart component with controls and labels cleanly", () => {
    const rawHtml = renderToString(
      <WealthTrajectoryChart
        snapshotsByTimeframe={mockSnapshots}
        initialTimeframe="monthly"
      />
    );
    const html = stripHtmlComments(rawHtml);

    // Verifikasi kontrol timeframe (bahasa Indonesia)
    expect(html).toContain("30 Hari");
    expect(html).toContain("30H");
    expect(html).toContain("12 Minggu");
    expect(html).toContain("12Mgg");
    expect(html).toContain("12 Bulan");
    expect(html).toContain("12Bln");
    expect(html).toContain("3 Tahun");
    expect(html).toContain("3Thn");

    // Verifikasi mode toggle & instruksi singkat
    expect(html).toContain("Garis");
    expect(html).toContain("Batang");
    expect(html).toContain(
      "Sentuh atau arahkan kursor ke grafik untuk detail saldo."
    );
    expect(html).not.toContain("Sumbu Y:");

    // Invarian Tipografi: zero monospace
    const forbiddenMono = ["font", "mono"].join("-");
    expect(html).not.toContain(forbiddenMono);
  });

  it("renders informative empty state when no wealth history exists", () => {
    const emptySnapshots: AllTimeframeSnapshots = {
      daily: [],
      weekly: [],
      monthly: [],
      yearly: [],
    };
    const rawHtml = renderToString(
      <WealthTrajectoryChart
        snapshotsByTimeframe={emptySnapshots}
        initialTimeframe="monthly"
      />
    );
    const html = stripHtmlComments(rawHtml);

    expect(html).toContain("Belum ada data riwayat simpanan");
    expect(html).toContain("Grafik akan terisi otomatis");
  });
});

describe("WealthHeroCard (Full-Width Tier 1 Hero)", () => {
  it("renders total vault balance, safety months, sub-vault inset chips, and trajectory chart", () => {
    const rawHtml = renderToString(
      <WealthHeroCard
        vault={mockVault}
        snapshotsByTimeframe={mockSnapshots}
      />
    );
    const html = stripHtmlComments(rawHtml);

    // 1. Headline Saldo & Subteks Opsi B
    expect(html).toContain("Total Brankas Simpanan");
    expect(html).toContain("Tabungan bebas, dana darurat &amp; dana impian");
    expect(html).toContain("Rp 9.500.000");
    expect(html).toContain(
      "Dana terkumpul di Brankas, di luar kas belanja bulan berjalan."
    );

    // 2. Safety Months Badge & Action Link
    expect(html).toContain("Dana Darurat 3,5 Bln");
    expect(html).toContain("Detail Brankas");

    // 3. Sub-Vault Inset Chips (tanpa badge dekoratif Likuid/Wishlist)
    expect(html).toContain("Tabungan Bebas");
    expect(html).toContain("Rp 4.500.000");
    expect(html).not.toContain("Likuid");

    expect(html).toContain("Dana Darurat");
    expect(html).toContain("Rp 5.000.000");
    expect(html).toContain("33% Target");

    expect(html).toContain("Dana Impian");
    expect(html).toContain("Rp 0");
    expect(html).not.toContain(">Wishlist<");

    // 4. Invarian Tipografi
    expect(html).toContain("tabular-nums");
    const forbiddenMono = ["font", "mono"].join("-");
    expect(html).not.toContain(forbiddenMono);
  });

  it("renders all 3 non-zero savings pockets summing to Total Simpanan without monospace", () => {
    const threePocketVault: SavingsVaultSummary = {
      ...mockVault,
      freeSavingsBalance: 4_500_000,
      emergencyFundBalance: 5_000_000,
      wishlistSavingsBalance: 1_250_000,
      totalVaultBalance: 10_750_000,
    };

    const rawHtml = renderToString(
      <WealthHeroCard
        vault={threePocketVault}
        snapshotsByTimeframe={mockSnapshots}
      />
    );
    const html = stripHtmlComments(rawHtml);

    expect(html).toContain("Tabungan bebas, dana darurat &amp; dana impian");
    expect(html).toContain("Rp 10.750.000");

    expect(html).toContain("Tabungan Bebas");
    expect(html).toContain("Rp 4.500.000");
    expect(html).not.toContain("Likuid");

    expect(html).toContain("Dana Darurat");
    expect(html).toContain("Rp 5.000.000");

    expect(html).toContain("Dana Impian");
    expect(html).toContain("Rp 1.250.000");
    expect(html).not.toContain(">Wishlist<");

    expect(html).toContain("tabular-nums");
    const forbiddenMono = ["font", "mono"].join("-");
    expect(html).not.toContain(forbiddenMono);
  });

  it("R3 Opsi B: shows open month remaining cash hint without altering vault headline", () => {
    const rawHtml = renderToString(
      <WealthHeroCard
        vault={mockVault}
        snapshotsByTimeframe={mockSnapshots}
        openMonthRemainingCash={1_500_000}
      />
    );
    const html = stripHtmlComments(rawHtml);

    // Headline tetap totalVaultBalance (Rp 9.500.000), bukan 11.000.000
    expect(html).toContain("Rp 9.500.000");
    expect(html).not.toContain("Rp 11.000.000");
    expect(html).toContain(
      "Sisa kas bulan ini (+Rp 1.500.000) masuk ke Tabungan Bebas saat Tutup Buku."
    );
  });

  it("R3 Opsi B: hides remaining cash hint when undefined, zero, or negative", () => {
    for (const value of [undefined, 0, -500_000]) {
      const html = stripHtmlComments(
        renderToString(
          <WealthHeroCard
            vault={mockVault}
            snapshotsByTimeframe={mockSnapshots}
            openMonthRemainingCash={value}
          />
        )
      );
      expect(html).not.toContain("Sisa kas bulan ini");
    }
  });
});

describe("WealthChartCustomTooltip (3-Pocket Breakdown)", () => {
  it("renders Tabungan Bebas, Dana Darurat, and Dana Impian summing to Total Simpanan without monospace", () => {
    const point: WealthSnapshotPoint = {
      date: "2026-11-15",
      label: "15 Nov",
      freeSavings: 4_500_000,
      emergencyFund: 5_000_000,
      wishlistSavings: 1_250_000,
      totalWealth: 10_750_000,
      delta: 0,
    };

    const rawHtml = renderToString(
      <WealthChartCustomTooltip
        active={true}
        payload={[
          {
            graphicalItemId: "wealth-total",
            payload: point,
            value: point.totalWealth,
            name: "totalWealth",
            dataKey: "totalWealth",
          },
        ]}
      />
    );
    const html = stripHtmlComments(rawHtml);

    expect(html).toContain("15 Nov");
    expect(html).toContain("2026-11-15");
    expect(html).toContain("Tabungan Bebas:");
    expect(html).toContain("Rp 4.500.000");
    expect(html).toContain("Dana Darurat:");
    expect(html).toContain("Rp 5.000.000");
    expect(html).toContain("Dana Impian:");
    expect(html).toContain("Rp 1.250.000");
    expect(html).toContain("Total Simpanan:");
    expect(html).toContain("Rp 10.750.000");

    // Urutan: Dana Darurat -> Dana Impian -> Total Simpanan
    expect(html.indexOf("Dana Darurat:")).toBeLessThan(
      html.indexOf("Dana Impian:")
    );
    expect(html.indexOf("Dana Impian:")).toBeLessThan(
      html.indexOf("Total Simpanan:")
    );

    expect(html).toContain("tabular-nums");
    const forbiddenMono = ["font", "mono"].join("-");
    expect(html).not.toContain(forbiddenMono);
  });

  it("returns empty markup when tooltip is inactive or payload is empty", () => {
    expect(
      renderToString(<WealthChartCustomTooltip active={false} payload={[]} />)
    ).toBe("");
    expect(
      renderToString(<WealthChartCustomTooltip active={true} payload={[]} />)
    ).toBe("");
  });
});

describe("CashflowCockpitCard (Full-Width Tier 2 Overview)", () => {
  it("renders healthy budget status with surplus and Opsi B active cycle subtext", () => {
    const rawHtml = renderToString(
      <CashflowCockpitCard
        monthName="November 2026"
        totalIncome={5_000_000}
        totalSpent={1_932_000}
        remainingCash={3_068_000}
        usageRatio={39}
        baseSalary={5_000_000}
        additionalIncomes={0}
      />
    );
    const html = stripHtmlComments(rawHtml);

    expect(html).toContain("Arus Kas");
    expect(html).toContain("November 2026");
    expect(html).toContain("Aktif");
    expect(html).toContain("Aman");
    expect(html).toContain("Sisa Kas Bulan Ini");
    expect(html).toContain("+Rp 3.068.000");
    expect(html).toContain(
      "Pemasukan dikurangi belanja bulan ini (belum dipindah ke Brankas; sisa akhir masuk saat Tutup Buku)."
    );
    expect(html).toContain("Total Pemasukan");
    expect(html).toContain("Rp 5.000.000");
    expect(html).toContain("Total Belanja");
    expect(html).toContain("Rp 1.932.000");
    expect(html).toContain("Penyerapan Anggaran: 39%");
    expect(html).toContain("Total Pemasukan: Rp 5.000.000");
    expect(html).toContain(
      "Pengeluaran masih di bawah 80% pemasukan bulan ini."
    );

    // Invarian Tipografi
    expect(html).toContain("tabular-nums");
    const forbiddenMono = ["font", "mono"].join("-");
    expect(html).not.toContain(forbiddenMono);
  });

  it("renders closed cycle subtitle and subtext when isClosed is true", () => {
    const html = stripHtmlComments(
      renderToString(
        <CashflowCockpitCard
          monthName="Oktober 2026"
          isClosed={true}
          totalIncome={5_000_000}
          totalSpent={3_000_000}
          remainingCash={2_000_000}
          usageRatio={60}
          baseSalary={5_000_000}
        />
      )
    );

    expect(html).toContain("Sudah Ditutup");
    expect(html).toContain("Sisa akhir siklus yang tercatat pada bulan ini.");
    expect(html).not.toContain("belum dipindah ke Brankas");
  });

  it("renders neutral empty state when hasMonth is false instead of Aktif / Aman", () => {
    const html = stripHtmlComments(
      renderToString(
        <CashflowCockpitCard
          hasMonth={false}
          totalIncome={0}
          totalSpent={0}
          remainingCash={0}
          usageRatio={0}
        />
      )
    );

    expect(html).toContain("Belum Ada Siklus");
    expect(html).toContain("Belum Dimulai");
    expect(html).toContain("Belum ada siklus bulan yang tercatat.");
    expect(html).not.toContain("Pengeluaran masih di bawah 80%");
  });

  it("keeps healthy status below the shared 80% threshold (K4, audit No 41)", () => {
    const html = stripHtmlComments(
      renderToString(
        <CashflowCockpitCard
          monthName="November 2026"
          totalIncome={5_000_000}
          totalSpent={3_750_000}
          remainingCash={1_250_000}
          usageRatio={75}
          baseSalary={5_000_000}
        />
      )
    );

    expect(html).toContain("Aman");
    expect(html).not.toContain("Mendekati Batas");
  });

  it("renders warning status with WCAG AA contrast when budget usage reaches 80%", () => {
    const rawHtml = renderToString(
      <CashflowCockpitCard
        monthName="November 2026"
        totalIncome={5_000_000}
        totalSpent={4_000_000}
        remainingCash={1_000_000}
        usageRatio={80}
        baseSalary={5_000_000}
      />
    );
    const html = stripHtmlComments(rawHtml);

    expect(html).toContain("Mendekati Batas");
    expect(html).toContain("border-warning/40");
    expect(html).toContain("bg-warning/15");
    expect(html).toContain("text-foreground");
    expect(html).toContain("Pengeluaran sudah mencapai 80% pemasukan.");
    expect(html).toContain("+Rp 1.000.000");
  });

  it("renders deficit status when spending exceeds income", () => {
    const rawHtml = renderToString(
      <CashflowCockpitCard
        monthName="November 2026"
        totalIncome={5_000_000}
        totalSpent={5_500_000}
        remainingCash={-500_000}
        usageRatio={110}
        baseSalary={5_000_000}
      />
    );
    const html = stripHtmlComments(rawHtml);

    expect(html).toContain("Defisit");
    expect(html).toContain("border-destructive");
    expect(html).toContain("text-destructive");
    expect(html).toContain("Pengeluaran melebihi total pemasukan bulan ini.");
    expect(html).toContain("-Rp 500.000");
  });
});
