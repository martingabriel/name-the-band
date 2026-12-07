CREATE TABLE "band_tracks" (
	"band_id" bigint PRIMARY KEY NOT NULL,
	"tracks" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" text PRIMARY KEY NOT NULL,
	"player_id" text NOT NULL,
	"difficulty" text NOT NULL,
	"clip_ms" integer NOT NULL,
	"max_replays" integer NOT NULL,
	"total_rounds" integer NOT NULL,
	"status" text NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"streak" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"game_id" text NOT NULL,
	"number" integer NOT NULL,
	"audio_token" text NOT NULL,
	"track_id" bigint NOT NULL,
	"band_id" bigint NOT NULL,
	"options" jsonb NOT NULL,
	"correct_index" integer NOT NULL,
	"clip_offset_ms" integer NOT NULL,
	"preview_url" text NOT NULL,
	"preview_expires_at" timestamp with time zone NOT NULL,
	"answer_index" integer,
	"is_correct" boolean,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rounds_game_id_number_pk" PRIMARY KEY("game_id","number")
);
--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "games_player_scores_idx" ON "games" USING btree ("player_id","status","difficulty","score");--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_audio_token_idx" ON "rounds" USING btree ("audio_token");