import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Every signed-in screen through axe, in both palettes, at a phone's width,
 * with a wine in the account so the screens that show one have one (P32,
 * R-08). Every impact counts, not only the serious ones: the review of 8
 * December 2026 found a serious failure on a card this suite never drew and
 * moderate ones on every screen, none of which the old check, on six empty
 * screens, could see. WCAG 2.2 AA and axe's best practices.
 */
test.use({ viewport: { height: 844, width: 390 } });

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

for (const scheme of ["light", "dark"] as const) {
  test(`every signed-in screen passes axe, ${scheme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    await page.goto("/");
    await completeOnboarding(page);

    await page.goto("/log/new");
    await page.waitForLoadState("networkidle");
    await page
      .getByLabel(/producer/i)
      .first()
      .fill("Axe Producer");
    await page
      .getByLabel(/wine name/i)
      .first()
      .fill("Axe Wine");
    await page.getByRole("button", { name: /review/i }).click();
    await page.getByRole("button", { name: /^confirm/i }).click();
    await page.waitForTimeout(1500);
    await page.goto("/memory");
    await page.waitForLoadState("networkidle");
    const href = await page.locator('a[href*="/evidence"]').first().getAttribute("href");
    const wineId = href?.split("/wines/")[1]?.split("/")[0] ?? "";
    expect(wineId.length).toBeGreaterThan(0);

    const routes = [
      "/",
      "/log/new",
      "/log/identify",
      "/memory",
      "/memory?view=table",
      "/memory?view=timeline",
      `/wines/${wineId}/evidence`,
      `/wines/${wineId}/taste`,
      "/sessions",
      "/sessions/new",
      "/vicenc",
      "/cellar",
      "/wishlist",
      "/shop",
      "/spaces",
      "/settings/data",
      "/about",
      "/stats",
      "/taste-profile",
      "/library",
      "/library/grapes/tempranillo",
      "/library?tab=regions&country=ES",
      "/library?tab=topics",
      "/library/topics/malolactic-fermentation",
      "/library/wheels",
      "/library/figures",
      "/sources",
    ];
    const found: string[] = [];
    for (const route of routes) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(400);
      const results = await new AxeBuilder({ page })
        .withTags(tags)
        .disableRules(["target-size"])
        .analyze();
      // Target size on its own, with the bars that stay on screen laid out
      // where they sit in the page: otherwise axe counts a control the bottom
      // bar happens to cover at this scroll position as a 14 px target, which
      // scrolling — or focusing it, since R-01 — uncovers.
      // Through the CSSOM: the app's policy refuses an injected style sheet.
      await page.evaluate(() => {
        for (const bar of document.querySelectorAll<HTMLElement>(
          ".primary-nav, .tasting-actions",
        )) {
          bar.style.setProperty("position", "static", "important");
        }
      });
      const sizes = await new AxeBuilder({ page }).withRules(["target-size"]).analyze();
      for (const violation of [...results.violations, ...sizes.violations]) {
        found.push(
          `${route}: ${violation.id} (${violation.impact}) on ${violation.nodes[0]?.target.join(" ")}`,
        );
      }
    }
    expect(found).toEqual([]);
  });
}
