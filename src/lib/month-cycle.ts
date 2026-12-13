/**
 * ==============================================================================
 * Kenzo Treasury — Rentang Tanggal Siklus Gajian (Pure Functions)
 * ==============================================================================
 *
 * Satu siklus berjalan dari gajian ke gajian, bukan dari tanggal 1. Contoh gajian
 * tanggal 28: siklus "Januari 2027" = 28 Des 2026 – 27 Jan 2027, karena gaji
 * 28 Desember dipakai untuk hidup di bulan Januari.
 *
 * - `months.start_date` menyimpan tanggal mulai tiap siklus. Mengganti `users.payday`
 *   tidak menggeser siklus yang sudah ada. Nilai kosong (siklus lama) = tanggal 1.
 * - Siklus berakhir sehari sebelum siklus berikutnya dimulai. Bila siklus berikutnya
 *   belum dibuat, akhirnya diperkirakan dari `users.payday`.
 * - Semua tanggal adalah tanggal kalender `YYYY-MM-DD` dan dihitung dalam UTC, sehingga
 *   tidak bergeser oleh zona waktu perangkat.
 */

export const DEFAULT_PAYDAY = 1;

/** Gajian setelah tanggal ini membiayai bulan berikutnya. */
const LAST_SAME_MONTH_PAYDAY = 15;

/** Toleransi mencatat di siklus lama selama siklus baru belum dibuat (gaji telat cair). */
const LATE_PAYDAY_GRACE_DAYS = 7;

/** Batas pergeseran tanggal mulai dari jadwal gajian (cair lebih cepat atau telat). */
export const MAX_START_DATE_SHIFT_DAYS = 15;

export interface MonthCycle {
  startDate: string;
  endDate: string;
  /**
   * Tanggal transaksi terakhir yang diterima. Melewati `endDate` karena belanja di hari
   * gajian bisa saja masih memakai uang siklus lama.
   */
  lastEntryDate: string;
  hasNextCycle: boolean;
}

export interface MonthCycleAnchor {
  year: number;
  monthIndex: number;
  startDate?: string | null;
}

/** String kosong untuk tanggal di luar jangkauan (misal tahun 999999 saat sedang diketik). */
const toDateString = (date: Date) =>
  Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);

function addDays(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toDateString(date);
}

/** Menolak tanggal yang tidak ada di kalender, misal `2026-02-31`. */
function isCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  return toDateString(new Date(`${dateStr}T00:00:00Z`)) === dateStr;
}

/** Tanggal hari ini di WIB (`YYYY-MM-DD`). */
export function getJakartaToday(referenceDate: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);
}

/**
 * Tahun kalender hari ini di WIB. Server berjalan di UTC, sehingga `getFullYear()` masih
 * menunjuk tahun lama sampai pukul 07.00 WIB tanggal 1 Januari.
 */
export function getJakartaYear(referenceDate: Date = new Date()): number {
  return Number(getJakartaToday(referenceDate).slice(0, 4));
}

/**
 * Tanggal gajian yang membuka siklus `monthIndex` (1–12). Tanggal 29–31 memakai hari
 * terakhir pada bulan yang lebih pendek.
 */
export function calculateCycleStartDate(
  year: number,
  monthIndex: number,
  payday: number = DEFAULT_PAYDAY
): string {
  const startMonthIndex =
    payday > LAST_SAME_MONTH_PAYDAY ? monthIndex - 1 : monthIndex;
  const lastDay = new Date(Date.UTC(year, startMonthIndex, 0)).getUTCDate();
  return toDateString(
    new Date(Date.UTC(year, startMonthIndex - 1, Math.min(payday, lastDay)))
  );
}

function shiftMonth(year: number, monthIndex: number, offset: number) {
  const serial = year * 12 + (monthIndex - 1) + offset;
  return { year: Math.floor(serial / 12), monthIndex: (serial % 12) + 1 };
}

/** Menentukan siklus bulan mana yang sedang berjalan pada suatu tanggal. */
export function resolveCycleMonth(
  dateStr: string,
  payday: number = DEFAULT_PAYDAY
): { year: number; monthIndex: number } {
  const year = Number(dateStr.slice(0, 4));
  const monthIndex = Number(dateStr.slice(5, 7));
  const next = shiftMonth(year, monthIndex, 1);

  if (dateStr >= calculateCycleStartDate(next.year, next.monthIndex, payday)) {
    return next;
  }
  if (dateStr < calculateCycleStartDate(year, monthIndex, payday)) {
    return shiftMonth(year, monthIndex, -1);
  }
  return { year, monthIndex };
}

function resolveScheduledCycle(
  month: { year: number; monthIndex: number },
  payday: number
) {
  const startDate = calculateCycleStartDate(month.year, month.monthIndex, payday);
  return { ...month, cycle: resolveMonthCycle({ ...month, startDate }, null, payday) };
}

/** Siklus terjadwal yang sedang berjalan pada suatu tanggal, untuk siklus pertama pengguna. */
export function resolveCurrentCycle(dateStr: string, payday: number) {
  return resolveScheduledCycle(resolveCycleMonth(dateStr, payday), payday);
}

/** Siklus terjadwal berikutnya setelah suatu tanggal, untuk contoh di Pengaturan. */
export function resolveUpcomingCycle(dateStr: string, payday: number) {
  const current = resolveCycleMonth(dateStr, payday);
  return resolveScheduledCycle(
    shiftMonth(current.year, current.monthIndex, 1),
    payday
  );
}

const resolveStartDate = (month: MonthCycleAnchor) =>
  month.startDate ?? calculateCycleStartDate(month.year, month.monthIndex);

/**
 * Menghitung rentang satu siklus. `nextMonth` adalah siklus berikutnya yang sudah dibuat.
 */
export function resolveMonthCycle(
  month: MonthCycleAnchor,
  nextMonth: MonthCycleAnchor | null | undefined,
  payday: number = DEFAULT_PAYDAY
): MonthCycle {
  const startDate = resolveStartDate(month);

  if (nextMonth) {
    const nextStart = resolveStartDate(nextMonth);
    return {
      startDate,
      endDate: addDays(nextStart, -1),
      lastEntryDate: nextStart,
      hasNextCycle: true,
    };
  }

  const next = shiftMonth(month.year, month.monthIndex, 1);
  const scheduled = calculateCycleStartDate(next.year, next.monthIndex, payday);
  const nextStart = scheduled > startDate ? scheduled : addDays(startDate, 28);
  return {
    startDate,
    endDate: addDays(nextStart, -1),
    lastEntryDate: addDays(nextStart, LATE_PAYDAY_GRACE_DAYS),
    hasNextCycle: false,
  };
}

/**
 * Memvalidasi tanggal mulai siklus baru. Mengembalikan pesan error, atau `null` bila sah.
 */
export function validateCycleStartDate(params: {
  startDate: string;
  year: number;
  monthIndex: number;
  payday: number;
  previousMonth?: MonthCycleAnchor | null;
}): string | null {
  const { startDate, year, monthIndex, payday, previousMonth } = params;
  const scheduled = calculateCycleStartDate(year, monthIndex, payday);
  if (!isCalendarDate(startDate) || !isCalendarDate(scheduled)) {
    return "Tanggal mulai siklus tidak valid.";
  }

  if (previousMonth && startDate <= resolveStartDate(previousMonth)) {
    return "Tanggal mulai harus setelah tanggal mulai siklus sebelumnya.";
  }

  if (
    startDate < addDays(scheduled, -MAX_START_DATE_SHIFT_DAYS) ||
    startDate > addDays(scheduled, MAX_START_DATE_SHIFT_DAYS)
  ) {
    return `Tanggal mulai maksimal ${MAX_START_DATE_SHIFT_DAYS} hari dari jadwal gajian (${formatCycleDate(scheduled)}).`;
  }
  return null;
}

/** Memeriksa apakah tanggal transaksi boleh dicatat pada siklus ini. */
export function isDateWithinMonthCycle(
  dateStr: string,
  cycle: Pick<MonthCycle, "startDate" | "lastEntryDate">
): boolean {
  return (
    isCalendarDate(dateStr) &&
    dateStr >= cycle.startDate &&
    dateStr <= cycle.lastEntryDate
  );
}

/** Tanggal default form: hari ini bila masuk siklus, selain itu tanggal mulai siklus. */
export function resolveDefaultCycleDate(
  cycle?: Pick<MonthCycle, "startDate" | "lastEntryDate"> | null,
  referenceDate: Date = new Date()
): string {
  const today = getJakartaToday(referenceDate);
  if (!cycle || isDateWithinMonthCycle(today, cycle)) return today;
  return cycle.startDate;
}

/** Contoh: `28 Des 2026`. */
export function formatCycleDate(dateStr: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${dateStr}T00:00:00Z`));
}

/** Contoh: `28 Des 2026 – 27 Jan 2027`. */
export function formatCycleRange(
  cycle: Pick<MonthCycle, "startDate" | "endDate">
): string {
  return `${formatCycleDate(cycle.startDate)} – ${formatCycleDate(cycle.endDate)}`;
}

/** Pesan penolakan tanggal yang menyebut rentang siklus dan langkah berikutnya. */
export function describeCycleDateError(
  dateStr: string,
  monthName: string,
  cycle: MonthCycle
): string {
  const message = `Tanggal harus berada di siklus ${monthName} (${formatCycleRange(cycle)}).`;
  return !cycle.hasNextCycle && dateStr > cycle.lastEntryDate
    ? `${message} Jika sudah gajian, buat siklus bulan berikutnya dulu.`
    : message;
}
