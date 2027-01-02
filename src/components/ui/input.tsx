import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Teks kolom isian < 16 px membuat Safari iOS memperbesar layar setiap kali kolom disentuh
 * (PLANAUDITUI M8, prasyarat izin zoom K2). Bila pemakai mengecilkan teks (`text-xs`,
 * `text-sm`, atau `text-[..px]` < 16), di layar < 768 px teks dipaksa 16 px. Ukuran yang
 * lebih besar (misal `text-lg` di kolom Nominal) dibiarkan.
 */
const SMALL_TEXT_CLASS = /(?:^|\s)text-(?:xs|sm|\[(?:[0-9]|1[0-5])px\])(?=\s|$)/

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "brutal-input h-9 w-full min-w-0 rounded-xl bg-card px-3 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted/60 disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm pointer-coarse:text-base dark:bg-card dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className,
        className &&
          SMALL_TEXT_CLASS.test(className) &&
          "max-md:text-base pointer-coarse:text-base"
      )}
      {...props}
    />
  )
}

export { Input }
