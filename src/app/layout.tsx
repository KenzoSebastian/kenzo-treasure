import type { Metadata, Viewport } from "next";
import { Inter, Geist } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "@/app/providers";
import "./globals.css";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kenzo Treasury — Aplikasi Keuangan Pribadi & Siklus Gajian",
  description:
    "Web & PWA manajemen keuangan pribadi mobile-first berbasis siklus gajian, pos anggaran fleksibel, brankas dana darurat, dan target tabungan tanpa iklan.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/icon-192.svg", type: "image/svg+xml" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kenzo Treasury",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // No 38 / K2: zoom tidak lagi diblokir. Kolom isian di HP sudah 16 px (PLANAUDITUI M8),
  // jadi Safari iOS tidak memperbesar layar sendiri saat kolom disentuh.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f6" },
    { media: "(prefers-color-scheme: dark)", color: "#141210" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={cn("font-sans scroll-smooth", geist.variable)}
    >
      <body className="min-h-dvh w-full overflow-x-hidden antialiased font-sans bg-background text-foreground">
        <Providers>
          {children}
          <Toaster
            position="top-center"
            richColors
            closeButton
            duration={4000}
          />
        </Providers>
      </body>
    </html>
  );
}
