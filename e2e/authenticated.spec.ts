import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * Browser coverage for the authenticated screens.
 *
 * These were previously covered only by server-rendered component tests, which
 * cannot see a real focus ring, a real layout overflow, or an axe violation
 * that depends on computed styles. This closes that gap.
 */
test.describe("authenticated screens", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);
  });

  const screens = [
    { path: "/", name: "home" },
    { path: "/memory", name: "wine memory" },
    { path: "/log/new", name: "quick log" },
    { path: "/log/identify", name: "identify" },
    { path: "/cellar", name: "cellar" },
    { path: "/settings/data", name: "data and privacy" },
    { path: "/about", name: "about" },
    { path: "/about/sources", name: "sources and licences" },
    // Everything built since this list was written. The two most complex screens
    // in the application — the deep tasting form and the evidence page — had
    // never been checked at all.
    { path: "/sessions", name: "events" },
    { path: "/sessions/new", name: "new event" },
    { path: "/wishlist", name: "wishlist" },
    { path: "/shop", name: "shop" },
    { path: "/vicenc", name: "assistant" },
    { path: "/spaces", name: "spaces" },
  ] as const;

  for (const screen of screens) {
    test(`has no serious or critical axe violation on ${screen.name}`, async ({ page }) => {
      await page.goto(screen.path);
      await page.waitForLoadState("networkidle");

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const blocking = results.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(
        blocking.map((violation) => `${violation.id} (${violation.impact}): ${violation.help}`),
      ).toEqual([]);
    });
  }

  test("has no serious or critical axe violation on a wine's own screens", async ({ page }) => {
    // The deep tasting form and the evidence page are the largest screens here
    // and had never been checked: they need a wine to exist first, which is the
    // only reason they were left out of the list above.
    await page.goto("/log/new");
    await page.waitForLoadState("networkidle");
    await page
      .getByLabel(/producer/i)
      .first()
      .fill("Celler Accessible");
    await page
      .getByLabel(/wine name/i)
      .first()
      .fill("Vinya Accessible");
    await page.getByRole("button", { name: /review/i }).click();
    await page.getByRole("button", { name: /^confirm/i }).click();
    // Saved and synced before leaving the page: navigating at once could cut
    // the save short when the machine is busy.
    await expect(page.getByText("It has synced exactly once.")).toBeVisible({ timeout: 30_000 });

    await page.goto("/memory");
    await page.waitForLoadState("networkidle");
    const href = await page.locator('a[href*="/evidence"]').first().getAttribute("href");
    const wineId = href?.split("/wines/")[1]?.split("/")[0] ?? "";
    expect(wineId.length).toBeGreaterThan(0);

    for (const path of [`/wines/${wineId}/evidence`, `/wines/${wineId}/taste`]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const blocking = results.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(
        blocking.map((violation) => violation.id),
        `${path}`,
      ).toEqual([]);
    }
  });

  test("reaches identification by clicking, not only by URL", async ({ page }) => {
    // A screen that exists but has no path to it is invisible to a real user.
    // Acceptance found exactly that: identification shipped unreachable.
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: /identify a bottle/i }).click();
    await expect(page).toHaveURL(/\/log\/identify$/);
    await expect(page.getByRole("button", { name: /start scanning/i })).toBeVisible();

    // And from Quick Log, beside the manual fields it replaces.
    await page.goto("/log/new");
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: /scan or read a label/i }).click();
    await expect(page).toHaveURL(/\/log\/identify$/);
  });

  test("keeps manual entry available on the identification screen", async ({ page }) => {
    await page.goto("/log/identify");
    await page.waitForLoadState("networkidle");

    // Scanning is optional; the manual path must always be present, per AC-014.
    await expect(page.getByRole("button", { name: /start scanning/i })).toBeVisible();
    await expect(page.getByLabel(/or type what you can read/i)).toBeVisible();
  });

  test("offers data export and deletion from the data and privacy screen", async ({ page }) => {
    await page.goto("/settings/data");
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("button", { name: /export json/i })).toBeVisible();
    // Account deletion must stay disabled until the typed confirmation matches.
    const deleteButton = page.getByRole("button", { name: /schedule account deletion/i });
    await expect(deleteButton).toBeDisabled();
    await page.locator("#account-confirmation").fill("DELETE");
    await expect(deleteButton).toBeEnabled();
  });

  test("offers the source AGPL-3.0 requires, from anywhere", async ({ page }) => {
    await page.goto("/memory");
    await page.waitForLoadState("networkidle");

    // §13 obliges an operator to offer the Corresponding Source to anyone using
    // the application over a network: it is on About, «Me» → «Settings and
    // more», reachable from every screen. This walks that path.
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^me$/i })
      .click();
    await page.getByRole("link", { name: /settings and more/i }).click();
    await expect(page).toHaveURL(/\/about$/);
    const link = page.getByRole("link", { name: /source code \(agpl/i });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /^https?:\/\//);
  });
});

test.describe("authenticated screens at 320 CSS px", () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test("has no horizontal overflow on the main flow", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);

    // The phone is the device this application is actually used on, and a
    // horizontal overflow there is a finding rather than a nitpick — the bottle
    // photo grid spilled past the margin once and only a person noticed.
    for (const path of [
      "/",
      "/memory",
      "/log/new",
      "/log/identify",
      "/cellar",
      "/wishlist",
      "/shop",
      "/sessions",
      "/sessions/new",
      "/vicenc",
      "/spaces",
      "/settings/data",
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(overflow.scrollWidth, `${path} overflows at 320 px`).toBeLessThanOrEqual(
        overflow.clientWidth + 1,
      );
    }
  });

  test("has no horizontal overflow on a wine's own screens", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);

    // Evidence and the tasting form need a wine to be about. They are the two
    // most complex screens in the application and the ones a phone spends the
    // most time on; the bottle-photo grid overflowed on evidence once.
    await page.goto("/log/new");
    await page.waitForLoadState("networkidle");
    await page
      .getByLabel(/producer/i)
      .first()
      .fill("Celler Estret");
    await page
      .getByLabel(/wine name/i)
      .first()
      .fill("Vinya Estreta");
    await page.getByRole("button", { name: /review/i }).click();
    await page.getByRole("button", { name: /^confirm/i }).click();
    // Saved and synced before leaving the page: navigating at once could cut
    // the save short when the machine is busy.
    await expect(page.getByText("It has synced exactly once.")).toBeVisible({ timeout: 30_000 });

    await page.goto("/memory");
    await page.waitForLoadState("networkidle");
    const evidenceLink = page.locator('a[href*="/evidence"]').first();
    await expect(evidenceLink).toBeVisible();
    const href = await evidenceLink.getAttribute("href");
    const wineId = href?.split("/wines/")[1]?.split("/")[0] ?? "";
    expect(wineId.length).toBeGreaterThan(0);

    for (const path of [`/wines/${wineId}/evidence`, `/wines/${wineId}/taste`]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(overflow.scrollWidth, `${path} overflows at 320 px`).toBeLessThanOrEqual(
        overflow.clientWidth + 1,
      );
    }
  });
});

test.describe("theme preference", () => {
  test("switches the palette and remembers the choice across a reload", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);

    // The three-way theme menu lives on About; the bar has a sun-or-moon button.
    await page.goto("/about");
    const control = page.getByLabel(/^theme$/i);
    await expect(control).toBeVisible();

    await control.selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    // The choice is stored on the account, so it survives a full reload rather
    // than only living in component state.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await control.selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    // `system` removes the attribute so the page keeps following the device.
    await control.selectOption("system");
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  });

  test("flips between light and dark from the bar's sun-or-moon button", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);
    await page.goto("/about");
    await page.getByLabel(/^theme$/i).selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    await page.getByRole("button", { name: /dark theme/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: /light theme/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("has no serious or critical axe violation in dark mode", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);
    await page.goto("/about");
    await page.getByLabel(/^theme$/i).selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    for (const path of ["/", "/memory", "/about", "/settings/data"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const blocking = results.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(blocking.map((violation) => `${path} ${violation.id} (${violation.impact})`)).toEqual(
        [],
      );
    }
  });
});

test.describe("interface language", () => {
  test("can be changed after onboarding and survives a reload", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);

    // The language was previously only asked once, during onboarding, which left
    // a member who chose wrongly with no way back. This is the way back.
    const control = page.getByLabel(/interface language/i);
    await expect(control).toBeVisible();

    await control.selectOption("es");
    // The bar's own name is in the chosen language too (P32, R-07).
    await expect(page.getByRole("navigation", { name: "Principal" })).toContainText(/mis vinos/i);
    await expect(page.getByRole("link", { name: /inicio/i })).toBeVisible();

    // Stored on the account, so it follows the member to another device rather
    // than living only in this tab.
    await page.reload();
    await expect(page.getByRole("link", { name: /inicio/i })).toBeVisible();

    await page.getByLabel(/idioma de la interfaz/i).selectOption("en");
    await expect(page.getByRole("link", { name: /^home$/i })).toBeVisible();
  });
});

test.describe("Wine Memory filters", () => {
  test("stay collapsed until asked for, and report how many are active", async ({ page }) => {
    await signIn(page);
    await completeOnboarding(page);
    await page.goto("/memory");

    // Search stays open: it is the reason people come to this screen.
    await expect(page.getByLabel(/search memory/i)).toBeVisible();

    // The eleven refinements do not, because they pushed the wines themselves
    // off the first screen.
    const region = page.getByLabel(/^region$/i);
    await expect(region).toBeHidden();

    const disclosure = page
      .getByRole("group")
      .filter({ hasText: /more filters/i })
      .first();
    await page.getByText(/more filters/i).click();
    await expect(region).toBeVisible();

    // A narrowed list is never silently narrowed: the summary says so even once
    // the panel is closed again.
    await region.fill("Priorat");
    await expect(disclosure).toContainText(/1 active/i);
    await page.getByText(/more filters/i).click();
    await expect(region).toBeHidden();
    await expect(disclosure).toContainText(/1 active/i);
  });
});
