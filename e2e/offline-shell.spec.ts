import { expect, test } from "./fixtures/server";

// These tests take the network away on purpose (P32, R-14: any other console error fails the test).
test.use({
  allowedConsoleErrors: /Failed to load resource: net::ERR_(FAILED|INTERNET_DISCONNECTED)/,
});

/**
 * AC-050: the app is installable and loads its shell offline after one
 * successful online visit.
 */
test.describe("offline shell", () => {
  test("registers a service worker and serves the shell with the network down", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    // One successful online visit is the precondition the criterion states.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 30_000,
    });

    const cachedShell = await page.evaluate(async () => {
      const match = await caches.match("/index.html");
      return match !== undefined;
    });
    expect(cachedShell).toBe(true);

    // Aborting at the route level fails every network request while still
    // dispatching the navigation through the service worker, which is exactly
    // the condition this criterion describes.
    await page.route("**/*", (route) => route.abort("internetdisconnected"));
    await page.reload();

    // The shell renders from cache rather than a browser network error page —
    // and the application started: the boot placeholder that ships inside
    // #root is gone, replaced by React's first render. `#root` is never empty
    // any more, so emptiness proves nothing; the placeholder's absence does.
    await expect(page.locator("#boot")).toHaveCount(0);
    expect(await page.title()).toContain("Va de Vi");
    await page.unroute("**/*");

    // The same holds under the browser's own offline emulation.
    await context.setOffline(true);
    await page.goto("/");
    await expect(page.locator("#boot")).toHaveCount(0);
    await context.setOffline(false);
  });

  test("launches cold from the home screen with no network, on the precache alone", async ({
    browser,
  }) => {
    // The case the test above cannot reach. Its online visit through the worker
    // stores `/` afresh, so the shell it later serves offline is that copy, not
    // the precached one. A reader who installs the app, closes it, and opens it
    // on a plane never navigated through the worker at all: the precache is
    // all there is. That is the launch that came up blank.
    //
    // The cause was environmental and invisible to a plain fetch: Workers
    // Assets answers `/index.html` with a 307 to `/`, so the precached shell
    // carried the `redirected` flag, and a redirected response may not satisfy a
    // navigation. Reproduced here by making the shell redirect the same way.
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route("**/index.html", (route) =>
      route.fulfill({ headers: { location: "/" }, status: 307 }),
    );

    // A reader whose language is not English, from the first visit. This is
    // the case that stayed blank after the redirect was fixed: the app boots
    // by awaiting its locale catalogue, a chunk the worker serves
    // stale-while-revalidate from a cache that only ever fills online.
    // English is inline and never needs the chunk, which is why a test in
    // English could not see it.
    await page.addInitScript(() => {
      if (localStorage.getItem("vadevi.locale") === null) {
        localStorage.setItem("vadevi.locale", "es");
      }
    });

    // First visit: installs the worker and runs its precache. This navigation
    // is not yet controlled, so nothing here stores the shell the good way.
    await page.goto("/");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 30_000,
    });
    await page.unroute("**/index.html");

    // The precache no longer brings every language (P-07): the worker keeps
    // the catalogue of the language the app runs in — Spanish here — and
    // none of the other six.
    const keptCatalogues = () =>
      page.evaluate(async () => {
        const kept = new Set<string>();
        for (const name of await caches.keys()) {
          for (const request of await (await caches.open(name)).keys()) {
            const locale = /\/assets\/locales-(pt-PT|[a-z]{2})-/.exec(request.url)?.[1];
            if (locale !== undefined) kept.add(locale);
          }
        }
        return [...kept].sort();
      });
    await expect.poll(keptCatalogues, { timeout: 15_000 }).toEqual(["es"]);
    // A language chosen later is kept as soon as it is chosen.
    await page.locator("#access-locale").selectOption("ca");
    await expect.poll(keptCatalogues, { timeout: 15_000 }).toEqual(["ca", "es"]);
    await page.locator("#access-locale").selectOption("es");

    // Close the app. What is left is exactly what an installed PWA has.
    await page.close();

    // Open it again with no network at all. The shell must come from the
    // precache, and a redirected copy would fail this with a blank page.
    await context.setOffline(true);
    const relaunched = await context.newPage();
    await relaunched.goto("/");
    await expect(relaunched.locator("#boot")).toHaveCount(0, { timeout: 15_000 });
    expect(await relaunched.title()).toContain("Va de Vi");
    // And it booted in the reader's language, from the kept catalogue — not
    // silently in English because the chunk could not be found. Offline
    // and signed out, the first screen is the sign-in one; its Spanish copy is
    // the proof the catalogue arrived.
    await expect(relaunched.getByText("Tu memoria del vino")).toBeVisible({ timeout: 15_000 });

    await context.setOffline(false);
    await context.close();
  });

  test("serves a valid installable manifest with the required icon sizes", async ({ page }) => {
    await page.goto("/");
    const href = await page.getAttribute('link[rel="manifest"]', "href");
    expect(href).toBeTruthy();

    const response = await page.request.get(href!);
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as {
      display: string;
      icons: { purpose?: string; sizes: string }[];
      name: string;
      scope: string;
      start_url: string;
    };

    expect(manifest.name.length).toBeGreaterThan(0);
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBeTruthy();
    expect(manifest.scope).toBeTruthy();

    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((icon) => icon.purpose?.includes("maskable"))).toBe(true);
  });

  test("never serves API or runtime configuration from a cache", async ({ page, context }) => {
    await page.goto("/");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 30_000,
    });

    // Prime the runtime-config request while online.
    await page.request.get("/runtime-config");

    await context.setOffline(true);
    const cached = await page.evaluate(async () => {
      const results = await Promise.all(
        ["/runtime-config", "/health", "/api/v1/me/bootstrap"].map(async (path) =>
          (await caches.match(path)) === undefined ? null : path,
        ),
      );
      return results.filter((entry) => entry !== null);
    });
    // Auth and runtime state must never be answerable from a cache.
    expect(cached).toEqual([]);

    await context.setOffline(false);
  });
});
