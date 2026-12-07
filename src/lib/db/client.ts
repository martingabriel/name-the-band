import "server-only";
import { openDatabase, type AppDatabase } from "./open";

const globalForDb = globalThis as unknown as { __appDb?: AppDatabase };

/** Shared connection for the Next.js server (reused across dev hot reloads). */
export function getDb(): AppDatabase {
  globalForDb.__appDb ??= openDatabase();
  return globalForDb.__appDb;
}
