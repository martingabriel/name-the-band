import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type AppDatabase = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/** A database handle or an open transaction; both run the same queries. */
export type DbTransaction = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];
export type DbOrTx = AppDatabase | DbTransaction;

export const DEFAULT_DB_PATH = "data/app.db";

export function databasePath(): string {
  return process.env.DATABASE_PATH ?? DEFAULT_DB_PATH;
}

/** Opens (and creates, if needed) the SQLite database. Use ':memory:' in tests. */
export function openDatabase(file: string = databasePath()): AppDatabase {
  if (file !== ":memory:")
    fs.mkdirSync(path.dirname(path.resolve(/*turbopackIgnore: true*/ file)), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");
  return drizzle(sqlite, { schema });
}
