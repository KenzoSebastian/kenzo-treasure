import type { TooltipContentProps } from "recharts";

/**
 * Props tooltip kustom Recharts yang dipasang sebagai elemen (`content={<X />}`).
 * Recharts mengisi `active` dan `payload` saat merender, jadi keduanya opsional di
 * titik pemakaian. Menggantikan `any` di tooltip grafik (PLANAUDITUI No 63).
 */
export type ChartTooltipProps = Partial<
  Pick<TooltipContentProps<number, string>, "active" | "payload">
>;
