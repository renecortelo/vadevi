import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { TastingContextSchema } from "../../packages/contracts/src/tasting-sessions";
import { describe, expect, it } from "vitest";

/**
 * The library's glasses (`data/kb/glasses.json`), held to what the page and
 * the tasting rely on. Whether each original is the article's own words was
 * checked against the articles when the passage was written; this keeps the
 * file whole: every passage in every language, the gaps (« … ») in the same
 * places, every glass a tasting can name, every kind of wine a real topic.
 */
const locales = ["en", "es", "ca", "fr", "de", "it", "nl", "pt"] as const;

type Passage = { from: string; kind?: string; sourceUrl: string; texts: Record<string, string> };
type Catalogue = {
  about: { names: Record<string, string>; passages: Passage[] };
  glasses: {
    id: string;
    names: Record<string, string>;
    passages: Passage[];
    tastingCode: string;
  }[];
  servedIn: (Passage & { glasses: string[]; topic: string })[];
};

const catalogue = JSON.parse(readFileSync(resolve("data/kb/glasses.json"), "utf8")) as Catalogue;
const topics = JSON.parse(readFileSync(resolve("data/kb/topics.json"), "utf8")) as {
  category: string;
  id: string;
}[];
const passages: Passage[] = [
  ...catalogue.about.passages,
  ...catalogue.glasses.flatMap((glass) => glass.passages),
  ...catalogue.servedIn,
];

describe("the library's glasses", () => {
  it("say every passage in every language, from a named original", () => {
    for (const passage of passages) {
      expect(locales, passage.sourceUrl).toContain(passage.from);
      expect(passage.sourceUrl).toMatch(/^https:\/\/[a-z]{2}\.wikipedia\.org\/wiki\//);
      for (const locale of locales) {
        expect(
          passage.texts[locale]?.trim().length ?? 0,
          `${passage.sourceUrl} ${locale}`,
        ).toBeGreaterThan(20);
      }
      // A translation leaves out what the original leaves out, at the same place.
      const gaps = new Set(locales.map((locale) => passage.texts[locale]!.split(" … ").length));
      expect(gaps.size, passage.texts.en).toBe(1);
    }
  });

  it("name every glass in every language, once", () => {
    const ids = catalogue.glasses.map((glass) => glass.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const names of [catalogue.about.names, ...catalogue.glasses.map((glass) => glass.names)]) {
      for (const locale of locales) expect(names[locale]?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("are glasses a tasting can name, each drawn", () => {
    const codes = TastingContextSchema.shape.glass.unwrap().options as readonly string[];
    for (const glass of catalogue.glasses) expect(codes).toContain(glass.tastingCode);
  });

  it("serve kinds of wine the library has, in glasses it explains", () => {
    const ids = new Set(catalogue.glasses.map((glass) => glass.id));
    for (const serving of catalogue.servedIn) {
      expect(topics.find((topic) => topic.id === serving.topic)?.category, serving.topic).toBe(
        "kind",
      );
      for (const glass of serving.glasses) expect(ids.has(glass), glass).toBe(true);
    }
  });
});
