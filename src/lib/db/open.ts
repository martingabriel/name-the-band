import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * One database type for both drivers: a real Postgres server (Vercel / Neon,
 * any hosted or self-run Postgres) and PGlite, which is Postgres compiled to
 * WebAssembly and runs inside the app, storing its data in a folder.
 */
export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;

/** The handle inside `db.transaction(async (tx) => …)`. */
export type DbTransaction = PgTransaction<
  PgQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;
/** A database handle or an open transaction; both run the same queries. */
export type DbOrTx = AppDatabase | DbTransaction;

export interface Connection {
  kind: "postgres" | "pglite";
  db: AppDatabase;
  /** Applies the SQL migrations in ./drizzle (safe to run again). */
  migrate(): Promise<void>;
  close(): Promise<void>;
}

export const DEFAULT_PGLITE_PATH = "data/pglite";

/**
 * The Postgres connection string, if one is configured. `DATABASE_URL` and
 * `POSTGRES_URL` are what Vercel's database integrations (Neon, Supabase, …)
 * set. Migrations prefer the direct (non-pooled) URL when there is one.
 */
export function databaseUrl(forMigrations = false): string | undefined {
  const env = process.env;
  const direct = forMigrations ? (env.DATABASE_URL_UNPOOLED ?? env.POSTGRES_URL_NON_POOLING) : null;
  return direct || env.DATABASE_URL || env.POSTGRES_URL || undefined;
}

export function pglitePath(): string {
  return process.env.PGLITE_PATH ?? DEFAULT_PGLITE_PATH;
}

export interface ConnectOptions {
  /** Use the direct (non-pooled) connection, for migrations and scripts. */
  forMigrations?: boolean;
  /** Force PGlite at this path ("memory://" for a throwaway one), ignoring any database URL. */
  pglitePath?: string;
}

/**
 * Connects to the configured database: Postgres when a URL is set, otherwise
 * PGlite in `PGLITE_PATH` (default data/pglite). On Vercel there is no disk
 * that lasts, so a missing URL there is an error, not a silent PGlite.
 */
export function connect(options: ConnectOptions = {}): Connection {
  // Resolved at runtime: ./drizzle next to the app (copied into the Docker image).
  const migrationsFolder = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle");
  const url = options.pglitePath === undefined ? databaseUrl(options.forMigrations) : undefined;

  if (url) {
    // Small pool: serverless functions open their own, and Neon's pooler does the sharing.
    const max = Number(process.env.DATABASE_POOL_MAX) || 5;
    const pool = new Pool({ connectionString: url, max, idleTimeoutMillis: 10_000 });
    const db = drizzlePg(pool, { schema });
    return {
      kind: "postgres",
      db,
      migrate: () => migratePg(db, { migrationsFolder }),
      close: () => pool.end(),
    };
  }

  if (process.env.VERCEL && options.pglitePath === undefined) {
    throw new Error(
      "No database configured. In Vercel, add a Postgres database (Storage → Neon) so that " +
        "DATABASE_URL is set for this project.",
    );
  }

  const dataDir = options.pglitePath ?? pglitePath();
  // PGlite doesn't create missing parent folders (a fresh checkout has no data/).
  if (!dataDir.includes("://")) {
    fs.mkdirSync(path.dirname(path.resolve(/*turbopackIgnore: true*/ dataDir)), {
      recursive: true,
    });
  }
  const client = new PGlite(dataDir);
  const db = drizzlePglite(client, { schema });
  return {
    kind: "pglite",
    db,
    migrate: () => migratePglite(db, { migrationsFolder }),
    close: () => client.close(),
  };
}
