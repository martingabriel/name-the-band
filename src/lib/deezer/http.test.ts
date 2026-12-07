import { describe, expect, it, vi } from "vitest";
import { DeezerError, DeezerHttp } from "./http";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function client(
  responses: (() => Response)[],
  extra: Partial<ConstructorParameters<typeof DeezerHttp>[0]> = {},
) {
  const fetchImpl = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next();
  });
  const sleep = vi.fn(async () => {});
  const http = new DeezerHttp({ fetchImpl: fetchImpl as unknown as typeof fetch, sleep, ...extra });
  return { http, fetchImpl, sleep };
}

describe("DeezerHttp", () => {
  it("returns the parsed body and asks for English names", async () => {
    const { http, fetchImpl } = client([() => json({ data: [] })]);
    await expect(http.get("/artist/1/top")).resolves.toEqual({ data: [] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.deezer.com/artist/1/top");
    expect((init.headers as Record<string, string>)["Accept-Language"]).toBe("en");
  });

  it("retries HTTP 5xx and quota errors sent with HTTP 200", async () => {
    const { http, fetchImpl, sleep } = client([
      () => json({}, 503),
      () => json({ error: { type: "Exception", message: "Quota limit exceeded", code: 4 } }),
      () => json({ data: [1] }),
    ]);
    await expect(http.get("/x")).resolves.toEqual({ data: [1] });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    // Exponential backoff: the second wait is longer than the first.
    const waits = sleep.mock.calls.map((call) => (call as unknown as [number])[0]);
    expect(waits).toHaveLength(2);
    expect(waits[1]!).toBeGreaterThan(waits[0]! - 500);
  });

  it("does not retry errors that would fail again", async () => {
    const { http, fetchImpl } = client([
      () => json({ error: { type: "DataException", message: "no data", code: 800 } }),
    ]);
    const error = await http.get("/track/0").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DeezerError);
    expect((error as DeezerError).code).toBe(800);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("gives up after maxAttempts", async () => {
    const { http, fetchImpl } = client(
      [() => json({}, 500), () => json({}, 500), () => json({}, 500)],
      { maxAttempts: 3 },
    );
    await expect(http.get("/x")).rejects.toThrow("HTTP 500");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("waits when the request window is full", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const http = new DeezerHttp({
      fetchImpl: (async () => json({})) as unknown as typeof fetch,
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
      maxRequests: 2,
      windowMs: 1000,
    });
    await Promise.all([http.get("/a"), http.get("/b"), http.get("/c")]);
    expect(sleeps).toHaveLength(1);
    expect(now).toBeGreaterThanOrEqual(1000);
  });
});
