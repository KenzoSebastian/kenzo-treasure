-- PLANAUDITKEAMANAN F2 (audit No 12 dan No 30).
--
-- 1) Kolom kuota Evaluasi AI (No 30): jumlah evaluasi pada hari WIB `ai_review_window_start`.
--    DEFAULT konstan + NOT NULL hanya mengubah metadata di PostgreSQL 11+, tanpa menulis ulang tabel.
ALTER TABLE "users" ADD COLUMN "ai_review_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "ai_review_window_start" date;--> statement-breakpoint
-- 2) Cabut hak Data API Supabase (No 12). Aplikasi membaca dan menulis lewat Drizzle sebagai
--    peran `postgres` (src/db/index.ts); Supabase hanya dipakai untuk login, tanpa
--    `supabase.from()`, `rpc()`, atau Storage. Hak tabel `anon` dan `authenticated` tidak dipakai
--    aplikasi, tetapi membuka jalan bagi akun mana pun untuk menulis baris yang menunjuk bulan,
--    pos, atau wishlist akun lain memakai kunci publik.
REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "anon", "authenticated";--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "anon", "authenticated";--> statement-breakpoint
-- Objek baru yang dibuat migrasi berikutnya (peran `postgres`) tidak lagi otomatis memberi hak ke
-- kedua peran itu. Default milik `supabase_admin` tidak bisa diubah peran `postgres`; tabel
-- aplikasi selalu dibuat lewat migrasi ini sebagai `postgres`.
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon", "authenticated";--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon", "authenticated";--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "anon", "authenticated";--> statement-breakpoint
-- 3) Policy cadangan, berlaku bila hak tabel suatu saat diberikan lagi: baris anak wajib milik
--    pengguna JWT DAN menunjuk induk milik pengguna yang sama.
DROP POLICY IF EXISTS "incomes_manage_own" ON "public"."incomes";--> statement-breakpoint
CREATE POLICY "incomes_manage_own" ON "public"."incomes"
  FOR ALL
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM "public"."months"
      WHERE "public"."months"."id" = "public"."incomes"."month_id"
        AND "public"."months"."user_id" = (select auth.uid())
    )
  )
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM "public"."months"
      WHERE "public"."months"."id" = "public"."incomes"."month_id"
        AND "public"."months"."user_id" = (select auth.uid())
    )
  );--> statement-breakpoint
DROP POLICY IF EXISTS "transactions_manage_own" ON "public"."transactions";--> statement-breakpoint
CREATE POLICY "transactions_manage_own" ON "public"."transactions"
  FOR ALL
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM "public"."budget_categories"
      JOIN "public"."months" ON "public"."months"."id" = "public"."budget_categories"."month_id"
      WHERE "public"."budget_categories"."id" = "public"."transactions"."category_id"
        AND "public"."months"."user_id" = (select auth.uid())
    )
  )
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM "public"."budget_categories"
      JOIN "public"."months" ON "public"."months"."id" = "public"."budget_categories"."month_id"
      WHERE "public"."budget_categories"."id" = "public"."transactions"."category_id"
        AND "public"."months"."user_id" = (select auth.uid())
    )
  );--> statement-breakpoint
DROP POLICY IF EXISTS "wishlist_allocations_manage_own" ON "public"."wishlist_allocations";--> statement-breakpoint
CREATE POLICY "wishlist_allocations_manage_own" ON "public"."wishlist_allocations"
  FOR ALL
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM "public"."wishlists"
      WHERE "public"."wishlists"."id" = "public"."wishlist_allocations"."wishlist_id"
        AND "public"."wishlists"."user_id" = (select auth.uid())
    )
  )
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM "public"."wishlists"
      WHERE "public"."wishlists"."id" = "public"."wishlist_allocations"."wishlist_id"
        AND "public"."wishlists"."user_id" = (select auth.uid())
    )
  );
