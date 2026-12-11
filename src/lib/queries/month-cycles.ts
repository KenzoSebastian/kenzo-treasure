import { and, asc, eq, sql } from "drizzle-orm";
import type { db } from "@/db";
import { months, users } from "@/db/schema";
import {
  DEFAULT_PAYDAY,
  resolveMonthCycle,
  type MonthCycle,
  type MonthCycleAnchor,
} from "@/lib/month-cycle";

type Executor =
  | typeof db
  | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Membaca tanggal gajian pengguna (`users.payday`). */
export async function getUserPayday(
  executor: Executor,
  userId: string
): Promise<number> {
  const [user] = await executor
    .select({ payday: users.payday })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user?.payday ?? DEFAULT_PAYDAY;
}

/**
 * Rentang tanggal satu siklus berdasarkan siklus berikutnya dan tanggal gajian pengguna.
 */
export async function getMonthCycle(
  executor: Executor,
  userId: string,
  month: MonthCycleAnchor
): Promise<MonthCycle> {
  const [nextMonth] = await executor
    .select({
      year: months.year,
      monthIndex: months.monthIndex,
      startDate: months.startDate,
    })
    .from(months)
    .where(
      and(
        eq(months.userId, userId),
        sql`(${months.year}, ${months.monthIndex}) > (${month.year}::int, ${month.monthIndex}::int)`
      )
    )
    .orderBy(asc(months.year), asc(months.monthIndex))
    .limit(1);

  return resolveMonthCycle(
    month,
    nextMonth,
    await getUserPayday(executor, userId)
  );
}
