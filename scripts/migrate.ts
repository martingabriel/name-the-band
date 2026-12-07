/**
 * Applies the SQL migrations in ./drizzle to the configured database
 * (DATABASE_URL / POSTGRES_URL if set, otherwise PGlite in PGLITE_PATH).
 * `npm run db:migrate`; Vercel runs it during the build.
 */
import { connect } from "../src/lib/db/open";

async function main() {
  const connection = connect({ forMigrations: true });
  try {
    await connection.migrate();
    console.log(`Migrations applied (${connection.kind})`);
  } finally {
    await connection.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
