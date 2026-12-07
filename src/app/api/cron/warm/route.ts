import { timingSafeEqual } from "node:crypto";
import { errorResponse, json, NO_STORE } from "@/lib/api/handler";
import { warmCache } from "@/lib/startup";

/** Loading every band from Deezer takes about 10 s; leave generous room. */
export const maxDuration = 60;

/** Bands older than this are fetched again, so the 24 h cache never goes stale unnoticed. */
const REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Refreshes every band's top tracks in the database. Vercel Cron calls it once a
 * day (see vercel.json) and sends `Authorization: Bearer $CRON_SECRET`; without a
 * CRON_SECRET set, nobody can call it. Serverless functions are frozen once they
 * have answered, so this replaces the warm-up a long-running server does at start.
 */
export async function GET(request: Request) {
  if (!authorized(request)) {
    return new Response("Unauthorized", { status: 401, headers: NO_STORE });
  }
  const started = Date.now();
  try {
    const result = await warmCache(REFRESH_AFTER_MS);
    return json({ ...result, ms: Date.now() - started });
  } catch (error) {
    console.error("[cron] warm failed:", error);
    return errorResponse("internal_error", "Refresh failed.");
  }
}
