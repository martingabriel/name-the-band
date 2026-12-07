import { runMigrations } from "./migrate";
import { openDatabase, type AppDatabase } from "./open";

/** Fresh, fully migrated in-memory database for tests. */
export function createTestDb(): AppDatabase {
  const db = openDatabase(":memory:");
  runMigrations(db);
  return db;
}
