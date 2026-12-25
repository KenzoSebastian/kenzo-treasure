"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { isFromToast, prefersTouchInput } from "@/lib/overlay-guards"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/40 dark:bg-black/65 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onPointerDownOutside,
  onInteractOutside,
  onOpenAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        // Layar < 640 px (M5, K13): dialog menempel di atas area yang terlihat dan tingginya
        // dibatasi ruang di atas keyboard, sehingga tombol Simpan di footer tetap terjangkau.
        // `max-sm:max-h-*` memakai varian agar tidak tergusur `max-h-[90dvh]` milik pemakai
        // (berlaku di layar besar). Variabel CSS diisi `VisualViewportSync`; tanpa itu jatuh
        // ke `0px`/`100dvh`. Layar ≥ 640 px tetap di tengah seperti sebelumnya.
        className={cn(
          "fixed top-[calc(var(--app-viewport-top,0px)+0.75rem)] left-1/2 z-50 flex flex-col w-full max-w-[calc(100%-2rem)] max-sm:max-h-[calc(var(--app-viewport-height,100dvh)-1.5rem)] -translate-x-1/2 sm:top-1/2 sm:-translate-y-1/2 rounded-2xl border-2 border-primary bg-popover p-0 gap-0 text-sm text-popover-foreground shadow-xl duration-100 outline-none sm:max-w-md overflow-hidden data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        onPointerDownOutside={(event) => {
          onPointerDownOutside?.(event)
          if (isFromToast(event)) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          onInteractOutside?.(event)
          if (isFromToast(event)) event.preventDefault()
        }}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event)
          // Di layar sentuh jangan fokuskan kolom pertama: keyboard akan muncul sendiri di
          // tengah animasi. Fokus dipindah ke kotak dialog (tabIndex -1 dari Radix) supaya
          // pembaca layar tetap mulai dari dialog dan Esc/Tab tetap terkunci di dalamnya.
          if (event.defaultPrevented || !prefersTouchInput()) return
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus({ preventScroll: true })
          }
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="outline"
              className="absolute top-3.5 right-3.5 size-8 rounded-xl z-50 text-foreground"
              size="icon-sm"
            >
              <XIcon className="size-4" />
              <span className="sr-only">Close</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 pr-12", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      // Sama seperti `DrawerFooter`: tombol footer menyingkir selama keyboard HP terbuka dan
      // muncul lagi setelah keyboard ditutup.
      className={cn(
        "w-full border-t border-border/60 bg-background px-6 py-4 flex flex-row items-center justify-end gap-2.5 shrink-0 mt-auto in-data-[keyboard=open]:sr-only",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
