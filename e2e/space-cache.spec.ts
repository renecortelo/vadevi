import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * The Space's screens come back as they were left (P-04): from the cellar to
 * the memory and back, the cellar shows both of its pages at once without
 * asking for either again — it used to start from a blank list and the first
 * page.
 */
const bottle = (id: string, displayName: string) => ({
  acquiredAt: "2026-08-14T09:00:00.000Z",
  createdAt: "2026-08-14T09:00:00.000Z",
  finishedAt: null,
  giftedAt: null,
  id,
  notes: null,
  openedAt: null,
  purchaseId: null,
  removedAt: null,
  state: "owned",
  storageLocation: null,
  updatedAt: "2026-08-14T09:00:00.000Z",
  version: 1,
  wine: { displayName, producerName: "Productor de la Memòria" },
  wineId: "01KP0000000000000000000003",
});
const inventory = { finished: 0, gifted: 0, opened: 0, owned: 2, removed: 0, totalAvailable: 2 };

// The service worker would answer first, past the routes below.
test.use({ serviceWorkers: "block" });

test("back on the cellar, its pages are there without asking again", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);

  const asked: string[] = [];
  await page.route(/\/api\/v1\/spaces\/[^/]+\/bottles(\?.*)?$/, async (route) => {
    const next = new URL(route.request().url()).searchParams.get("cursor") === "page-two";
    asked.push(next ? "page-two" : "first");
    await route.fulfill({
      json: {
        data: next
          ? {
              bottles: [bottle("01KP0000000000000000000002", "Ampolla Tornada Dos")],
              hasMore: false,
              inventory,
              nextCursor: null,
            }
          : {
              bottles: [bottle("01KP0000000000000000000001", "Ampolla Tornada U")],
              hasMore: true,
              inventory,
              nextCursor: "page-two",
            },
      },
    });
  });

  await page.goto("/memory");
  await page.locator("#interface-locale").selectOption("en");
  const tabs = page.getByRole("navigation", { name: "My wines" });
  await tabs.getByRole("link", { name: "Cellar" }).click();
  await expect(page.getByRole("heading", { name: "Ampolla Tornada U" })).toBeVisible();
  await page.getByRole("button", { name: /load more/i }).click();
  await expect(page.getByRole("heading", { name: "Ampolla Tornada Dos" })).toBeVisible();
  expect(asked).toEqual(["first", "page-two"]);

  // Away to the memory and back, inside the app.
  await tabs.getByRole("link", { name: "Memory" }).click();
  await expect(page).toHaveURL(/\/memory$/);
  await tabs.getByRole("link", { name: "Cellar" }).click();
  await expect(page).toHaveURL(/\/cellar$/);

  // Both pages at once: no «loading», and neither page asked for again.
  await expect(page.getByRole("heading", { name: "Ampolla Tornada U" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ampolla Tornada Dos" })).toBeVisible();
  await expect(page.getByRole("button", { name: /load more/i })).toHaveCount(0);
  await page.waitForTimeout(1_000);
  expect(asked).toEqual(["first", "page-two"]);
});
