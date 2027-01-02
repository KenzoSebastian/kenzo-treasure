import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Area sentuh tak terlihat minimal 44 × 44 px, HANYA di layar sentuh (`pointer: coarse`).
 *
 * Kenapa pseudo-element, bukan `min-h-11`: tombol kecil (24–36 px) tetap terlihat sama
 * di HP maupun laptop, tidak ada baris yang ikut membesar. `::after` diletakkan di tengah
 * tombol dengan ukuran `max(100%, 44px)`, jadi tombol yang sudah ≥ 44 px tidak melebar
 * sama sekali, dan tombol yang ukurannya ditimpa lewat `className` (misal `size-7`, `h-9`)
 * tetap mendapat area yang pas tanpa perlu inset per ukuran.
 *
 * Syarat pemakaian:
 * - Elemen wajib `relative` (atau `absolute`/`fixed`) agar `::after` menempel ke tombol.
 * - Elemen tidak boleh `overflow-hidden`, karena area sentuhnya ikut terpotong.
 * - Beri jarak antar-tombol bertetangga minimal (44 px − ukuran tombol) / 2 di layar sentuh,
 *   karena pada area yang menumpuk, tombol yang ditulis belakangan yang menang.
 */
const touchHitAreaClassName =
  "pointer-coarse:after:absolute pointer-coarse:after:top-1/2 pointer-coarse:after:left-1/2 pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 pointer-coarse:after:-translate-1/2"

const buttonVariants = cva(
  // `relative` untuk area sentuh; `className` berisi `absolute`/`fixed` tetap menang lewat tailwind-merge.
  // Di dalam kalender, sel tanggal berdempetan tanpa jarak sehingga area sentuh dimatikan
  // (kalau tidak, ketukan di tepi kanan sebuah tanggal memilih tanggal sebelahnya).
  [
    touchHitAreaClassName,
    "group/button relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform,scale,opacity] duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 in-data-[slot=calendar]:after:hidden",
  ],
  {
    variants: {
      variant: {
        default:
          "brutal-btn bg-primary text-primary-foreground hover:bg-primary/90",
        outline:
          "brutal-btn bg-card text-foreground hover:bg-muted/80 hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:bg-card dark:hover:bg-muted",
        secondary:
          "brutal-btn bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 active:scale-[0.97] motion-reduce:active:scale-100",
        destructive:
          "brutal-btn bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants, touchHitAreaClassName }
