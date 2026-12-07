import { errorResponse, gameDeps, handle, parse, requirePlayerId } from "@/lib/api/handler";
import { audioTokenSchema } from "@/lib/api/validation";
import { resolveAudio } from "@/lib/game/service";

/**
 * Streams a round's 30 s Deezer preview to the player's browser.
 *
 * Deezer's CDN does allow cross-origin requests, but the signed URL would tell
 * the player which track it is before they answer. So the browser only knows an
 * opaque token, and this route passes the MP3 through as it arrives. Nothing is
 * stored, and the response is marked no-store so it isn't cached either.
 */
export function GET(request: Request, ctx: RouteContext<"/api/audio/[token]">) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const token = parse(audioTokenSchema, (await ctx.params).token);
    const deps = gameDeps();

    const open = (url: string) =>
      fetch(url, { cache: "no-store", signal: request.signal }).catch(() => null);
    let upstream = await open(await resolveAudio(deps, { token, playerId }));
    // 403 means the signature expired early; get a freshly signed URL once.
    if (upstream && (upstream.status === 403 || upstream.status === 410)) {
      upstream = await open(await resolveAudio(deps, { token, playerId, forceRefresh: true }));
    }
    if (!upstream?.ok || !upstream.body) {
      return errorResponse("source_unavailable", "Couldn't load this song's audio.");
    }

    const headers = new Headers({
      "content-type": "audio/mpeg",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    const length = upstream.headers.get("content-length");
    if (length) headers.set("content-length", length);
    return new Response(upstream.body, { status: 200, headers });
  });
}
