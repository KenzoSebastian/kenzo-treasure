"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Drawer as DrawerPrimitive } from "vaul"
import { isFromToast } from "@/lib/overlay-guards"

/**
 * Root drawer `vaul` dengan dua bawaan yang dimatikan (PLANAUDITUI F1, Keputusan K11):
 *
 * - `repositionInputs={false}`: pengatur keyboard `vaul` menulis tinggi/posisi drawer
 *   sendiri memakai saklar "keyboard terbuka" yang dibalik setiap tinggi layar berubah
 *   > 60 px. Saklar itu bisa terbalik saat keyboard angka berganti ke keyboard huruf dan
 *   tersimpan sampai halaman di-refresh (M2). Posisi di atas keyboard kini dihitung ulang
 *   setiap saat dari variabel CSS `VisualViewportSync` (lihat `DrawerContent`).
 * - `noBodyStyles`: di Safari iOS `vaul` mengunci `<body>` dengan `position: fixed`
 *   lalu memulihkan scroll lewat `window.scrollTo` saat ditutup; bila terpotong keyboard
 *   yang sedang menutup, halaman tertinggal bergeser dan sentuhan meleset (M4). Scroll
 *   halaman tetap terkunci oleh Radix Dialog di dalam `vaul`.
 *
 * Keduanya masih bisa ditimpa lewat props bila suatu drawer butuh perilaku lama.
 */
function Drawer({
  repositionInputs = false,
  noBodyStyles = true,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) {
  return (
    <DrawerPrimitive.Root
      data-slot="drawer"
      repositionInputs={repositionInputs}
      noBodyStyles={noBodyStyles}
      {...props}
    />
  )
}

function DrawerTrigger({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Trigger>) {
  return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />
}

function DrawerPortal({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Portal>) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />
}

function DrawerClose({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Close>) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />
}

function DrawerOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
  return (
    <DrawerPrimitive.Overlay
      data-slot="drawer-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DrawerContent({
  className,
  children,
  onPointerDownOutside,
  onInteractOutside,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Content>) {
  return (
    <DrawerPortal data-slot="drawer-portal">
      <DrawerOverlay />
      <DrawerPrimitive.Content
        data-slot="drawer-content"
        // Saat keyboard HP terbuka (`html[data-keyboard=open]`), jarak atas drawer dikecilkan
        // dari 3 rem ke 0,75 rem agar ruang di atas keyboard dipakai kolom isian.
        className={cn(
          "group/drawer-content fixed z-50 flex h-auto flex-col border-2 border-primary bg-popover text-sm text-popover-foreground shadow-xl data-[vaul-drawer-direction=bottom]:inset-x-0 data-[vaul-drawer-direction=bottom]:bottom-(--app-keyboard-inset,0px) data-[vaul-drawer-direction=bottom]:mt-24 data-[vaul-drawer-direction=bottom]:max-h-[calc(var(--app-viewport-height,100dvh)-var(--drawer-top-gap,3rem))] in-data-[keyboard=open]:[--drawer-top-gap:0.75rem] data-[vaul-drawer-direction=bottom]:rounded-t-2xl data-[vaul-drawer-direction=left]:inset-y-0 data-[vaul-drawer-direction=left]:left-0 data-[vaul-drawer-direction=left]:w-3/4 data-[vaul-drawer-direction=left]:rounded-r-2xl data-[vaul-drawer-direction=right]:inset-y-0 data-[vaul-drawer-direction=right]:right-0 data-[vaul-drawer-direction=right]:w-3/4 data-[vaul-drawer-direction=right]:rounded-l-2xl data-[vaul-drawer-direction=top]:inset-x-0 data-[vaul-drawer-direction=top]:top-0 data-[vaul-drawer-direction=top]:mb-24 data-[vaul-drawer-direction=top]:max-h-[80vh] data-[vaul-drawer-direction=top]:rounded-b-2xl data-[vaul-drawer-direction=left]:sm:max-w-sm data-[vaul-drawer-direction=right]:sm:max-w-sm",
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
        {...props}
      >
        <div className="mx-auto mt-4 in-data-[keyboard=open]:mt-2 hidden h-1 w-25 shrink-0 rounded-full bg-muted group-data-[vaul-drawer-direction=bottom]/drawer-content:block" />
        {children}
      </DrawerPrimitive.Content>
    </DrawerPortal>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-header"
      className={cn(
        "flex flex-col gap-0.5 p-4 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-center group-data-[vaul-drawer-direction=top]/drawer-content:text-center md:gap-0.5 md:text-left",
        className
      )}
      {...props}
    />
  )
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-footer"
      // Selama keyboard HP terbuka (`html[data-keyboard=open]` dari `VisualViewportSync`), tombol
      // footer tidak ikut naik ke atas keyboard: ruangnya dipakai kolom isian. `sr-only`, bukan
      // `hidden`, agar tombol Simpan tetap ada untuk tombol Enter/Go keyboard dan pembaca layar.
      className={cn(
        "w-full bg-background border-t border-border/60 px-6 py-4 shrink-0 flex flex-col gap-2 in-data-[keyboard=open]:sr-only",
        className
      )}
      {...props}
    />
  )
}

function DrawerTitle({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      data-slot="drawer-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      data-slot="drawer-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
}
