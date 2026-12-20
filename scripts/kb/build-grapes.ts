import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { leadIsAboutWine } from "./appellation-names";
import {
  alcoholFigure,
  aliasNames,
  acidityFigure,
  euSweetness,
  type GrapeEntry,
  type Level,
  normalize,
  originNamed,
  quoteIsVerbatim,
  slug,
  sugarFigure,
  summaryOf,
  type Sweetness,
  validateExtraction,
  wsetAlcohol,
} from "./grape-validation";

/**
 * Step three of the wine library: keep only what the sources say.
 *
 * Each grape's model proposal (`.kb-cache/extracted`) is checked against its
 * article (`.kb-cache/grapes`) by `validateExtraction`, and only what passes
 * is written to `data/kb/grapes.json` — the file that ships, and the one the
 * loader puts in D1. A rejected value is reported, not repaired.
 *
 * Usage: pnpm kb:build-grapes [--review 20]
 */

const cache = resolve(".kb-cache");
const index = JSON.parse(readFileSync(resolve(cache, "grapes/index.json"), "utf8")) as string[];

type Raw = {
  aliases: Record<string, string[]>;
  article: string | null;
  labels: Record<string, string>;
  leads: Record<string, string>;
  qid: string;
  sitelinks: number;
  titles: Record<string, string>;
  wikidataOrigin: string[];
};

/** The curated vocabulary: each variant a source uses, mapped to one term. */
const vocabulary = JSON.parse(readFileSync(resolve("data/kb/terms.json"), "utf8")) as Record<
  "aroma" | "pairing",
  { terms: Record<string, Record<string, string>>; variants: Record<string, string | null> }
>;
const unmapped = new Set<string>();

/** A source's word as the library's term; null for one the vocabulary drops. */
function term(kind: "aroma" | "pairing", value: string): string | null {
  const key = value.trim().toLowerCase();
  const { terms, variants } = vocabulary[kind];
  if (key in variants) return variants[key] ?? null;
  if (key in terms) return key;
  // Not yet in the vocabulary: kept as the source wrote it, and reported so
  // the vocabulary can be extended before it ships untranslated.
  unmapped.add(`${kind}: ${key}`);
  return key;
}

function terms(kind: "aroma" | "pairing", values: string[]): string[] {
  return [...new Set(values.flatMap((value) => term(kind, value) ?? []))];
}

/**
 * A grape's articles in other languages, each with the reading proposed from
 * it (`.kb-cache/grapes-extra/<qid>.<lang>.json` for the article,
 * `.kb-cache/extracted-extra/<qid>.<lang>.json` for the reading).
 */
function extraReadings(
  qid: string,
): { article: string; extraction: unknown; lang: string; url: string }[] {
  const directory = resolve(cache, "extracted-extra");
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((file) => file.startsWith(`${qid}.`) && file.endsWith(".json"))
    .flatMap((file) => {
      const lang = file.slice(qid.length + 1, -".json".length);
      const articlePath = resolve(cache, "grapes-extra", `${qid}.${lang}.json`);
      if (!existsSync(articlePath)) return [];
      const article = JSON.parse(readFileSync(articlePath, "utf8")) as {
        text: string;
        title: string;
      };
      const reading = JSON.parse(readFileSync(resolve(directory, file), "utf8")) as {
        extraction: unknown;
      };
      return [
        {
          article: article.text,
          extraction: reading.extraction,
          lang,
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(article.title.replaceAll(" ", "_"))}`,
        },
      ];
    });
}

/**
 * Summaries translated from a grape's own-language article where no app
 * language has one (`data/kb/grape-translations.json`): each a faithful
 * translation of the passage named, adding nothing.
 */
const translations = (
  JSON.parse(readFileSync(resolve("data/kb/grape-translations.json"), "utf8")) as {
    grapes: Record<
      string,
      { from: string; replaces?: string[]; sourceUrl: string; texts: Record<string, string> }
    >;
  }
).grapes;

/**
 * Structure read by hand from a grape's articles (`data/kb/grape-readings.json`):
 * levels, sweetness, aromas and pairings, each with its quote and the article's language;
 * an aroma or a dish in another language gives the article's word for it (`words`).
 */
const handReadings = (
  JSON.parse(readFileSync(resolve("data/kb/grape-readings.json"), "utf8")) as {
    readings: Record<
      string,
      {
        field:
          | "acidity"
          | "alcohol"
          | "aromas"
          | "body"
          | "origin"
          | "pairings"
          | "sweetness"
          | "tannin";
        lang: string;
        quote: string;
        /**
         * A public-domain book read where no article says — Viala and
         * Vermorel's «Ampélographie», Hilgard's reports — by its Internet
         * Archive identifier.
         */
        source?: { url?: string; volume: string; work: string };
        /**
         * The place whose wine the quote describes, where it is not the
         * variety everywhere — a single-variety DOC's wine as its
         * specification describes it, or the wine of the region where nearly
         * all of the grape grows — and its atlas entry. The card says so.
         */
        scope?: { place: string; regionId?: string };
        value: string | string[];
        words?: Record<string, string>;
      }[]
    >;
  }
).readings;

/**
 * Facts read from pages that are not openly licensed (`data/kb/web-readings.json`,
 * kept in the private repository only): an interprofessional body's, a
 * school's, a merchant's or a producer's page about the grape itself (never
 * a page about one of its wines), or the grape's single-variety wines as
 * their producers describe them. Aromas and pairings may also be what such a
 * page says of one place's wine, with `scope` naming the place (the operator's
 * rule of 6 November 2026); levels never. Each sentence is
 * checked word for word against our copy of its page (`.kb-cache/web/<volume>.txt`)
 * exactly as an article's is, and the fact is kept as its value and link
 * alone: the operator's rule for such pages is the fact, never the text. A
 * fact taken from wines stands only when at least three producers say the
 * same of theirs. `KB_WEB=0` builds the library without any of them.
 */
type WebSource = { publisher: string; url: string; volume: string };
type WebField = "acidity" | "alcohol" | "aromas" | "body" | "pairings" | "sweetness" | "tannin";
type WebReading = {
  field: WebField;
  /** As a hand reading's: the place whose wine the page describes. */
  scope?: { place: string; regionId?: string };
  lang: string;
  value: string | string[];
  words?: Record<string, string>;
  /** A page about the grape itself: one is enough. */
  quote?: string;
  source?: WebSource;
  /**
   * The grape's single-variety wines: three producers or more, agreeing —
   * in words (`producers`) or, for alcohol, in the figure each sheet gives,
   * a level on WSET's scale (`producers-abv`). `disputed`: pages the
   * library would take alone (or wines) that say different things of the
   * same field — each in `wines`, with the value it says — so the field
   * stays empty and the card says the sources disagree.
   */
  basis?: "producers" | "producers-abv" | "producers-sugar" | "disputed";
  wines?: {
    /** The alcohol the sheet gives, as `quote` says it. */
    abv?: number;
    /** The sheet's total acidity, g/l, as `acidityQuote` says it: it decides 4–9 g/l of sugar. */
    acidity?: number;
    acidityQuote?: string;
    /** The residual sugar the sheet gives, g/l, as `quote` says it. */
    sugar?: number;
    lang: string;
    producer: string;
    quote: string;
    source: WebSource;
    /** The end of a range this wine stands for: «dry» for one producer's
     * Portugieser, «medium» for another's; or, in a list, the terms its
     * sentence was accepted for. */
    value?: string | string[];
    wine: string;
    words?: Record<string, string>;
  }[];
};
const webReadingsFile = resolve("data/kb/web-readings.json");
const webReadings: Record<string, WebReading[]> =
  process.env.KB_WEB === "0" || !existsSync(webReadingsFile)
    ? {}
    : (
        JSON.parse(readFileSync(webReadingsFile, "utf8")) as {
          readings: Record<string, WebReading[]>;
        }
      ).readings;

/** Our copy of a page's text, as fetched (`.kb-cache/web/<volume>.txt`). */
function webPage(volume: string): string | null {
  const path = resolve(cache, "web", `${volume}.txt`);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

/** A grape's cached article in another language, with its address. */
function articleIn(qid: string, lang: string): { article: string; url: string } | null {
  const path = resolve(cache, "grapes-extra", `${qid}.${lang}.json`);
  if (!existsSync(path)) return null;
  const article = JSON.parse(readFileSync(path, "utf8")) as { text: string; title: string };
  return {
    article: article.text,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(article.title.replaceAll(" ", "_"))}`,
  };
}

/**
 * A public-domain book on grapes — a volume of Viala and Vermorel's
 * «Ampélographie» (1901–1910), the University of California's reports of
 * viticultural work (1885–1896) — as the Internet Archive's text of its scan gives it
 * (`.kb-cache/ampelography/<volume>_djvu.txt`): its words split across a line
 * joined again, so a quote reads as the page does.
 */
function ampelography(volume: string, url?: string): { article: string; url: string } | null {
  const path = resolve(cache, "ampelography", `${volume}_djvu.txt`);
  if (!existsSync(path)) return null;
  return {
    article: readFileSync(path, "utf8").replace(/(\p{L})-\s*\n\s*(\p{L})/gu, "$1$2"),
    url: url ?? `https://archive.org/details/${volume}`,
  };
}

/** The atlas's entries, which a reading's place must name if it gives one. */
const atlasIds = new Set(
  (JSON.parse(readFileSync(resolve("data/kb/appellations.json"), "utf8")) as { id: string }[]).map(
    (entry) => entry.id,
  ),
);

/** Countries of origin from the University of Adelaide (`pnpm kb:read-adelaide`). */
const { origins: adelaideOrigins, sourceUrl: adelaideSource } = JSON.parse(
  readFileSync(resolve("data/kb/adelaide.json"), "utf8"),
) as {
  origins: Record<string, { code: string; country: string; prime: string }>;
  sourceUrl: string;
};

/** Names given by hand where Wikidata has none (`data/kb/grape-names.json`). */
const givenNames = (
  JSON.parse(readFileSync(resolve("data/kb/grape-names.json"), "utf8")) as {
    grapes: Record<string, Record<string, string>>;
  }
).grapes;

const entries: GrapeEntry[] = [];
const rejected: { field: string; grape: string; reason: string; value: string }[] = [];
let skipped = 0;
let basic = 0;
for (const qid of index) {
  const extractedPath = resolve(cache, `extracted/${qid}.json`);
  const raw = JSON.parse(readFileSync(resolve(cache, `grapes/${qid}.json`), "utf8")) as Raw;
  // A grape no English Wikipedia covers — Kisi, Ojaleshi — is read from the
  // article in its own country's language instead, if one has been read; its
  // facts then cite that article, and its card links it.
  const extras = extraReadings(qid);
  const own = raw.article === null ? extras.shift() : undefined;
  const article = raw.article ?? own?.article;
  if (article === undefined) continue;
  // A grape the model has not read yet still has a card: its names in every
  // language, its synonyms and its Wikipedia summary need no model, and a
  // wine of Picapoll should find Picapoll in the library today, not once the
  // day's allowance reaches it. Structure, aromas and regions arrive when it
  // is read. A grape grown for the table, not for wine, waits for the reading
  // that can tell.
  const extracted = own !== undefined || existsSync(extractedPath);
  if (!extracted) {
    const lead = raw.leads.en ?? Object.values(raw.leads)[0] ?? "";
    const opening = lead.slice(0, 240);
    // The lead, or failing that the article's opening: "a Georgian red grape
    // variety" never says wine, and the next paragraph does.
    const aboutWine = leadIsAboutWine(lead) || leadIsAboutWine(article.slice(0, 2_000));
    // Grown for the table — unless the same opening says it makes wine too
    // ("used as a table grape and to make a variety of wines"). Raisins as
    // an aroma ("an aroma of grape juice and raisins") is not a use.
    const forTable =
      /\b(table grapes?|uvas? de mesa|raisin grapes?|(for|into) raisins)\b/i.test(opening) &&
      !/\b(wine grape|to make (a variety of )?(\w+ )?wines?)\b/i.test(opening);
    if (!aboutWine || forTable) continue;
  }
  const proposal =
    own?.extraction ??
    (extracted
      ? (JSON.parse(readFileSync(extractedPath, "utf8")) as { extraction: unknown }).extraction
      : {});
  const result = validateExtraction(proposal, article, raw.wikidataOrigin);
  if (!extracted) {
    basic += 1;
  }
  rejected.push(...result.rejected.map((entry) => ({ ...entry, grape: raw.labels.en ?? qid })));
  if (!result.isWineGrape) {
    skipped += 1;
    continue;
  }
  // The grape's article in another language — its home language, usually —
  // read where the English one is silent: it fills only what is still
  // missing, every value checked against that article's own words, and each
  // fact keeps the article it came from.
  for (const extra of extras) {
    const found = validateExtraction(extra.extraction, extra.article, raw.wikidataOrigin);
    rejected.push(
      ...found.rejected.map((entry) => ({
        ...entry,
        grape: `${raw.labels.en ?? qid} (${extra.lang})`,
      })),
    );
    const cite = (field: string) =>
      found.evidence
        .filter((entry) => entry.field === field)
        .map((entry) => ({ ...entry, sourceUrl: extra.url }));
    // The berry's colour, where the first reading did not find it.
    if (result.color === null && found.color !== null) {
      result.color = found.color;
      result.evidence.push(...cite("color"));
    }
    for (const axis of ["acidity", "tannin", "body", "alcohol"] as const) {
      if (result[axis] === null && found[axis] !== null) {
        result[axis] = found[axis];
        result.evidence.push(...cite(axis));
      }
    }
    if (result.sweetness === null && found.sweetness !== null) {
      result.sweetness = found.sweetness;
      result.evidence.push(...cite("sweetness"));
    }
    for (const listField of ["aromas", "pairings", "styles"] as const) {
      const fresh = found[listField].filter((item) => !result[listField].includes(item));
      if (fresh.length === 0) continue;
      result[listField].push(...fresh);
      result.evidence.push(...cite(listField).filter((entry) => fresh.includes(entry.value)));
    }
    const knownRegions = new Set(result.regions.map((region) => normalize(region.name)));
    const freshRegions = found.regions.filter(
      (region) => !knownRegions.has(normalize(region.name)),
    );
    if (freshRegions.length > 0) {
      result.regions.push(...freshRegions);
      result.evidence.push(...cite("regions"));
    }
  }
  // Read by hand where the readings above left a field empty
  // (`data/kb/grape-readings.json`): each value with its quote, checked
  // against the article it names exactly as a model's proposal is.
  for (const reading of handReadings[slug(raw.labels.en ?? qid)] ?? []) {
    const source =
      reading.source !== undefined
        ? ampelography(reading.source.volume, reading.source.url)
        : reading.lang === "en" && raw.article !== null
          ? { article: raw.article, url: undefined }
          : articleIn(qid, reading.lang);
    if (source === null) {
      rejected.push({
        field: reading.field,
        grape: raw.labels.en ?? qid,
        reason: `no ${reading.lang} article cached`,
        value: [reading.value].flat().join(", "),
      });
      continue;
    }
    if (reading.scope?.regionId !== undefined && !atlasIds.has(reading.scope.regionId)) {
      throw new Error(`${raw.labels.en ?? qid}: no atlas entry ${reading.scope.regionId}.`);
    }
    // Said of one place's wine: the card names the place beside the fact.
    const placed = <T extends object>(entry: T) =>
      reading.scope === undefined
        ? entry
        : {
            ...entry,
            place: reading.scope.place,
            ...(reading.scope.regionId === undefined ? {} : { placeId: reading.scope.regionId }),
          };
    // An origin read by hand: the sentence stands in the article and says
    // the country — its name, its adjective or a region wholly within it.
    if (reading.field === "origin") {
      const code = String(reading.value);
      if (!quoteIsVerbatim(reading.quote, source.article)) {
        rejected.push({
          field: "origin",
          grape: `${raw.labels.en ?? qid} (by hand)`,
          reason: "quote not found in the article",
          value: code,
        });
      } else if (!originNamed(reading.quote, code, reading.lang)) {
        rejected.push({
          field: "origin",
          grape: `${raw.labels.en ?? qid} (by hand)`,
          reason: "country not named in the quote",
          value: code,
        });
      } else if (result.origin === null) {
        result.origin = code;
        result.evidence.push(
          placed({
            field: "origin",
            quote: reading.quote,
            value: code,
            ...(source.url === undefined ? {} : { sourceUrl: source.url }),
          }),
        );
      }
      continue;
    }
    const found = validateExtraction(
      {
        [reading.field]: {
          quote: reading.quote,
          value: reading.value,
          ...(reading.words === undefined ? {} : { words: reading.words }),
        },
      },
      source.article,
      raw.wikidataOrigin,
      { lightIsBody: true },
    );
    rejected.push(
      ...found.rejected.map((entry) => ({ ...entry, grape: `${raw.labels.en ?? qid} (by hand)` })),
    );
    const field = reading.field;
    if (field === "aromas" || field === "pairings") {
      // A list the vocabulary drops entirely («Hungarian dishes») is empty.
      const kind = field === "aromas" ? "aroma" : "pairing";
      if (terms(kind, result[field]).length > 0 || found[field].length === 0) continue;
      result[field] = found[field];
    } else if (result[field] !== null || found[field] === null) continue;
    else if (field === "sweetness") result.sweetness = found.sweetness;
    else result[field] = found[field];
    result.evidence.push(
      ...found.evidence
        .filter((entry) => entry.field === field)
        .map((entry) => (source.url === undefined ? entry : { ...entry, sourceUrl: source.url }))
        .map(placed),
    );
  }
  // Read from pages that are not openly licensed (see `webReadings`): kept as
  // the value and its link, never the page's sentence.
  // A disagreement is read last, so it meets whatever the other sources
  // filled the field with and takes that as one of its sides.
  const readings = [...(webReadings[slug(raw.labels.en ?? qid)] ?? [])].sort(
    (one, other) => Number(one.basis === "disputed") - Number(other.basis === "disputed"),
  );
  for (const reading of readings) {
    const grape = `${raw.labels.en ?? qid} (web)`;
    const field = reading.field;
    if (reading.scope?.regionId !== undefined && !atlasIds.has(reading.scope.regionId)) {
      throw new Error(`${grape}: no atlas entry ${reading.scope.regionId}.`);
    }
    const read = (
      quote: string,
      source: WebSource,
      lang: string,
      words?: Record<string, string>,
      value: string | string[] = reading.value,
    ) => {
      const page = webPage(source.volume);
      if (page === null) {
        rejected.push({
          field,
          grape,
          reason: `page not cached: ${source.volume}`,
          value: [reading.value].flat().join(", "),
        });
        return null;
      }
      const found = validateExtraction(
        { [field]: { quote, value, ...(words === undefined ? {} : { words }) } },
        page,
        raw.wikidataOrigin,
        { lightIsBody: true },
      );
      rejected.push(...found.rejected.map((entry) => ({ ...entry, grape: `${grape} ${lang}` })));
      return found;
    };
    if (reading.basis === "disputed") {
      // Sources that disagree: each is checked as it would be on its own, and
      // the disagreement stands only where two values survive. The field is
      // not filled; the card shows each side, linked.
      if (field === "aromas" || field === "pairings") continue;
      const sides = new Map<string, { producer: string; sourceUrl: string; wine: string }[]>();
      const side = (value: string, wine: { producer: string; sourceUrl: string; wine: string }) => {
        const listed = sides.get(value) ?? [];
        if (!listed.some((one) => one.sourceUrl === wine.sourceUrl)) listed.push(wine);
        sides.set(value, listed);
      };
      // What the field already holds, from the grape's articles or other
      // pages, is one side: each source it stood on, linked.
      const held = result.evidence.filter((entry) => entry.field === field);
      if (result[field] !== null) {
        for (const entry of held) {
          const url =
            entry.sourceUrl ??
            `https://en.wikipedia.org/wiki/${encodeURIComponent((raw.titles.en ?? "").replaceAll(" ", "_"))}`;
          for (const wine of entry.wines ?? [
            {
              producer:
                entry.publisher ??
                (new URL(url).hostname.endsWith("wikipedia.org")
                  ? "Wikipedia"
                  : new URL(url).hostname),
              sourceUrl: url,
              wine: raw.labels.en ?? qid,
            },
          ]) {
            side(entry.value, {
              producer: wine.producer,
              sourceUrl: wine.sourceUrl,
              wine: wine.wine,
            });
          }
        }
      }
      for (const wine of reading.wines ?? []) {
        // A sheet's alcohol as its figure, a level on WSET's scale, like the
        // producers' figures.
        const figure = field === "alcohol" ? alcoholFigure(wine.quote) : null;
        const page = figure === null ? null : webPage(wine.source.volume);
        const flat = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
        const said =
          figure !== null
            ? page !== null && flat(page).includes(flat(wine.quote))
              ? wsetAlcohol(figure)
              : undefined
            : read(wine.quote, wine.source, wine.lang, wine.words, wine.value)?.evidence.find(
                (entry) => entry.field === field,
              )?.value;
        if (said === undefined) continue;
        side(said, { producer: wine.producer, sourceUrl: wine.source.url, wine: wine.wine });
      }
      if (sides.size < 2) {
        rejected.push({ field, grape, reason: "no disagreement left", value: "disputed" });
        continue;
      }
      // The field held a value: it gives way to the disagreement.
      result.evidence = result.evidence.filter((entry) => !held.includes(entry));
      if (field === "sweetness") result.sweetness = null;
      else result[field] = null;
      for (const [value, wines] of sides) {
        result.evidence.push({
          basis: "disputed",
          factOnly: true,
          field,
          quote: "",
          sourceUrl: wines[0]!.sourceUrl,
          value,
          wines,
        });
      }
      continue;
    }
    if (reading.basis === "producers-abv") {
      // Alcohol as the grape's still, dry single-variety wines give it: each
      // sheet's figure, found on its page, turned into a level on WSET's
      // scale (the operator's rule of 26 October 2026). The level stands
      // when three producers and two thirds of all those listed reach it.
      const read = (reading.wines ?? []).flatMap((wine) => {
        const page = webPage(wine.source.volume);
        const figure = alcoholFigure(wine.quote);
        const flat = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
        if (
          page === null ||
          figure === null ||
          figure !== wine.abv ||
          !flat(page).includes(flat(wine.quote))
        ) {
          rejected.push({ field, grape, reason: "figure not on its page", value: wine.quote });
          return [];
        }
        return [{ level: wsetAlcohol(figure), wine: { ...wine, abv: figure } }];
      });
      const value = String(reading.value) as Level;
      const producers = (wanted?: Level) =>
        new Set(
          read
            .filter((one) => wanted === undefined || one.level === wanted)
            .map((one) => normalize(one.wine.producer)),
        ).size;
      const agreeing = producers(value);
      if (agreeing < 3 || agreeing * 3 < producers() * 2) {
        rejected.push({ field, grape, reason: `only ${agreeing} producers agree`, value });
        continue;
      }
      if (result.alcohol !== null) continue;
      result.alcohol = value;
      result.evidence.push({
        basis: "producers-abv",
        factOnly: true,
        field: "alcohol",
        quote: "",
        sourceUrl: read[0]!.wine.source.url,
        value,
        // Every wine with a figure, those that disagree too.
        wines: read.map(({ wine }) => ({
          abv: wine.abv,
          producer: wine.producer,
          sourceUrl: wine.source.url,
          wine: wine.wine,
        })),
      });
      continue;
    }
    if (reading.basis === "producers-sugar") {
      // Dry or sweet as the grape's still single-variety wines give it: each
      // sheet's residual sugar, found on its page, turned into a level by
      // the EU's labelling terms (the operator's rule of 28 October 2026). A
      // level, or a range of two, stands when three producers reach each end
      // and two thirds of all those listed fall within it.
      const read = (reading.wines ?? []).flatMap((wine) => {
        const page = webPage(wine.source.volume);
        const figure = sugarFigure(wine.quote);
        const flat = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
        const acidity = wine.acidityQuote === undefined ? null : acidityFigure(wine.acidityQuote);
        if (
          page === null ||
          figure === null ||
          figure !== wine.sugar ||
          !flat(page).includes(flat(wine.quote)) ||
          (wine.acidityQuote !== undefined &&
            (acidity !== wine.acidity || !flat(page).includes(flat(wine.acidityQuote))))
        ) {
          rejected.push({ field, grape, reason: "figure not on its page", value: wine.quote });
          return [];
        }
        return [
          {
            level: euSweetness(figure, /<\s?\d/.test(wine.quote), acidity),
            wine: { ...wine, sugar: figure },
          },
        ];
      });
      const value = String(reading.value);
      const ends = value.split("-") as Sweetness[];
      const order: Sweetness[] = ["dry", "medium", "sweet"];
      const within = (level: Sweetness | null) =>
        level !== null &&
        order.indexOf(level) >= order.indexOf(ends[0]!) &&
        order.indexOf(level) <= order.indexOf(ends.at(-1)!);
      const producers = (keep: (level: Sweetness | null) => boolean) =>
        new Set(read.filter((one) => keep(one.level)).map((one) => normalize(one.wine.producer)))
          .size;
      const fewest = Math.min(...ends.map((end) => producers((level) => level === end)));
      if (fewest < 3 || producers(within) * 3 < producers(() => true) * 2) {
        rejected.push({ field, grape, reason: `only ${fewest} producers agree`, value });
        continue;
      }
      if (result.sweetness !== null) continue;
      result.sweetness = { from: ends[0]!, to: ends.at(-1)! };
      result.evidence.push({
        basis: "producers-sugar",
        factOnly: true,
        field: "sweetness",
        quote: "",
        sourceUrl: read[0]!.wine.source.url,
        value,
        // Every wine with a figure, those that disagree too.
        wines: read.map(({ wine }) => ({
          producer: wine.producer,
          sourceUrl: wine.source.url,
          sugar: wine.sugar,
          wine: wine.wine,
        })),
      });
      continue;
    }
    if (reading.basis === "producers") {
      const wines = reading.wines ?? [];
      // Each wine's reading, kept only where it says what the reading says.
      const agreeing = wines.flatMap((wine) => {
        const found = read(wine.quote, wine.source, wine.lang, wine.words, wine.value);
        if (found === null) return [];
        const values = found.evidence
          .filter((entry) => entry.field === field)
          .map((entry) => entry.value);
        return values.length === 0 ? [] : [{ values, wine }];
      });
      const said =
        field === "pairings" || field === "aromas"
          ? [...new Set(agreeing.flatMap((one) => one.values))]
          : [[reading.value].flat().join(", ")];
      // A list only fills a grape that had none before this reading; then
      // every term three producers agree on goes in.
      const listedBefore =
        field === "pairings" || field === "aromas"
          ? terms(field === "aromas" ? "aroma" : "pairing", result[field]).length > 0
          : false;
      for (const value of said) {
        // A range stands when each of its ends does: three producers' dry
        // wines of the grape, and three producers' semi-dry ones.
        const ends = field === "sweetness" && value.includes("-") ? value.split("-") : [value];
        const by = agreeing.filter((one) => ends.some((end) => one.values.includes(end)));
        const fewest = Math.min(
          ...ends.map(
            (end) =>
              new Set(
                by
                  .filter((one) => one.values.includes(end))
                  .map((one) => normalize(one.wine.producer)),
              ).size,
          ),
        );
        if (fewest < 3) {
          rejected.push({ field, grape, reason: `only ${fewest} producers agree`, value });
          continue;
        }
        const listed = by.map((one) => ({
          producer: one.wine.producer,
          sourceUrl: one.wine.source.url,
          wine: one.wine.wine,
        }));
        if (field === "pairings" || field === "aromas") {
          if (listedBefore && !result[field].includes(value)) continue;
          if (!result[field].includes(value)) result[field].push(value);
        } else if (result[field] !== null) continue;
        else if (field === "sweetness") {
          const [from, to = from] = value.split("-") as [Sweetness, Sweetness?];
          result.sweetness = { from, to };
        } else result[field] = value as Level;
        result.evidence.push({
          basis: "producers",
          factOnly: true,
          field,
          quote: "",
          sourceUrl: listed[0]!.sourceUrl,
          value,
          wines: listed,
        });
      }
      continue;
    }
    if (reading.quote === undefined || reading.source === undefined) continue;
    const found = read(reading.quote, reading.source, reading.lang, reading.words);
    if (found === null) continue;
    if (field === "pairings" || field === "aromas") {
      const kind = field === "aromas" ? "aroma" : "pairing";
      if (terms(kind, result[field]).length > 0 || found[field].length === 0) continue;
      result[field] = found[field];
    } else if (result[field] !== null || found[field] === null) continue;
    else if (field === "sweetness") result.sweetness = found.sweetness;
    else result[field] = found[field];
    result.evidence.push(
      ...found.evidence
        .filter((entry) => entry.field === field)
        .map((entry) => ({
          ...entry,
          factOnly: true as const,
          publisher: reading.source!.publisher,
          quote: "",
          sourceUrl: reading.source!.url,
          // Said of one place's wine — a single-variety DOC's, on its own
          // body's page: the card names the place beside the fact.
          ...(reading.scope === undefined
            ? {}
            : {
                place: reading.scope.place,
                ...(reading.scope.regionId === undefined
                  ? {}
                  : { placeId: reading.scope.regionId }),
              }),
        })),
    );
  }
  // Where no article says where the grape comes from: the country of origin
  // the University of Adelaide's database gives its prime variety
  // (`data/kb/adelaide.json`, CC BY 4.0), never for an origin in dispute.
  const fromTable = adelaideOrigins[slug(raw.labels.en ?? qid)];
  if (result.origin === null && fromTable !== undefined) {
    result.origin = fromTable.code;
    result.evidence.push({
      field: "origin",
      quote: `Country of origin of prime varieties, ${fromTable.prime}: ${fromTable.country}`,
      sourceUrl: adelaideSource,
      value: fromTable.code,
    });
  }
  const names: Record<string, string> = {};
  // Some languages write a variety in lower case in running text ("la
  // garnacha"); as the name on a card it takes a capital.
  for (const [locale, given] of Object.entries(raw.labels)) {
    // An article's title as a label: «Uva monastrell», «uva Pinot Noir» name
    // the variety with the word for grape in front, which a card leaves off.
    const label = given.replace(/^uva\s+/i, "");
    names[locale] =
      label === label.toLowerCase() ? label.charAt(0).toUpperCase() + label.slice(1) : label;
  }
  // Where Wikidata has no label in a language, a name given by hand.
  for (const [locale, name] of Object.entries(givenNames[qid] ?? {})) {
    names[locale === "pt-PT" ? "pt" : locale] ??= name;
  }
  const summaries: GrapeEntry["summaries"] = {};
  for (const [locale, lead] of Object.entries(raw.leads)) {
    const text = summaryOf(lead);
    const title = raw.titles[locale];
    if (text === null || title === undefined) continue;
    summaries[locale] = {
      text,
      url: `https://${locale}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
    };
  }
  // Where no Wikipedia in the app's languages has the grape, its own
  // language's lead, translated by hand and marked as a translation.
  // A lead found wrong by hand (vandalised, or about another grape) is
  // replaced by the translation where the entry says so (`replaces`).
  const translation = translations[qid];
  if (translation !== undefined) {
    for (const [locale, text] of Object.entries(translation.texts)) {
      const summary = { text, translated: true, url: translation.sourceUrl };
      // Stored under Wikipedia's language codes, as the leads are.
      const key = locale === "pt-PT" ? "pt" : locale;
      if (translation.replaces?.includes(locale) === true) summaries[key] = summary;
      else summaries[key] ??= summary;
    }
  }
  // Synonyms: the article's (each quoted), Wikidata's aliases, and the
  // variety's own name in other languages — every one a name somebody uses.
  const seen = new Set<string>();
  const synonyms: GrapeEntry["synonyms"] = [];
  const add = (name: string, source: "article" | "wikidata") => {
    // Wikidata's aliases carry clone numbers and descriptions ("Aragonez 51",
    // "Alvarinho grape"); a name with a digit or the word grape is not one.
    if (/\d/.test(name) || /\b(grape|variety|uva|cepage)\b/i.test(name)) return;
    const key = slug(name);
    if (key.length === 0 || key === slug(raw.labels.en ?? "") || seen.has(key)) return;
    seen.add(key);
    synonyms.push({ name, source });
  };
  for (const synonym of result.synonyms) add(synonym, "article");
  for (const label of Object.values(raw.labels)) add(label, "wikidata");
  for (const list of Object.values(raw.aliases))
    for (const alias of list) for (const name of aliasNames(alias)) add(name, "wikidata");

  entries.push({
    acidity: result.acidity,
    alcohol: result.alcohol,
    aromas: terms("aroma", result.aromas),
    body: result.body,
    color: result.color,
    evidence: result.evidence,
    id: slug(raw.labels.en ?? qid),
    names,
    origin: result.origin,
    pairings: terms("pairing", result.pairings),
    prominence: raw.sitelinks,
    regions: result.regions,
    styles: result.styles,
    summaries,
    sweetness: result.sweetness,
    synonyms,
    tannin: result.tannin,
    wikidataId: qid,
    wikipediaUrl:
      own?.url ??
      `https://en.wikipedia.org/wiki/${encodeURIComponent((raw.titles.en ?? "").replaceAll(" ", "_"))}`,
  });
}

mkdirSync(resolve("data/kb"), { recursive: true });
writeFileSync(resolve("data/kb/grapes.json"), `${JSON.stringify(entries, null, 2)}\n`);
writeFileSync(resolve(cache, "rejected-grapes.json"), JSON.stringify(rejected, null, 2));
const evidenceCount = entries.reduce((sum, entry) => sum + entry.evidence.length, 0);
if (unmapped.size > 0) {
  console.warn(
    `  Not in data/kb/terms.json yet (shipped untranslated): ${[...unmapped].join(", ")}`,
  );
}
console.info(
  `${entries.length} grapes kept (${basic} not read by the model yet, ${skipped} not wine grapes), ${evidenceCount} quoted facts, ${rejected.length} proposals rejected.`,
);
