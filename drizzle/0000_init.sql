CREATE TABLE `band_tracks` (
	`band_id` integer PRIMARY KEY NOT NULL,
	`tracks` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `games` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`difficulty` text NOT NULL,
	`clip_ms` integer NOT NULL,
	`max_replays` integer NOT NULL,
	`total_rounds` integer NOT NULL,
	`status` text NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`streak` integer DEFAULT 0 NOT NULL,
	`best_streak` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `games_player_scores_idx` ON `games` (`player_id`,`status`,`difficulty`,`score`);--> statement-breakpoint
CREATE TABLE `rounds` (
	`game_id` text NOT NULL,
	`number` integer NOT NULL,
	`audio_token` text NOT NULL,
	`track_id` integer NOT NULL,
	`band_id` integer NOT NULL,
	`options` text NOT NULL,
	`correct_index` integer NOT NULL,
	`clip_offset_ms` integer NOT NULL,
	`preview_url` text NOT NULL,
	`preview_expires_at` integer NOT NULL,
	`answer_index` integer,
	`is_correct` integer,
	`answered_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	PRIMARY KEY(`game_id`, `number`),
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rounds_audio_token_idx` ON `rounds` (`audio_token`);