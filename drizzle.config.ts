import { defineConfig } from "drizzle-kit";

// Only `drizzle-kit generate` is used (it needs no connection); migrations are
// applied by scripts/migrate.ts and at server start.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
