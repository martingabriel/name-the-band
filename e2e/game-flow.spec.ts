import { expect, test, type Page } from "@playwright/test";

interface PlaybackRecord {
  kind: "clip" | "reveal";
  url: string;
  offsetMs: number;
  durationMs: number;
  startTime: number;
  endTime: number;
}

const audioLog = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __ntbAudioLog?: PlaybackRecord[] }).__ntbAudioLog ?? [],
  );

/** Playwright's WebKit build for Windows ships without Web Audio; real Safari has it. */
const hasWebAudio = (page: Page) =>
  page.evaluate(() => typeof AudioContext !== "undefined" || "webkitAudioContext" in window);

async function expectNoScroll(page: Page) {
  const size = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    innerHeight: window.innerHeight,
    innerWidth: window.innerWidth,
  }));
  expect(size.scrollHeight).toBeLessThanOrEqual(size.innerHeight);
  expect(size.scrollWidth).toBeLessThanOrEqual(size.innerWidth);
}

async function expectTapTargets(page: Page) {
  const small = await page.locator("button:visible, a:visible").evaluateAll((els) =>
    els
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 44 || box.height < 44)
      .map(
        ({ el, box }) =>
          `${el.textContent?.trim() || el.getAttribute("aria-label")} ${box.width}×${box.height}`,
      ),
  );
  expect(small).toEqual([]);
}

test("plays a full game, reviews it and sees it in best scores", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ colorScheme: "dark" });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Name That Band" })).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(12, 8, 18)");
  await expect(page.locator("body")).toHaveCSS("background-image", /radial-gradient/);
  await expectNoScroll(page);
  await expectTapTargets(page);

  // Metalcore until another genre is picked; the pick is remembered.
  await expect(page.getByRole("radio", { name: "Metalcore" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("radio", { name: "Pop-punk" }).tap();
  await expect(page.getByRole("radio", { name: "Pop-punk" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByText("Pop-punk edition")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("radio", { name: "Pop-punk" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // The question that comes back must not reveal its answer.
  const created = page.waitForResponse((r) => r.url().endsWith("/api/games") && r.ok());
  await page.getByRole("button", { name: /^Play Pop-punk on Easy/ }).tap();
  const createdResponse = await (await created).json();
  expect(createdResponse.game.genre).toBe("pop-punk");
  const createdJson = JSON.stringify(createdResponse.question);
  expect(createdJson).not.toMatch(/correct|trackId|preview|dzcdn|cover|rank/i);
  expect(createdJson).toMatch(/"audioUrl":"\/api\/audio\/[0-9a-f-]{36}"/);

  await page.waitForURL(/\/play\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("round-counter")).toHaveText(/Round 1 \/ 10/);
  await expect(page.getByTestId("option")).toHaveCount(5);
  await expectNoScroll(page);

  const webAudio = await hasWebAudio(page);
  const play = page.getByTestId("play-button");
  if (webAudio) {
    // Auto-play: exactly one 3 s clip, inside the preview but not in its first or last 2 s.
    await expect(play).toHaveAttribute("data-plays", "1");
    const [first] = await audioLog(page);
    expect(first).toMatchObject({ kind: "clip", durationMs: 3000 });
    expect(first!.offsetMs).toBeGreaterThanOrEqual(2000);
    // The clip ends by 20 s, so the 10 s after it still fit in the 30 s preview.
    expect(first!.offsetMs + first!.durationMs).toBeLessThanOrEqual(20000);
    // Easy: three replays of the same clip, then the button gives up.
    for (let replay = 1; replay <= 3; replay++) {
      await expect(play).toBeEnabled();
      await play.tap();
      await expect(play).toHaveAttribute("data-plays", String(replay + 1));
    }
    await expect(play).toHaveAccessibleName("No replays left");
    await expect(play).toBeDisabled();
    const clips = (await audioLog(page)).filter((r) => r.kind === "clip");
    expect(clips).toHaveLength(4);
    for (const clip of clips) {
      expect(clip).toMatchObject({
        url: first!.url,
        offsetMs: first!.offsetMs,
        durationMs: first!.durationMs,
      });
    }
  } else {
    await expect(page.getByText("Couldn't load the audio.")).toBeVisible();
  }
  await expectTapTargets(page);

  const options = page.getByTestId("option");
  for (let n = 1; n <= 10; n++) {
    await expect(page.getByTestId("round-counter")).toHaveText(new RegExp(`Round ${n} / 10`));
    await expect(options.first()).toBeEnabled();
    const before = webAudio ? (await audioLog(page)).length : 0;
    await options.nth(n % 5).tap();

    await expect(page.getByTestId("verdict")).toHaveText(/Correct!|Wrong/);
    // The guess time, measured by the server from the clip's first play (answers
    // open as soon as the clip starts, so it can be well under the clip's length).
    await expect(page.getByTestId("guess-time")).toHaveText(/· \d+\.\d s$/);
    const guess = await page.getByTestId("guess-time").innerText();
    expect(parseFloat(guess.replace(/[^\d.]/g, ""))).toBeLessThan(30);
    await expect(page.getByTestId("reveal-band")).not.toBeEmpty();
    await expect(page.getByTestId("reveal-title")).not.toBeEmpty();
    await expect(page.locator('[data-state="correct"]')).toHaveCount(1);
    const cover = page.getByRole("img", { name: /^Album cover of/ });
    if (await cover.count()) await expect(cover).toHaveAttribute("src", /dzcdn\.net/);
    if (webAudio) {
      // After answering, the song carries on for 10 s from where the clip ended.
      await expect.poll(async () => (await audioLog(page)).length).toBeGreaterThan(before);
      const log = await audioLog(page);
      const reveal = log.at(-1)!;
      const clip = log.filter((r) => r.kind === "clip").at(-1)!;
      expect(reveal).toMatchObject({
        kind: "reveal",
        url: clip.url,
        offsetMs: clip.offsetMs + clip.durationMs,
        durationMs: 10000,
      });
      // The bar on the cover fills over exactly that part of the song.
      const bar = page.getByTestId("reveal-progress");
      await expect(bar).toHaveAttribute("data-duration-ms", "10000");
      await expect(bar).toHaveCSS("animation-duration", "10s");
      const delay = parseFloat(await bar.evaluate((el) => getComputedStyle(el).animationDelay));
      if (n > 1) {
        // Answered while the auto-played clip was still playing: no gap in between,
        // and the bar waits for the clip to end before it starts.
        expect(reveal.startTime).toBeCloseTo(clip.endTime, 6);
        expect(delay).toBeGreaterThan(0.1);
      } else {
        // Round 1 waited for every replay to finish, so the reveal starts right away.
        expect(reveal.startTime).toBeGreaterThan(clip.endTime);
        expect(delay).toBeLessThan(0.1);
      }
    }
    if (n === 1) await expectNoScroll(page);

    await page.getByRole("button", { name: n === 10 ? "See results" : "Next round" }).tap();
    if (webAudio && n < 10) {
      // The next round's audio was preloaded during the reveal and auto-plays.
      await expect(play).toHaveAttribute("data-plays", "1");
    }
  }

  await page.waitForURL(/\/results\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("final-score")).toHaveText(/^\d+ \/ 10$/);
  await expect(page.getByTestId("best-streak")).toHaveText(/^\d+$/);
  await expect(page.locator('[data-testid="review"] > li')).toHaveCount(10);
  await expect(page.getByTestId("round-time")).toHaveCount(10);
  await expect(page.getByTestId("total-time")).toHaveText(/^(\d+\.\d s|\d+:\d\d\.\d)$/);
  const totalTime = await page.getByTestId("total-time").innerText();
  await expectNoScroll(page);

  const finalScore = await page.getByTestId("final-score").innerText();
  await page.getByRole("link", { name: "Best scores" }).tap();
  await page.waitForURL(/\/scores\?genre=pop-punk&difficulty=easy$/);
  await expect(page.getByRole("tab", { name: "Pop-punk" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: "Easy" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-testid="scores"] > li').first()).toContainText(finalScore);
  await expect(page.getByTestId("score-time").first()).toHaveText(totalTime);
  await expectNoScroll(page);
  // Scores are kept per genre.
  await page.getByRole("tab", { name: "Metalcore" }).tap();
  await expect(page.getByText("No finished games yet.")).toBeVisible();

  expect(errors).toEqual([]);
});

test("a double tap on an answer only counts once", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Play Metalcore on Hard/ }).tap();
  await page.waitForURL(/\/play\//);
  const option = page.getByTestId("option").first();
  await expect(option).toBeEnabled();

  let answers = 0;
  page.on("request", (r) => r.url().endsWith("/answer") && answers++);
  await option.evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  await expect(page.getByTestId("verdict")).toBeVisible();
  await page.waitForTimeout(500);
  expect(answers).toBe(1);
  await expect(page.getByTestId("score")).toHaveText(/Score [01]$/);
});

test("resumes a game after a reload, with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(251, 246, 244)");
  await page.getByRole("button", { name: /^Play Metalcore on Medium/ }).tap();
  await page.waitForURL(/\/play\//);
  await expect(page.getByTestId("option").first()).toBeEnabled();
  await page.getByTestId("option").first().tap();
  await expect(page.getByTestId("verdict")).toBeVisible();
  // Animations are switched off.
  const duration = await page
    .getByTestId("verdict")
    .evaluate((el) => getComputedStyle(el.parentElement!.parentElement!).animationDuration);
  expect(parseFloat(duration)).toBeLessThan(0.01);
  if (await hasWebAudio(page)) {
    // …except the song's progress bar, which is information, not decoration.
    await expect(page.getByTestId("reveal-progress")).toHaveCSS("animation-duration", "10s");
  }
  await page.getByRole("button", { name: "Next round" }).tap();
  await expect(page.getByTestId("round-counter")).toHaveText(/Round 2 \/ 10/);

  await page.reload();
  await expect(page.getByTestId("round-counter")).toHaveText(/Round 2 \/ 10/);
  if (await hasWebAudio(page)) {
    // After a reload the browser needs a new tap before it may play sound.
    const play = page.getByTestId("play-button");
    await expect(play).toBeEnabled();
    if ((await play.getAttribute("data-plays")) === "0") {
      await expect(page.getByText("Tap to listen")).toBeVisible();
      await play.tap();
    }
    await expect(play).toHaveAttribute("data-plays", "1");
    expect((await audioLog(page)).at(-1)).toMatchObject({ kind: "clip", durationMs: 2000 });
  }
  await expect(page.getByTestId("option").first()).toBeEnabled();
});
