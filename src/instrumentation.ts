/**
 * Runs once when the Next.js server starts: applies database migrations before
 * any request is served, then warms the band track cache in the background.
 * A fresh deployment (e.g. a new Docker volume) works without running scripts.
 *
 * On Vercel neither happens here: migrations run during the build, and a
 * scheduled job (/api/cron/warm) keeps the cache fresh, because serverless
 * functions are frozen as soon as they have answered.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { prepareDatabase, warmCacheAtStartup } = await import("./lib/startup");
  await prepareDatabase();
  if (process.env.WARM_CACHE !== "0" && !process.env.VERCEL) void warmCacheAtStartup();
}
