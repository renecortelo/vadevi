/**
 * Which wines a Wine Memory list shows, and in what order (D-03).
 *
 * The server answers the list with SQL (`listWines`); offline, the app answers
 * it from the device's copy. They used to disagree: a wine with no vintage
 * passed «up to 2015» on the phone and not on the server, a grape filter was
 * ignored offline, and the copy came back in whatever order it was stored.
 * This is the copy's side, written to give, wine for wine and place for place,
 * what the SQL gives — `wine-filter-parity.test.ts` holds the two together
 * against the real query.
 *
 * What a wine's summary does not carry cannot be decided from it: its
 * tastings (sentiment, colour, dates) and the other names it goes by. Those
 * filters are named in `unapplied`, for the screen to say so, rather than
 * silently let everything through.
 *
 * No Zod here: the offline screen loads this.
 */

/** Text as the server stores it for matching: no accents, lower case, letters and digits. */
export function normalizeWineText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export type WineListSort = "name" | "recent" | "score" | "tasted";

/** The list's filters, as the API takes them. */
export type WineListFilters = Readonly<{
  countryCode?: string | undefined;
  grape?: string | undefined;
  hasMedia?: "false" | "true" | undefined;
  hue?: string | undefined;
  identityStatus?: string | undefined;
  maxScore?: number | undefined;
  minScore?: number | undefined;
  query?: string | undefined;
  region?: string | undefined;
  regionRef?: string | undefined;
  sentiment?: string | undefined;
  tastedFrom?: string | undefined;
  tastedTo?: string | undefined;
  vintageFrom?: number | undefined;
  vintageTo?: number | undefined;
  wineType?: string | undefined;
}>;

/** What of a wine's summary the list reads. */
export type ListedWine = Readonly<{
  countryCode: string | null;
  createdAt: string;
  displayName: string;
  grapes: readonly Readonly<{ name: string }>[];
  id: string;
  identityStatus: string;
  lastTastedAt: string | null;
  mediaId: string | null;
  producerName: string;
  region: string | null;
  regionRef?: string | null | undefined;
  score100: number | null;
  /** Missing on copies saved before it was sent; then the wine's creation. */
  updatedAt?: string | undefined;
  vintageYear: number | null;
  wineType: string | null;
}>;

/** Filters decided by a wine's tastings, which its summary does not carry. */
export const filtersOnTastings = ["hue", "sentiment", "tastedFrom", "tastedTo"] as const;

export type WineListMatcher = Readonly<{
  /** Whether the server would list this wine — as far as `unapplied` allows. */
  matches: (wine: ListedWine) => boolean;
  /** Filters asked for that the copy cannot decide, in `filtersOnTastings` order. */
  unapplied: readonly (typeof filtersOnTastings)[number][];
}>;

/** `LIKE '%pattern%'` on stored normalized text; NULL never matches. */
function contains(stored: string | null, pattern: string): boolean {
  return stored !== null && normalizeWineText(stored).includes(pattern);
}

export function wineListMatcher(filters: WineListFilters): WineListMatcher {
  const query = filters.query === undefined ? null : normalizeWineText(filters.query);
  const region = filters.region === undefined ? null : normalizeWineText(filters.region);
  const grape = filters.grape === undefined ? null : normalizeWineText(filters.grape);
  const country = filters.countryCode?.toUpperCase();
  return {
    matches: (wine) => {
      const name = normalizeWineText(wine.displayName);
      const producer = normalizeWineText(wine.producerName);
      return (
        (filters.wineType === undefined || wine.wineType === filters.wineType) &&
        (filters.identityStatus === undefined || wine.identityStatus === filters.identityStatus) &&
        (country === undefined || wine.countryCode?.toUpperCase() === country) &&
        (region === null || contains(wine.region, region)) &&
        (filters.regionRef === undefined || (wine.regionRef ?? null) === filters.regionRef) &&
        // A wine with no vintage is in no range of vintages.
        (filters.vintageFrom === undefined ||
          (wine.vintageYear !== null && wine.vintageYear >= filters.vintageFrom)) &&
        (filters.vintageTo === undefined ||
          (wine.vintageYear !== null && wine.vintageYear <= filters.vintageTo)) &&
        (grape === null || wine.grapes.some((entry) => contains(entry.name, grape))) &&
        (filters.hasMedia === undefined ||
          (filters.hasMedia === "true") === (wine.mediaId !== null)) &&
        // Its name, its producer, or both as one; not the other names it goes
        // by, which the summary does not carry.
        (query === null ||
          name.includes(query) ||
          producer.includes(query) ||
          `${producer} ${name}`.includes(query)) &&
        // An unscored wine is in no range of scores.
        (filters.minScore === undefined ||
          (wine.score100 !== null && wine.score100 >= filters.minScore)) &&
        (filters.maxScore === undefined ||
          (wine.score100 !== null && wine.score100 <= filters.maxScore))
      );
    },
    unapplied: filtersOnTastings.filter((key) => filters[key] !== undefined),
  };
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * The server's order (`sortKeys` in `listWines`): by name A–Z; by most
 * recently changed, best score or last tasted first, unscored and untasted
 * last; ties by id, in the same direction.
 */
export function compareListedWines(sort: WineListSort): (a: ListedWine, b: ListedWine) => number {
  const key = (wine: ListedWine): number | string => {
    switch (sort) {
      case "name":
        return `${normalizeWineText(wine.producerName)} ${normalizeWineText(wine.displayName)}`;
      case "recent":
        return wine.updatedAt ?? wine.createdAt;
      case "score":
        return wine.score100 ?? -1;
      case "tasted":
        return wine.lastTastedAt ?? "";
    }
  };
  const direction = sort === "name" ? 1 : -1;
  return (a, b) => {
    const left = key(a);
    const right = key(b);
    const byKey =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : compareText(String(left), String(right));
    return direction * (byKey !== 0 ? byKey : compareText(a.id, b.id));
  };
}
