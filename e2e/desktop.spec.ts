import { expect, test, type Page } from "@playwright/test";

async function expectNoScroll(page: Page) {
  const size = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(size.scrollHeight).toBeLessThanOrEqual(size.innerHeight);
}

test("desktop: two-column layout, played with the keyboard @desktop", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  // Desktop-only parts of the start page.
  await expect(page.getByText("Hear the rest")).toBeVisible();
  await expect(page.getByText("On a keyboard:")).toBeVisible();
  await expectNoScroll(page);

  // Nu-metal: every band plays only its albums from the genre's peak years.
  await page.getByRole("radio", { name: "Nu-metal" }).click();
  await page.getByRole("button", { name: /^Play Nu-metal on Easy/ }).click();
  await page.waitForURL(/\/play\//);
  const play = page.getByTestId("play-button");
  await expect(play).toHaveAttribute("data-plays", "1");

  // The player panel sits beside the answers, not above them.
  const panel = await play.boundingBox();
  const firstOption = await page.getByTestId("option").first().boundingBox();
  expect(panel!.x + panel!.width).toBeLessThan(firstOption!.x);
  await expect(page.getByTestId("option").first().locator(".kbd")).toHaveText("1");
  await expectNoScroll(page);

  // Space replays once the clip has ended.
  await expect(play).toBeEnabled();
  await page.keyboard.press("Space");
  await expect(play).toHaveAttribute("data-plays", "2");

  // 3 answers the third option; Enter moves on.
  await expect(page.getByTestId("option").first()).toBeEnabled();
  await page.keyboard.press("3");
  await expect(page.getByTestId("verdict")).toBeVisible();
  await expect(page.getByTestId("option").nth(2)).toHaveAttribute("data-state", /correct|wrong/);
  await expectNoScroll(page);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("round-counter")).toHaveText(/Round 2 \/ 10/);
  await expect(play).toHaveAttribute("data-plays", "1");

  expect(errors).toEqual([]);
});
