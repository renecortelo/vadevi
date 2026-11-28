import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * The library's lists and cards come from the cache when opened again (P-04):
 * back from a style's page, the shelf is drawn without asking the server
 * again, and so is a card opened twice.
 */
test("back from a card, the library's shelf is not asked for again", async ({ page }) => {
  await signIn(page);
  await completeOnboarding(page);

  const asked: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/library/topics")) asked.push(path);
  });

  await page.goto("/memory");
  await page
    .getByRole("link", { name: /discover|library/i })
    .first()
    .click();
  await page.getByRole("button", { name: "Styles and methods" }).click();
  await page
    .getByRole("link", { name: /Red wine/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Red wine" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("link", { name: /Red wine/ }).first()).toBeVisible();
  await page
    .getByRole("link", { name: /Red wine/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Red wine" })).toBeVisible();

  // One list, one card: the second visit to each came from the cache.
  expect(asked.filter((path) => path === "/api/v1/library/topics")).toHaveLength(1);
  expect(asked.filter((path) => path === "/api/v1/library/topics/red-wine")).toHaveLength(1);
});
