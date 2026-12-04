import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * While a screen's code arrives (U-08). It used to be a page-wide heading,
 * «Opening your cellar…», shown at once and gone a moment later: on every
 * quick move between screens, a flash. Now nothing for the first 200 ms, and
 * after that the outline of a page, announced as loading.
 */
test.use({ serviceWorkers: "block" });

test("a screen still loading shows nothing at first, then its outline, never a heading", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);

  // The cellar's code, slow to come.
  await page.route(/\/assets\/CellarPage-[^/]+\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  const skeleton = page.locator(".page-skeleton");
  const heading = page.getByRole("heading", { name: "Opening your cellar…" });

  await page.evaluate(() => {
    history.pushState({}, "", "/cellar");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  // At once — counted now, not waited for: nothing stands in yet.
  expect(await skeleton.count()).toBe(0);
  expect(await heading.count()).toBe(0);

  // A moment later: the page's outline, busy, and still no heading.
  await expect(skeleton).toBeVisible();
  await expect(skeleton).toHaveAttribute("aria-busy", "true");
  expect(await heading.count()).toBe(0);

  // Then the cellar itself, and the outline gone.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(skeleton).toHaveCount(0);
});
