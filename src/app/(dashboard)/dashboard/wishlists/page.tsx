import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCachedAuthenticatedSession } from "@/lib/queries/auth";
import { getWishlists } from "@/lib/queries/wishlists";
import { getSavingsAccount } from "@/lib/queries/savings";
import { assertLoaded, assertSessionReadable } from "@/lib/queries/assert-loaded";
import { WishlistGrid } from "@/components/features/wishlists";

export const metadata = {
  title: "Wishlist | Kenzo Treasury",
  description:
    "Sisihkan dana dari Tabungan Bebas secara bertahap hingga target pembelian tercapai.",
};

export default async function WishlistsPage() {
  const sessionRes = await getCachedAuthenticatedSession();
  assertSessionReadable(sessionRes);
  const userId = sessionRes.success ? sessionRes.data.userId : undefined;

  const [wishlistsRes, savingsRes] = userId
    ? await Promise.all([getWishlists(userId), getSavingsAccount(userId)])
    : [
        { success: false as const, error: "" },
        { success: false as const, error: "" },
      ];

  // Daftar dan saldo yang gagal dibaca tidak boleh tampil kosong / Rp 0 (audit No 8).
  if (userId) assertLoaded(wishlistsRes, savingsRes);

  const wishlists =
    wishlistsRes.success && wishlistsRes.data
      ? wishlistsRes.data.items
      : [];

  const freeSavingsBalance =
    savingsRes.success && savingsRes.data
      ? savingsRes.data.freeSavingsBalance
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/60 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Wishlist
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Sisihkan dana dari Tabungan Bebas secara bertahap hingga target
            pembelian tercapai.
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="gap-1.5 text-xs self-start sm:self-auto rounded-xl"
        >
          <Link href="/dashboard">
            <ArrowLeft className="size-3.5" />
            <span>Kembali ke Dashboard</span>
          </Link>
        </Button>
      </div>

      <WishlistGrid
        wishlists={wishlists}
        freeSavingsBalance={freeSavingsBalance}
      />
    </div>
  );
}
