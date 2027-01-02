import * as React from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";

export const metadata = {
  title: "Dashboard • Kenzo Treasury",
  description: "Ringkasan keuangan bulanan Kenzo Treasury.",
};

export default function DashboardRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardLayout>{children}</DashboardLayout>;
}
