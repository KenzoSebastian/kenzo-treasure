"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { register } from "@/actions/auth";
import { registerSchema } from "@/schemas/auth.schema";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AuthBackground } from "@/components/features/auth/AuthBackground";

export default function RegisterPage() {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [formData, setFormData] = React.useState({
    fullName: "",
    email: "",
    password: "",
  });
  const [errors, setErrors] = React.useState<{
    fullName?: string;
    email?: string;
    password?: string;
    form?: string;
  }>({});

  function handleInputChange(
    field: "fullName" | "email" | "password",
    value: string
  ) {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field] || errors.form) {
      setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const validation = registerSchema.safeParse(formData);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      setErrors({
        fullName: fieldErrors.fullName?.[0],
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0],
      });
      return;
    }

    setErrors({});

    startTransition(async () => {
      const result = await register(formData);

      if (!result.success) {
        if (result.fieldErrors) {
          setErrors({
            fullName: result.fieldErrors.fullName?.[0],
            email: result.fieldErrors.email?.[0],
            password: result.fieldErrors.password?.[0],
          });
        }
        toast.error(result.error || "Gagal mendaftarkan akun");
        return;
      }

      toast.success(
        "Akun berhasil didaftarkan! Silakan masuk menggunakan akun baru Anda."
      );
      router.push("/login?registered=1");
      router.refresh();
    });
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden p-4">
      <AuthBackground />
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle className="brutal-btn size-9 rounded-full bg-card" />
      </div>
      <div className="brutal-card relative z-10 w-full max-w-sm rounded-2xl bg-card p-6 sm:p-7">
        <div className="mb-6 text-center">
          <div className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold tracking-wide text-primary">
            Kenzo Treasury
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">
            Daftar Akun Baru
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Mulai kelola finansial mandiri bulananmu.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {errors.form && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
              {errors.form}
            </div>
          )}

          <div>
            <label
              htmlFor="fullName"
              className="block text-xs font-semibold text-foreground mb-1.5"
            >
              Nama Lengkap
            </label>
            <input
              id="fullName"
              type="text"
              disabled={isPending}
              placeholder="Nama Lengkap Anda"
              value={formData.fullName}
              onChange={(e) => handleInputChange("fullName", e.target.value)}
              className={`w-full rounded-xl bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 transition-all ${
                errors.fullName
                  ? "border-2 border-destructive focus:ring-2 focus:ring-destructive/30"
                  : "brutal-input"
              }`}
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-destructive">{errors.fullName}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="email"
              className="block text-xs font-semibold text-foreground mb-1.5"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              disabled={isPending}
              placeholder="nama@email.com"
              value={formData.email}
              onChange={(e) => handleInputChange("email", e.target.value)}
              className={`w-full rounded-xl bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 transition-all ${
                errors.email
                  ? "border-2 border-destructive focus:ring-2 focus:ring-destructive/30"
                  : "brutal-input"
              }`}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-destructive">{errors.email}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-semibold text-foreground mb-1.5"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              disabled={isPending}
              placeholder="Minimal 6 karakter"
              value={formData.password}
              onChange={(e) => handleInputChange("password", e.target.value)}
              className={`w-full rounded-xl bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 transition-all ${
                errors.password
                  ? "border-2 border-destructive focus:ring-2 focus:ring-destructive/30"
                  : "brutal-input"
              }`}
            />
            {errors.password && (
              <p className="mt-1 text-xs text-destructive">{errors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="brutal-btn w-full rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {isPending ? "Mendaftarkan..." : "Daftar"}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-muted-foreground">
          Sudah punya akun?{" "}
          <Link
            href="/login"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Masuk di sini
          </Link>
        </div>
      </div>
    </div>
  );
}
