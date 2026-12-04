/**
 * Ask the service worker to keep this language's catalogue for offline use
 * (P-07). The precache no longer brings all seven; it brings the ones the
 * reader has used, and this is how the worker learns which. English is in
 * the bundle and needs nothing. Without a worker — development, tests, a
 * browser without them — it does nothing.
 */
export function keepCatalogueOffline(locale: string): void {
  if (locale === "en") return;
  const workers = globalThis.navigator?.serviceWorker;
  if (workers === undefined) return;
  void workers.ready
    .then((registration) => registration.active?.postMessage({ locale, type: "KEEP_CATALOGUE" }))
    .catch(() => undefined);
}
