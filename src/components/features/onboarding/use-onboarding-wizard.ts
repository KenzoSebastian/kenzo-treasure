"use client";

/**
 * ==============================================================================
 * Kenzo Treasury — State & Aksi Onboarding Wizard (dipindah dari `OnboardingWizard.tsx`, F7)
 * ==============================================================================
 *
 * Seluruh state, turunan angka, dan handler wizard 3 langkah dipindah apa adanya ke hook ini,
 * dengan urutan pemanggilan hook React yang sama. Komponen langkah hanya menerima nilai dan
 * handler dari sini. Tipe baris dan `recalculatePercentTemplates` ikut pindah dan tetap
 * di-re-export oleh `OnboardingWizard.tsx` agar impor lama tidak berubah.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { parsePayday } from "@/components/common/PaydayField";
import { runWithActionToast } from "@/lib/action-toast";
import { parseRupiah } from "@/lib/financial-calculations";
import { DEFAULT_PAYDAY } from "@/lib/month-cycle";
import {
  parseTenorMonths,
  TENOR_MONTHS_ERROR,
} from "@/lib/numeric-input";
import { completeOnboarding, skipOnboarding } from "@/actions/onboarding";
import { MAX_RUPIAH_AMOUNT } from "@/schemas/money";
import type { CategoryGroup } from "@/db/schema";
import type { OnboardingWizardProps } from "./OnboardingWizard";

export interface OnboardingTemplateItem {
  id: string;
  name: string;
  icon: string;
  group: CategoryGroup;
  targetBudget: number;
  sortOrder: number;
  targetMode?: "rp" | "percent";
  targetPercent?: number;
}

export interface OnboardingLiabilityItem {
  id: string;
  name: string;
  icon: string;
  totalAmount: number;
  paidAmount: number;
  monthlyPayment: number;
  /** Teks tenor selama diketik; baru diubah ke angka saat submit (audit UI No 37). */
  totalMonths: string;
}

/**
 * Menghitung ulang nominal pos bertipe persen setelah gaji pokok berubah (audit No 22).
 *
 * Pos persen menyimpan `targetPercent` sebagai sumber kebenaran, dan `targetBudget`
 * hanya turunannya. Tanpa hitung ulang, mengubah gaji di langkah 1 setelah mengisi
 * 10% di langkah 2 membuat nominal tetap memakai gaji lama. Pos bernominal tetap (`rp`)
 * dikembalikan apa adanya. Referensi array dipertahankan bila tidak ada yang berubah.
 */
export function recalculatePercentTemplates(
  templates: OnboardingTemplateItem[],
  baseSalary: number
): OnboardingTemplateItem[] {
  const salary = Math.max(0, baseSalary);
  let changed = false;
  const next = templates.map((tpl) => {
    if (tpl.targetMode !== "percent") return tpl;
    const budget = Math.round(((tpl.targetPercent ?? 0) / 100) * salary);
    if (budget === tpl.targetBudget) return tpl;
    changed = true;
    return { ...tpl, targetBudget: budget };
  });
  return changed ? next : templates;
}

export type UseOnboardingWizardOptions = Omit<
  OnboardingWizardProps,
  "userName" | "initialPayday"
> & {
  /** Sudah diberi nilai bawaan `DEFAULT_PAYDAY` oleh `OnboardingWizard`. */
  initialPayday: number;
};

export function useOnboardingWizard({
  initialBaseSalary,
  initialPayday,
  initialEmergencyFundTarget,
  initialTemplates,
}: UseOnboardingWizardOptions) {
  const router = useRouter();
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [salaryRaw, setSalaryRaw] = React.useState(
    String(Math.max(0, initialBaseSalary ?? 0))
  );
  const [paydayRaw, setPaydayRaw] = React.useState(String(initialPayday));
  const [emergencyRaw, setEmergencyRaw] = React.useState(
    String(Math.max(0, initialEmergencyFundTarget ?? 0))
  );
  const [initialFreeSavingsRaw, setInitialFreeSavingsRaw] = React.useState("0");
  const [initialEmergencyRaw, setInitialEmergencyRaw] = React.useState("0");
  const [templates, setTemplates] = React.useState<OnboardingTemplateItem[]>(
    () =>
      (initialTemplates ?? [])
        .filter((t) => t.group !== "uang_bebas_tabungan")
        .map((t, idx) => {
          const base = Math.max(0, initialBaseSalary ?? 0);
          return {
            id: t.id,
            name: t.name,
            icon: t.icon,
            group: t.group,
            targetBudget: t.targetBudget,
            sortOrder: t.sortOrder ?? idx + 1,
            targetMode: "rp",
            targetPercent:
              base > 0
                ? Math.min(100, Math.round((t.targetBudget / base) * 100))
                : 0,
          };
        })
  );
  const [liabilities, setLiabilities] = React.useState<
    OnboardingLiabilityItem[]
  >([]);
  const [activeIconRowId, setActiveIconRowId] = React.useState<string | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();
  const [isSkipping, startSkipTransition] = React.useTransition();
  const actionLockRef = React.useRef(false);

  const baseSalary = parseRupiah(salaryRaw);
  const payday = parsePayday(paydayRaw);
  const emergencyFundTarget = parseRupiah(emergencyRaw);
  const initialFreeSavings = parseRupiah(initialFreeSavingsRaw);
  const initialEmergencyFund = parseRupiah(initialEmergencyRaw);

  const allocatedFixedBudget = React.useMemo(() => {
    const tplSum = templates
      .filter((t) => t.group !== "uang_bebas_tabungan")
      .reduce((acc, item) => acc + item.targetBudget, 0);
    const liabSum = liabilities.reduce(
      (acc, item) => acc + item.monthlyPayment,
      0
    );
    return tplSum + liabSum;
  }, [templates, liabilities]);

  /** Satu pintu ubah gaji: pos bertipe persen ikut dihitung ulang (audit No 22). */
  const applyBaseSalary = (nextSalary: number) => {
    const safeSalary = Math.max(0, nextSalary);
    setSalaryRaw(String(safeSalary));
    setTemplates((prev) => {
      const recalculated = recalculatePercentTemplates(prev, safeSalary);
      if (safeSalary > 0) return recalculated;
      // Saat gaji kembali 0, tombol `%` tidak aktif — kembalikan mode pos ke `rp` agar tidak terjebak.
      return recalculated.map((tpl) =>
        tpl.targetMode === "percent"
          ? { ...tpl, targetMode: "rp", targetPercent: 0 }
          : tpl
      );
    });
  };

  const remainingUnallocated = baseSalary - allocatedFixedBudget;
  const allocationPercent =
    baseSalary > 0
      ? Math.min(100, Math.round((allocatedFixedBudget / baseSalary) * 100))
      : 0;

  const handleAddTemplateRow = () => {
    const nextIdx = templates.length + 1;
    setTemplates((prev) => [
      ...prev,
      {
        id: `tpl-${Date.now()}-${nextIdx}`,
        name: "",
        icon: "help-circle",
        group: "kebutuhan",
        targetBudget: 0,
        sortOrder: nextIdx,
        targetMode: "rp",
        targetPercent: 0,
      },
    ]);
  };

  const handleRemoveTemplateRow = (id: string) => {
    setTemplates((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateTemplateRow = (
    id: string,
    patch: Partial<OnboardingTemplateItem>
  ) => {
    setTemplates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
    setErrorMsg(null);
  };

  const handleAddLiabilityRow = () => {
    const nextIdx = liabilities.length + 1;
    setLiabilities((prev) => [
      ...prev,
      {
        id: `liab-${Date.now()}-${nextIdx}`,
        name: "",
        icon: "credit-card",
        totalAmount: 0,
        paidAmount: 0,
        monthlyPayment: 0,
        totalMonths: "12",
      },
    ]);
  };

  const handleRemoveLiabilityRow = (id: string) => {
    setLiabilities((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateLiabilityRow = (
    id: string,
    patch: Partial<OnboardingLiabilityItem>
  ) => {
    setLiabilities((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
    setErrorMsg(null);
  };

  const handleNextStep = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    setErrorMsg(null);
    if (step === 1) {
      if (baseSalary < 0 || emergencyFundTarget < 0) {
        setErrorMsg("Nominal tidak boleh bernilai negatif.");
        return;
      }
      if (
        baseSalary > MAX_RUPIAH_AMOUNT ||
        emergencyFundTarget > MAX_RUPIAH_AMOUNT ||
        initialFreeSavings > MAX_RUPIAH_AMOUNT ||
        initialEmergencyFund > MAX_RUPIAH_AMOUNT
      ) {
        setErrorMsg("Nominal melebihi batas maksimum yang didukung.");
        return;
      }
      if (payday === null) {
        setErrorMsg("Tanggal gajian harus antara 1 dan 31.");
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      const hasInvalidRow = templates.some((t) => t.name.trim().length < 2);
      if (hasInvalidRow) {
        setErrorMsg(
          "Setiap pos anggaran wajib memiliki nama minimal 2 karakter atau hapus baris kosong."
        );
        return;
      }
      if (templates.some((t) => t.name.trim().length > 50)) {
        setErrorMsg("Nama pos anggaran maksimal 50 karakter.");
        return;
      }
      setStep(3);
    }
  };

  const handleSkip = () => {
    if (actionLockRef.current || isSubmitting || isSkipping) return;
    actionLockRef.current = true;
    setErrorMsg(null);
    startSkipTransition(async () => {
      try {
        const res = await runWithActionToast({
          loading: "Melewati penyiapan awal…",
          run: () => skipOnboarding(),
          success: () => ({
            type: "info",
            title: "Penyiapan awal dilewati",
            description: "Anda dapat mengaturnya kapan saja di Pengaturan.",
          }),
          failure: "Penyiapan awal belum dilewati",
        });
        if (!res.success) {
          setErrorMsg(res.error);
          return;
        }
        router.push("/dashboard");
        router.refresh();
      } finally {
        actionLockRef.current = false;
      }
    });
  };

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current || isSubmitting || isSkipping) return;
    if (step < 3) {
      handleNextStep();
      return;
    }
    setErrorMsg(null);

    const hasInvalidRow = templates.some((tpl) => tpl.name.trim().length < 2);
    if (hasInvalidRow) {
      setErrorMsg(
        "Setiap pos anggaran wajib memiliki nama minimal 2 karakter atau hapus baris kosong."
      );
      setStep(2);
      return;
    }

    const validTemplates = templates.map((tpl, idx) => ({
      name: tpl.name.trim(),
      icon: tpl.icon || "wallet",
      group: tpl.group === "pos_wajib" ? ("pos_wajib" as const) : ("kebutuhan" as const),
      targetBudget: Math.max(0, tpl.targetBudget),
      sortOrder: idx + 1,
    }));

    for (const liab of liabilities) {
      if (liab.name.trim().length < 2) {
        setErrorMsg("Nama cicilan minimal 2 karakter atau hapus baris kosong.");
        return;
      }
      if (liab.totalAmount <= 0 || liab.monthlyPayment <= 0) {
        setErrorMsg(
          `Cicilan "${liab.name}" wajib memiliki total utang dan cicilan bulanan lebih dari Rp 0.`
        );
        return;
      }
      if (liab.monthlyPayment > liab.totalAmount) {
        setErrorMsg(
          `Cicilan bulanan "${liab.name}" tidak boleh melebihi total pokok utang.`
        );
        return;
      }
      if (parseTenorMonths(liab.totalMonths) === null) {
        setErrorMsg(`Cicilan "${liab.name}": ${TENOR_MONTHS_ERROR}.`);
        return;
      }
    }

    actionLockRef.current = true;
    startTransition(async () => {
      try {
        const res = await runWithActionToast({
          loading: "Menyimpan penyiapan awal…",
          run: () =>
            completeOnboarding({
              defaultBaseSalary: baseSalary,
              payday: payday ?? DEFAULT_PAYDAY,
              emergencyFundTarget,
              initialFreeSavings,
              initialEmergencyFund,
              budgetTemplates: validTemplates,
              liabilities: liabilities.map((l) => ({
                name: l.name.trim(),
                icon: l.icon || "credit-card",
                totalAmount: l.totalAmount,
                paidAmount: l.paidAmount,
                monthlyPayment: l.monthlyPayment,
                // Sudah lolos validasi di atas; `?? 1` hanya penjaga tipe.
                totalMonths: parseTenorMonths(l.totalMonths) ?? 1,
              })),
              createInitialMonth: true,
            }),
          success: () => ({
            type: "success",
            title: "Penyiapan awal berhasil disimpan",
            description: "Siklus bulan pertama Anda siap digunakan.",
          }),
          failure: "Penyiapan awal belum tersimpan",
        });

        if (!res.success) {
          setErrorMsg(res.error);
          return;
        }

        router.push("/dashboard");
        router.refresh();
      } finally {
        actionLockRef.current = false;
      }
    });
  };

  return {
    step,
    setStep,
    paydayRaw,
    setPaydayRaw,
    setEmergencyRaw,
    setInitialFreeSavingsRaw,
    setInitialEmergencyRaw,
    templates,
    liabilities,
    activeIconRowId,
    setActiveIconRowId,
    errorMsg,
    setErrorMsg,
    isSubmitting,
    isSkipping,
    baseSalary,
    emergencyFundTarget,
    initialFreeSavings,
    initialEmergencyFund,
    allocatedFixedBudget,
    applyBaseSalary,
    remainingUnallocated,
    allocationPercent,
    handleAddTemplateRow,
    handleRemoveTemplateRow,
    handleUpdateTemplateRow,
    handleAddLiabilityRow,
    handleRemoveLiabilityRow,
    handleUpdateLiabilityRow,
    handleNextStep,
    handleSkip,
    handleComplete,
  };
}
