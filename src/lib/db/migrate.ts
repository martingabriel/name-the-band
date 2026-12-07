import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { AppDatabase } from "./open";

/** Applies the SQL migrations in ./drizzle. Used at server startup (instrumentation), by scripts and tests. */
export function runMigrations(db: AppDatabase): void {
  // Resolved at runtime: ./drizzle next to the app (copied into the Docker image).
  migrate(db, {
    migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle"),
  });
}
