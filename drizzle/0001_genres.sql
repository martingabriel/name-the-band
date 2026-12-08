DROP INDEX "games_player_scores_idx";--> statement-breakpoint
ALTER TABLE "band_tracks" ADD COLUMN "source" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "genre" text DEFAULT 'metalcore' NOT NULL;--> statement-breakpoint
CREATE INDEX "games_player_scores_idx" ON "games" USING btree ("player_id","status","genre","difficulty","score");