import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * A wine's card in My wines, read by a keyboard and a screen reader (P32,
 * R-02). Its picture was a link announced as «Evidence» while it showed the
 * wine's name (WCAG 2.5.3, label in name), and a third stop to the page the
 * name and the «Evidence» button already open. Now the picture is for a finger
 * or a pointer only, and axe finds nothing on the card at any impact.
 */
test("a wine's card has no link a keyboard reaches twice, and nothing axe flags", async ({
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
    .fill("Card Producer");
  await page
    .getByLabel(/wine name/i)
    .first()
    .fill("Card Wine");
  await page.getByRole("button", { name: /review/i }).click();
  await page.getByRole("button", { name: /^confirm/i }).click();
  await page.waitForTimeout(1500);
  await page.goto("/memory");
  await page.waitForLoadState("networkidle");

  const card = page.locator(".wine-card").first();
  await expect(card).toBeVisible();

  // Two ways to the evidence for a keyboard: the name and the button.
  const reachable = card.locator('a[href$="/evidence"]:not([tabindex="-1"])');
  await expect(reachable).toHaveCount(2);
  await expect(card.getByRole("link", { name: "Card Wine" })).toBeVisible();

  // The picture still opens it for a pointer.
  await card.locator(".wine-card__image").click();
  await expect(page).toHaveURL(/\/evidence$/);

  await page.goBack();
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page })
    .include(".wine-card")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(results.violations.map((violation) => `${violation.id} (${violation.impact})`)).toEqual(
    [],
  );
});
