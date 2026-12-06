import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./fixtures/server";

import { completeOnboarding, signIn } from "./fixtures/sign-in";

/**
 * A grape's card at a glance: its aromas drawn and named in the reader's
 * language, and as a small ring of their families, and acidity, tannin and body as three steps — a value no source
 * gives says so instead of showing an empty bar. Grenache's sources give low
 * tannin and five producers' wines a medium body; on its acidity they
 * disagree, and the bar says that rather than picking one.
 */
test("a grape card shows its aromas and its structure at a glance", async ({ page }) => {
  test.setTimeout(120_000);
  // A phone's width: the card is read in the cellar, glass in hand.
  await page.setViewportSize({ height: 844, width: 390 });
  await signIn(page);
  await completeOnboarding(page);
  await page.goto("/library/grapes/grenache");
  await page.locator("#interface-locale").selectOption("es");

  const aromas = page.locator(".aroma-grid li");
  await expect(aromas.first()).toContainText("frambuesa", { timeout: 15_000 });
  await expect(aromas).toContainText([
    "frambuesa",
    "fresa",
    "pimienta blanca",
    "cuero",
    "alquitrán",
  ]);
  await expect(page.locator(".aroma-grid .aroma-icon")).toHaveCount(5);
  // The small ring of families, in the wheel's order: two fruits, a spice,
  // one earthy and one animal — and the way to the whole wheel.
  const families = page.getByRole("list", { name: "Por familia" }).getByRole("listitem");
  await expect(families).toHaveText([
    "Fruta2",
    "Especias1",
    "Tierra y mineral1",
    "Animal y sabroso1",
  ]);
  await expect(page.getByRole("link", { name: "Ver la rueda de aromas" })).toHaveAttribute(
    "href",
    "/library?tab=wheels",
  );
  // The wheel keeps the way back to the grape, and the ways back chain: from
  // the wheel to another grape, back to the wheel, and on back to Grenache —
  // while the shelves change too.
  await page.getByRole("link", { name: "Ver la rueda de aromas" }).click();
  await expect(page.getByRole("link", { name: "← Volver a Garnacha" })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Fruta", exact: true }).click();
  await page.getByRole("button", { name: "Fruta roja", exact: true }).click();
  await page.getByRole("button", { name: "frambuesa", exact: true }).click();
  const another = page.locator(".wheel-choice .library-chips a").filter({ hasNotText: "Garnacha" });
  await another.first().click();
  await page
    .getByRole("link", { name: "← Volver a Ruedas de aromas, colores y maridajes" })
    .click();
  await page.getByRole("button", { name: "Uvas", exact: true }).click();
  await page.getByRole("button", { name: "Ruedas", exact: true }).click();
  await page.getByRole("link", { name: "← Volver a Garnacha" }).click();
  await expect(page).toHaveURL(/\/library\/grapes\/grenache$/);
  await expect(page.locator(".aroma-grid li").first()).toContainText("frambuesa", {
    timeout: 15_000,
  });

  const bars = page.locator(".library-bar");
  await expect(bars).toHaveCount(5);
  await expect(bars.nth(0)).toContainText("las fuentes no coinciden");
  await expect(bars.nth(1)).toContainText("Baja");
  await expect(bars.nth(1).locator(".library-gauge i")).toHaveAttribute("style", /--to: 25%/);
  // The bars carry the value alone; where it comes from is at the foot of
  // the page, under «Fuente de cada dato».
  await expect(bars.nth(2)).toContainText("Media");
  await expect(bars.nth(2)).not.toContainText("Según");
  // Alcohol, from its quote: "a relatively high alcohol content".
  await expect(bars.nth(3)).toContainText("Alta");
  await expect(bars.nth(4)).toContainText("Seco o dulce");

  const results = await new AxeBuilder({ page }).include(".library-page").analyze();
  expect(results.violations).toEqual([]);

  await page.screenshot({ fullPage: true, path: test.info().outputPath("grape-card.png") });

  // A range: Sémillon makes "dry and sweet white wines", so its bar runs the
  // whole way. A white grape has no tannin gauge, rather than an empty one.
  await page.goto("/library/grapes/semillon");
  const sweetness = page.locator(".library-bar").nth(3);
  await expect(sweetness).toContainText("De seco a dulce", { timeout: 15_000 });
  await expect(page.locator(".library-bar")).toHaveCount(4);
  await expect(page.locator(".library-bars")).not.toContainText("Tanino");
  // Dry or sweet is a level filled from the left: a grape made both ways
  // fills to the middle of its range.
  await expect(sweetness.locator(".library-gauge i")).toHaveAttribute(
    "style",
    /--from: 0%; --to: 50%/,
  );
  await page.screenshot({ fullPage: true, path: test.info().outputPath("grape-range.png") });

  // A fact read from an open-access article quotes it and links it, though it
  // comes first: Cabernet Franc's acidity and tannins. The card's own article
  // is still Wikipedia's.
  await page.goto("/library/grapes/cabernet-franc");
  // No source gives Cabernet Franc's alcohol: the bar says so.
  const noAlcohol = page.locator(".library-bar", { hasText: "Alcohol" });
  await expect(noAlcohol).toHaveClass(/library-bar--none/, { timeout: 15_000 });
  await expect(noAlcohol).toContainText("sin dato en las fuentes");
  const evidence = page.locator(".library-evidence");
  await expect(evidence).toBeVisible({ timeout: 15_000 });
  await evidence.locator("summary").click();
  const fromPaper = evidence.locator("li", { hasText: "moderate tannins" });
  await expect(fromPaper).toHaveCount(2);
  // Each value in the reader's language: acidity «Alta», tannins «Media».
  await expect(fromPaper.locator("strong")).toHaveText(["Alta", "Media"]);
  await expect(fromPaper.first().getByRole("link", { name: "(doi.org)" })).toHaveAttribute(
    "href",
    "https://doi.org/10.3390/insects16050497",
  );
  await expect(
    evidence.getByRole("link", { name: "Leer el artículo en Wikipedia" }),
  ).toHaveAttribute("href", /wikipedia\.org/);

  // A fact said of one place's wine says so, where its source is listed, and
  // links the place: Furmint's body, read from what Tokaj's dry varietal
  // wines are.
  await page.goto("/library/grapes/furmint");
  const body = page.locator(".library-bar", { hasText: "Cuerpo" });
  await expect(body).toContainText("Alta", { timeout: 15_000 });
  const furmint = page.locator(".library-evidence");
  await furmint.locator("summary").first().click();
  await expect(
    furmint.getByRole("link", { name: "Dicho del vino de Tokaj" }).first(),
  ).toHaveAttribute("href", "/library/regions/hu-tokaj");

  // A fact from a page that is not openly licensed is the fact and who says
  // it, linked, never the page's sentence: Kisi's acidity, from Wineland's
  // page on the grape. (The Georgian Wine Association, the example before,
  // left the library when its robots.txt turned out to exclude ClaudeBot.)
  await page.goto("/library/grapes/kisi");
  const kisi = page.locator(".library-evidence");
  await expect(kisi).toBeVisible({ timeout: 15_000 });
  await kisi.locator("summary").click();
  const acidity = kisi.locator("li", { hasText: "Wineland" }).first();
  await expect(acidity.getByRole("link", { name: "(Wineland)" })).toHaveAttribute(
    "href",
    "https://wineland.ge/academy/grapes/kisi",
  );
  await expect(acidity).not.toContainText("“");

  // A fact the grape's single-variety wines agree on names how many producers
  // say it, and lists their wines: Grillo with fish, from four.
  await page.goto("/library/grapes/grillo");
  const grillo = page.locator(".library-evidence");
  await grillo.locator("summary").first().click({ timeout: 15_000 });
  await expect(
    grillo.locator("li", { hasText: "Según los vinos de 4 bodegas" }).getByRole("link"),
  ).toHaveCount(4);

  // A range stands when each end does: three producers' dry Portugieser and
  // three producers' semi-dry ones.
  await page.goto("/library/grapes/blauer-portugieser");
  // Filled to a quarter, the middle of dry to semi-dry; the line says so.
  const portugieser = page.locator(".library-bar", { hasText: "Seco o dulce" });
  await expect(portugieser).toContainText("De seco a semiseco", { timeout: 15_000 });
  await expect(portugieser.locator(".library-gauge i")).toHaveAttribute(
    "style",
    /--from: 0%; --to: 25%/,
  );
  const portugieserSources = page.locator(".library-evidence");
  await portugieserSources.locator("summary").first().click();
  await expect(portugieserSources).toContainText("Según los vinos de 6 bodegas");

  // Alcohol from the sheets' figures: the bar spans the lowest and highest
  // degree of most of the wines, each under its end of the fill; the source
  // list says it is WSET's level of N producers' wines and shows each wine's
  // figure, the first six and the rest a tap away.
  await page.goto("/library/grapes/riesling");
  const rieslingAlcohol = page.locator(".library-bar", { hasText: "Alcohol" });
  // Each degree under its end of the fill, «9,8 %» and «13 %»; a narrow fill
  // takes both as one label, «10 % – 13 %».
  const degree = /^\d+(,\d)?\s%$/;
  const span = rieslingAlcohol.locator(".library-bar__span");
  await expect(span).toBeVisible({ timeout: 15_000 });
  // Two labels when the fill is wide enough; otherwise one, at whichever end
  // has room, that names both degrees.
  if ((await span.locator("span").count()) === 2) {
    await expect(span.locator(".library-bar__start")).toHaveText(degree);
    await expect(span.locator(".library-bar__end")).toHaveText(degree);
  } else {
    await expect(span).toHaveText(/^\d+(,\d)?\s%(\s–\s\d+(,\d)?\s%)?$/);
  }
  await expect(rieslingAlcohol.locator(".sr-only")).toHaveText(/^De \d+(,\d)?\s% a \d+(,\d)?\s%$/);
  const riesling = page.locator(".library-evidence");
  await riesling.locator("summary").first().click();
  await expect(riesling).toContainText(
    /Según el grado de los vinos de \d+ bodegas \(escala del WSET\)/,
  );
  const figures = riesling.locator("li", { hasText: "escala del WSET" });
  await expect(figures.getByRole("link").first()).toContainText(/\(\d+(,\d+)?\s%\)/);
  await expect(figures.locator(".library-more-wines summary")).toContainText(/vinos más/);

  // Dry or sweet from the sheets' residual sugar, by the EU's labelling
  // terms: Garnacha dry, each wine with its grams a litre.
  await page.goto("/library/grapes/grenache");
  const grenacheSources = page.locator(".library-evidence");
  await grenacheSources.locator("summary").first().click({ timeout: 15_000 });
  const sugar = grenacheSources.locator("li", { hasText: "términos de la UE" });
  await expect(sugar).toContainText(/Según el azúcar residual de los vinos de \d+ bodegas/);
  await expect(sugar.getByRole("link").first()).toContainText(/\(\d+(,\d+)?\sg\/l\)/);
});

test("a card says what no source gives yet, rather than leaving it out", async ({ page }) => {
  // D-01: a card used to drop a part no source gave — Cardinal's showed no
  // structure, no aromas and no pairings at all, which reads as «does not
  // apply». Each part is there now, saying the sources have nothing yet.
  test.setTimeout(120_000);
  await signIn(page);
  await completeOnboarding(page);
  await page.goto("/library/grapes/cardinal");

  const profile = page.locator("section.settings-card", { has: page.locator("#library-profile") });
  await expect(profile).toBeVisible({ timeout: 15_000 });
  await expect(profile.getByText("No aromas in the sources yet.")).toBeVisible();
  // Every gauge is there, empty, and says why.
  await expect(profile.locator(".library-bar--none")).toHaveCount(
    await profile.locator(".library-bar").count(),
  );
  await expect(profile.getByText("no figure in the sources").first()).toBeVisible();
  const pairing = page.locator("section.settings-card", { has: page.locator("#library-pairing") });
  await expect(
    pairing.getByText(
      "No pairing in the sources yet, and too little known of its wine to suggest one.",
    ),
  ).toBeVisible();
});
