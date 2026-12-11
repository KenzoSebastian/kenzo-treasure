ALTER TABLE "months" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "payday" integer DEFAULT 1 NOT NULL;