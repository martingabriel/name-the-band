import "server-only";
import { connect, type AppDatabase, type Connection } from "./open";

const globalForDb = globalThis as unknown as { __appConnection?: Connection };

/** The shared connection of the Next.js server (reused across dev hot reloads). */
export function getConnection(): Connection {
  globalForDb.__appConnection ??= connect();
  return globalForDb.__appConnection;
}

export function getDb(): AppDatabase {
  return getConnection().db;
}
