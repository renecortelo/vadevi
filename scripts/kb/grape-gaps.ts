import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * What each grape's card lacks, the best known first (D-01).
 *
 * A gap on Syrah is read by far more people than one on Sumoll, so the gaps
 * are ordered by the grape's prominence — the number of Wikipedia editions
 * that have an article on it — and that order is the research backlog: the
 * top of `pnpm kb:score --gaps` is where looking for a source pays most.
 *
 * The fields are the card's: the four gauges and dry or sweet, the aromas,
 * the pairings its sources give, and its photograph. Tannin counts for red
 * and pink grapes only, as in the score. A field the sources contradict on
 * stays empty and is marked so: that gap wants a deciding source, not any.
 */

export type GapGrape = {
  acidity: string | null;
  alcohol: string | null;
  aromas: string[];
  body: string | null;
  color: string | null;
  evidence: { basis?: string | null; field: string }[];
  id: string;
  names: Record<string, string>;
  pairings: string[];
  prominence: number;
  sweetness: unknown;
  tannin: string | null;
};

export const gapFields = [
  "acidity",
  "tannin",
  "body",
  "alcohol",
  "sweetness",
  "aromas",
  "pairings",
  "photo",
] as const;
export type GapField = (typeof gapFields)[number];

export type GrapeGaps = {
  /** Of the missing, those the sources contradict on. */
  disputed: GapField[];
  grape: GapGrape;
  missing: GapField[];
};

const photoDirectory = resolve("apps/web/public/library/grapes");

export function hasPhoto(id: string): boolean {
  return existsSync(resolve(photoDirectory, `${id}.jpg`));
}

/** Whether the field applies to this grape at all: tannin, to red and pink. */
export function applies(grape: GapGrape, field: GapField): boolean {
  return field !== "tannin" || grape.color === "red" || grape.color === "pink";
}

function filled(grape: GapGrape, field: GapField, photo: (id: string) => boolean): boolean {
  switch (field) {
    case "aromas":
      return grape.aromas.length > 0;
    case "pairings":
      return grape.pairings.length > 0;
    case "photo":
      return photo(grape.id);
    case "sweetness":
      return grape.sweetness !== null && grape.sweetness !== undefined;
    default:
      return grape[field] !== null && grape[field] !== undefined;
  }
}

/** Every grape with what its card lacks, the best known first. */
export function grapeGaps(
  grapes: readonly GapGrape[],
  photo: (id: string) => boolean = hasPhoto,
): GrapeGaps[] {
  return [...grapes]
    .sort((a, b) => b.prominence - a.prominence || a.id.localeCompare(b.id))
    .map((grape) => {
      const missing = gapFields.filter(
        (field) => applies(grape, field) && !filled(grape, field, photo),
      );
      const disputed = missing.filter((field) =>
        grape.evidence.some((entry) => entry.field === field && entry.basis === "disputed"),
      );
      return { disputed, grape, missing };
    });
}

/**
 * Of the `top` best-known grapes, how many have each field: the coverage the
 * check holds (`grape-coverage.test.ts`) so a rebuild of the data cannot
 * quietly lose what the most-read cards show.
 */
export function topCoverage(
  grapes: readonly GapGrape[],
  top: number,
  photo: (id: string) => boolean = hasPhoto,
): Record<GapField, number> {
  const best = grapeGaps(grapes, photo).slice(0, top);
  return Object.fromEntries(
    gapFields.map((field) => [
      field,
      best.filter(({ grape, missing }) => applies(grape, field) && !missing.includes(field)).length,
    ]),
  ) as Record<GapField, number>;
}
