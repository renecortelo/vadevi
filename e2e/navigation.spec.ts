import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * The bar's five destinations, each section's pages as tabs, and a way back
 * from every page deeper than those tabs, naming where the reader came from.
 */
test("a section's tabs, and a way back that names the page left", async ({ page }) => {
  await signIn(page);
  await completeOnboarding(page);
  await page.goto("/memory");
  await page.locator("#interface-locale").selectOption("en");

  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.getByRole("link")).toHaveText(["Home", "Log", "My wines", "Discover", "Me"]);
  await expect(bar.getByRole("link", { name: "My wines" })).toHaveAttribute("aria-current", "page");

  const tabs = page.getByRole("navigation", { name: "My wines" });
  await expect(tabs.getByRole("link")).toHaveText(["Memory", "Cellar", "Wishlist", "Prices"]);
  await tabs.getByRole("link", { name: "Cellar" }).click();
  await expect(page).toHaveURL(/\/cellar$/);
  await expect(tabs.getByRole("link", { name: "Cellar" })).toHaveAttribute("aria-current", "page");
  // A section's own pages are tabs, not a trail.
  await expect(page.locator(".back-link")).toHaveCount(0);

  // Deeper than the tabs: the way back names the page left, and goes back.
  await bar.getByRole("link", { name: "Me", exact: true }).click();
  await page.getByRole("link", { name: "Settings and more" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.locator(".about-list a").first().click();
  await expect(page).toHaveURL(/\/settings\/data$/);
  const back = page.locator(".back-link a");
  await expect(back).toHaveText("← About Va de Vi");
  await back.click();
  await expect(page).toHaveURL(/\/about$/);

  // Reached from outside, it leads to the section's first page.
  await page.goto("/spaces");
  await expect(page.locator(".back-link a")).toHaveText("← Cellar book");
});

/**
 * Every part of the shell sits in a landmark (P32, R-05): the wordmark was
 * outside all of them and is now for a finger or a pointer only — «Home» in the
 * bar is the same way home — and the Space's menu is a named region.
 */
test("the shell leaves nothing outside its landmarks, and meets «Home» once", async ({ page }) => {
  await signIn(page);
  await completeOnboarding(page);
  await page.goto("/memory");
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page })
    .withRules(["region", "landmark-unique", "landmark-one-main"])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
  await expect(page.getByRole("region", { name: "Active Space" })).toBeVisible();
  // One way home for a keyboard, in the bar.
  await expect(page.locator('a[href="/"]:not([tabindex="-1"])')).toHaveCount(1);
  await page.locator(".wordmark").click();
  await expect(page).toHaveURL(/\/$/);
});
