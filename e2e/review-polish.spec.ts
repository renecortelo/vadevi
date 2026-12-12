import { expect, type Page, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Three findings of the review of 8 December 2026 (P32), on a laptop: pages
 * of one kind are one width (R-11), a Space is called the same on its page as
 * in the switcher (R-12), and a wine's page says nothing it does not know and
 * heads nothing it does not have (R-16).
 */
test.use({ viewport: { height: 900, width: 1440 } });

async function wineWithoutCountry(page: Page): Promise<string> {
  await page.goto("/log/new");
  await page.waitForLoadState("networkidle");
  await page
    .getByLabel(/producer/i)
    .first()
    .fill("Polish Producer");
  await page
    .getByLabel(/wine name/i)
    .first()
    .fill("Polish Wine");
  await page.getByRole("button", { name: /review/i }).click();
  await page.getByRole("button", { name: /^confirm/i }).click();
  await page.waitForTimeout(1500);
  await page.goto("/memory");
  await page.waitForLoadState("networkidle");
  const href = await page.locator('a[href*="/evidence"]').first().getAttribute("href");
  return href?.split("/wines/")[1]?.split("/")[0] ?? "";
}

test("pages of one kind are one width, and a Space one name", async ({ page }) => {
  await signIn(page);
  await completeOnboarding(page);
  const wineId = await wineWithoutCountry(page);

  const width = async (route: string, selector: string) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    return page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).maxWidth);
  };
  // Reading and settings: one width.
  const reading = await width("/about", ".about-page");
  expect(await width("/settings/data", ".settings-page")).toBe(reading);
  // Lists and records: the main column's.
  const wide = await width("/", ".main-content");
  expect(await width("/memory", ".memory-page")).toBe(wide);
  expect(await width(`/wines/${wineId}/evidence`, ".evidence-page")).toBe(wide);
  expect(await width(`/wines/${wineId}/taste`, ".tasting-page")).toBe(wide);
  expect(reading).not.toBe(wide);

  // The personal Space, never renamed, is called on its page what the switcher calls it.
  await page.goto("/spaces");
  await page.waitForLoadState("networkidle");
  const inSwitcher = (await page.locator("#active-space option:checked").textContent())?.trim();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(inSwitcher ?? "");
});

test("a wine's page says nothing it does not know, and heads nothing it does not have", async ({
  page,
}) => {
  await signIn(page);
  await completeOnboarding(page);
  const wineId = await wineWithoutCountry(page);
  await page.goto(`/wines/${wineId}/evidence`);
  await page.waitForLoadState("networkidle");

  await expect(page.getByText("No country given")).toHaveCount(0);
  // Never tasted: no «Tastings of this wine» over nothing, and the way to its
  // first tasting beside editing.
  await expect(page.getByRole("heading", { name: "Tastings of this wine" })).toHaveCount(0);
  const actions = page.locator(".evidence-heading__actions");
  await expect(actions.getByRole("link", { name: "Taste this wine" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Edit" })).toBeVisible();
});
