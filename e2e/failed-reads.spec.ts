import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

// These tests make reads fail, and open a tasting that does not exist, on purpose (P32, R-14: any other console error fails the test).
test.use({
  allowedConsoleErrors:
    /(?:Failed to load resource: the server responded with a status of (503|404))|(?:Failed to load resource: net::ERR_INTERNET_DISCONNECTED)/,
});

/**
 * A read that fails is said, with a way to try again (Q-01). These five
 * caught the failure and showed what an empty answer looks like instead:
 * «no tastings» for a wine that has them, «not available» for a tasting the
 * network lost, no wines from a region, a region map with nothing on it, an
 * atlas that could not load and did not offer to try again.
 */
test.use({ serviceWorkers: "block" });

const retry = (page: Page) => page.getByRole("button", { name: "Try again" });

/** Fails the requests matching `pattern` while `act` runs, then lets them through. */
async function failing(page: Page, pattern: RegExp, act: () => Promise<void>) {
  await page.route(pattern, (route) => route.abort("internetdisconnected"));
  await act();
  await page.unroute(pattern);
}

test("a wine's tastings and a tasting that did not load say so, and load again", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);
  const wineId = await page.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("firebase:authUser:"));
    const token =
      key === undefined
        ? ""
        : (JSON.parse(localStorage.getItem(key) ?? "{}").stsTokenManager?.accessToken ?? "");
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const me = await (await fetch("/api/v1/me/bootstrap", { headers })).json();
    const response = await fetch(`/api/v1/spaces/${me.data.user.activeSpaceId}/wines`, {
      body: JSON.stringify({
        displayName: "Negre que no carrega",
        identityStatus: "confirmed",
        nonVintage: true,
        producerName: "Celler de les Proves",
        wineType: "red",
      }),
      headers: {
        ...headers,
        "Idempotency-Key": crypto.randomUUID().replaceAll("-", "").padEnd(43, "f"),
      },
      method: "POST",
    });
    const wineId = (await response.json()).data.wine.id as string;
    // One tasting, so the wine has a list of tastings to fail: a wine never
    // tasted asks for none (P32, R-16).
    const note = await fetch(`/api/v1/spaces/${me.data.user.activeSpaceId}/tasting-notes`, {
      body: JSON.stringify({
        descriptorCodes: [],
        mode: "quick",
        state: "submitted",
        tastedAt: new Date().toISOString(),
        wineId,
      }),
      headers: {
        ...headers,
        "Idempotency-Key": crypto.randomUUID().replaceAll("-", "").padEnd(43, "n"),
      },
      method: "POST",
    });
    if (!note.ok) throw new Error(`tasting: ${note.status}`);
    return wineId;
  });

  // The wine's page: its tastings fail, and say so rather than «none».
  await failing(page, /\/wines\/[^/]+\/tasting-notes$/, async () => {
    await page.goto(`/wines/${wineId}/evidence`);
    await expect(page.getByText("The tastings could not be loaded.")).toBeVisible({
      timeout: 20_000,
    });
  });
  await retry(page).click();
  await expect(page.getByText("The tastings could not be loaded.")).toHaveCount(0);

  // A tasting the network lost is not «not available»: that is for one that
  // is gone, or not the reader's to read.
  const noteId = "01JAAAAAAAAAAAAAAAAAAAAAAA";
  await page.route(/\/tasting-notes\/[^/]+$/, (route) =>
    route.fulfill({
      body: JSON.stringify({
        error: { code: "INTERNAL_ERROR", message: "x", requestId: "r" },
      }),
      contentType: "application/json",
      status: 503,
    }),
  );
  await page.goto(`/wines/${wineId}/tastings/${noteId}`);
  await expect(
    page.getByText("This tasting could not be opened: the server did not answer."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("This tasting is not available")).toHaveCount(0);
  await page.unroute(/\/tasting-notes\/[^/]+$/);
  await retry(page).click();
  // Through to the server now, which has no such tasting.
  await expect(page.getByText("This tasting is not available")).toBeVisible({ timeout: 15_000 });
});

test("the region map, a region's wines and the atlas say when they did not load", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);

  // My wines on the map, by region.
  await page.goto("/memory");
  await page.getByRole("button", { exact: true, name: "Map" }).click();
  await failing(page, /\/wines\/region-points/, async () => {
    await page.getByRole("button", { name: "Where they're from" }).click();
    await expect(page.getByText("Your wines' regions could not be loaded.")).toBeVisible({
      timeout: 15_000,
    });
  });
  await retry(page).click();
  await expect(page.getByText("Your wines' regions could not be loaded.")).toHaveCount(0);

  // A registered name's page, and the reader's wines from it.
  await failing(page, /\/wines\?[^/]*regionRef=/, async () => {
    await page.goto("/library/regions/fr-chablis");
    await expect(page.getByText("Your wines from here could not be loaded.")).toBeVisible({
      timeout: 20_000,
    });
  });
  await retry(page).click();
  await expect(page.getByText("Your wines from here could not be loaded.")).toHaveCount(0);

  // The atlas in figures: it said it could not load, and now offers to try again.
  await failing(page, /\/library\/atlas\/coverage/, async () => {
    await page.goto("/library?tab=atlas");
    await expect(
      page.getByText("The card could not be loaded. Check your connection and try again."),
    ).toBeVisible({ timeout: 20_000 });
  });
  await retry(page).click();
  await expect(
    page.getByText("The card could not be loaded. Check your connection and try again."),
  ).toHaveCount(0, { timeout: 15_000 });
});
