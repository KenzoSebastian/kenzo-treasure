-- Memasang ulang RLS 9 tabel inti secara idempoten.
-- `0002_enable_rls_all_tables.sql` tidak pernah tercatat di `meta/_journal.json`, sehingga
-- database baru yang dibangun lewat `db:migrate` melewatkannya. Aman dijalankan pada
-- database yang RLS-nya sudah aktif: policy lama diganti dengan definisi yang sama.
ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."savings_account" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."months" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."incomes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."liabilities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."budget_categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."wishlists" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."wishlist_allocations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "users_manage_own_profile" ON "public"."users";
--> statement-breakpoint
CREATE POLICY "users_manage_own_profile" ON "public"."users"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);
--> statement-breakpoint
DROP POLICY IF EXISTS "savings_account_manage_own" ON "public"."savings_account";
--> statement-breakpoint
CREATE POLICY "savings_account_manage_own" ON "public"."savings_account"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "months_manage_own" ON "public"."months";
--> statement-breakpoint
CREATE POLICY "months_manage_own" ON "public"."months"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "incomes_manage_own" ON "public"."incomes";
--> statement-breakpoint
CREATE POLICY "incomes_manage_own" ON "public"."incomes"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "liabilities_manage_own" ON "public"."liabilities";
--> statement-breakpoint
CREATE POLICY "liabilities_manage_own" ON "public"."liabilities"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "budget_categories_manage_own" ON "public"."budget_categories";
--> statement-breakpoint
CREATE POLICY "budget_categories_manage_own" ON "public"."budget_categories"
  FOR ALL
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM "public"."months"
    WHERE "public"."months"."id" = "public"."budget_categories"."month_id"
      AND "public"."months"."user_id" = (select auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM "public"."months"
    WHERE "public"."months"."id" = "public"."budget_categories"."month_id"
      AND "public"."months"."user_id" = (select auth.uid())
  ));
--> statement-breakpoint
DROP POLICY IF EXISTS "transactions_manage_own" ON "public"."transactions";
--> statement-breakpoint
CREATE POLICY "transactions_manage_own" ON "public"."transactions"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "wishlists_manage_own" ON "public"."wishlists";
--> statement-breakpoint
CREATE POLICY "wishlists_manage_own" ON "public"."wishlists"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
DROP POLICY IF EXISTS "wishlist_allocations_manage_own" ON "public"."wishlist_allocations";
--> statement-breakpoint
CREATE POLICY "wishlist_allocations_manage_own" ON "public"."wishlist_allocations"
  FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
