import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * A field that takes the focus is never hidden behind the bars that stay on
 * screen (WCAG 2.2, 2.4.11): on a phone, the navigation at the bottom, and in a
 * deep tasting the bar of actions above it. Found by the review of 8 December
 * 2026 (P32, R-01): axe saw a select on the wishlist with 14 px left visible.
 *
 * Tabs through each form at a phone's size and, at every stop, checks that
 * what has the focus ends above the first bar that overlaps it.
 */
test.use({ viewport: { height: 844, width: 390 } });

async function obscured(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    // What the reader sees: after the browser's own scroll and the page's
    // nudge, a frame later.
    for (let frame = 0; frame < 2; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    const active = document.activeElement as HTMLElement | null;
    if (active === null || active === document.body) return null;
    const box = active.getBoundingClientRect();
    if (box.height === 0) return null;
    for (const bar of document.querySelectorAll<HTMLElement>(".primary-nav, .tasting-actions")) {
      if (bar.contains(active)) continue;
      const style = getComputedStyle(bar);
      if (style.display === "none" || style.position !== "sticky") continue;
      const top = bar.getBoundingClientRect().top;
      // Hidden if any of it is under the bar that stays on screen (a pixel of
      // rounding either way is not hiding anything).
      if (box.bottom > top + 1 && box.top < bar.getBoundingClientRect().bottom - 1) {
        const name = active.getAttribute("aria-label") ?? active.id ?? active.tagName;
        return `${active.tagName.toLowerCase()} «${name}» ends at ${Math.round(box.bottom)} under .${bar.className.split(" ")[0]} at ${Math.round(top)}`;
      }
    }
    return null;
  });
}

test("no field that takes the focus hides behind the bars that stay on screen", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/");
  await completeOnboarding(page);

  // A wine, so the deep tasting has one to taste.
  await page.goto("/log/new");
  await page.waitForLoadState("networkidle");
  await page
    .getByLabel(/producer/i)
    .first()
    .fill("Focus Producer");
  await page
    .getByLabel(/wine name/i)
    .first()
    .fill("Focus Wine");
  await page.getByRole("button", { name: /review/i }).click();
  await page.getByRole("button", { name: /^confirm/i }).click();
  await page.waitForTimeout(1500);
  await page.goto("/memory");
  await page.waitForLoadState("networkidle");
  const href = await page.locator('a[href*="/evidence"]').first().getAttribute("href");
  const wineId = href?.split("/wines/")[1]?.split("/")[0] ?? "";
  expect(wineId.length).toBeGreaterThan(0);

  const hidden: string[] = [];
  for (const route of ["/wishlist", "/log/new", "/shop", `/wines/${wineId}/taste`]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    await page.locator("main").click({ position: { x: 1, y: 1 } });
    for (let stop = 0; stop < 45; stop += 1) {
      await page.keyboard.press("Tab");
      const found = await obscured(page);
      if (found !== null) hidden.push(`${route}: ${found}`);
    }
  }
  expect(hidden).toEqual([]);
});
