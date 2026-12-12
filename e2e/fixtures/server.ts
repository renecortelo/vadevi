import { test as base, expect as baseExpect, type Page } from "@playwright/test";

/**
 * Every browser test, given a server it can reach.
 *
 * `wrangler dev` has died mid-run on CI — an empty `✘ [ERROR]`, and the port is
 * gone. `scripts/serve-e2e.ts` now restarts it, but a restart takes a few
 * seconds and Playwright retries immediately, so on its own the retry would hit
 * a port still coming back up and fail exactly like the original.
 *
 * So each test waits for the server first. On a healthy run that is one request
 * that answers at once; after a crash it is the pause that lets the retry
 * actually retry. It never masks an application failure: a server that stays
 * down still fails the test, and says the server is down rather than
 * `ERR_CONNECTION_REFUSED` from wherever the test happened to be standing.
 */
/**
 * What the test environment itself logs, not the application: the Firebase SDK
 * asks the local Auth Emulator (127.0.0.1:9099) about the seeded user, and the
 * app's Content-Security-Policy — the production one, served from `_headers`
 * by the platform without passing through the Worker — does not list a local
 * emulator, nor should it. Nothing else is forgiven by default.
 */
const testEnvironmentNoise = [/127\.0\.0\.1:9099/];

export const test = base.extend<{
  allowedConsoleErrors: RegExp | null;
  consoleGuard: void;
  serverUp: void;
}>({
  /**
   * The console errors a test provokes on purpose (a read made to fail, the
   * network cut), named by the test with `test.use({ allowedConsoleErrors })`
   * as one pattern (alternatives with `|`): an array given to `test.use` is
   * read by Playwright as a value and its options.
   */
  allowedConsoleErrors: [null, { option: true }],
  /**
   * No test passes with an error in the browser's console (P32, R-14): every
   * page of the test's own context is watched, and an error that is neither
   * the test environment's nor one the test asked for fails it — so a real
   * one no longer goes by unseen among the emulator's.
   */
  consoleGuard: [
    async ({ allowedConsoleErrors, context }, use, testInfo) => {
      const seen: string[] = [];
      const watch = (page: Page) => {
        page.on("console", (message) => {
          if (message.type() === "error") seen.push(`console: ${message.text()}`);
        });
        page.on("pageerror", (error) => seen.push(`pageerror: ${error.message}`));
      };
      context.pages().forEach(watch);
      context.on("page", watch);
      await use();
      if (testInfo.status !== testInfo.expectedStatus) return;
      const unexpected = seen.filter(
        (line) =>
          !testEnvironmentNoise.some((pattern) => pattern.test(line)) &&
          !(allowedConsoleErrors?.test(line) ?? false),
      );
      baseExpect(unexpected, "errors in the browser console").toEqual([]);
    },
    { auto: true },
  ],

  serverUp: [
    async ({ baseURL, request }, use) => {
      const deadline = Date.now() + 60_000;
      // No initial value: every path through the loop sets it before it is read,
      // and seeding it would only put a placeholder in a real failure message.
      let lastError: string | undefined;
      for (;;) {
        try {
          const response = await request.get(`${baseURL}/health`, { timeout: 5_000 });
          if (response.ok()) break;
          lastError = `status ${response.status()}`;
        } catch (error) {
          lastError = error instanceof Error ? error.message : String(error);
        }
        if (Date.now() > deadline) {
          throw new Error(
            `The application server at ${baseURL} did not come back within 60s ` +
              `(${lastError ?? "no attempt completed"}). ` +
              "See the serve-e2e lines above for whether it crashed and restarted.",
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
      await use();
    },
    { auto: true },
  ],
});

export { expect, type Page } from "@playwright/test";
