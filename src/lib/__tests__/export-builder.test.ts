import { describe, expect, it } from "bun:test";
import {
  buildCsvExportPayload,
  buildJsonBackupPayload,
} from "@/lib/export-builder";

const now = new Date("2026-12-13T10:00:00.000Z");

describe("export-builder (audit No 16, 29, 51)", () => {
  it("menyertakan savingsSnapshots dan transaksi terhapus lunak pada Cadangan Data (JSON)", () => {
    const payload = buildJsonBackupPayload({
      dateStamp: "2026-12-13",
      exportedAt: now.toISOString(),
      profile: {
        id: "user-1",
        email: "user@example.com",
        fullName: "Pengguna Uji",
        defaultBaseSalary: 5_000_000,
        payday: 25,
        onboardingCompletedAt: now,
        aiReviewCount: 1,
        aiReviewWindowStart: "2026-12-13",
        createdAt: now,
        updatedAt: now,
      },
      savingsAccount: {
        id: "sav-1",
        userId: "user-1",
        balance: 2_000_000,
        emergencyFundBalance: 3_000_000,
        emergencyFundTarget: 15_000_000,
        updatedAt: now,
      },
      savingsSnapshots: [
        {
          id: "snap-1",
          userId: "user-1",
          snapshotDate: "2026-12-13",
          freeSavingsBalance: 2_000_000,
          emergencyFundBalance: 3_000_000,
          totalBalance: 5_000_000,
          deltaAmount: 500_000,
          sourceEvent: "top_up",
          createdAt: now,
        },
      ],
      budgetTemplates: [],
      months: [],
      incomes: [],
      liabilities: [],
      budgetCategories: [],
      transactions: [
        {
          id: "tx-aktif",
          userId: "user-1",
          categoryId: "cat-1",
          amount: 50_000,
          description: "Makan siang",
          method: "qris",
          date: "2026-12-13",
          isDeleted: false,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "tx-hapus",
          userId: "user-1",
          categoryId: "cat-1",
          amount: 25_000,
          description: "Salah catat",
          method: "cash",
          date: "2026-12-13",
          isDeleted: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      wishlists: [],
      wishlistAllocations: [],
    });

    expect(payload.filename).toBe("kenzo-treasury-cadangan-2026-12-13.json");
    expect(payload.mimeType).toBe("application/json;charset=utf-8");
    expect(payload.recordCount).toBe(3);

    const parsed = JSON.parse(payload.content);
    expect(parsed.meta.includesDeletedTransactions).toBe(true);
    expect(parsed.meta.deletedTransactionsCount).toBe(1);
    expect(parsed.savingsSnapshots).toHaveLength(1);
    expect(parsed.savingsSnapshots[0].id).toBe("snap-1");
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions.map((t: { id: string }) => t.id)).toEqual([
      "tx-aktif",
      "tx-hapus",
    ]);
    expect(parsed.transactions[1].isDeleted).toBe(true);
  });

  it("menghasilkan CSV ber-BOM yang aman dari rumus dan mengecualikan transaksi terhapus", () => {
    const payload = buildCsvExportPayload({
      dateStamp: "2026-12-13",
      exportedAt: now.toISOString(),
      months: [{ id: "m-1", name: "Desember 2026" }],
      budgetCategories: [
        {
          id: "cat-1",
          monthId: "m-1",
          name: "+Pos Makan",
          group: "kebutuhan",
          targetBudget: 1_500_000,
        },
      ],
      transactions: [
        {
          id: "tx-1",
          categoryId: "cat-1",
          date: "2026-12-13",
          description: '=HYPERLINK("http://evil.example","klik")',
          method: "qris",
          amount: 45_000,
          isDeleted: false,
        },
        {
          id: "tx-deleted",
          categoryId: "cat-1",
          date: "2026-12-13",
          description: "Tidak boleh masuk CSV",
          method: "cash",
          amount: 10_000,
          isDeleted: true,
        },
      ],
    });

    expect(payload.filename).toBe("kenzo-treasury-rekap-2026-12-13.csv");
    expect(payload.mimeType).toBe("text/csv;charset=utf-8");
    expect(payload.recordCount).toBe(2);
    expect(payload.content.startsWith("\uFEFF")).toBe(true);
    expect(payload.content).toContain("'+Pos Makan,kebutuhan,1500000");
    expect(payload.content).toContain(
      '"\'=HYPERLINK(""http://evil.example"",""klik"")"'
    );
    expect(payload.content).toContain(",QRIS,45000");
    expect(payload.content).not.toContain("Tidak boleh masuk CSV");
  });
});
