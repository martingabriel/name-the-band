ALTER TABLE "games" ADD COLUMN "total_ms" integer;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "answer_ms" integer;