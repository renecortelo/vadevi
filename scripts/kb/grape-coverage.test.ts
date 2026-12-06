import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { type GapGrape, grapeGaps, topCoverage } from "./grape-gaps";

/**
 * The cards most people read do not lose what they show (D-01).
 *
 * Of the fifty best-known grapes — by Wikipedia editions — how many have each
 * field, as of 5 December 2026. A rebuild of the data that would drop one
 * fails here; raise a number when a source fills a gap, never lower it
 * without saying why in the commit.
 */
const floor = {
  acidity: 39,
  alcohol: 46,
  aromas: 49,
  body: 48,
  pairings: 49,
  photo: 50,
  sweetness: 50,
  tannin: 24,
};

const grapes = JSON.parse(readFileSync(resolve("data/kb/grapes.json"), "utf8")) as GapGrape[];

describe("the best-known grapes' cards", () => {
  it("keep at least what they showed", () => {
    const now = topCoverage(grapes, 50);
    for (const [field, least] of Object.entries(floor)) {
      expect(now[field as keyof typeof floor], field).toBeGreaterThanOrEqual(least);
    }
  });
});

describe("what a card lacks", () => {
  const grape = (id: string, prominence: number, extra: Partial<GapGrape> = {}): GapGrape => ({
    acidity: "high",
    alcohol: "medium",
    aromas: ["cherry"],
    body: "full",
    color: "red",
    evidence: [],
    id,
    names: { en: id },
    pairings: ["lamb"],
    prominence,
    sweetness: { from: "dry", to: "dry" },
    tannin: "high",
    ...extra,
  });
  const photo = (id: string) => id !== "no-photo";

  it("lists the best known first, with what each lacks", () => {
    const gaps = grapeGaps(
      [
        grape("rare", 3, { acidity: null }),
        grape("famous", 40, { body: null, pairings: [] }),
        grape("no-photo", 10),
      ],
      photo,
    );
    expect(gaps.map(({ grape: one, missing }) => [one.id, missing])).toEqual([
      ["famous", ["body", "pairings"]],
      ["no-photo", ["photo"]],
      ["rare", ["acidity"]],
    ]);
  });

  it("asks a white grape for no tannin, and says where the sources disagree", () => {
    const [white] = grapeGaps(
      [
        grape("white", 5, {
          acidity: null,
          color: "white",
          evidence: [{ basis: "disputed", field: "acidity" }],
          tannin: null,
        }),
      ],
      photo,
    );
    expect(white!.missing).toEqual(["acidity"]);
    expect(white!.disputed).toEqual(["acidity"]);
  });

  it("counts the top few, field by field", () => {
    expect(
      topCoverage(
        [grape("a", 9), grape("b", 8, { tannin: null }), grape("c", 1, { aromas: [] })],
        2,
        photo,
      ),
    ).toMatchObject({ aromas: 2, tannin: 1 });
  });
});
