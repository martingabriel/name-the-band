/**
 * Server-side HTTP client for api.deezer.com with throttling and retries.
 * Adapted from Artist Duel (src/lib/sources/deezer/http.ts).
 *
 * - Deezer allows roughly 50 requests per 5 s; we stay at 40 to leave headroom.
 * - Errors often arrive as HTTP 200 with `{"error": {...}}`.
 * - We retry network errors, timeouts, HTTP 429/5xx and Deezer errors that are
 *   temporary (code 4 = quota exceeded, 700 = service busy). Other errors (e.g.
 *   800 "no data") would fail the same way again, so they are not retried.
 */
export const DEEZER_API = "https://api.deezer.com";

const RETRYABLE_DEEZER_CODES = new Set([4, 700]);

/** A failed Deezer call. `retryable` says whether trying again later could help. */
export class DeezerError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code: number | null = null,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "DeezerError";
  }
}

export interface DeezerHttpOptions {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  maxRequests?: number;
  windowMs?: number;
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class DeezerHttp {
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly timeoutMs: number;
  /** Start times of requests in the current window. */
  private readonly recent: number[] = [];
  /** Serializes slot acquisition so concurrent callers queue fairly. */
  private queue: Promise<void> = Promise.resolve();

  constructor(options: DeezerHttpOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
    this.maxRequests = options.maxRequests ?? 40;
    this.windowMs = options.windowMs ?? 5_000;
    this.maxAttempts = options.maxAttempts ?? 4;
    this.baseDelayMs = options.baseDelayMs ?? 500;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  /** GETs `path` (e.g. `/artist/27/top`) and returns the parsed JSON body. */
  async get(path: string): Promise<unknown> {
    let lastError: DeezerError | undefined;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      await this.acquireSlot();
      try {
        return await this.request(path);
      } catch (error) {
        lastError =
          error instanceof DeezerError
            ? error
            : new DeezerError(`Deezer request failed: ${path}`, true, null, { cause: error });
        if (!lastError.retryable || attempt === this.maxAttempts) break;
        const jitter = Math.random() * this.baseDelayMs;
        await this.sleep(this.baseDelayMs * 2 ** (attempt - 1) + jitter);
      }
    }
    throw lastError ?? new DeezerError(`Deezer request failed: ${path}`, false);
  }

  private async request(path: string): Promise<unknown> {
    const response = await this.fetchImpl(`${DEEZER_API}${path}`, {
      headers: { Accept: "application/json", "Accept-Language": "en" },
      signal: AbortSignal.timeout(this.timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      throw new DeezerError(`Deezer HTTP ${response.status} for ${path}`, retryable);
    }
    const body: unknown = await response.json();
    const apiError = readDeezerError(body);
    if (apiError) {
      throw new DeezerError(
        `Deezer error ${apiError.code} (${apiError.type}): ${apiError.message} for ${path}`,
        RETRYABLE_DEEZER_CODES.has(apiError.code),
        apiError.code,
      );
    }
    return body;
  }

  private acquireSlot(): Promise<void> {
    const slot = this.queue.then(async () => {
      for (;;) {
        const now = this.now();
        while (this.recent.length > 0 && now - this.recent[0]! >= this.windowMs)
          this.recent.shift();
        if (this.recent.length < this.maxRequests) {
          this.recent.push(now);
          return;
        }
        await this.sleep(this.windowMs - (now - this.recent[0]!) + 5);
      }
    });
    this.queue = slot.catch(() => undefined);
    return slot;
  }
}

function readDeezerError(body: unknown): { code: number; type: string; message: string } | null {
  if (typeof body !== "object" || body === null || !("error" in body)) return null;
  const error = (body as { error: unknown }).error;
  if (typeof error !== "object" || error === null) return null;
  const e = error as Record<string, unknown>;
  return {
    code: typeof e.code === "number" ? e.code : -1,
    type: typeof e.type === "string" ? e.type : "Unknown",
    message: typeof e.message === "string" ? e.message : "",
  };
}
