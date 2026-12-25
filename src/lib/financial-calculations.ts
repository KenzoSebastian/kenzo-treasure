/**
 * ==============================================================================
 * Kenzo Treasury — Financial Calculation Engine (Single Source of Truth)
 * ==============================================================================
 *
 * ── Kenapa berkas ini ada ──────────────────────────────────────────────────────
 *
 * Berkas ini adalah SATU-SATUNYA sumber kebenaran (Single Source of Truth) untuk
 * seluruh rumus finansial di Kenzo Treasury, sesuai aturan `.agents/rules/financial-domain.md`.
 *
 * Dilarang keras menduplikasi atau menghitung rumus finansial di komponen UI
 * atau sembarang file. Seluruh Server Actions, hooks, mutasi, dan visualisasi
 * wajib memanggil fungsi-fungsi murni (pure functions) di sini.
 *
 * ── Aturan Mutlak Finansial ──────────────────────────────────────────────────
 * 1. Integer Rupiah: Seluruh nominal uang adalah integer murni tanpa pecahan sen/desimal.
 * 2. Deterministic Rounding: Operasi pembagian dibulatkan secara deterministik
 *    (`Math.round`, `Math.floor`, atau `Math.ceil`).
 * 3. Non-Negative Balance & Guards: Validasi batas bawah nol untuk mencegah saldo negatif
 *    dan division by zero.
 */

import type { WishlistMilestoneIconKey } from "./category-icons";

/* ══════════════════════════════════════════════════════════════════════════════
   1. TIPE & KONTRAK DATA FINANSIAL
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Status kesehatan anggaran pos:
 * - `healthy`: Pengeluaran < 80% target (Aman)
 * - `warning`: Pengeluaran 80% - 100% target (Waspada)
 * - `overbudget`: Pengeluaran > 100% target (Overbudget)
 */
export type BudgetStatus = "healthy" | "warning" | "overbudget";

/**
 * Progres pelunasan utang/cicilan (finite lifetime).
 */
export interface DebtProgress {
  paidAmount: number;
  totalAmount: number;
  remainingAmount: number;
  percentage: number;
  isSettled: boolean;
}

/**
 * Hasil perhitungan ketahanan hidup dana darurat (Safety Months).
 */
export interface SafetyMonthsResult {
  safetyMonths: number;
  targetAmount: number;
  percentageOfTarget: number;
  isTargetReached: boolean;
}

/**
 * Milestone gamifikasi barang impian (Wishlist Sinking Fund).
 */
export type WishlistMilestone =
  | "started"
  | "halfway_hero" // >= 50%
  | "major_milestone" // >= 75%
  | "final_stretch" // >= 90%
  | "one_step_away" // >= 95%
  | "unlocked"; // >= 100%

/**
 * Detail progres dan status gamifikasi barang impian.
 */
export interface WishlistProgress {
  savedAmount: number;
  targetAmount: number;
  remainingAmount: number;
  percentage: number;
  isCompleted: boolean;
  milestone: WishlistMilestone;
  milestoneLabel: string;
  milestoneIconKey: WishlistMilestoneIconKey;
  milestoneMessage: string;
}

/* ══════════════════════════════════════════════════════════════════════════════
   2. OPERASI DASAR INTEGER RUPIAH & PEMFORMAT
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Memastikan nilai angka selalu berupa integer Rupiah yang aman (bebas pecahan float/NaN).
 */
export function toIntegerRupiah(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

/**
 * Memformat nominal integer Rupiah ke format lokal standar Indonesia:
 * Contoh: 5000000 -> "Rp 5.000.000", -50000 -> "-Rp 50.000"
 */
export function formatRupiah(
  amount: number,
  options?: {
    prefix?: boolean;
    space?: boolean;
  }
): string {
  const safeInt = toIntegerRupiah(amount);
  const isNegative = safeInt < 0;
  const absInt = Math.abs(safeInt);

  const formattedAbs = new Intl.NumberFormat("id-ID").format(absInt);

  const prefix = options?.prefix ?? true;
  const space = options?.space ?? true;

  if (!prefix) {
    return isNegative ? `-${formattedAbs}` : formattedAbs;
  }

  const symbol = space ? "Rp " : "Rp";
  return isNegative ? `-${symbol}${formattedAbs}` : `${symbol}${formattedAbs}`;
}

/**
 * Mengonversi string format Rupiah atau angka tak teratur kembali ke integer Rupiah murni.
 * Contoh: "Rp 5.000.000" -> 5000000, "-Rp 50.000" -> -50000, "" -> 0
 *
 * Bagian sen dibuang lebih dulu (dibulatkan ke bawah) agar nominal hasil salin-tempel
 * mutasi bank seperti "Rp 50.000,00" tidak terbaca 100 kali lipat (5.000.000).
 * Aturan pemisah desimal:
 * - Format Indonesia: `,` diikuti 1–2 digit di akhir adalah sen ("50.000,5" -> 50000).
 * - `.` diikuti 1–2 digit di akhir adalah sen bila sebelumnya ada `,` sebagai pemisah ribuan
 *   ("50,000.00" -> 50000), ATAU bila angka di depannya bukan susunan ribuan yang sah
 *   (audit U1: format bank tanpa pemisah ribuan, "50000.00" -> 50000).
 * - Selain itu `.` adalah pemisah ribuan. Ini penting untuk input yang diformat live
 *   (`toLocaleString("id-ID")`): menghapus satu digit dari "1.000" menghasilkan "1.00",
 *   yang harus tetap terbaca 100, bukan 1. Akibatnya "500.00" (Rp 500 gaya bank) pada mode
 *   ketik biasa terbaca 50.000; gunakan `{ pasted: true }` pada handler `onPaste` agar angka
 *   tempelan seperti "500.00" atau "1.50" membuang 1–2 digit desimal di belakang titik.
 *
 * Tanda (audit U1):
 * - `-` di depan tetap negatif (perilaku lama, dipakai untuk membaca balik `formatRupiah`).
 * - Kurung "(50.000,00)" dan akhiran "DB"/"CR" mutasi bank menghasilkan nilai POSITIF.
 *   Seluruh pemanggil adalah kolom nominal (pengeluaran, pemasukan, target, cicilan, saldo)
 *   yang hanya menerima angka ≥ 0 dan arahnya sudah ditentukan formulirnya; nilai negatif
 *   akan dipotong jadi 0 (`Math.max(0, …)`) atau dianggap kosong, sehingga nominal yang
 *   disalin dari mutasi debit justru hilang. Penanda itu dibuang, bukan dibaca sebagai tanda.
 */
export function parseRupiah(
  value: string | number,
  options?: { pasted?: boolean }
): number {
  if (typeof value === "number") {
    return toIntegerRupiah(value);
  }
  if (!value || typeof value !== "string") {
    return 0;
  }

  let trimmed = value.trim();
  const isNegative = trimmed.startsWith("-");

  // Penanda arah mutasi bank: akhiran DB/CR lalu kurung akuntansi. Keduanya dibuang.
  const withoutBankSuffix = trimmed.replace(/\s*(?:DB|CR)\.?$/i, "");
  const bracketed = /^\((.*)\)$/.exec(withoutBankSuffix);
  const hasBankMarker = withoutBankSuffix !== trimmed || bracketed !== null;
  trimmed = bracketed ? bracketed[1].trim() : withoutBankSuffix;

  let integerPart = trimmed;
  const decimalMatch = /([.,])\d{1,2}$/.exec(trimmed);
  if (decimalMatch) {
    const separator = decimalMatch[1];
    const before = trimmed.slice(0, decimalMatch.index);
    const beforeNumber = before.replace(/^[^\d]*/, "");
    const isThousandsGrouping = /^\d{1,3}(?:\.\d{3})*$/.test(beforeNumber);
    const isPastedDecimalDot =
      Boolean(options?.pasted) && separator === "." && /^\d+$/.test(beforeNumber);
    if (
      separator === "," ||
      hasBankMarker ||
      before.includes(",") ||
      !isThousandsGrouping ||
      isPastedDecimalDot
    ) {
      integerPart = before;
    }
  }

  const cleanDigits = integerPart.replace(/[^\d]/g, "");

  if (!cleanDigits) return 0;
  const parsed = parseInt(cleanDigits, 10);
  return isNegative ? -parsed : parsed;
}

/* ══════════════════════════════════════════════════════════════════════════════
   3. FORMULA ANGGARAN POS & DYNAMIC BUFFER
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Menghitung sisa anggaran suatu pos pengeluaran.
 * Formula: Target - Terpakai.
 * Nilai negatif menandakan defisit/overbudget.
 */
export function calculateRemainingBudget(target: number, spent: number): number {
  const safeTarget = toIntegerRupiah(target);
  const safeSpent = toIntegerRupiah(spent);
  return safeTarget - safeSpent;
}

/**
 * Menghitung persentase pemakaian anggaran pos (0 - 100+%).
 * Jika target <= 0, mengembalikan 0 (atau 100 jika ada pengeluaran).
 */
export function calculateBudgetUsagePercentage(target: number, spent: number): number {
  const safeTarget = toIntegerRupiah(target);
  const safeSpent = Math.max(0, toIntegerRupiah(spent));

  if (safeTarget <= 0) {
    return safeSpent > 0 ? 100 : 0;
  }

  return Math.round((safeSpent / safeTarget) * 100);
}

/**
 * Batas status anggaran, satu sumber untuk seluruh UI (Keputusan K4, audit No 41).
 *
 * Kenapa satu konstanta: sebelumnya kartu pos memakai 80/100%, sedangkan kartu
 * Arus Kas dan Analitik memakai 70/90%. Akibatnya pemakaian 75% tampil "Aman" di
 * kartu pos tetapi "Mendekati Batas" di Dashboard. Angka mengikuti kartu pos
 * (FR-5.1) karena kartu itulah yang paling sering dilihat.
 *
 * - `BUDGET_WARNING_PERCENT`: mulai "hampir habis" (inklusif, >= 80%).
 * - `BUDGET_OVER_PERCENT`: lewat batas bila pemakaian MELEBIHI angka ini (> 100%).
 */
export const BUDGET_WARNING_PERCENT = 80;
export const BUDGET_OVER_PERCENT = 100;

/**
 * Status anggaran dari persentase pemakaian yang sudah dihitung (0 - 100+%).
 * Dipakai komponen yang hanya memegang rasio (kartu Arus Kas, Analitik),
 * agar semuanya membaca batas yang sama dengan `getBudgetStatus`.
 *
 * Catatan: rasio biasanya sudah dibulatkan, jadi 100,4% terbaca 100 (`warning`).
 * Pemanggil yang memegang nominal mentah sebaiknya tetap mengecek
 * `spent > target` untuk status lewat batas yang presisi.
 */
export function getBudgetStatusFromPercent(usagePercent: number): BudgetStatus {
  if (usagePercent > BUDGET_OVER_PERCENT) {
    return "overbudget";
  }
  if (usagePercent >= BUDGET_WARNING_PERCENT) {
    return "warning";
  }
  return "healthy";
}

/**
 * Menentukan status kesehatan anggaran berdasarkan batas FR-5.1:
 * - `healthy`: Terpakai < 80% Target
 * - `warning`: 80% Target <= Terpakai <= 100% Target
 * - `overbudget`: Terpakai > 100% Target
 */
export function getBudgetStatus(target: number, spent: number): BudgetStatus {
  const safeTarget = toIntegerRupiah(target);
  const safeSpent = Math.max(0, toIntegerRupiah(spent));

  if (safeTarget <= 0) {
    return safeSpent > 0 ? "overbudget" : "healthy";
  }

  if (safeSpent > safeTarget) {
    return "overbudget";
  }

  const warningThreshold = Math.round(
    (safeTarget * BUDGET_WARNING_PERCENT) / 100
  );
  if (safeSpent >= warningThreshold) {
    return "warning";
  }

  return "healthy";
}

/**
 * Menghitung kuota target pos `Uang Bebas / Tabungan` secara dinamis.
 * Sesuai Invarian 3: Pemasukan tambahan (freelance, bonus) otomatis menambah buffer uang bebas,
 * tanpa menaikkan pos wajib atau kebutuhan operasional.
 *
 * Formula: Base Budget + Sum(Additional Incomes)
 */
export function calculateDynamicFreedomBuffer(
  baseBudget: number,
  additionalIncomes: number | number[]
): number {
  const safeBase = Math.max(0, toIntegerRupiah(baseBudget));

  let totalAdditional = 0;
  if (Array.isArray(additionalIncomes)) {
    totalAdditional = additionalIncomes.reduce((acc, curr) => {
      const val = Math.max(0, toIntegerRupiah(curr));
      return acc + val;
    }, 0);
  } else {
    totalAdditional = Math.max(0, toIntegerRupiah(additionalIncomes));
  }

  return safeBase + totalAdditional;
}

/**
 * Menghitung target `Uang Bebas / Tabungan` sebagai penyeimbang Zero-Based Budgeting:
 * gaji pokok dikurangi target seluruh pos lain, minimal 0.
 */
export function calculateResidualFreeBudget(
  baseSalary: number,
  otherTargetsTotal: number
): number {
  return Math.max(
    0,
    toIntegerRupiah(baseSalary) - toIntegerRupiah(otherTargetsTotal)
  );
}

/**
 * Menghitung kekurangan anggaran: bagian total target pos yang tidak tertutup gaji pokok.
 * Mengembalikan 0 bila gaji belum diisi karena tidak ada pembanding yang sah.
 */
export function calculateBudgetShortfall(
  baseSalary: number,
  totalTargets: number
): number {
  const safeSalary = toIntegerRupiah(baseSalary);
  if (safeSalary <= 0) return 0;
  return Math.max(0, toIntegerRupiah(totalTargets) - safeSalary);
}

/* ══════════════════════════════════════════════════════════════════════════════
   4. FORMULA CICILAN & FINITE LIABILITIES
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Menghitung progres pelunasan utang/cicilan:
 * - `remainingAmount`: Sisa pokok utang (tidak boleh negatif)
 * - `percentage`: Persentase terbayar (0 - 100%)
 * - `isSettled`: true jika paidAmount >= totalAmount
 */
export function calculateDebtProgress(paidAmount: number, totalAmount: number): DebtProgress {
  const safePaid = Math.max(0, toIntegerRupiah(paidAmount));
  const safeTotal = Math.max(0, toIntegerRupiah(totalAmount));

  if (safeTotal <= 0) {
    return {
      paidAmount: safePaid,
      totalAmount: 0,
      remainingAmount: 0,
      percentage: 100,
      isSettled: true,
    };
  }

  const remaining = Math.max(0, safeTotal - safePaid);
  const isSettled = safePaid >= safeTotal;
  const percentage = Math.min(100, Math.round((safePaid / safeTotal) * 100));

  return {
    paidAmount: safePaid,
    totalAmount: safeTotal,
    remainingAmount: remaining,
    percentage,
    isSettled,
  };
}

/**
 * Menghitung estimasi sisa bulan pelunasan cicilan:
 * Formula: ceil(Sisa Utang / Cicilan Per Bulan)
 */
export function calculateRemainingDebtMonths(
  remainingAmount: number,
  monthlyPayment: number
): number {
  const safeRemaining = Math.max(0, toIntegerRupiah(remainingAmount));
  const safeMonthly = Math.max(0, toIntegerRupiah(monthlyPayment));

  if (safeRemaining === 0) return 0;
  if (safeMonthly === 0) return 0;

  return Math.ceil(safeRemaining / safeMonthly);
}

/**
 * Menghitung cicilan per bulan dari total pokok utang dan tenor bulan.
 * Dibulatkan ke atas ke kelipatan ribuan Rupiah terdekat agar nominal rapi
 * (contoh: Rp 4.000.000 / 12 bln -> Rp 334.000, bukan 333.334).
 */
export function calculateMonthlyInstallment(
  totalAmount: number,
  tenorMonths: number
): number {
  const safeTotal = Math.max(0, toIntegerRupiah(totalAmount));
  const safeTenor = Math.max(0, Math.floor(tenorMonths));

  if (safeTotal === 0 || safeTenor === 0) return 0;
  const rawMonthly = safeTotal / safeTenor;
  if (rawMonthly < 1000) return Math.min(safeTotal, Math.ceil(rawMonthly));
  return Math.min(safeTotal, Math.ceil(rawMonthly / 1000) * 1000);
}

/**
 * Menghitung estimasi tenor bulan dari total pokok utang dan cicilan per bulan
 * (dibulatkan ke atas integer bulan).
 */
export function calculateTenorFromMonthly(
  totalAmount: number,
  monthlyPayment: number
): number {
  const safeTotal = Math.max(0, toIntegerRupiah(totalAmount));
  const safeMonthly = Math.max(0, toIntegerRupiah(monthlyPayment));

  if (safeTotal === 0 || safeMonthly === 0) return 1;
  return Math.max(1, Math.ceil(safeTotal / safeMonthly));
}

/**
 * Sisa cicilan reguler yang masih boleh ditagih pada siklus berjalan.
 *
 * Kenapa perlu: pembayaran cicilan bisa masuk lewat dua jalan, tombol bayar di kartu cicilan
 * dan catat transaksi biasa ke pos cicilan. Tanpa fungsi ini tombol bayar selalu menagih
 * cicilan penuh, sehingga cicilan 200 rb yang sudah dicatat 100 rb tercatat total 300 rb.
 *
 * Aturan:
 * - Target siklus = min(cicilan, sisa pokok di awal siklus) (SC-05). Sisa pokok di awal siklus
 *   = `remainingDebt` (setelah pembayaran siklus ini) + `paidThisCycle`.
 * - Yang masih boleh ditagih = target dikurangi `paidThisCycle`, tidak melebihi sisa pokok,
 *   dan tidak negatif. Kelebihan di atas angka ini hanya boleh lewat Bayar Ekstra.
 *
 * Contoh: cicilan 200 rb, sudah dibayar 100 rb siklus ini, sisa pokok 1 jt -> 100 rb.
 */
export function calculateInstallmentDueThisCycle(params: {
  monthlyPayment: number;
  remainingDebt: number;
  paidThisCycle: number;
}): number {
  const safeMonthly = Math.max(0, toIntegerRupiah(params.monthlyPayment));
  const safeRemaining = Math.max(0, toIntegerRupiah(params.remainingDebt));
  const safePaid = Math.max(0, toIntegerRupiah(params.paidThisCycle));

  const cycleTarget = Math.min(safeMonthly, safeRemaining + safePaid);
  return Math.max(0, Math.min(cycleTarget - safePaid, safeRemaining));
}

/* ══════════════════════════════════════════════════════════════════════════════
   5. DANA DARURAT & KETAHANAN FINANSIAL (SAFETY MONTHS)
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Target default dana darurat awal pengguna baru (Rp 0 — diatur mandiri oleh pengguna)
 */
export const DEFAULT_EMERGENCY_FUND_TARGET = 0;

/**
 * Menghitung meteran ketahanan hidup dana darurat (Safety Months):
 * - `safetyMonths`: Jumlah bulan bertahan jika tanpa pemasukan sama sekali
 *   (Dibulatkan ke 1 desimal, misal: 4.2 bulan).
 * - `percentageOfTarget`: Capaian terhadap target dana darurat (0 - 100%).
 * - `isTargetReached`: true jika saldo >= target.
 */
export function calculateSafetyMonths(
  emergencyFundBalance: number,
  monthlyFixedExpense: number,
  target: number = DEFAULT_EMERGENCY_FUND_TARGET
): SafetyMonthsResult {
  const safeBalance = Math.max(0, toIntegerRupiah(emergencyFundBalance));
  const safeExpense = Math.max(0, toIntegerRupiah(monthlyFixedExpense));
  const safeTarget = Math.max(0, toIntegerRupiah(target));

  let safetyMonths = 0;
  if (safeExpense > 0) {
    safetyMonths = Math.round((safeBalance / safeExpense) * 10) / 10;
  }

  let percentageOfTarget = 0;
  if (safeTarget > 0) {
    percentageOfTarget = Math.min(100, Math.round((safeBalance / safeTarget) * 100));
  }

  const isTargetReached = safeTarget > 0 && safeBalance >= safeTarget;

  return {
    safetyMonths,
    targetAmount: safeTarget,
    percentageOfTarget,
    isTargetReached,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════
   6. SALDO TABUNGAN BEBAS & SINKING FUND WISHLIST
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Menghitung saldo tabungan bebas yang aman digunakan (tidak mengganggu dana darurat).
 * Sesuai Invarian 5: Dana darurat dipisahkan dari dana konsumtif/wishlist.
 *
 * Formula: max(0, Total Saldo Tabungan - Saldo Dana Darurat)
 */
export function calculateFreeSavings(
  totalSavingsBalance: number,
  emergencyFundBalance: number
): number {
  const safeTotal = Math.max(0, toIntegerRupiah(totalSavingsBalance));
  const safeEmergency = Math.max(0, toIntegerRupiah(emergencyFundBalance));

  return Math.max(0, safeTotal - safeEmergency);
}

/**
 * Menghitung progres dan milestone gamifikasi wishlist barang impian sesuai FR-10.4:
 * - >= 100%: DREAM UNLOCKED! (trophy)
 * - >= 95%: One Step Away (zap)
 * - >= 90%: Final Stretch (flame)
 * - >= 75%: Major Milestone (award)
 * - >= 50%: Halfway Hero (sparkles)
 * - < 50%: Langkah Awal (target)
 */
export function calculateWishlistProgress(
  savedAmount: number,
  targetAmount: number
): WishlistProgress {
  const safeSaved = Math.max(0, toIntegerRupiah(savedAmount));
  const safeTarget = Math.max(0, toIntegerRupiah(targetAmount));

  if (safeTarget <= 0) {
    return {
      savedAmount: safeSaved,
      targetAmount: 0,
      remainingAmount: 0,
      percentage: 100,
      isCompleted: true,
      milestone: "unlocked",
      milestoneLabel: "DREAM UNLOCKED!",
      milestoneIconKey: "trophy",
      milestoneMessage: "Target tercapai sempurna!",
    };
  }

  const remaining = Math.max(0, safeTarget - safeSaved);
  const percentage = Math.min(100, Math.round((safeSaved / safeTarget) * 100));
  const isCompleted = safeSaved >= safeTarget;

  let milestone: WishlistMilestone = "started";
  let milestoneLabel = "Langkah Awal";
  let milestoneIconKey: WishlistMilestoneIconKey = "target";
  let milestoneMessage = "Setiap rupiah membawa lebih dekat ke impian.";

  if (isCompleted || percentage >= 100) {
    milestone = "unlocked";
    milestoneLabel = "DREAM UNLOCKED! (100%)";
    milestoneIconKey = "trophy";
    milestoneMessage = "Impian berhasil tercapai! Saatnya merayakan hasil disiplin finansial!";
  } else if (percentage >= 95) {
    milestone = "one_step_away";
    milestoneLabel = "One Step Away (95%)";
    milestoneIconKey = "flame";
    milestoneMessage = "Dikit lagi kebeli, jangan kendor!";
  } else if (percentage >= 90) {
    milestone = "final_stretch";
    milestoneLabel = "Final Stretch (90%)";
    milestoneIconKey = "zap";
    milestoneMessage = "90%! Bau-bau barang impian udah kecium!";
  } else if (percentage >= 75) {
    milestone = "major_milestone";
    milestoneLabel = "Major Milestone (75%)";
    milestoneIconKey = "rocket";
    milestoneMessage = "Tinggal 25% lagi, garis finish makin deket!";
  } else if (percentage >= 50) {
    milestone = "halfway_hero";
    milestoneLabel = "Halfway Hero (50%)";
    milestoneIconKey = "sparkles";
    milestoneMessage = "Setengah jalan lagi! Momentumnya dapet banget!";
  }

  return {
    savedAmount: safeSaved,
    targetAmount: safeTarget,
    remainingAmount: remaining,
    percentage,
    isCompleted,
    milestone,
    milestoneLabel,
    milestoneIconKey,
    milestoneMessage,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════
   7. ARUS KAS BULANAN & TUTUP BUKU (END-OF-MONTH SWEEP)
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Menghitung arus kas bersih (Net Cashflow) bulan berjalan:
 * Formula: Total Pemasukan - Total Pengeluaran.
 */
export function calculateNetCashflow(totalIncome: number, totalExpenses: number): number {
  const safeIncome = Math.max(0, toIntegerRupiah(totalIncome));
  const safeExpenses = Math.max(0, toIntegerRupiah(totalExpenses));
  return safeIncome - safeExpenses;
}

/**
 * Menghitung rasio tabungan bulanan (Savings Rate %):
 * Formula: (Net Tabungan / Total Pemasukan) * 100%.
 * Jika pemasukan 0 atau net savings negatif, mengembalikan 0%.
 */
export function calculateSavingsRate(totalIncome: number, netSavings: number): number {
  const safeIncome = Math.max(0, toIntegerRupiah(totalIncome));
  const safeSavings = toIntegerRupiah(netSavings);

  if (safeIncome <= 0 || safeSavings <= 0) {
    return 0;
  }

  return Math.min(100, Math.round((safeSavings / safeIncome) * 100));
}

/**
 * Menghitung nominal yang disapu bersih ke `savings_account.balance` saat tutup buku.
 * Sesuai Invarian 6 & Skenario SC-14 (Real Cashflow Surplus Sweep):
 * Menghitung surplus kas riil dari (Total Pemasukan - Total Pengeluaran Kas).
 * Pos wajib / kebutuhan yang belum dibelanjakan (kas keluar = 0) tidak menguap,
 * melainkan diakui sebagai sisa uang kas fisik yang disapu ke tabungan bebas.
 *
 * Mendukung pemanggilan tunggal surplus `calculateMonthSweep(surplus)`
 * maupun berpasangan `calculateMonthSweep(totalIncome, totalExpenses)`.
 * Jika minus / defisit, tidak ada uang yang disapu (mengembalikan 0).
 */
export function calculateMonthSweep(
  totalIncomeOrSurplus: number,
  totalExpenses?: number
): number {
  if (totalExpenses !== undefined) {
    const safeIncome = Math.max(0, toIntegerRupiah(totalIncomeOrSurplus));
    const safeExpenses = Math.max(0, toIntegerRupiah(totalExpenses));
    return Math.max(0, safeIncome - safeExpenses);
  }
  const safeRemaining = toIntegerRupiah(totalIncomeOrSurplus);
  return Math.max(0, safeRemaining);
}

/* ══════════════════════════════════════════════════════════════════════════════
   8. SKOR DISIPLIN ANGGARAN
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * Menghitung skor disiplin anggaran (0 - 100) berdasarkan kepatuhan pos dan rasio tabungan:
 * - 70% bobot dari rasio pos yang tidak overbudget.
 * - 30% bobot dari pencapaian rasio tabungan sehat (target >= 20% pemasukan).
 */
export function calculateDisciplineScore(params: {
  totalCategories: number;
  overbudgetCategoriesCount: number;
  savingsRate: number;
}): number {
  const { totalCategories, overbudgetCategoriesCount, savingsRate } = params;

  const adherenceRatio =
    totalCategories > 0
      ? Math.max(0, (totalCategories - overbudgetCategoriesCount) / totalCategories)
      : 1;

  const adherencePoints = Math.round(adherenceRatio * 70);
  const savingsPoints = Math.min(30, Math.round((Math.max(0, savingsRate) / 20) * 30));

  return Math.min(100, Math.max(0, adherencePoints + savingsPoints));
}
