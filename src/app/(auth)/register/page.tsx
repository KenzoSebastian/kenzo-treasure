"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { register } from "@/actions/auth";
import { runWithActionToast } from "@/lib/action-toast";
import { registerFormSchema } from "@/schemas/auth.schema";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AuthBackground } from "@/components/features/auth/AuthBackground";
import { PasswordInput } from "@/components/features/auth/PasswordInput";
import { touchHitAreaClassName } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function RegisterPage() {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const isSubmittingRef = React.useRef(false);
  const [formData, setFormData] = React.useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = React.useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    form?: string;
  }>({});

  function handleInputChange(
    field: "fullName" | "email" | "password" | "confirmPassword",
    value: string
  ) {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field] || errors.form || (field === "password" && errors.confirmPassword)) {
      setErrors((prev) => ({
        ...prev,
        [field]: undefined,
        ...(field === "password" ? { confirmPassword: undefined } : {}),
        form: undefined,
      }));
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending || isSubmittingRef.current) return;

    const validation = registerFormSchema.safeParse(formData);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      setErrors({
        fullName: fieldErrors.fullName?.[0],
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0],
        confirmPassword: fieldErrors.confirmPassword?.[0],
      });
      return;
    }

    setErrors({});
    isSubmittingRef.current = true;

    startTransition(async () => {
      try {
        const { fullName, email, password } = validation.data;
        const result = await runWithActionToast({
          loading: "Mendaftarkan akun…",
          // Bila jawabannya hilang di jalan, akunnya bisa sudah jadi dengan kata sandi ini. Mendaftar
          // ulang dengan kata sandi lain akan ditolak dan yang berlaku tetap yang pertama.
          run: () =>
            register({ fullName, email, password }).catch(() => ({
              success: false,
              error:
                "Koneksi terputus. Akun Anda mungkin sudah dibuat, jadi coba masuk dulu dengan email dan kata sandi tadi.",
            })),
          success: () => ({
            type: "success",
            title: "Akun berhasil didaftarkan",
            description: "Silakan masuk menggunakan akun baru Anda.",
          }),
          failure: (failed) => ({
            type: "error",
            // Bukan "akun belum terdaftar": server bisa sudah membuat akunnya lalu gagal di profil.
            title: "Pendaftaran belum selesai",
            description: failed.error || "Gagal mendaftarkan akun",
            duration: 10_000,
          }),
        });

        if (!result.success) {
          if (result.fieldErrors) {
            setErrors({
              fullName: result.fieldErrors.fullName?.[0],
              email: result.fieldErrors.email?.[0],
              password: result.fieldErrors.password?.[0],
            });
          }
          return;
        }

        router.push("/login?registered=1");
        router.refresh();
      } finally {
        isSubmittingRef.current = false;
      }
    });
  }

  return (
    <main className="relative flex min-h-dvh w-full max-w-full items-center justify-center overflow-x-clip p-4">
      <AuthBackground />
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle className="brutal-btn size-9 rounded-full bg-card" />
      </div>
      <div className="brutal-card relative z-10 w-full max-w-sm rounded-2xl bg-card p-6 sm:p-7">
        <div className="mb-6 text-center">
          <Link
            href="/"
            className={cn(
              "relative inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold tracking-wide text-primary transition-colors duration-150 hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
              touchHitAreaClassName
            )}
          >
            Kenzo Treasury
          </Link>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">
            Daftar Akun Baru
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Atur pos anggaran dan tabungan per siklus gajian Anda.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate autoComplete="off" className="space-y-4">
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
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={isPending}
              aria-invalid={Boolean(errors.fullName) || undefined}
              placeholder="Nama lengkap Anda"
              value={formData.fullName}
              onChange={(e) => handleInputChange("fullName", e.target.value)}
              className={`w-full rounded-xl bg-background px-3 py-2 text-base md:text-sm pointer-coarse:text-base text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 transition-colors duration-150 ${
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
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={isPending}
              aria-invalid={Boolean(errors.email) || undefined}
              placeholder="nama@email.com"
              value={formData.email}
              onChange={(e) => handleInputChange("email", e.target.value)}
              className={`w-full rounded-xl bg-background px-3 py-2 text-base md:text-sm pointer-coarse:text-base text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 transition-colors duration-150 ${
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
              Kata Sandi
            </label>
            <PasswordInput
              id="password"
              disabled={isPending}
              placeholder="Minimal 6 karakter"
              value={formData.password}
              onChange={(e) => handleInputChange("password", e.target.value)}
              hasError={Boolean(errors.password)}
              autoComplete="off"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-destructive">{errors.password}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-xs font-semibold text-foreground mb-1.5"
            >
              Konfirmasi Kata Sandi
            </label>
            <PasswordInput
              id="confirmPassword"
              disabled={isPending}
              placeholder="Ulangi kata sandi"
              value={formData.confirmPassword}
              onChange={(e) => handleInputChange("confirmPassword", e.target.value)}
              hasError={Boolean(errors.confirmPassword)}
              autoComplete="off"
            />
            {errors.confirmPassword && (
              <p className="mt-1 text-xs text-destructive">
                {errors.confirmPassword}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="brutal-btn min-h-11 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-50 cursor-pointer"
          >
            {isPending ? "Mendaftarkan..." : "Daftar"}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-muted-foreground">
          Sudah punya akun?{" "}
          <Link
            href="/login"
            className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Masuk di sini
          </Link>
        </div>
      </div>
    </main>
  );
}
