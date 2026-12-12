import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures/server";
import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Usage and budgets on a phone (P32, R-04): a five-column table, two rows a
 * capability, was cut at the daily cap and the state on a 390 px screen, and
 * listed capabilities this deployment does not have as budgets. Now it fits a
 * 320 px screen with nothing to scroll sideways, one row a capability that is
 * on, and the ones that are off said in one line. Its two regions had the same
 * name (R-06); now there is one.
 */
for (const width of [320, 390]) {
  test(`usage and budgets fit a ${width} px screen, and say what is off`, async ({ page }) => {
    await page.setViewportSize({ height: 844, width });
    await signIn(page);
    await page.goto("/");
    await completeOnboarding(page);
    // The page loads with no request answered as an error: a deletion never
    // scheduled is null, not a 404 the browser logs (P32, R-13).
    const failed: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
    });
    await page.goto("/settings/data");
    await page.waitForLoadState("networkidle");
    expect(failed).toEqual([]);

    const section = page.locator('section[aria-labelledby="usage-title"]');
    await expect(section).toBeVisible();
    const table = section.locator("table.usage-table");

    // Nothing in the table reaches past the screen or past its card.
    const overflow = await section.evaluate((card) => {
      const right = card.getBoundingClientRect().right;
      return [...card.querySelectorAll("table, th, td")]
        .filter((cell) => cell.getBoundingClientRect().right > Math.min(right, innerWidth) + 1)
        .map((cell) => cell.textContent?.trim() ?? "");
    });
    expect(overflow).toEqual([]);

    // Each capability once: rows for those on, one line for those off; no
    // table at all when everything is off.
    const rows = await table.locator("tbody tr").count();
    if (rows === 0) await expect(table).toHaveCount(0);
    const off = section.getByText(/^Not turned on in this deployment:/);
    expect(rows + ((await off.count()) > 0 ? 1 : 0)).toBeGreaterThan(0);
    expect(rows).toBeLessThanOrEqual(7);
    if ((await off.count()) > 0) await expect(off).toContainText("Price lookup");

    // The reset time in words, not as the API writes it.
    await expect(section.getByText(/^Counters reset at/)).not.toContainText("T00:00:00");

    const results = await new AxeBuilder({ page })
      .include('section[aria-labelledby="usage-title"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
    const page_ = await new AxeBuilder({ page }).withRules(["landmark-unique"]).analyze();
    expect(page_.violations.map((violation) => violation.id)).toEqual([]);
  });
}
