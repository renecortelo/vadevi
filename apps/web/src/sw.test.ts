import { describe, expect, it } from "vitest";

import {
  bundlePrefix,
  cacheLayoutVersion,
  cacheNamesFor,
  cachePrefix,
  catalogueFor,
  catalogueLocale,
  isBrowserHandledRequest,
  isNetworkOnlyRequest,
  isOwnStaleCache,
  isVersionedBundleRequest,
  precachePlan,
} from "./offline/cache-policy";

/**
 * Cache-boundary drills for AC-050. The service worker module is imported for
 * its exported policy helpers; the handlers themselves are registered against
 * the worker global and are exercised in the browser update drill recorded in
 * docs/release-review.md.
 */
describe("service worker cache boundaries", () => {
  it("never serves API, auth, or runtime configuration from a cache", () => {
    for (const path of [
      "/api/v1/me/bootstrap",
      "/api/v1/spaces/01J00000000000000000000001/wines",
      "/api/v1/spaces/01J00000000000000000000001/media/01J00000000000000000000002/content",
      "/runtime-config",
      "/health",
      "/openapi.json",
    ]) {
      expect(isNetworkOnlyRequest(new URL(`https://vadevi.test${path}`))).toBe(true);
    }
  });

  it("treats app assets and the shell as cacheable", () => {
    for (const path of ["/index.html", "/assets/app-a1b2c3.js", "/icon.svg"]) {
      expect(isNetworkOnlyRequest(new URL(`https://vadevi.test${path}`))).toBe(false);
    }
  });

  it("revalidates versioned translation and ontology bundles separately", () => {
    expect(isVersionedBundleRequest(new URL("https://vadevi.test/assets/locales-de-a1b2.js"))).toBe(
      true,
    );
    expect(
      isVersionedBundleRequest(new URL("https://vadevi.test/assets/ontology/2026.1.json")),
    ).toBe(true);
    expect(isVersionedBundleRequest(new URL("https://vadevi.test/assets/app-a1b2.js"))).toBe(false);
  });

  it("leaves the Access login round trip and the administrator's screen to the browser", () => {
    // A navigation Cloudflare Access may redirect to its login must not go
    // through the worker: it would follow the redirect and then be forbidden
    // from answering a navigation with a redirected response — a blank page.
    expect(isBrowserHandledRequest(new URL("https://app.test/settings/access"))).toBe(true);
    expect(isBrowserHandledRequest(new URL("https://app.test/cdn-cgi/access/login"))).toBe(true);
    expect(isBrowserHandledRequest(new URL("https://app.test/settings/data"))).toBe(false);
    expect(isBrowserHandledRequest(new URL("https://app.test/"))).toBe(false);
  });

  it("names caches so an update installs beside the previous version", () => {
    // Same number of assets, same-width revisions — what two real builds look
    // like. A name derived from the joined length was identical for these, and
    // every update installed over the live cache instead of beside it.
    const first = cacheNamesFor(["BuDTrVCu", "5RVzcIdc"]);
    const second = cacheNamesFor(["BuDTrVCv", "5RVzcIdc"]);

    expect(first.cacheName.startsWith(`${cachePrefix}-${cacheLayoutVersion}-`)).toBe(true);
    expect(first.bundleCacheName.startsWith(`${bundlePrefix}-${cacheLayoutVersion}-`)).toBe(true);
    // The shell and bundle caches are separate, so clearing one keeps the other.
    expect(first.cacheName).not.toBe(first.bundleCacheName);
    // A new build installs into its own cache instead of overwriting the live one.
    expect(second.cacheName).not.toBe(first.cacheName);
  });

  it("only deletes caches this application owns", () => {
    const { bundleCacheName, cacheName } = cacheNamesFor(["asset-a"]);

    expect(isOwnStaleCache(`${cachePrefix}-v1-old`, [cacheName, bundleCacheName])).toBe(true);
    expect(isOwnStaleCache(cacheName, [cacheName, bundleCacheName])).toBe(false);
    expect(isOwnStaleCache(bundleCacheName, [cacheName, bundleCacheName])).toBe(false);
    // A cache owned by another application on the same origin is never touched.
    expect(isOwnStaleCache("workbox-precache-other-app", [cacheName, bundleCacheName])).toBe(false);
  });
});

/**
 * What an install stores, and how (P-07). Every deploy downloaded the whole
 * precache again, seven languages' catalogues included, for a reader who
 * reads one.
 */
describe("the precache of a new build", () => {
  const manifest = [
    { revision: "a1", url: "index.html" },
    { revision: null, url: "assets/index-Same1.js" },
    { revision: null, url: "assets/WinePage-New22.js" },
    { revision: null, url: "assets/locales-es-Es_Same.js" },
    { revision: null, url: "assets/locales-ca-Ca-New9.js" },
    { revision: null, url: "assets/locales-pt-PT-Pt_1.js" },
    { revision: null, url: "assets/locales-de-De1.js" },
  ];

  it("names each catalogue's language, Portuguese's region included", () => {
    expect(catalogueLocale("/assets/locales-es-Es_Same.js")).toBe("es");
    expect(catalogueLocale("/assets/locales-pt-PT-Pt_1.js")).toBe("pt-PT");
    expect(catalogueLocale("assets/locales-ca-Ca-New9.js")).toBe("ca");
    expect(catalogueLocale("/assets/index-Same1.js")).toBeNull();
    expect(catalogueLocale("/assets/common-Abc1.js")).toBeNull();
    expect(catalogueFor(manifest, "pt-PT")).toBe("/assets/locales-pt-PT-Pt_1.js");
    expect(catalogueFor(manifest, "en")).toBeNull();
  });

  it("on a first install, downloads everything but the languages' catalogues", () => {
    expect(precachePlan(manifest, new Set())).toEqual({
      copy: [],
      fetch: ["/index.html", "/assets/index-Same1.js", "/assets/WinePage-New22.js"],
    });
  });

  it("on an update, copies what an earlier build holds and downloads only what is new", () => {
    const earlier = new Set([
      "/index.html",
      "/assets/index-Same1.js",
      "/assets/WinePage-Old11.js",
      // The reader reads Spanish and Catalan: theirs come, in this build's
      // version — the same file copied, a changed one downloaded.
      "/assets/locales-es-Es_Same.js",
      "/assets/locales-ca-Ca-Old8.js",
    ]);
    expect(precachePlan(manifest, earlier)).toEqual({
      copy: ["/assets/index-Same1.js", "/assets/locales-es-Es_Same.js"],
      // The shell's name does not change with its content: always asked for.
      fetch: ["/index.html", "/assets/WinePage-New22.js", "/assets/locales-ca-Ca-New9.js"],
    });
  });
});
