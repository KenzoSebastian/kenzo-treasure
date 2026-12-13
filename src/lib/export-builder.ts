import { escapeCsvCell } from "@/lib/csv";
import type {
  BudgetCategory,
  Income,
  Liability,
  Month,
  SavingsAccount,
  SavingsSnapshot,
  Transaction,
  User,
  UserBudgetTemplate,
  Wishlist,
  WishlistAllocation,
} from "@/db/schema";
import type { ExportFilePayload } from "@/types";

export interface ExportBuilderInput {
  dateStamp: string;
  exportedAt: string;
  profile: User | null;
  savingsAccount: SavingsAccount | null;
  savingsSnapshots: SavingsSnapshot[];
  budgetTemplates: UserBudgetTemplate[];
  months: Month[];
  incomes: Income[];
  liabilities: Liability[];
  budgetCategories: BudgetCategory[];
  transactions: Transaction[];
  wishlists: Wishlist[];
  wishlistAllocations: WishlistAllocation[];
}

export function buildJsonBackupPayload(
  params: ExportBuilderInput
): ExportFilePayload {
  const deletedTransactionsCount = params.transactions.filter(
    (t) => t.isDeleted
  ).length;

  const fullBackup = {
    meta: {
      application: "Kenzo Treasury",
      version: "1.1.0",
      exportedAt: params.exportedAt,
      currency: "IDR (Integer)",
      includesDeletedTransactions: true,
      deletedTransactionsCount,
    },
    profile: params.profile,
    savingsAccount: params.savingsAccount,
    savingsSnapshots: params.savingsSnapshots,
    budgetTemplates: params.budgetTemplates,
    months: params.months,
    incomes: params.incomes,
    liabilities: params.liabilities,
    budgetCategories: params.budgetCategories,
    transactions: params.transactions,
    wishlists: params.wishlists,
    wishlistAllocations: params.wishlistAllocations,
  };

  const totalRecords =
    params.savingsSnapshots.length +
    params.budgetTemplates.length +
    params.months.length +
    params.incomes.length +
    params.liabilities.length +
    params.budgetCategories.length +
    params.transactions.length +
    params.wishlists.length +
    params.wishlistAllocations.length;

  return {
    filename: `kenzo-treasury-cadangan-${params.dateStamp}.json`,
    mimeType: "application/json;charset=utf-8",
    content: JSON.stringify(fullBackup, null, 2),
    recordCount: totalRecords,
    exportedAt: params.exportedAt,
  };
}

export function buildCsvExportPayload(params: {
  dateStamp: string;
  exportedAt: string;
  months: Array<Pick<Month, "id" | "name">>;
  budgetCategories: Array<
    Pick<BudgetCategory, "id" | "monthId" | "name" | "group" | "targetBudget">
  >;
  transactions: Array<
    Pick<
      Transaction,
      "id" | "categoryId" | "date" | "description" | "method" | "amount" | "isDeleted"
    >
  >;
}): ExportFilePayload {
  const monthMap = new Map(params.months.map((m) => [m.id, m.name]));
  const categoryMap = new Map(
    params.budgetCategories.map((c) => [
      c.id,
      { name: c.name, group: c.group, monthId: c.monthId },
    ])
  );

  const summaryHeader = [
    "Siklus Bulan",
    "Nama Pos",
    "Kelompok",
    "Target Anggaran (Rp)",
  ].join(",");

  const summaryRows = params.budgetCategories.map((c) =>
    [
      escapeCsvCell(monthMap.get(c.monthId) ?? "-"),
      escapeCsvCell(c.name),
      escapeCsvCell(c.group),
      escapeCsvCell(c.targetBudget),
    ].join(",")
  );

  const txHeaders = [
    "ID Transaksi",
    "Tanggal",
    "Siklus Bulan",
    "Pos Anggaran",
    "Kelompok Pos",
    "Keterangan",
    "Metode Bayar",
    "Nominal (Rp)",
  ].join(",");

  const activeTx = params.transactions.filter((t) => !t.isDeleted);
  const txRows = activeTx.map((tx) => {
    const catInfo = categoryMap.get(tx.categoryId);
    const monthName = catInfo ? monthMap.get(catInfo.monthId) ?? "-" : "-";
    return [
      escapeCsvCell(tx.id),
      escapeCsvCell(tx.date),
      escapeCsvCell(monthName),
      escapeCsvCell(catInfo?.name ?? "-"),
      escapeCsvCell(catInfo?.group ?? "-"),
      escapeCsvCell(tx.description),
      escapeCsvCell(tx.method.toUpperCase()),
      escapeCsvCell(tx.amount),
    ].join(",");
  });

  const content = `\uFEFF# REKAPITULASI POS ANGGARAN KENZO TREASURY\n${summaryHeader}\n${summaryRows.join(
    "\n"
  )}\n\n# LOG TRANSAKSI PENGELUARAN HARIAN\n${txHeaders}\n${txRows.join("\n")}`;

  return {
    filename: `kenzo-treasury-rekap-${params.dateStamp}.csv`,
    mimeType: "text/csv;charset=utf-8",
    content,
    recordCount: params.budgetCategories.length + activeTx.length,
    exportedAt: params.exportedAt,
  };
}
