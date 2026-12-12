import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * A wine's photograph on its card (P-03, U-07).
 *
 * Every card asked for the whole photograph — up to 2048 pixels — each time
 * the list was drawn, and kept nothing: back on the list, every photograph
 * came again; offline, none did. Now a card asks for the small copy; with
 * none yet, the photograph comes, the device makes the small copy and sends
 * it back, and either way it is kept on the device for this reader.
 */

// The service worker would answer first, past the routes below.
test.use({ serviceWorkers: "block" });

/** A real 800 × 600 JPEG with a label of a wine, made and uploaded by the page. */
async function wineWithPhotograph(page: Page, displayName: string): Promise<string> {
  return page.evaluate(async (name) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("firebase:authUser:"));
    const token =
      key === undefined
        ? ""
        : (JSON.parse(localStorage.getItem(key) ?? "{}").stsTokenManager?.accessToken ?? "");
    const headers = { Authorization: `Bearer ${token}` };
    const me = await (await fetch("/api/v1/me/bootstrap", { headers })).json();
    const spaceId = me.data.user.activeSpaceId as string;
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#6b1f2a";
    context.fillRect(0, 0, 800, 600);
    context.fillStyle = "#f4ead5";
    context.fillRect(250, 150, 300, 300);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9),
    );
    // What the app sends: the encoder's application segments left out, as
    // `stripJpegSegments` does.
    const encoded = new Uint8Array(await blob.arrayBuffer());
    const parts: Uint8Array<ArrayBuffer>[] = [encoded.subarray(0, 2)];
    let at = 2;
    for (;;) {
      const marker = encoded[at + 1]!;
      if (marker === 0xda) {
        parts.push(encoded.subarray(at));
        break;
      }
      const length = (encoded[at + 2]! << 8) | encoded[at + 3]!;
      if (!((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe)) {
        parts.push(encoded.subarray(at, at + 2 + length));
      }
      at += 2 + length;
    }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const sha256 = btoa(String.fromCharCode(...digest))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
    const once = () => crypto.randomUUID().replaceAll("-", "").padEnd(43, "x");
    const reserved = await (
      await fetch(`/api/v1/spaces/${spaceId}/media`, {
        body: JSON.stringify({
          byteSize: bytes.byteLength,
          height: 600,
          kind: "label",
          mimeType: "image/jpeg",
          sha256,
          width: 800,
        }),
        headers: { ...headers, "Content-Type": "application/json", "Idempotency-Key": once() },
        method: "POST",
      })
    ).json();
    const uploaded = await fetch(reserved.data.uploadPath, {
      body: bytes,
      headers: { ...headers, "Content-Type": "image/jpeg" },
      method: "PUT",
    });
    if (!uploaded.ok) throw new Error(`upload ${uploaded.status} ${await uploaded.text()}`);
    const created = await fetch(`/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: name,
        identityStatus: "confirmed",
        mediaId: reserved.data.media.id,
        nonVintage: true,
        producerName: "Celler de les Fotos",
        wineType: "red",
      }),
      headers: { ...headers, "Content-Type": "application/json", "Idempotency-Key": once() },
      method: "POST",
    });
    if (!created.ok) throw new Error(`wine ${created.status} ${await created.text()}`);
    return reserved.data.media.id as string;
  }, displayName);
}

test.describe("a card's photograph, offline and with the large one failing", () => {
  // Its large photograph is made to fail and the network taken away on
  // purpose (P32, R-14: any other console error fails the test).
  test.use({
    allowedConsoleErrors: /Failed to load resource: net::ERR_(FAILED|INTERNET_DISCONNECTED)/,
  });

  test("a card's photograph comes small, once, and stays on the device", async ({
    context,
    page,
  }) => {
    test.setTimeout(150_000);
    await signIn(page);
    await completeOnboarding(page);
    const name = "Negre de la Miniatura";
    const mediaId = await wineWithPhotograph(page, name);

    const asked: { path: string; size: string | null }[] = [];
    const sent: number[] = [];
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.pathname.endsWith(`/media/${mediaId}/content`)) {
        asked.push({ path: url.search, size: response.headers()["x-media-size"] ?? null });
      }
      if (url.pathname.endsWith(`/media/${mediaId}/thumbnail`)) sent.push(response.status());
    });

    // First look: no small copy yet. The photograph comes in its place, the
    // device makes the small copy, shows it, and sends it back.
    await page.goto("/memory");
    const photo = page.locator("article.wine-card", { hasText: name }).locator("img");
    await expect(photo).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
    expect(asked).toEqual([{ path: "?size=thumbnail", size: "original" }]);
    await expect.poll(() => sent).toEqual([204]);

    // Back on the list after a reload: drawn from the device, nobody asked.
    await page.reload();
    await expect(photo).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1_000);
    expect(asked).toHaveLength(1);

    // Another device — this one with its copy gone — gets the small copy.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("vadevi-offline-v1");
          open.onsuccess = () => {
            const clear = open.result
              .transaction("media", "readwrite")
              .objectStore("media")
              .clear();
            clear.onsuccess = () => {
              open.result.close();
              resolve();
            };
            clear.onerror = () => reject(clear.error);
          };
          open.onerror = () => reject(open.error);
        }),
    );
    await page.reload();
    await expect(photo).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => asked.length).toBe(2);
    expect(asked[1]).toEqual({ path: "?size=thumbnail", size: "thumbnail" });
    expect(sent).toEqual([204]);

    // The wine's page once online, its large photograph failing, so the
    // screen's code is loaded (no service worker here to keep it) and nothing
    // large is kept.
    const card = page.locator("article.wine-card", { hasText: name }).locator("a.wine-card__image");
    const large = page.locator(".evidence-heading__photo");
    await page.route(/\/media\/[^/]+\/content$/, (route) => route.abort());
    await card.click();
    await expect(large).toContainText(name, { timeout: 15_000 });
    await page.goBack();
    await page.unroute(/\/media\/[^/]+\/content$/);

    // Offline, on the wine's page, whose large photograph was never fetched:
    // the card's small copy stands in rather than the name alone.
    await context.setOffline(true);
    await card.click();
    await expect
      .poll(() => large.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth), {
        timeout: 15_000,
      })
      .toBe(480);

    // And back online, the page fetches the photograph itself.
    await context.setOffline(false);
    await expect.poll(() => asked.at(-1)).toEqual({ path: "", size: "original" });
    await expect
      .poll(() => large.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(800);
  });
});

test("a photograph below the screen is not asked for until it comes near", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ height: 700, width: 390 });
  await signIn(page);
  await completeOnboarding(page);
  const name = "Negre del Fons";
  const mediaId = await wineWithPhotograph(page, name);
  // Newer wines, without photographs, above it in the list.
  await page.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("firebase:authUser:"));
    const token =
      key === undefined
        ? ""
        : (JSON.parse(localStorage.getItem(key) ?? "{}").stsTokenManager?.accessToken ?? "");
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const me = await (await fetch("/api/v1/me/bootstrap", { headers })).json();
    const spaceId = me.data.user.activeSpaceId as string;
    for (let index = 0; index < 10; index += 1) {
      await fetch(`/api/v1/spaces/${spaceId}/wines`, {
        body: JSON.stringify({
          displayName: `Blanc de Dalt ${index}`,
          identityStatus: "confirmed",
          nonVintage: true,
          producerName: "Celler de Dalt",
          wineType: "white",
        }),
        headers: {
          ...headers,
          "Idempotency-Key": crypto.randomUUID().replaceAll("-", "").padEnd(43, "y"),
        },
        method: "POST",
      });
    }
  });

  let asked = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith(`/media/${mediaId}/content`)) asked += 1;
  });
  await page.goto("/memory");
  await expect(page.locator("article.wine-card", { hasText: "Blanc de Dalt 9" })).toBeVisible({
    timeout: 20_000,
  });
  const card = page.locator("article.wine-card", { hasText: name });
  await expect(card).toHaveCount(1);
  await expect(card).not.toBeInViewport();
  await page.waitForTimeout(1_500);
  expect(asked).toBe(0);

  await card.scrollIntoViewIfNeeded();
  await expect(card.locator("img")).toBeVisible({ timeout: 15_000 });
  expect(asked).toBe(1);
});
