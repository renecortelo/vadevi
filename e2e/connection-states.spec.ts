import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

// These tests cut the connection and make reads fail on purpose (P32, R-14: any other console error fails the test).
test.use({
  allowedConsoleErrors:
    /(?:Failed to load resource: the server responded with a status of 503)|(?:Failed to load resource: net::ERR_INTERNET_DISCONNECTED)/,
});

/**
 * Losing the connection, and reads that fail (Q-01, U-04, U-06).
 *
 * The cellar's buttons read the connection only when the screen was drawn: a
 * purchase disabled offline stayed disabled when the connection came back,
 * and nothing said why it was. A read that failed left its part of the screen
 * empty — the wheel greyed out, no events to log into — as if there were
 * nothing to show.
 */

// The service worker would answer first, past the routes below.
test.use({ serviceWorkers: "block" });

test("the cellar's actions follow the connection and say why they wait", async ({
  context,
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);
  await page.goto("/cellar");
  await page.locator("#interface-locale").selectOption("en");
  const record = page.getByRole("button", { name: "Record purchase and bottles" });
  await expect(record).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Needs a connection")).toHaveCount(0);

  await context.setOffline(true);
  await expect(record).toBeDisabled();
  await expect(page.locator(".collection-form").getByText("Needs a connection")).toBeVisible();

  // Back online, with nothing else on the screen changing.
  await context.setOffline(false);
  await expect(page.getByText("Needs a connection")).toHaveCount(0);
  await expect(page.getByText("Connect to record purchases", { exact: false })).toHaveCount(0);
});

test("a wheel whose grapes did not load says so, and loads on a second try", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);
  let failing = true;
  await page.route(/\/api\/v1\/library\/aromas\?/, (route) =>
    failing ? route.fulfill({ body: "{}", status: 503 }) : route.continue(),
  );
  await page.goto("/library?tab=wheels");
  await page.locator("#interface-locale").selectOption("en");

  const problem = page.getByRole("alert").filter({
    hasText: "The grapes for this wheel could not be loaded.",
  });
  await expect(problem).toBeVisible({ timeout: 20_000 });
  await problem.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("wheel-load-error.png") });

  failing = false;
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(problem).toHaveCount(0, { timeout: 15_000 });
  // The aromas have their grapes again: raspberry leads to some.
  await page.getByRole("button", { name: "Fruit", exact: true }).click();
  await page.getByRole("button", { name: "Red fruit", exact: true }).click();
  await page.getByRole("button", { name: "raspberry", exact: true }).click();
  await expect(page.locator(".wheel-choice .library-chips li").first()).toBeVisible({
    timeout: 15_000,
  });
});

test("the quick log says when its events did not load, and tries again", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("firebase:authUser:"));
    return key === undefined
      ? ""
      : (JSON.parse(localStorage.getItem(key) ?? "{}").stsTokenManager?.accessToken ?? "");
  });
  const headers = { Authorization: `Bearer ${token}` };
  const me = await page.request.get("/api/v1/me/bootstrap", { headers });
  const spaceId = (await me.json()).data.user.activeSpaceId as string;
  const created = await page.request.post(`/api/v1/spaces/${spaceId}/sessions`, {
    data: { name: "Sopar de Reintents", startsAt: "2026-11-20T20:00:00.000Z" },
    headers: { ...headers, "Idempotency-Key": "R".repeat(43) },
  });
  expect(created.ok(), await created.text()).toBeTruthy();

  let failing = true;
  await page.route(/\/api\/v1\/spaces\/[^/]+\/sessions(\?.*)?$/, (route) =>
    failing && route.request().method() === "GET"
      ? route.fulfill({ body: "{}", status: 503 })
      : route.continue(),
  );
  await page.goto("/log/new");
  await page.locator("#interface-locale").selectOption("en");
  // The event is among the details tucked under «More details».
  await page.locator("summary", { hasText: "More details" }).click();

  const problem = page.getByRole("alert").filter({
    hasText: "Your events could not be loaded, so none can be chosen.",
  });
  await expect(problem).toBeVisible({ timeout: 20_000 });

  failing = false;
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(problem).toHaveCount(0, { timeout: 15_000 });
  await expect(
    page.locator("#quicklog-event option", { hasText: "Sopar de Reintents" }),
  ).toHaveCount(1);
});
