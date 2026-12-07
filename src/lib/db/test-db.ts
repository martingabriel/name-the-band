import { sql } from "drizzle-orm";
import { connect, type AppDatabase, type Connection } from "./open";

/**
 * A fresh, fully migrated in-memory Postgres (PGlite) for tests. Starting one
 * takes a moment, so tests make one per file and call `resetTestDb` between tests.
 */
export async function createTestDb(): Promise<Connection> {
  const connection = connect({ pglitePath: "memory://" });
  await connection.migrate();
  return connection;
}

/** Empties every table. */
export async function resetTestDb(db: AppDatabase): Promise<void> {
  await db.execute(sql`truncate table rounds, games, band_tracks restart identity cascade`);
}
