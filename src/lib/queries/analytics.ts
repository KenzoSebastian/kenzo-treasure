/**
 * ==============================================================================
 * Kenzo Treasury — Database Queries: Financial Analytics & Aggregation (Fase B12)
 * ==============================================================================
 */

import { eq, and, asc, desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  months,
  incomes,
  budgetCategories,
  transactions,
} from "@/db/schema";
import {
  calculateDynamicFreedomBuffer,
  calculateNetCashflow,
  calculateSavingsRate,
} from "@/lib/financial-calculations";
import { INDONESIAN_MONTH_NAMES } from "@/lib/month-generator";
import { getJakartaYear } from "@/lib/month-cycle";
import { resolveAuthenticatedUserId } from "./months";
import type {
  ActionResponse,
  SavingsGrowthPoint,
  MonthlyCashflowPoint,
  YearlyComparisonItem,
  CategoryDistributionItem,
  AnalyticsMonthOption,
  AnalyticsDashboardData,
} from "@/types";

const SHORT_MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

/**
 * Target efektif sebuah pos untuk analitik, disamakan dengan Dashboard
 * (`getMonthDetailById` di `./months`) dan cek Bayar Ekstra (audit No 21).
 *
 * Pos `uang_bebas_tabungan` menampung seluruh pemasukan non-gaji pokok (bonus,
 * `isBaseSalary = false`) lewat `calculateDynamicFreedomBuffer`. Tanpa ini, analitik
 * membagi terpakai dengan target dasar saja, sehingga Uang Bebas 1 jt + bonus 3 jt
 * yang terpakai 2 jt tampil 200% di Analitik padahal Dashboard menampilkan 50%.
 *
 * Buffer hanya diterapkan saat bonus > 0, persis seperti Dashboard, agar target tanpa
 * bonus tetap identik dengan nilai mentah di database.
 */
export function resolveAnalyticsCategoryTarget(
  group: CategoryDistributionItem["group"],
  targetBudget: number,
  additionalIncomesSum: number
): number {
  if (group === "uang_bebas_tabungan" && additionalIncomesSum > 0) {
    return calculateDynamicFreedomBuffer(targetBudget, additionalIncomesSum);
  }
  return targetBudget;
}

/**
 * Jumlah pemasukan non-gaji pokok (`isBaseSalary = false`) per `monthId`, milik `userId`.
 * Bulan tanpa bonus tidak muncul di map (dibaca sebagai 0).
 */
async function getAdditionalIncomesByMonth(
  userId: string,
  monthIds: string[]
): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  if (monthIds.length === 0) return sums;

  const rows = await db
    .select({ monthId: incomes.monthId, amount: incomes.amount })
    .from(incomes)
    .where(
      and(
        eq(incomes.userId, userId),
        eq(incomes.isBaseSalary, false),
        inArray(incomes.monthId, monthIds)
      )
    );

  for (const row of rows) {
    sums.set(row.monthId, (sums.get(row.monthId) ?? 0) + row.amount);
  }
  return sums;
}

/**
 * Mengambil tren pertumbuhan tabungan bulanan (akumulasi net savings) dalam satu tahun.
 */
export async function getSavingsGrowthTrend(
  userId?: string,
  year?: number
): Promise<ActionResponse<SavingsGrowthPoint[]>> {
  const cashflowRes = await getMonthlyCashflowSummary(userId, year);
  if (!cashflowRes.success) {
    return {
      success: false,
      error: cashflowRes.error,
    };
  }

  let runningCumulative = 0;
  const points: SavingsGrowthPoint[] = cashflowRes.data.map((pt) => {
    const positiveSurplus = Math.max(0, pt.netSavings);
    runningCumulative += positiveSurplus;
    return {
      monthId: pt.monthId,
      monthName: pt.monthName,
      shortMonth: pt.shortMonth,
      year: pt.year,
      monthIndex: pt.monthIndex,
      netSavings: pt.netSavings,
      cumulativeSavings: runningCumulative,
      savingsRate: pt.savingsRate,
    };
  });

  return {
    success: true,
    data: points,
  };
}

/**
 * Mengambil ringkasan cashflow bulanan (Pemasukan, Pengeluaran, Tabungan Bersih) dalam satu tahun.
 */
export async function getMonthlyCashflowSummary(
  userId?: string,
  year?: number
): Promise<ActionResponse<MonthlyCashflowPoint[]>> {
  const resolvedUserId = await resolveAuthenticatedUserId(userId);
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi.",
    };
  }

  const targetYear = year ?? getJakartaYear();

  try {
    const userMonths = await db
      .select()
      .from(months)
      .where(and(eq(months.userId, resolvedUserId), eq(months.year, targetYear)))
      .orderBy(asc(months.monthIndex));

    if (userMonths.length === 0) {
      return {
        success: true,
        data: [],
      };
    }

    const monthIds = userMonths.map((m) => m.id);

    const [allIncomes, allCategories, allTx] = await Promise.all([
      db
        .select()
        .from(incomes)
        .where(
          and(
            eq(incomes.userId, resolvedUserId),
            inArray(incomes.monthId, monthIds)
          )
        ),
      db
        .select()
        .from(budgetCategories)
        .where(inArray(budgetCategories.monthId, monthIds)),
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, resolvedUserId),
            eq(transactions.isDeleted, false)
          )
        ),
    ]);

    const catToMonthMap = new Map<string, string>();
    for (const c of allCategories) {
      catToMonthMap.set(c.id, c.monthId);
    }

    const incomeByMonth = new Map<string, number>();
    for (const inc of allIncomes) {
      incomeByMonth.set(
        inc.monthId,
        (incomeByMonth.get(inc.monthId) ?? 0) + inc.amount
      );
    }

    const expenseByMonth = new Map<string, number>();
    for (const tx of allTx) {
      const mId = catToMonthMap.get(tx.categoryId);
      if (mId) {
        expenseByMonth.set(mId, (expenseByMonth.get(mId) ?? 0) + tx.amount);
      }
    }

    const points: MonthlyCashflowPoint[] = userMonths.map((m) => {
      const inc = incomeByMonth.get(m.id) ?? 0;
      const exp = expenseByMonth.get(m.id) ?? 0;
      const net = calculateNetCashflow(inc, exp);
      const rate = calculateSavingsRate(inc, net);
      const shortMonth =
        SHORT_MONTH_LABELS[m.monthIndex - 1] ??
        INDONESIAN_MONTH_NAMES[m.monthIndex - 1]?.slice(0, 3) ??
        "Bln";

      return {
        monthId: m.id,
        monthName: m.name,
        shortMonth,
        year: m.year,
        monthIndex: m.monthIndex,
        income: inc,
        expense: exp,
        netSavings: net,
        savingsRate: rate,
      };
    });

    return {
      success: true,
      data: points,
    };
  } catch (err) {
    console.error("Gagal memuat ringkasan cashflow bulanan:", err);
    return {
      success: false,
      error: "Gagal memuat ringkasan cashflow bulanan.",
    };
  }
}

/**
 * Mengambil perbandingan performa finansial antar-tahun (misal 2026 vs 2027).
 */
export async function getYearlyComparison(
  userId?: string
): Promise<ActionResponse<YearlyComparisonItem[]>> {
  const resolvedUserId = await resolveAuthenticatedUserId(userId);
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi.",
    };
  }

  try {
    const userMonths = await db
      .select()
      .from(months)
      .where(eq(months.userId, resolvedUserId))
      .orderBy(asc(months.year), asc(months.monthIndex));

    if (userMonths.length === 0) {
      return {
        success: true,
        data: [],
      };
    }

    const monthIds = userMonths.map((m) => m.id);
    const [allIncomes, allCategories, allTx] = await Promise.all([
      db
        .select()
        .from(incomes)
        .where(
          and(
            eq(incomes.userId, resolvedUserId),
            inArray(incomes.monthId, monthIds)
          )
        ),
      db
        .select()
        .from(budgetCategories)
        .where(inArray(budgetCategories.monthId, monthIds)),
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, resolvedUserId),
            eq(transactions.isDeleted, false)
          )
        ),
    ]);

    const monthToYear = new Map<string, number>();
    const monthsPerYear = new Map<number, number>();
    for (const m of userMonths) {
      monthToYear.set(m.id, m.year);
      monthsPerYear.set(m.year, (monthsPerYear.get(m.year) ?? 0) + 1);
    }

    const catToYear = new Map<string, number>();
    for (const c of allCategories) {
      const y = monthToYear.get(c.monthId);
      if (y !== undefined) {
        catToYear.set(c.id, y);
      }
    }

    const incomePerYear = new Map<number, number>();
    for (const inc of allIncomes) {
      const y = monthToYear.get(inc.monthId);
      if (y !== undefined) {
        incomePerYear.set(y, (incomePerYear.get(y) ?? 0) + inc.amount);
      }
    }

    const expensePerYear = new Map<number, number>();
    for (const tx of allTx) {
      const y = catToYear.get(tx.categoryId);
      if (y !== undefined) {
        expensePerYear.set(y, (expensePerYear.get(y) ?? 0) + tx.amount);
      }
    }

    const years = Array.from(monthsPerYear.keys()).sort((a, b) => a - b);
    const items: YearlyComparisonItem[] = years.map((yr) => {
      const totalIncome = incomePerYear.get(yr) ?? 0;
      const totalExpense = expensePerYear.get(yr) ?? 0;
      const totalNetSavings = calculateNetCashflow(totalIncome, totalExpense);
      const averageSavingsRate = calculateSavingsRate(
        totalIncome,
        totalNetSavings
      );

      return {
        year: yr,
        totalIncome,
        totalExpense,
        totalNetSavings,
        averageSavingsRate,
        monthsCount: monthsPerYear.get(yr) ?? 0,
      };
    });

    return {
      success: true,
      data: items,
    };
  } catch (err) {
    console.error("Gagal memuat perbandingan tahunan:", err);
    return {
      success: false,
      error: "Gagal memuat data perbandingan tahunan.",
    };
  }
}

/**
 * Mengambil distribusi pengeluaran per pos kategori untuk bulan tertentu (atau bulan aktif terbaru).
 */
export async function getCategoryExpenseDistribution(
  monthId?: string,
  userId?: string
): Promise<ActionResponse<CategoryDistributionItem[]>> {
  const resolvedUserId = await resolveAuthenticatedUserId(userId);
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi.",
    };
  }

  try {
    let targetMonthId = monthId;
    if (!targetMonthId) {
      const [latestMonth] = await db
        .select({ id: months.id })
        .from(months)
        .where(eq(months.userId, resolvedUserId))
        .orderBy(desc(months.year), desc(months.monthIndex))
        .limit(1);

      if (!latestMonth) {
        return {
          success: true,
          data: [],
        };
      }
      targetMonthId = latestMonth.id;
    } else {
      // `monthId` datang dari klien (fungsi ini juga diekspor sebagai Server Action), jadi
      // bulan milik akun lain diperlakukan sama seperti bulan tanpa pos (audit No 12).
      const [ownedMonth] = await db
        .select({ id: months.id })
        .from(months)
        .where(
          and(eq(months.id, targetMonthId), eq(months.userId, resolvedUserId))
        )
        .limit(1);

      if (!ownedMonth) {
        return {
          success: true,
          data: [],
        };
      }
    }

    const categoriesList = await db
      .select()
      .from(budgetCategories)
      .where(eq(budgetCategories.monthId, targetMonthId))
      .orderBy(asc(budgetCategories.sortOrder));

    if (categoriesList.length === 0) {
      return {
        success: true,
        data: [],
      };
    }

    const categoryIds = categoriesList.map((c) => c.id);
    const [txRows, additionalIncomesByMonth] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, resolvedUserId),
            inArray(transactions.categoryId, categoryIds),
            eq(transactions.isDeleted, false)
          )
        ),
      getAdditionalIncomesByMonth(resolvedUserId, [targetMonthId]),
    ]);
    const additionalIncomesSum = additionalIncomesByMonth.get(targetMonthId) ?? 0;

    const spentByCat = new Map<string, number>();
    let grandTotalSpent = 0;
    for (const tx of txRows) {
      spentByCat.set(
        tx.categoryId,
        (spentByCat.get(tx.categoryId) ?? 0) + tx.amount
      );
      grandTotalSpent += tx.amount;
    }

    const items: CategoryDistributionItem[] = categoriesList.map((cat) => {
      const amount = spentByCat.get(cat.id) ?? 0;
      const percentageOfTotal =
        grandTotalSpent > 0 ? Math.round((amount / grandTotalSpent) * 100) : 0;

      return {
        categoryId: cat.id,
        categoryName: cat.name,
        icon: cat.icon ?? "wallet",
        group: cat.group,
        amount,
        target: resolveAnalyticsCategoryTarget(
          cat.group,
          cat.targetBudget,
          additionalIncomesSum
        ),
        percentageOfTotal,
      };
    });

    return {
      success: true,
      data: items,
    };
  } catch (err) {
    console.error("Gagal memuat distribusi pengeluaran kategori:", err);
    return {
      success: false,
      error: "Gagal memuat distribusi pengeluaran per kategori.",
    };
  }
}

/**
 * Mengambil distribusi pengeluaran per kategori untuk seluruh bulan dalam 1 tahun
 * sekaligus agregasi tahunan ("all") dalam satu batch query efisien.
 */
async function getYearCategoryDistributions(
  resolvedUserId: string,
  targetYear: number
): Promise<{
  availableMonths: AnalyticsMonthOption[];
  byMonth: Record<string, CategoryDistributionItem[]>;
  latestMonthItems: CategoryDistributionItem[];
}> {
  const yearMonths = await db
    .select()
    .from(months)
    .where(and(eq(months.userId, resolvedUserId), eq(months.year, targetYear)))
    .orderBy(asc(months.monthIndex));

  if (yearMonths.length === 0) {
    return { availableMonths: [], byMonth: {}, latestMonthItems: [] };
  }

  const monthIds = yearMonths.map((m) => m.id);
  const [allCategories, allTx, additionalIncomesByMonth] = await Promise.all([
    db
      .select()
      .from(budgetCategories)
      .where(inArray(budgetCategories.monthId, monthIds))
      .orderBy(asc(budgetCategories.sortOrder)),
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, resolvedUserId),
          eq(transactions.isDeleted, false)
        )
      ),
    getAdditionalIncomesByMonth(resolvedUserId, monthIds),
  ]);

  const spentByCat = new Map<string, number>();
  for (const tx of allTx) {
    spentByCat.set(tx.categoryId, (spentByCat.get(tx.categoryId) ?? 0) + tx.amount);
  }

  const availableMonths: AnalyticsMonthOption[] = yearMonths.map((m) => ({
    id: m.id,
    name: m.name,
    shortMonth:
      SHORT_MONTH_LABELS[m.monthIndex - 1] ??
      INDONESIAN_MONTH_NAMES[m.monthIndex - 1]?.slice(0, 3) ??
      "Bln",
    monthIndex: m.monthIndex,
  }));

  const byMonth: Record<string, CategoryDistributionItem[]> = {};
  const yearlyAgg = new Map<
    string,
    {
      categoryId: string;
      categoryName: string;
      icon: string;
      group: CategoryDistributionItem["group"];
      amount: number;
      target: number;
    }
  >();

  for (const m of yearMonths) {
    const cats = allCategories.filter((c) => c.monthId === m.id);
    const additionalIncomesSum = additionalIncomesByMonth.get(m.id) ?? 0;
    let monthTotal = 0;
    for (const c of cats) {
      monthTotal += spentByCat.get(c.id) ?? 0;
    }

    const items: CategoryDistributionItem[] = cats
      .map((c) => {
        const amount = spentByCat.get(c.id) ?? 0;
        const percentageOfTotal =
          monthTotal > 0 ? Math.round((amount / monthTotal) * 100) : 0;
        const target = resolveAnalyticsCategoryTarget(
          c.group,
          c.targetBudget,
          additionalIncomesSum
        );

        const aggKey = c.name.trim().toLowerCase();
        const existingAgg = yearlyAgg.get(aggKey);
        if (existingAgg) {
          existingAgg.amount += amount;
          existingAgg.target += target;
        } else {
          yearlyAgg.set(aggKey, {
            categoryId: c.id,
            categoryName: c.name,
            icon: c.icon ?? "wallet",
            group: c.group,
            amount,
            target,
          });
        }

        return {
          categoryId: c.id,
          categoryName: c.name,
          icon: c.icon ?? "wallet",
          group: c.group,
          amount,
          target,
          percentageOfTotal,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    byMonth[m.id] = items;
  }

  let yearlyGrandTotal = 0;
  for (const entry of yearlyAgg.values()) {
    yearlyGrandTotal += entry.amount;
  }

  byMonth["all"] = Array.from(yearlyAgg.values())
    .map((entry) => ({
      ...entry,
      percentageOfTotal:
        yearlyGrandTotal > 0
          ? Math.round((entry.amount / yearlyGrandTotal) * 100)
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const latestMonth = yearMonths[yearMonths.length - 1];
  const latestMonthItems = latestMonth ? byMonth[latestMonth.id] ?? [] : [];

  return { availableMonths, byMonth, latestMonthItems };
}

/**
 * Mengambil bundel lengkap data analitik untuk halaman AnalyticsDashboard.
 */
export async function getAnalyticsDashboardData(
  userId?: string,
  year?: number
): Promise<ActionResponse<AnalyticsDashboardData>> {
  const resolvedUserId = await resolveAuthenticatedUserId(userId);
  if (!resolvedUserId) {
    return {
      success: false,
      error: "Pengguna tidak terautentikasi.",
    };
  }

  const currentYear = year ?? getJakartaYear();

  const [cashflowRes, yearlyRes, yearCategoryData] = await Promise.all([
    getMonthlyCashflowSummary(resolvedUserId, currentYear),
    getYearlyComparison(resolvedUserId),
    getYearCategoryDistributions(resolvedUserId, currentYear),
  ]);

  if (!cashflowRes.success || !yearlyRes.success) {
    return {
      success: false,
      error: "Gagal memuat sebagian data analitik finansial.",
    };
  }

  let runningCumulative = 0;
  const savingsGrowth: SavingsGrowthPoint[] = cashflowRes.data.map((pt) => {
    runningCumulative += Math.max(0, pt.netSavings);
    return {
      monthId: pt.monthId,
      monthName: pt.monthName,
      shortMonth: pt.shortMonth,
      year: pt.year,
      monthIndex: pt.monthIndex,
      netSavings: pt.netSavings,
      cumulativeSavings: runningCumulative,
      savingsRate: pt.savingsRate,
    };
  });

  const availableYearsSet = new Set<number>([
    currentYear,
    ...yearlyRes.data.map((y) => y.year),
  ]);
  const availableYears = Array.from(availableYearsSet).sort((a, b) => a - b);

  return {
    success: true,
    data: {
      selectedYear: currentYear,
      availableYears,
      availableMonths: yearCategoryData.availableMonths,
      savingsGrowth,
      monthlyCashflow: cashflowRes.data,
      yearlyComparison: yearlyRes.data,
      categoryDistribution: yearCategoryData.latestMonthItems,
      categoryDistributionByMonth: yearCategoryData.byMonth,
    },
  };
}
