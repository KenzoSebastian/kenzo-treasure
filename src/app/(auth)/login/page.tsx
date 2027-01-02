"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { login } from "@/actions/auth";
import { runWithActionToast } from "@/lib/action-toast";
import { loginSchema } from "@/schemas/auth.schema";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AuthBackground } from "@/components/features/auth/AuthBackground";
import { PasswordInput } from "@/components/features/auth/PasswordInput";
import { touchHitAreaClassName } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function LoginPage() {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [formData, setFormData] = React.useState({
    email: "",
    password: "",
  });
  const [errors, setErrors] = React.useState<{
    email?: string;
    password?: string;
    form?: string;
  }>({});

  function handleInputChange(field: "email" | "password", value: string) {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field] || errors.form) {
      setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const validation = loginSchema.safeParse(formData);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      setErrors({
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0],
      });
      return;
    }

    setErrors({});

    startTransition(async () => {
      const result = await runWithActionToast({
        loading: "Memeriksa akun…",
        run: () => login(formData),
        success: (data) => ({
          type: "success",
          title: "Berhasil masuk",
          description:
            data.onboardingCompletedAt === null
              ? "Mengalihkan ke penyiapan awal keuangan Anda."
              : "Mengalihkan ke dashboard Anda.",
        }),
        failure: (failed) => ({
          type: "error",
          title: "Belum berhasil masuk",
          description: failed.error || "Email atau kata sandi salah",
        }),
        isSafeToRetry: true,
      });

      if (!result.success) {
        if (result.fieldErrors) {
          setErrors({
            email: result.fieldErrors.email?.[0],
            password: result.fieldErrors.password?.[0],
          });
        }
        return;
      }

      const needsOnboarding = result.data.onboardingCompletedAt === null;
      router.push(needsOnboarding ? "/onboarding" : "/dashboard");
      router.refresh();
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
            Masuk ke Akun
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Pantau arus kas dan pos anggaran siklus Anda.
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
              placeholder="Masukkan kata sandi"
              value={formData.password}
              onChange={(e) => handleInputChange("password", e.target.value)}
              hasError={Boolean(errors.password)}
              autoComplete="off"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-destructive">{errors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="brutal-btn min-h-11 w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-50 cursor-pointer"
          >
            {isPending ? "Memproses..." : "Masuk"}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-muted-foreground">
          Belum punya akun?{" "}
          <Link
            href="/register"
            className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Daftar di sini
          </Link>
        </div>
      </div>
    </main>
  );
}
