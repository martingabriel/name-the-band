# Name That Band

A mobile-first guessing game. Pick a genre (**metalcore, pop-punk, emo, nu-metal or 80s metal**) or a
decade playlist (**80s, 90s or 00s hits**), hear a 1–3 second snippet of a song and pick the band and the song from five options. Ten rounds per game.

- **Easy:** 3 s clip, auto-play + 3 replays, only each band's 3 most popular songs ·
  **Medium:** 2 s, + 2 replays · **Hard:** 1 s, + 1 replay
- The clip starts at a random point of Deezer's 30 s preview: not in its first 2 s, and ending by
  20 s so there is room for what follows.
- After each answer: right or wrong, the album cover, the song, and the song **carries on for 10 s
  from where the clip ended** (seamlessly, if the clip is still playing).
- **Guess times:** every answer shows how long it took, from the clip's first play; the end screen
  shows the game's total time and each round's time.
- End screen with score, best streak, total time and a review of all 10 rounds; best scores per
  player, genre and difficulty (equal scores: the faster game ranks higher).
- Phone layout plus a two-column desktop layout with keyboard shortcuts.

A game uses only its genre's bands, for answers and wrong options. The lists are fixed; nothing is
looked up at runtime ([`src/lib/bands.ts`](src/lib/bands.ts) loads and checks them):

| Genre     | Bands | Source                                                                                                                                                                                                                                                                                           |
| --------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Metalcore |    83 | [`metalcore-bands.json`](src/data/metalcore-bands.json): 92 bands exported from Artist Duel, kept as exported, minus Halestorm, Jutes, Black Tide, Caliban, Papa Roach, Avenged Sevenfold, Disturbed, Three Days Grace, Breaking Benjamin and Stone Sour, plus RED (Deezer 7035). 82 have songs. |
| Pop-punk  |    51 | [`pop-punk-bands.json`](src/data/pop-punk-bands.json): composed from pop-punk rankings, ordered by Deezer fans, adjusted on request.                                                                                                                                                             |
| Emo       |    50 | [`emo-bands.json`](src/data/emo-bands.json): emo and scene bands, including crossovers with the other lists.                                                                                                                                                                                     |
| Nu-metal  |    32 | [`nu-metal-bands.json`](src/data/nu-metal-bands.json): the genre's biggest bands, each limited to its albums of the peak years (late 90s to mid 2000s).                                                                                                                                          |
| 80s Metal |    45 | [`80s-metal-bands.json`](src/data/80s-metal-bands.json): the most famous metal and hard rock bands of the 1980s (heavy metal, thrash, glam), each limited to its albums released 1980–1989.                                                                                                      |
| 80s Hits  |   128 | [`80s-hits.json`](src/data/80s-hits.json): playlist of the decade's 200 biggest hits across genres (a curated list of about 240, resolved on Deezer, cut to the 200 most popular).                                                                                                               |
| 90s Hits  |   134 | [`90s-hits.json`](src/data/90s-hits.json): the same for the 1990s.                                                                                                                                                                                                                               |
| 00s Hits  |   112 | [`00s-hits.json`](src/data/00s-hits.json): the same for 2000–2009.                                                                                                                                                                                                                               |

A band may be in several genres (Paramore is pop-punk and emo; Black Veil Brides metalcore and emo;
Metallica 80s metal and 90s hits).

**Albums:** a band in a genre list may name albums (title → Deezer album IDs of its editions);
there its songs come only from those albums. Every nu-metal band uses this (Linkin Park: _Hybrid
Theory_ and _Meteora_), every 80s metal band (Iron Maiden: its seven 1980s albums), and mgk in
pop-punk (_Tickets To My Downfall_).

**Songs:** a band in a genre list may also name songs; there it plays only those. The decade
playlists use this: each artist lists its hits and the albums they were found on (a-ha in 80s hits:
"Take on Me" from _Hunting High and Low_).

**Song limits:** 48 bands (e.g. Machine Head 3, Ice Nine Kills 25, Ramones 5, hellogoodbye 1) use
only their N most popular songs, on every difficulty and in every genre they are in. `SONG_LIMITS`
in `bands.ts` holds the numbers. `SONG_PICKS` names the only songs a band plays instead (Wildways:
"Till I Die").

**Fame groups:** `FAME_TIER_OVERRIDES` in `bands.ts` puts a band in a fame group whatever its
Deezer fans: Five Finger Death Punch counts as small (rarely the answer), While She Sleeps as big
(often the answer). `npm run songs` writes [a Markdown list](#scripts) of every band
and song the game can use, per genre.

## Stack

Next.js 16 (App Router) · TypeScript (strict, no `any`) · Tailwind CSS 4 · Postgres via Drizzle ·
Zod · Vitest · Playwright · ESLint + Prettier.

**Database:** Postgres, in two forms behind one code path. With `DATABASE_URL` (or `POSTGRES_URL`)
set, the app uses that Postgres server through `pg` (Vercel + Neon, or any Postgres). Without it,
it uses [PGlite](https://pglite.dev): real Postgres compiled to WebAssembly, running inside the
app and keeping its data in a folder (`data/pglite`). So `npm install && npm run dev` and the
Docker image need no database server, and the tests run on real Postgres too.

## Setup

Requires Node.js ≥ 20.19 (24 recommended).

```bash
npm install
npm run dev            # http://localhost:3000 (applies migrations at start)
npm run dev:lan        # same, reachable from a phone on the same Wi-Fi
```

No API keys or environment variables are needed. Optional:

| Variable            | Default       | Meaning                                                 |
| ------------------- | ------------- | ------------------------------------------------------- |
| `DATABASE_URL`      | –             | Postgres connection string; unset → PGlite              |
| `PGLITE_PATH`       | `data/pglite` | Where PGlite keeps its data (when no `DATABASE_URL`)    |
| `DATABASE_POOL_MAX` | `5`           | Connections per server instance (Postgres only)         |
| `WARM_CACHE`        | `1`           | `0` skips loading all bands' tracks at server start     |
| `CRON_SECRET`       | –             | Lets Vercel Cron call `/api/cron/warm` (see Deployment) |
| `E2E_BASE_URL`      | –             | Run the Playwright tests against an already running app |

## Scripts

| Script                               | What it does                                                          |
| ------------------------------------ | --------------------------------------------------------------------- |
| `npm run dev` / `dev:lan`            | Development server (localhost / LAN)                                  |
| `npm run build` / `start`            | Production build / server                                             |
| `npm run lint` / `typecheck`         | ESLint / `tsc --noEmit` (with Next's generated route types)           |
| `npm run format` / `format:check`    | Prettier                                                              |
| `npm test`                           | Vitest: question generation, game service, Deezer client, cache       |
| `npm run test:e2e`                   | Builds, then Playwright on iPhone 13 (WebKit) and Pixel 7 (Chromium)  |
| `npm run db:generate` / `db:migrate` | Create a migration from `schema.ts` / apply migrations                |
| `npm run warm`                       | Fetch every band's tracks into the cache and print a summary          |
| `npm run instrumentals`              | Re-check all cached songs on LRCLIB and rewrite the instrumental list |
| `npm run songs`                      | Write song-list.md: every band and song the game can use, per genre   |
| `npm run icons`                      | Regenerate the app icons and favicon                                  |

## How it works

### Server owns the game

The browser never learns the answer before it answers. A question contains only the five labels
(`band`, `title`), the clip offset and length, and an audio URL `/api/audio/{token}` where the
token is a random UUID. The correct option, track ID, album and cover are stored in the database and
returned only by the answer endpoint. Round _n + 1_ is generated only after round _n_ is answered.

| Endpoint                                | Purpose                                                         |
| --------------------------------------- | --------------------------------------------------------------- |
| `POST /api/games`                       | `{ genre, difficulty }` → game + first question                 |
| `GET /api/games/{id}`                   | Game state and answered rounds (resume, end screen)             |
| `GET /api/games/{id}/rounds/{n}`        | Question for round _n_ (current, or next once current answered) |
| `POST /api/games/{id}/rounds/{n}/start` | The clip started playing: the guess time starts                 |
| `POST /api/games/{id}/answer`           | `{ round, optionIndex }` → verdict, correct option, song, cover |
| `GET /api/audio/{token}`                | Streams the round's preview MP3 (see below)                     |
| `GET /api/scores?genre=&difficulty=`    | The player's best finished games                                |

Every request carries `x-player-id`, an anonymous UUID kept in `localStorage`. Games of other
players answer 404.

### Guess times

Measured on the server, so a client can't report a faster time (for leaderboards):

- When a round's clip first plays, the client reports it (`…/rounds/{n}/start`); the server stores
  that moment once (replays and reloads keep it). Answers open as soon as the clip starts.
- On the answer, the server stores `answer_ms` = answer time − start time and adds it to the
  game's `total_ms`. The client waits for the start report to be recorded before it sends the
  answer.
- If a round's clip never played (audio failed), its time counts from when the round was created,
  so leaving out the start report can only make a time longer. Network delay adds about the same
  small amount to every round.
- Games from before times were kept have no total (`null`) and rank after timed games with the
  same score.

### Questions

[`src/lib/game/question.ts`](src/lib/game/question.ts):

0. Only the game's genre's bands take part. Every band's songs are first cut to its albums and
   its song limit, if it has them (see above). On Easy they are then cut again to the 3 most
   popular (Deezer `rank`), for answers and wrong options alike.
1. Pick a band not yet used as an answer in this game, then one of its 10 most popular unused
   songs. Bands are grouped by Deezer fans (big from 500k, mid-size from 100k, small below; fans
   are cached with the songs), and every game takes **5 answers from big bands, 3 from mid-size
   and 2 from small ones**, in random order, any band in a group equally likely
   ([`answer-mix.ts`](src/lib/game/answer-mix.ts), `ANSWERS_PER_TIER`). A group gets at most 60 %
   of its band count per game, so no band is in nearly every game; the rest moves to the next
   smaller group (emo, with 5 big bands: 3 big, 5 mid-size, 2 small).
2. For every other band, take its unused song closest in popularity (Deezer `rank`, log scale).
3. Pick 4 of the 8 closest bands at random. So: 5 options, 1 correct, 5 different bands, and
   wrong options that are about as popular as the answer.
4. No song is used twice in a game, as answer or option. Songs are compared by normalized title
   across bands, so "Doomed (Live)" and a cover of an earlier song are skipped too. No two options
   share a title.

### Deezer

- Public API, no key, server-side only, `Accept-Language: en`.
  [`src/lib/deezer/http.ts`](src/lib/deezer/http.ts) (adapted from Artist Duel) throttles to
  40 requests / 5 s (Deezer allows ~50), retries network errors, 429/5xx and temporary Deezer errors
  with exponential backoff, and treats `HTTP 200 {error:{code}}` as an error.
- `/artist/{id}/top?limit=50` gives each band's popular tracks; a band with albums also gets
  `/album/{id}` for each (plus `/album/{id}/tracks` past 25 tracks). Kept: tracks whose main
  artist is the listed band, that are readable and have a preview. Dropped: remixes, tracks marked
  as covers ("… (Rise Against Cover)"), instrumentals (below). Release notes such as "(2008
  Remaster)" or "(Album Version)" are taken off titles. Cached per band in the database for 7 days
  (track lists change slowly; stale data is used if Deezer is down); a band whose album list changed is fetched again. One
  release per song is chosen per genre, after the albums are applied.
- **Instrumentals** are left out ([`src/lib/tracks/instrumental.ts`](src/lib/tracks/instrumental.ts)).
  Deezer has no instrumental flag, so two signals are used: "Instrumental(s)" in the track or album
  title (checked on every track), and [`src/data/instrumental-songs.json`](src/data/instrumental-songs.json),
  a list made by `npm run instrumentals` from [LRCLIB](https://lrclib.net)'s `instrumental` flags
  (a song counts when at least 75 % of the LRCLIB entries with the same artist and title are marked
  instrumental). The game itself never calls LRCLIB; re-run the script now and then to pick up new
  songs, or name bands to check only those: `npm run instrumentals -- RED`.
- Preview URLs are signed and expire about 15 minutes after they are issued (`hdnea=exp=…`;
  expired → HTTP 403). So the cache never stores them: `/track/{id}` is called for a fresh URL when
  a question is generated, and the audio route refreshes it if it has under 2 minutes left or
  Deezer answers 403.
- Deezer's preview CDN does send `Access-Control-Allow-Origin: *`, but the browser would then see a
  URL that identifies the track. So audio always goes through `/api/audio/{token}`, which streams
  the MP3 through as it arrives (`Cache-Control: no-store`). Audio is never stored or cached.
- Known data gap: the seed ID for **Slaves** (390024) only lists tracks credited to another
  "Slaves" artist ID, so the main-artist rule removes them all and the band never appears.
  (The band renamed itself Rain City Drive, which is in the list.)

### Audio

[`src/lib/client/audio.ts`](src/lib/client/audio.ts):

- The full preview is fetched and decoded (`decodeAudioData`) before the round can be played.
  During the reveal, the next round's audio is already loading.
- Clips play with `AudioBufferSourceNode.start(when, offset, duration)` (sample-accurate) with
  an 8 ms fade in/out against clicks; no `<audio>` seeking.
- Answering doesn't stop the clip. The 10 s that follow start at the clip's end position; if the clip
  is still playing they are scheduled at its exact end time on the audio clock and the fade between
  them is removed, so the song just keeps going.
- The first tap (difficulty button) unlocks audio: `AudioContext.resume()`, a silent buffer, and
  on iOS `navigator.audioSession.type = "playback"` so the ringer switch doesn't mute the game.
  After a reload the game asks for one tap ("Tap to listen") before it can play.
- Browsers and audio devices put the output to sleep after a few seconds of silence (Chrome's
  silent-context suspend, iOS's audio session, Bluetooth headphones), and waking up swallows the
  start of the next sound: a 2 s clip was heard as its last part only. While the game screen is
  open, a looping noise at about −80 dBFS (inaudible) keeps the output awake.
- Every playback is recorded in `window.__ntbAudioLog` so the e2e test can check exact offsets and
  lengths.

### UI

100dvh screens with no scrolling, safe-area padding, tap targets ≥ 44 px, dark mode by default
(light mode follows the system), `prefers-reduced-motion` turns animations off, haptics via the
Vibration API (Android) or the iOS 18 switch-tick trick, and a PWA manifest with icons.

The look: a layered gradient background (ember/violet on dark, peach/lavender on light), frosted
glass panels and gradient primary buttons. From 1024 px wide the screens switch to two columns
(start: intro + genre and difficulty panel; game: player/reveal panel beside the answers; results: summary
beside the round review) and the keyboard works: **1–5** answer, **Space** plays/replays,
**Enter** goes to the next round.

## Data model

Postgres, schema in [`src/lib/db/schema.ts`](src/lib/db/schema.ts), migrations in
[`drizzle/`](drizzle) (committed; applied at server start, or during the build on Vercel).
Deezer IDs are `bigint`: track IDs go past 2³¹.

```
band_tracks                     games                             rounds
─────────────                   ─────                             ──────
band_id      PK (Deezer ID)     id            PK (UUID)           game_id        FK → games, PK
tracks       jsonb CachedTrack[] player_id    anonymous UUID      number         1–10, PK
fetched_at   timestamptz (7 d)  genre         metalcore|pop-punk… audio_token    UUID, unique
source       "top" or            difficulty   easy|medium|hard    track_id       answer's Deezer track
             "top+<album IDs>"
                                clip_ms       3000|2000|1000      band_id        answer's band
                                max_replays   3|2|1
                                total_rounds  10                  options        jsonb RoundOption[5]
                                status        active|finished     correct_index  0–4
                                score, streak, best_streak        clip_offset_ms 2000…(20000 − clip)
                                total_ms      sum of answer_ms    preview_url    signed, refreshed
                                created_at, finished_at           preview_expires_at
                                                                  answer_index, is_correct
                                                                  started_at     clip's first play
                                                                  answered_at, answer_ms (guess time)
```

`CachedTrack` = `{ id, bandId, title, albumId, albumTitle, coverUrl (album.cover_big), rank }`.
`RoundOption` = the same without `albumId`, plus `bandName`.

## Testing

```bash
npm test           # unit tests (Vitest), on in-memory PGlite
npm run test:e2e   # builds, starts on :3200 with PGlite in data/e2e-pg, live Deezer
```

The e2e suite plays a full game on both phones (and a keyboard game on desktop) and checks auto-play, replay limits, exact clip and
seamless reveal timing, that the question JSON has no answer in it, no scrolling, 44 px targets, dark/light
mode, reduced motion, double-tap protection and resuming after a reload.

Playwright's **WebKit build for Windows has no Web Audio** (and can't decode MP3 at all), so on
Windows the iPhone project checks the game's "couldn't load the audio" fallback, where answering
still works. To check the Web Audio path in WebKit, run the suite on Linux, e.g. in the official
image against a running app (this is how the deployed app was verified: 6/6 passed):

```bash
docker run --rm --ipc=host -v "$PWD:/src:ro" -e E2E_BASE_URL=http://<host>:6003 \
  mcr.microsoft.com/playwright:v1.65.2-noble sh -c \
  "mkdir /tmp/w && cp -r /src/e2e /src/playwright.config.ts /tmp/w && cd /tmp/w &&
   npm init -y && npm i -D @playwright/test@1.65.2 && npx playwright test"
```

## Deployment

### Docker (home server)

`Dockerfile` (multi-stage, Next.js standalone output, `node:24-alpine`, no native modules) and
`docker-compose.yml` (port `${HOST_PORT:-6003}` → 3000, PGlite data in the named volume
`name-that-band-data`). Migrations and the cache warm-up run when the container starts. Set
`DATABASE_URL` in the compose file to use an external Postgres instead.

```bash
docker compose up -d --build
```

Deployed on the home server at **http://192.168.50.229:6003** and over Tailscale at
**http://jozin.taildd65f2.ts.net:6003** (or http://100.70.153.0:6003).

### Vercel

[`vercel.json`](vercel.json) sets the function region to Frankfurt (`fra1`; Deezer decides which
songs are playable by where a request comes from), runs migrations during the build, and schedules
a daily cache refresh. Vercel has no disk that lasts and runs many short-lived copies of the app,
so it needs a real Postgres:

1. Push the repo to GitHub and import it in Vercel.
2. In the project, **Storage → Create Database → Neon** (Postgres), region Frankfurt. This sets
   `DATABASE_URL` and `POSTGRES_URL` for the project. Without one the build stops with a clear error.
3. Add an environment variable `CRON_SECRET` (any long random string). Vercel Cron then calls
   `/api/cron/warm` once a day with it; that refreshes the 250 stalest bands older than 3 days
   (about 2 minutes; the route may run up to 300 s, which needs Fluid compute, Vercel's default),
   so the 7-day cache never runs out and no player waits for Deezer. Without `CRON_SECRET` the
   endpoint refuses every call, and a game whose genre has stale bands loads them itself (up to
   about a minute for a decade playlist).
4. Deploy. Every push to `main` deploys again; migrations run at the start of each build.

On Vercel the server does not migrate or warm the cache at start (functions freeze after
answering); the build and the daily job do that instead. Answers are made safe against
simultaneous requests (a double tap, or two instances) by locking the game row in a transaction.
