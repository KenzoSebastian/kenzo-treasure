"use client";

import * as React from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Wallet, LayoutDashboard, Menu, X } from "lucide-react";

interface LandingNavbarProps {
  isLoggedIn?: boolean;
}

const NAV_LINKS = [
  { label: "Fitur Utama", href: "#fitur" },
  { label: "Cara Kerja", href: "#cara-kerja" },
  { label: "Keamanan", href: "#keamanan" },
  { label: "Perbandingan", href: "#perbandingan" },
  { label: "Tanya Jawab", href: "#faq" },
] as const;

export function LandingNavbar({ isLoggedIn = false }: LandingNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [isVisible, setIsVisible] = React.useState(true);
  const lastScrollY = React.useRef(0);
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;

      if (currentScrollY <= 10) {
        setIsVisible(true);
        lastScrollY.current = currentScrollY;
        return;
      }

      const delta = currentScrollY - lastScrollY.current;

      if (delta > 6) {
        if (!mobileMenuOpen) {
          setIsVisible(false);
        }
      } else if (delta < -6) {
        setIsVisible(true);
      }

      lastScrollY.current = currentScrollY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [mobileMenuOpen]);

  React.useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <>
      <header
        onFocusCapture={() => setIsVisible(true)}
        className={cn(
          "fixed top-0 left-0 right-0 z-50 w-full bg-background transition-transform duration-300 ease-in-out motion-reduce:transition-none",
          isVisible ? "translate-y-0" : "-translate-y-full"
        )}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          {/* Brand Logo */}
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 font-semibold tracking-tight transition-opacity hover:opacity-90"
          >
            <div className="flex size-8 items-center justify-center rounded-lg border bg-card">
              <Wallet className="size-4 text-primary" aria-hidden="true" />
            </div>
            <span className="text-base font-bold tracking-tight whitespace-nowrap">
              Kenzo Treasury
            </span>
          </Link>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-6 lg:flex"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Desktop Actions & Theme Toggle */}
          <div className="hidden items-center gap-3 lg:flex">
            <ThemeToggle />
            <div className="h-4 w-px bg-border" aria-hidden="true" />
            {isLoggedIn ? (
              <Button asChild size="sm" className="gap-2 font-medium whitespace-nowrap">
                <Link href="/dashboard">
                  <LayoutDashboard className="size-3.5" aria-hidden="true" />
                  Buka Dashboard
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="font-medium whitespace-nowrap">
                  <Link href="/login">Masuk</Link>
                </Button>
                <Button asChild size="sm" className="font-medium whitespace-nowrap">
                  <Link href="/register">Mulai Gratis</Link>
                </Button>
              </>
            )}
          </div>

          {/* Mobile & Tablet Controls */}
          <div className="flex items-center gap-1.5 lg:hidden">
            <ThemeToggle />
            <Button
              ref={menuButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              className="size-11"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-nav"
              aria-label={mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            >
              {mobileMenuOpen ? (
                <X className="size-5" aria-hidden="true" />
              ) : (
                <Menu className="size-5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* Mobile Drawer Navigation Menu */}
        {mobileMenuOpen && (
          <div
            id="landing-mobile-nav"
            className="max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain bg-background px-4 py-4 shadow-md lg:hidden"
          >
            <nav aria-label="Navigasi seluler" className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                >
                  {link.label}
                </a>
              ))}
              <div className="mt-3 border-t pt-3">
                {isLoggedIn ? (
                  <Button
                    asChild
                    className="min-h-11 w-full gap-2 font-medium"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Link href="/dashboard">
                      <LayoutDashboard className="size-4" aria-hidden="true" />
                      Buka Dashboard
                    </Link>
                  </Button>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button
                      asChild
                      variant="outline"
                      className="min-h-11 w-full font-medium"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Link href="/login">Masuk</Link>
                    </Button>
                    <Button
                      asChild
                      className="min-h-11 w-full font-medium"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Link href="/register">Mulai Gratis</Link>
                    </Button>
                  </div>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      {/* Spacer statis agar konten tidak bergeser di bawah fixed header */}
      <div className="h-16 w-full shrink-0" aria-hidden="true" />
    </>
  );
}
