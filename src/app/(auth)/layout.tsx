import type * as React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Masuk atau Daftar | Kenzo Treasury",
  description:
    "Masuk ke akun Anda atau buat akun baru untuk mengelola anggaran siklus gajian dan tabungan.",
};

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
