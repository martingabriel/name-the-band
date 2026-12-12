import { timingSafeEqual } from "node:crypto";
import { errorResponse, json, NO_STORE } from "@/lib/api/handler";
import { warmCache } from "@/lib/startup";

/** Vercel allows up to 300 s with Fluid compute (the default). */
export const maxDuration = 300;

/**
 * Bands older than this are fetched again, well before the 7-day cache runs
 * out, so players never wait for Deezer.
 */
const REFRESH_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Bands per run, stalest first: about 250 bands with their albums are about
 * 900 throttled Deezer requests, roughly 2 minutes. About 600 bands refreshed
 * every 3 days need about 200 per daily run.
 */
const BANDS_PER_RUN = 250;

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
    const result = await warmCache(REFRESH_AFTER_MS, BANDS_PER_RUN);
    return json({ ...result, ms: Date.now() - started });
  } catch (error) {
    console.error("[cron] warm failed:", error);
    return errorResponse("internal_error", "Refresh failed.");
  }
}
