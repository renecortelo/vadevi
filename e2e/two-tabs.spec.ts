import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Two tabs of the app on one device (P-10).
 *
 * Each tab synced the device's queue on its own: on reconnecting both sent the
 * same changes — the server kept the data right, at twice the requests — and
 * each introduced itself to the server as a different device. One tab now
 * syncs for both.
 */
test.use({ serviceWorkers: "block" });

/** Refuse the API and tell the page it has no network (as `offline-writes`). */
async function goOffline(page: Page) {
  await page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    globalThis.dispatchEvent(new Event("offline"));
  });
}

test("on reconnecting, one tab sends the queue, not both", async ({ context, page }) => {
  test.setTimeout(150_000);
  await signIn(page);
  await completeOnboarding(page);
  const other = await context.newPage();
  await other.goto("/memory");
  await other.waitForLoadState("networkidle");

  // A wine logged offline in the first tab waits in the device's queue.
  await page.goto("/log/new");
  await goOffline(page);
  await page
    .getByLabel(/producer/i)
    .first()
    .fill("Celler de les Dues Pestanyes");
  await page
    .getByLabel(/wine name/i)
    .first()
    .fill("Negre Compartit");
  await page.getByRole("button", { name: /review/i }).click();
  await page.getByRole("button", { name: /^confirm/i }).click();
  await expect(page.locator('.notice-card[role="status"]')).toBeVisible({ timeout: 15_000 });

  const sent: string[] = [];
  context.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/api\/v1\/spaces\/[^/]+\/sync$/.test(new URL(request.url()).pathname)
    ) {
      sent.push(request.postData() ?? "");
    }
  });

  // The connection comes back for both tabs at once.
  await page.unroute("**/api/v1/**");
  await Promise.all(
    [page, other].map((tab) =>
      tab.evaluate(() => {
        Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
        globalThis.dispatchEvent(new Event("online"));
      }),
    ),
  );
  await expect.poll(() => sent.length, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3_000);
  const carrying = sent.filter((body) => body.includes("Negre Compartit"));
  expect(carrying).toHaveLength(1);

  // And the wine is there once.
  await other.goto("/memory");
  await expect(other.locator("article.wine-card", { hasText: "Negre Compartit" })).toHaveCount(1, {
    timeout: 20_000,
  });
});
