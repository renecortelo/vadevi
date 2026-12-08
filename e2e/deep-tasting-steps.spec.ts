import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * A deep tasting's steps, read by a screen reader (P32, R-03 and R-06): moving
 * to another step replaces the whole form, so the focus goes to the new step's
 * title — a second-level heading, between the page's h1 and the step's h3
 * runs — instead of staying on the button that brought the reader there.
 */
test("a new step takes the focus to its title, and the headings go h1, h2, h3", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/");
  await completeOnboarding(page);
  await page.goto("/log/new");
  await page.waitForLoadState("networkidle");
  await page
    .getByLabel(/producer/i)
    .first()
    .fill("Steps Producer");
  await page
    .getByLabel(/wine name/i)
    .first()
    .fill("Steps Wine");
  await page.getByRole("button", { name: /review/i }).click();
  await page.getByRole("button", { name: /^confirm/i }).click();
  await page.waitForTimeout(1500);
  await page.goto("/memory");
  await page.waitForLoadState("networkidle");
  const href = await page.locator('a[href*="/evidence"]').first().getAttribute("href");
  const wineId = href?.split("/wines/")[1]?.split("/")[0] ?? "";
  await page.goto(`/wines/${wineId}/taste`);
  await page.waitForLoadState("networkidle");

  // Opening the page does not move the focus anywhere.
  await expect(page.getByRole("heading", { level: 2, name: "Appearance" })).not.toBeFocused();

  await page.getByRole("button", { name: /next section/i }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Nose" })).toBeFocused();

  await page.getByRole("button", { name: /palate/i }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Palate" })).toBeFocused();

  await page.getByRole("button", { name: /previous/i }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Nose" })).toBeFocused();

  const results = await new AxeBuilder({ page }).withRules(["heading-order"]).analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
});
