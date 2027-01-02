"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  hasError?: boolean;
}

/**
 * Input password Neo-Brutalism dengan tombol reveal (ikon mata) di sisi kanan
 * dan padding kanan aman (`pr-11`) agar teks panjang tidak menabrak ikon.
 */
export function PasswordInput({
  hasError = false,
  className,
  disabled,
  autoComplete = "off",
  autoCorrect = "off",
  autoCapitalize = "none",
  spellCheck = false,
  ...props
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = React.useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={showPassword ? "text" : "password"}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        autoComplete={autoComplete}
        autoCorrect={autoCorrect}
        autoCapitalize={autoCapitalize}
        spellCheck={spellCheck}
        className={cn(
          "w-full rounded-xl bg-background py-2 pl-3 pr-11 text-base md:text-sm pointer-coarse:text-base text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 transition-colors duration-150",
          hasError
            ? "border-2 border-destructive focus:ring-2 focus:ring-destructive/30"
            : "brutal-input",
          className
        )}
      />
      <button
        type="button"
        onClick={() => setShowPassword((prev) => !prev)}
        disabled={disabled}
        aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        title={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex size-7 items-center justify-center rounded-lg pointer-coarse:after:absolute pointer-coarse:after:-inset-2 text-muted-foreground hover:text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 transition-colors duration-150 cursor-pointer"
      >
        {showPassword ? (
          <EyeOff className="size-4" aria-hidden="true" />
        ) : (
          <Eye className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
