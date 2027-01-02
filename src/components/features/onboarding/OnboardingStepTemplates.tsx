"use client";

/**
 * Langkah 2 Onboarding Wizard: template pos anggaran rutin dengan bar alokasi real-time,
 * mode target Rp / % gaji, dan pemilih ikon per baris (dipindah apa adanya dari
 * `OnboardingWizard.tsx`, F7). State milik `useOnboardingWizard`.
 */

import { Plus, Trash2 } from "lucide-react";
import { Button, touchHitAreaClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppCategoryIcon } from "@/components/common/AppCategoryIcon";
import { IconPicker } from "@/components/common/IconPicker";
import { SlidingSegmentedControl } from "@/components/common/SlidingSegmentedControl";
import { formatRupiah, parseRupiah } from "@/lib/financial-calculations";
import { cn } from "@/lib/utils";
import type { CategoryGroup } from "@/db/schema";
import type { OnboardingTemplateItem } from "./use-onboarding-wizard";

const GROUP_OPTIONS: Array<{ value: CategoryGroup; label: string }> = [
  { value: "pos_wajib", label: "Pos Wajib" },
  { value: "kebutuhan", label: "Kebutuhan" },
];

interface OnboardingStepTemplatesProps {
  baseSalary: number;
  allocatedFixedBudget: number;
  remainingUnallocated: number;
  allocationPercent: number;
  templates: OnboardingTemplateItem[];
  activeIconRowId: string | null;
  setActiveIconRowId: (id: string | null) => void;
  handleAddTemplateRow: () => void;
  handleRemoveTemplateRow: (id: string) => void;
  handleUpdateTemplateRow: (
    id: string,
    patch: Partial<OnboardingTemplateItem>
  ) => void;
}

export function OnboardingStepTemplates({
  baseSalary,
  allocatedFixedBudget,
  remainingUnallocated,
  allocationPercent,
  templates,
  activeIconRowId,
  setActiveIconRowId,
  handleAddTemplateRow,
  handleRemoveTemplateRow,
  handleUpdateTemplateRow,
}: OnboardingStepTemplatesProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Pos Anggaran Rutin
          </h2>
          <p className="text-xs text-muted-foreground">
            Atur daftar pos pengeluaran bulanan dan target alokasinya.
          </p>
        </div>
      </div>

      {/* Live Allocation Bar */}
      <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-2 tabular-nums">
        <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
          <span className="text-muted-foreground">
            Alokasi Pos Rutin:{" "}
            <strong className="text-foreground">
              {formatRupiah(allocatedFixedBudget)}
            </strong>{" "}
            dari {formatRupiah(baseSalary)}
          </span>
          <span
            className={cn(
              "font-bold",
              remainingUnallocated < 0
                ? "text-destructive"
                : "text-success"
            )}
          >
            Sisa Uang Bebas: {formatRupiah(remainingUnallocated)}
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
              remainingUnallocated < 0
                ? "bg-destructive"
                : "bg-success"
            )}
            style={{ width: `${allocationPercent}%` }}
          />
        </div>
      </div>

      {/* Daftar Baris Pos Anggaran Tambahan User */}
      {templates.length > 0 && (
        <div className="space-y-3">
          {templates.map((tpl, index) => {
            const isPickingIcon = activeIconRowId === tpl.id;
            const rowLabel = tpl.name.trim() || `Pos anggaran ${index + 1}`;
            return (
              <div
                key={tpl.id}
                className="rounded-xl border border-border/70 bg-background p-3.5 sm:p-4 space-y-3"
              >
                {/* Baris 1: Ikon + Input Nama Pos + Tombol Hapus */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIconRowId(isPickingIcon ? null : tpl.id)
                    }
                    className={cn(
                      "relative flex size-9 items-center justify-center shrink-0 rounded-xl border border-border/70 bg-muted/30 hover:bg-muted transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                      touchHitAreaClassName
                    )}
                    title="Pilih ikon pos anggaran"
                    aria-label={`Pilih ikon untuk ${rowLabel}`}
                  >
                    <AppCategoryIcon
                      iconKey={tpl.icon}
                      group={tpl.group}
                      size="xs"
                    />
                  </button>

                  <div className="flex-1 min-w-0">
                    <Input
                      id={`onboard-tpl-name-${tpl.id}`}
                      type="text"
                      maxLength={50}
                      aria-label={`Nama pos anggaran ${index + 1}`}
                      placeholder="Nama pos anggaran (misal: Kebutuhan Pokok)"
                      value={tpl.name}
                      onChange={(e) =>
                        handleUpdateTemplateRow(tpl.id, {
                          name: e.target.value,
                        })
                      }
                      className="h-9 rounded-lg text-xs"
                    />
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveTemplateRow(tpl.id)}
                    className="size-9 rounded-lg text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
                    aria-label={`Hapus ${rowLabel}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>

                {/* Baris 2: Segmented Control Group + Target Anggaran / Otomatis Badge */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
                  <div className="w-full sm:w-auto">
                    <SlidingSegmentedControl
                      options={GROUP_OPTIONS}
                      value={tpl.group}
                      onValueChange={(nextGroup) =>
                        handleUpdateTemplateRow(tpl.id, {
                          group: nextGroup,
                        })
                      }
                      role="radiogroup"
                      ariaLabel={`Kelompok pos ${rowLabel}`}
                      size="sm"
                      className="w-full sm:w-auto"
                    />
                  </div>

                  <div className="w-full sm:w-auto shrink-0 flex items-center">
                    <div className="flex h-10 pointer-coarse:h-12 w-full sm:w-64 shrink-0 items-center rounded-xl border border-input bg-transparent dark:bg-input/30 overflow-hidden focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40 transition-[border-color,box-shadow] duration-150 shadow-2xs">
                        {/* Toggle Mode: Rp vs % Gaji dengan Animasi Transisi Sliding Pill */}
                        <div className="relative inline-flex h-full items-center bg-muted/40 p-1 border-r border-border/60 shrink-0 select-none">
                          {/* Sliding Indicator Pill */}
                          <span
                            aria-hidden="true"
                            className={cn(
                              "pointer-events-none absolute top-1 bottom-1 left-1 w-8 pointer-coarse:w-10 rounded-md bg-background shadow-2xs transition-transform duration-200 ease-out motion-reduce:transition-none",
                              tpl.targetMode === "percent"
                                ? "translate-x-full"
                                : "translate-x-0"
                            )}
                          />
                          <button
                            type="button"
                            aria-pressed={tpl.targetMode !== "percent"}
                            aria-label={`Target dalam Rupiah untuk ${rowLabel}`}
                            onClick={() =>
                              handleUpdateTemplateRow(tpl.id, {
                                targetMode: "rp",
                              })
                            }
                            title="Input nominal langsung dalam Rupiah"
                            className={cn(
                              "relative z-10 h-full w-8 pointer-coarse:w-10 inline-flex items-center justify-center rounded-md text-xs font-bold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                              tpl.targetMode !== "percent"
                                ? "text-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            Rp
                          </button>
                          <button
                            type="button"
                            disabled={baseSalary <= 0}
                            aria-pressed={tpl.targetMode === "percent"}
                            aria-label={`Target dalam persen gaji untuk ${rowLabel}`}
                            onClick={() => {
                              const currentPct =
                                baseSalary > 0
                                  ? Math.min(
                                      100,
                                      Math.round(
                                        (tpl.targetBudget / baseSalary) *
                                          100
                                      )
                                    )
                                  : 0;
                              handleUpdateTemplateRow(tpl.id, {
                                targetMode: "percent",
                                targetPercent: currentPct,
                              });
                            }}
                            title={
                              baseSalary <= 0
                                ? "Isi gaji pokok terlebih dahulu untuk memilih target persentase"
                                : "Target sebagai persentase dari gaji pokok"
                            }
                            className={cn(
                              "relative z-10 h-full w-8 pointer-coarse:w-10 inline-flex items-center justify-center rounded-md text-xs font-bold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                              tpl.targetMode === "percent"
                                ? "text-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            %
                          </button>
                        </div>

                        {/* Input Target (Rp atau %) + Live Inline Equivalent */}
                        {tpl.targetMode === "percent" ? (
                          (() => {
                            const percentStr =
                              tpl.targetPercent !== undefined &&
                              tpl.targetPercent > 0
                                ? String(tpl.targetPercent)
                                : baseSalary > 0 &&
                                  tpl.targetBudget > 0
                                ? String(
                                    Math.min(
                                      100,
                                      Math.round(
                                        (tpl.targetBudget /
                                          baseSalary) *
                                          100
                                      )
                                    )
                                  )
                                : "";
                            return (
                              <div className="flex h-full flex-1 items-center px-2.5 min-w-0">
                                <div className="inline-flex items-center">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    aria-label={`Persentase target gaji untuk ${rowLabel}`}
                                    placeholder="0"
                                    value={percentStr}
                                    // Lebar dalam `em` (rumus px lama ÷ 12 px) agar ikut membesar
                                    // saat teks 16 px di HP; di desktop (12 px) hasilnya sama persis.
                                    style={{
                                      width: `${
                                        (Math.max(
                                          1,
                                          (percentStr || "0").length
                                        ) *
                                          8.5 +
                                          2) /
                                        12
                                      }em`,
                                    }}
                                    onChange={(e) => {
                                      const raw =
                                        e.target.value.replace(
                                          /[^0-9]/g,
                                          ""
                                        );
                                      const pct = Math.min(
                                        100,
                                        Math.max(
                                          0,
                                          raw === "" ? 0 : Number(raw)
                                        )
                                      );
                                      const budget = Math.round(
                                        (pct / 100) * baseSalary
                                      );
                                      handleUpdateTemplateRow(tpl.id, {
                                        targetPercent:
                                          raw === "" ? 0 : pct,
                                        targetBudget: budget,
                                      });
                                    }}
                                    className="h-full bg-transparent text-xs max-md:text-base pointer-coarse:text-base font-semibold tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none text-left p-0 m-0"
                                  />
                                  <span className="text-xs max-md:text-base pointer-coarse:text-base font-bold text-muted-foreground select-none pl-0.5">
                                    %
                                  </span>
                                </div>
                                {baseSalary > 0 &&
                                  tpl.targetBudget > 0 && (
                                    <span className="ml-auto text-xs text-muted-foreground truncate select-none tabular-nums pl-1.5 font-medium">
                                      = {formatRupiah(tpl.targetBudget)}
                                    </span>
                                  )}
                              </div>
                            );
                          })()
                        ) : (
                          <div className="flex h-full flex-1 items-center px-2.5 min-w-0">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Target anggaran Rupiah untuk ${rowLabel}`}
                              placeholder="0"
                              value={
                                tpl.targetBudget > 0
                                  ? tpl.targetBudget.toLocaleString(
                                      "id-ID"
                                    )
                                  : "0"
                              }
                              onChange={(e) => {
                                const nominal = parseRupiah(
                                  e.target.value
                                );
                                const pct =
                                  baseSalary > 0
                                    ? Math.min(
                                        100,
                                        Math.round(
                                          (nominal / baseSalary) * 100
                                        )
                                      )
                                    : 0;
                                handleUpdateTemplateRow(tpl.id, {
                                  targetBudget: nominal,
                                  targetPercent: pct,
                                });
                              }}
                              className="h-full flex-1 min-w-0 bg-transparent text-xs max-md:text-base pointer-coarse:text-base font-semibold tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none text-left"
                            />
                            {baseSalary > 0 && tpl.targetBudget > 0 && (
                              <span className="ml-auto text-xs text-muted-foreground shrink-0 select-none tabular-nums pl-1.5 font-medium">
                                ≈{" "}
                                {(
                                  (tpl.targetBudget / baseSalary) *
                                  100
                                )
                                  .toFixed(1)
                                  .replace(".0", "")}
                                %
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                  </div>
                </div>

                {/* Expandable Icon Picker */}
                {isPickingIcon && (
                  <div className="pt-2 border-t border-border/50">
                    <IconPicker
                      value={tpl.icon}
                      onChange={(nextIcon) => {
                        handleUpdateTemplateRow(tpl.id, {
                          icon: nextIcon,
                        });
                        setActiveIconRowId(null);
                      }}
                      fallbackGroup={tpl.group}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tombol Tambah Baris Pos Anggaran Lebar Penuh (w-full) */}
      <Button
        type="button"
        variant="outline"
        onClick={handleAddTemplateRow}
        className="w-full h-10 rounded-xl gap-2 text-xs font-semibold justify-center"
      >
        <Plus className="size-4 text-primary" aria-hidden="true" />
        <span>Tambah Baris Pos Anggaran</span>
      </Button>
    </div>
  );
}
