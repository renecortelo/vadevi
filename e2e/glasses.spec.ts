import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Glasses: a tasting names the glass by its drawing, and the library explains
 * each — what it is, its history, what it is for — linked both ways with the
 * kinds of wine a passage says it serves.
 */
test.beforeEach(async ({ page }) => {
  await signIn(page);
  await completeOnboarding(page);
});

test("the library shelves its glasses, each with its source and its wines", async ({ page }) => {
  await page.goto("/library?tab=glasses");
  const cards = page.locator(".library-gallery--glasses a");
  await expect(cards).toHaveCount(9);
  await expect(cards.first().locator("svg.glass-drawing")).toBeVisible();

  await page.getByRole("link", { name: "Champagne flute" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Champagne flute" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByText(/Charles de Saint-Évremond/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Wikipedia/ }).first()).toHaveAttribute(
    "href",
    /en\.wikipedia\.org\/wiki\/Champagne_glass/,
  );

  // From the glass to the kind of wine it serves, and back.
  await page.getByRole("link", { name: "Sparkling wine" }).click();
  await expect(page).toHaveURL(/\/library\/topics\/sparkling-wine$/);
  await expect(page.getByRole("heading", { name: "Served in" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Champagne coupe" })).toBeVisible();
});

test("a kind of wine no source pairs with a glass shows none", async ({ page }) => {
  await page.goto("/library/topics/rose");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Served in" })).toHaveCount(0);
});

test("a deep tasting names its glass by the drawing, and keeps it", async ({ page }) => {
  await page.goto("/log/new");
  await page
    .getByLabel(/producer/i)
    .first()
    .fill("Celler de les Copes");
  await page
    .getByLabel(/wine name/i)
    .first()
    .fill("Vi de la Copa");
  await page.getByRole("button", { name: /review/i }).click();
  await page.getByRole("button", { name: /^confirm/i }).click();
  await expect(page.getByText("It has synced exactly once.")).toBeVisible({ timeout: 30_000 });

  await page.goto("/memory");
  await page.waitForLoadState("networkidle");
  const href = await page.locator('a[href*="/evidence"]').first().getAttribute("href");
  const wineId = href?.split("/wines/")[1]?.split("/")[0] ?? "";
  expect(wineId.length).toBeGreaterThan(0);
  await page.goto(`/wines/${wineId}/taste`);
  await page.getByRole("button", { name: "Context" }).click();

  const picker = page.getByRole("group", { name: "Glass" });
  await expect(picker.getByRole("radio")).toHaveCount(13);
  await picker.getByText("ISO tasting glass").click();
  await expect(picker.getByRole("radio", { name: "ISO tasting glass" })).toBeChecked();
  // The page does not grow sideways for the hidden radios.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Kept on the device as the reader goes (the draft saves itself a moment
  // after each change); reopening the tasting brings the glass back.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string | null>((resolve) => {
            const open = indexedDB.open("vadevi-offline-v1");
            open.onsuccess = () => {
              const read = open.result.transaction("deepDrafts").objectStore("deepDrafts").getAll();
              read.onsuccess = () =>
                resolve(
                  (read.result as { payload?: { context?: { glass?: string } } }[])[0]?.payload
                    ?.context?.glass ?? null,
                );
            };
          }),
      ),
    )
    .toBe("iso");
  await page.reload();
  await page.getByRole("button", { name: "Context" }).click();
  await expect(
    page.getByRole("group", { name: "Glass" }).getByRole("radio", { name: "ISO tasting glass" }),
  ).toBeChecked();
});
