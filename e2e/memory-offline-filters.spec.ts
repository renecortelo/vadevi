import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Wine Memory's filters on the device's copy (D-03, U-09).
 *
 * Offline, the list is answered from the copy on the device, and it used to
 * answer differently from the server: a grape filter was ignored, a wine
 * with no vintage passed «up to 2015», the order chosen was not kept, and the
 * impression filter — which only the tastings, on the server, can decide —
 * let everything through without a word.
 */

// The service worker would answer first, past the offline emulation's edges.
test.use({ serviceWorkers: "block" });

const producer = "Celler de la Prova";

async function addWines(page: Page) {
  await page.evaluate(async (producerName) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("firebase:authUser:"));
    const token =
      key === undefined
        ? ""
        : (JSON.parse(localStorage.getItem(key) ?? "{}").stsTokenManager?.accessToken ?? "");
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const me = await (await fetch("/api/v1/me/bootstrap", { headers })).json();
    const spaceId = me.data.user.activeSpaceId as string;
    // Oldest first: «most recent» lists them the other way round.
    for (const wine of [
      { displayName: "Negre de Garnatxa", grapes: [{ name: "Garnatxa" }], vintageYear: 2012 },
      { displayName: "Blanc sense Anyada", grapes: [{ name: "Macabeu" }], nonVintage: true },
      { displayName: "Negre Jove", grapes: [{ name: "Ull de Llebre" }], vintageYear: 2021 },
    ]) {
      const response = await fetch(`/api/v1/spaces/${spaceId}/wines`, {
        body: JSON.stringify({
          identityStatus: "confirmed",
          nonVintage: false,
          producerName,
          wineType: "red",
          ...wine,
        }),
        headers: {
          ...headers,
          "Idempotency-Key": crypto.randomUUID().replaceAll("-", "").padEnd(43, "w"),
        },
        method: "POST",
      });
      if (!response.ok) throw new Error(`wine ${response.status}`);
    }
  }, producer);
}

/** The wines the list shows, in order, by name. */
function shown(page: Page) {
  return page
    .locator("article.wine-card", { hasText: producer })
    .locator("h2, h3")
    .allInnerTexts()
    .then((titles) => titles.map((title) => title.trim()));
}

/** How many wines of this reader the device keeps. */
function kept(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("vadevi-offline-v1");
        open.onsuccess = () => {
          const count = open.result.transaction("snapshots").objectStore("snapshots").count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
          count.onerror = () => reject(count.error);
        };
        open.onerror = () => reject(open.error);
      }),
  );
}

test("offline, the list keeps the server's filters and order, and says what it cannot apply", async ({
  context,
  page,
}) => {
  test.setTimeout(150_000);
  await signIn(page);
  await completeOnboarding(page);
  await addWines(page);
  await page.goto("/memory");
  await expect(page.locator("article.wine-card", { hasText: "Negre Jove" })).toBeVisible({
    timeout: 20_000,
  });
  await expect.poll(() => kept(page), { timeout: 20_000 }).toBe(3);
  const titles = (names: string[]) => names.map((name) => expect.stringContaining(name));

  await page.getByText("More filters").click();
  const sentiment = page.getByLabel("Impression");
  // Online, the impression filter is there to use; this one keeps nothing.
  await expect(sentiment).toBeEnabled();

  await context.setOffline(true);
  // Offline and unset: it cannot be used, and says why.
  await expect(sentiment).toBeDisabled();
  await expect(
    page.locator("label", { has: sentiment }).getByText("Needs a connection"),
  ).toBeVisible();

  // A grape: only the wine of that grape, as the server would answer.
  await page.getByLabel("Grape").fill("garnatxa");
  await expect(page.getByText("Showing the private copy saved on this device.")).toBeVisible({
    timeout: 15_000,
  });
  await expect.poll(() => shown(page)).toEqual(titles(["Negre de Garnatxa"]));
  await page.getByLabel("Grape").fill("");

  // Up to 2015: the wine with no vintage is not «before 2015».
  await page.getByLabel("Vintage to").fill("2015");
  await expect.poll(() => shown(page)).toEqual(titles(["Negre de Garnatxa"]));
  await page.getByLabel("Vintage to").fill("");

  // The order asked for, not the order the copy was stored in.
  await expect
    .poll(() => shown(page))
    .toEqual(titles(["Negre Jove", "Blanc sense Anyada", "Negre de Garnatxa"]));
  await page.getByLabel("Sort by").selectOption("name");
  await expect
    .poll(() => shown(page))
    .toEqual(titles(["Blanc sense Anyada", "Negre de Garnatxa", "Negre Jove"]));

  // Back online, the impression is chosen; offline again, the copy says it
  // does not apply it rather than listing everything as if it did.
  await context.setOffline(false);
  await expect(sentiment).toBeEnabled({ timeout: 15_000 });
  await sentiment.selectOption("like");
  await expect.poll(() => shown(page), { timeout: 15_000 }).toEqual([]);
  await context.setOffline(true);
  await page.getByLabel("Grape").fill("a");
  await expect(
    page.getByText("The copy on this device does not apply the impression filter", {
      exact: false,
    }),
  ).toBeVisible({ timeout: 15_000 });
  // Still set, so it can be cleared.
  await expect(sentiment).toBeEnabled();
  await context.setOffline(false);
});
