/// <reference lib="webworker" />

import {
  cacheNamesFor,
  catalogueFor,
  isBrowserHandledRequest,
  isNetworkOnlyRequest,
  isOwnStaleCache,
  isVersionedBundleRequest,
  precachePlan,
} from "./offline/cache-policy";

/**
 * Service worker for the offline shell.
 *
 * Cache boundaries follow §14.2:
 *
 * - hashed app assets are cache-first and immutable
 * - the HTML shell is network-first with a cached fallback
 * - translation and ontology bundles are stale-while-revalidate, keeping the
 *   current and immediately previous build
 * - API, auth, and runtime configuration are never served from a cache, so one
 *   environment or account can never see another's state
 * - private media is network-only
 *
 * A failed install must not leave the app stuck on a broken worker, so the
 * install step tolerates individually unreachable assets and the activate step
 * removes only this application's stale caches.
 */

declare global {
  interface WorkerGlobalScope {
    __WB_MANIFEST: ReadonlyArray<{ revision: string | null; url: string }>;
  }
}

const serviceWorker = globalThis as unknown as ServiceWorkerGlobalScope;

// Workbox injects the build manifest at exactly one `self.__WB_MANIFEST` site.
const manifest = self.__WB_MANIFEST;

const { bundleCacheName, cacheName } = cacheNamesFor(
  manifest.map((entry) => entry.revision ?? entry.url),
);

/**
 * Precache each asset independently. One unreachable file then degrades a
 * single resource instead of failing the whole install and leaving the user on
 * a worker that can never update.
 *
 * Each response is re-wrapped before it is stored, and that is not cosmetic.
 * Workers Assets answers `/index.html` with a 307 to `/`, so the shell arrived
 * here carrying the `redirected` flag — and the Service Worker specification
 * forbids satisfying a navigation with a redirected response. The browser
 * refuses it with a network error, which the reader sees as a blank page.
 * Precache succeeded, the shell was in the cache, and it could never be served.
 *
 * It only ever showed on a cold offline launch, because a successful online
 * navigation stores `/` afresh (below) without the flag. So the app worked
 * offline if it had been opened online first, and not otherwise — which is the
 * one case offline is for. Copying the body into a new Response drops the flag
 * and keeps the status and headers.
 */
async function storeFetched(cache: Cache, url: string): Promise<void> {
  try {
    const response = await fetch(new Request(url, { cache: "reload" }));
    if (!response.ok) return;
    if (!response.redirected) {
      // The native response, untouched. Only the shell arrives redirected;
      // every other asset is stored exactly as the browser handed it over,
      // which is the form every engine's Cache API stores reliably.
      await cache.put(url, response);
      return;
    }
    // Re-wrapped to drop the flag — and from a buffered body, not the
    // stream. WebKit's Cache API has failed to store stream-bodied
    // Responses across several versions, silently, and this install
    // swallows per-asset failures by design: a precache that looks complete
    // and is missing the shell is exactly the blank launch this exists to
    // prevent. A buffer is the one body every engine stores.
    const body = await response.arrayBuffer();
    await cache.put(
      url,
      new Response(body, {
        headers: response.headers,
        status: response.status,
        statusText: response.statusText,
      }),
    );
  } catch {
    // A single missing asset must not abort the install.
  }
}

/** Every path this application's earlier builds hold, and the cache holding it. */
async function earlierCopies(): Promise<Map<string, Cache>> {
  const copies = new Map<string, Cache>();
  const names = (await caches.keys()).filter((name) =>
    isOwnStaleCache(name, [cacheName, bundleCacheName]),
  );
  for (const name of names) {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      copies.set(new URL(request.url).pathname, cache);
    }
  }
  return copies;
}

/**
 * Precache what this build needs (P-07, `precachePlan`): a hashed file an
 * earlier build already holds is copied from it — the same name is the same
 * bytes — and only what is new is downloaded. The languages' catalogues come
 * only for the languages the reader has used. Earlier builds' caches are
 * still there during install; activation removes them.
 */
async function precache(): Promise<void> {
  const cache = await caches.open(cacheName);
  const earlier = await earlierCopies();
  const plan = precachePlan(manifest, new Set(earlier.keys()));
  await Promise.all([
    ...plan.copy.map(async (path) => {
      try {
        const copy = await earlier.get(path)?.match(path);
        if (copy !== undefined) {
          await cache.put(path, copy);
          return;
        }
      } catch {
        // Fall through to the network.
      }
      await storeFetched(cache, path);
    }),
    ...plan.fetch.map((path) => storeFetched(cache, path)),
  ]);
}

/**
 * The catalogue of the language the app is running in, kept for offline
 * use (P-07). The precache no longer brings every language; the page says
 * which one it uses, at start and whenever the reader changes it.
 */
async function keepCatalogue(locale: string): Promise<void> {
  const path = catalogueFor(manifest, locale);
  if (path === null || (await caches.match(path)) !== undefined) return;
  await storeFetched(await caches.open(cacheName), path);
}

/** Remove this application's superseded caches, never third-party ones. */
async function removeStaleCaches(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => isOwnStaleCache(name, [cacheName, bundleCacheName]))
      .map((name) => caches.delete(name)),
  );
}

serviceWorker.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

serviceWorker.addEventListener("activate", (event) => {
  event.waitUntil(removeStaleCaches().then(() => serviceWorker.clients.claim()));
});

/**
 * The update prompt asks the waiting worker to take over. Without this the user
 * would have to close every tab before a new version could activate.
 */
serviceWorker.addEventListener("message", (event) => {
  const data = event.data as { locale?: unknown; type?: string } | null;
  if (data?.type === "SKIP_WAITING") void serviceWorker.skipWaiting();
  if (data?.type === "KEEP_CATALOGUE" && typeof data.locale === "string") {
    event.waitUntil(keepCatalogue(data.locale));
  }
});

async function networkFirstShell(request: Request): Promise<Response> {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      await cache.put("/index.html", response.clone());
    }
    return response;
  } catch {
    const shell = await caches.match("/index.html");
    return shell ?? Response.error();
  }
}

async function staleWhileRevalidate(request: Request): Promise<Response> {
  const cache = await caches.open(bundleCacheName);
  // The bundle cache holds only what has been fetched through here online. A
  // cold launch has fetched nothing through here, so it is empty — while the
  // precache put this same build's bundles in the shell cache, unlooked-at.
  // That gap was a blank screen: the app boots by awaiting its locale catalogue,
  // a `locales-*.js` chunk this branch serves, and with the network down and the
  // bundle cache empty the import rejected and took the whole module graph
  // with it. Only for readers whose language is not English, which is inline,
  // and only on a cold start — which is the one offline exists for.
  const cached = (await cache.match(request)) ?? (await caches.match(request));
  const network = fetch(request)
    .then(async (response) => {
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached ?? Response.error());
  return cached ?? network;
}

async function cacheFirst(request: Request): Promise<Response> {
  const cached = await caches.match(request);
  if (cached !== undefined) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && request.method === "GET") {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return Response.error();
  }
}

serviceWorker.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== serviceWorker.location.origin) return;
  if (isBrowserHandledRequest(url)) return;
  if (isNetworkOnlyRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstShell(request));
    return;
  }
  if (isVersionedBundleRequest(url)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

export {};
