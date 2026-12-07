/**
 * Runs once when the Next.js server starts: applies database migrations before
 * any request is served, then warms the band track cache in the background.
 * A fresh deployment (e.g. a new Docker volume) works without running scripts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { prepareDatabase, warmCache } = await import("./lib/startup");
  prepareDatabase();
  if (process.env.WARM_CACHE !== "0") void warmCache();
}
