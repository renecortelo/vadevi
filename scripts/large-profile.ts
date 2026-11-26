/**
 * A large, invented Space: the heaviest reader the application is built for
 * (Q-03.2).
 *
 * 2,000 wines — the most the offline copy keeps — with 5,417 tastings
 * (a quarter of the wines never tasted, a few twenty times), a cellar of 1,500 bottles, a wishlist, 3,000 prices and 80 events.
 * Everything is invented and deterministic: the same call gives the same rows,
 * so what a route reads from it can be measured, written down and compared
 * from one change to the next (`apps/api/tests/large-profile.test.ts`).
 *
 * Plain SQL with literal values, no bound parameters, so the same statements
 * feed `wrangler d1 execute --file` (`pnpm seed:demo --large`) and a test's
 * `env.DB.batch`. No Node API either: the Worker's tests import it.
 *
 * Producers and wines are named after the synthetic pattern the demo already
 * uses («Celler Sintètic 017»), so no row can be taken for a real winery.
 * Regions are real places, as in the demo; they are geography, not anyone's.
 */

export type LargeProfileOptions = {
  /** Three digits that keep two profiles in one database apart; ids carry it. */
  readonly tag: number;
  readonly spaceId: string;
  readonly userId: string;
};

export type LargeProfile = {
  readonly counts: Readonly<Record<string, number>>;
  /** Rows a measurement can ask for by id: the wine with most tastings, the
   *  one with most prices, an event. */
  readonly landmarks: {
    readonly busiestWineId: string;
    readonly pricedWineId: string;
    readonly sessionId: string;
  };
  readonly statements: readonly string[];
};

/**
 * Every id the profile writes starts with this, so it can be removed again. A
 * ULID's first characters are its time, and these mean January 1970: no row the
 * application writes can start with them.
 */
export const largeProfileIdPrefix = "0000Q";

const sizes = {
  bottles: 1_500,
  prices: 3_000,
  sessions: 80,
  wines: 2_000,
  wishlist: 150,
};

/** The clock the profile is written against; every date is before it. */
const profileNow = Date.parse("2026-11-01T12:00:00.000Z");
const day = 86_400_000;

const countries: Record<string, readonly string[]> = {
  AR: ["Mendoza", "Salta", "Patagonia"],
  AU: ["Barossa Valley", "Margaret River", "Yarra Valley"],
  DE: ["Mosel", "Pfalz", "Rheingau"],
  ES: ["Rioja", "Priorat", "Penedès", "Ribera del Duero", "Rías Baixas", "Jerez"],
  FR: ["Bordeaux", "Bourgogne", "Loire", "Rhône", "Champagne", "Alsace"],
  IT: ["Piemonte", "Toscana", "Veneto", "Sicilia"],
  PT: ["Douro", "Alentejo", "Vinho Verde"],
  US: ["Napa Valley", "Willamette Valley", "Sonoma"],
};
const grapes = [
  "Garnacha",
  "Tempranillo",
  "Cabernet Sauvignon",
  "Merlot",
  "Pinot Noir",
  "Syrah",
  "Nebbiolo",
  "Sangiovese",
  "Touriga Nacional",
  "Malbec",
  "Chardonnay",
  "Riesling",
  "Sauvignon Blanc",
  "Albariño",
  "Xarel·lo",
  "Chenin Blanc",
];
const types = ["red", "red", "red", "red", "white", "white", "white", "rose", "sparkling"];
const producerWords = ["Celler Sintètic", "Domaine Fictif", "Cantina Esempio", "Quinta Exemplo"];
const comments = [
  "Bright and direct.",
  "Closed at first, better after an hour.",
  "Too much oak for this dish.",
  "Would pour it again.",
  "Lean and citrus-led.",
  null,
];
const shelves = ["Rack A", "Rack B", "Rack C", "Kitchen", null];

/** mulberry32: small, fast and the same everywhere. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function quote(value: number | string | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${value.replaceAll("'", "''")}'`;
}

/** Rows as multi-row INSERTs, a hundred at a time: far fewer statements. */
function inserts(
  table: string,
  columns: readonly string[],
  rows: readonly (readonly (number | string | null)[])[],
): string[] {
  const statements: string[] = [];
  for (let start = 0; start < rows.length; start += 100) {
    const values = rows
      .slice(start, start + 100)
      .map((row) => `(${row.map(quote).join(", ")})`)
      .join(",\n");
    statements.push(`INSERT INTO ${table} (${columns.join(", ")}) VALUES\n${values}`);
  }
  return statements;
}

/** Statements that remove a profile from a Space, children first. */
export function removeLargeProfile(spaceId: string): string[] {
  const own = `space_id = ${quote(spaceId)} AND id LIKE '${largeProfileIdPrefix}%'`;
  return [
    "tasting_notes",
    "session_wines",
    "tasting_sessions",
    "price_observations",
    "wishlist_items",
    "bottles",
    "wine_grapes",
    "wine_records",
  ].map((table) => `DELETE FROM ${table} WHERE ${own}`);
}

export function largeProfile(options: LargeProfileOptions): LargeProfile {
  const next = random(0x5eed0000 + options.tag);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  const between = (low: number, high: number) => low + Math.floor(next() * (high - low + 1));
  /** A moment within the last `days` days. */
  const past = (days: number) => profileNow - Math.floor(next() * days * day);
  const iso = (time: number) => new Date(time).toISOString();
  const tag = String(options.tag).padStart(3, "0").slice(-3);
  const id = (kind: string, index: number) =>
    `${largeProfileIdPrefix}${kind}${tag}${String(index).padStart(17, "0")}`;
  const space = options.spaceId;
  const user = options.userId;

  // ---- Wines --------------------------------------------------------------
  type Wine = { created: number; deleted: boolean; id: string; updated: number };
  const wines: Wine[] = [];
  const wineRows: (number | string | null)[][] = [];
  const grapeRows: (number | string | null)[][] = [];
  for (let index = 0; index < sizes.wines; index += 1) {
    const country = pick(Object.keys(countries));
    const region = pick(countries[country]!);
    const producer = `${pick(producerWords)} ${String(index % 250).padStart(3, "0")}`;
    const name = `Vi de Mostra ${String(index).padStart(4, "0")}`;
    const nonVintage = next() < 0.03;
    const created = past(6 * 365);
    const updated = Math.min(profileNow, created + Math.floor(next() * 400 * day));
    const deleted = next() < 0.01;
    const wineId = id("W", index);
    wines.push({ created, deleted, id: wineId, updated });
    wineRows.push([
      wineId,
      space,
      name,
      normalize(name),
      producer,
      normalize(producer),
      nonVintage ? null : between(1995, 2024),
      nonVintage ? 1 : 0,
      pick(types),
      country,
      country,
      region,
      normalize(region),
      "confirmed",
      user,
      user,
      1,
      iso(created),
      iso(updated),
      deleted ? iso(updated) : null,
    ]);
    const blend = between(1, 3);
    for (let position = 0; position < blend; position += 1) {
      const grape = pick(grapes);
      grapeRows.push([
        id("G", index * 4 + position),
        space,
        wineId,
        null,
        grape,
        normalize(grape),
        blend === 1 ? 100_000 : null,
        position,
        iso(created),
        iso(created),
      ]);
    }
  }
  const living = wines.filter((wine) => !wine.deleted);

  // ---- Events -------------------------------------------------------------
  const sessionRows: (number | string | null)[][] = [];
  const sessionWineRows: (number | string | null)[][] = [];
  /** One tasting per wine poured at an event, written with the notes below. */
  const poured: { at: number; sessionWineId: string; wine: Wine }[] = [];
  let sessionWineIndex = 0;
  for (let index = 0; index < sizes.sessions; index += 1) {
    const starts = past(4 * 365);
    const sessionId = id("S", index);
    sessionRows.push([
      sessionId,
      space,
      `Cata de mostra ${index + 1}`,
      pick(["Home", "Club", "Bar", null]),
      iso(starts),
      iso(starts + 3 * 3_600_000),
      "completed",
      0,
      user,
      1,
      iso(starts),
      iso(starts),
    ]);
    const flight = between(4, 8);
    for (let position = 0; position < flight; position += 1) {
      const wine = pick(living);
      const sessionWineId = id("X", sessionWineIndex);
      sessionWineIndex += 1;
      sessionWineRows.push([
        sessionWineId,
        space,
        sessionId,
        wine.id,
        position,
        String.fromCharCode(65 + position),
        iso(starts),
        iso(starts),
      ]);
      poured.push({ at: starts + position * 600_000, sessionWineId, wine });
    }
  }

  // ---- Tastings -----------------------------------------------------------
  type Figures = { count: number; last: string | null; scores: number[] };
  const figures = new Map<string, Figures>();
  const noteRows: (number | string | null)[][] = [];
  const note = (wine: Wine, at: number, sessionWineId: string | null) => {
    const draft = next() < 0.05;
    const deleted = next() < 0.02;
    const score = next() < 0.1 ? null : between(70, 98);
    const tastedAt = iso(at);
    noteRows.push([
      id("N", noteRows.length),
      space,
      wine.id,
      sessionWineId,
      user,
      next() < 0.8 ? "quick" : "deep",
      draft ? "draft" : "submitted",
      tastedAt,
      score,
      pick(["like", "like", "neutral", "dislike"]),
      pick(comments),
      1,
      tastedAt,
      tastedAt,
      deleted ? tastedAt : null,
    ]);
    if (deleted) return;
    const own = figures.get(wine.id) ?? { count: 0, last: null, scores: [] };
    own.count += 1;
    if (own.last === null || tastedAt > own.last) own.last = tastedAt;
    if (!draft && score !== null) own.scores.push(score);
    figures.set(wine.id, own);
  };
  for (const wine of wines) {
    const roll = next();
    const times =
      roll < 0.25
        ? 0
        : roll < 0.6
          ? 1
          : roll < 0.8
            ? between(2, 3)
            : roll < 0.95
              ? between(4, 8)
              : between(9, 20);
    for (let time = 0; time < times; time += 1) {
      note(wine, wine.created + Math.floor(next() * (profileNow - wine.created)), null);
    }
  }
  for (const pour of poured) note(pour.wine, pour.at, pour.sessionWineId);

  // The wine's own figures, as `wine-figures.ts` derives them; the test checks
  // these against the notes, so the two cannot drift apart unnoticed.
  for (const row of wineRows) {
    const own = figures.get(row[0] as string);
    const average =
      own === undefined || own.scores.length === 0
        ? null
        : Math.round(own.scores.reduce((sum, score) => sum + score, 0) / own.scores.length);
    row.push(own?.count ?? 0, own?.last ?? null, average);
  }

  // ---- The cellar, the wishlist and prices --------------------------------
  const bottleRows: (number | string | null)[][] = [];
  for (let index = 0; index < sizes.bottles; index += 1) {
    const wine = living[Math.floor(Math.pow(next(), 2) * 700)]!;
    const acquired = past(5 * 365);
    const state = pick([
      "owned",
      "owned",
      "owned",
      "owned",
      "owned",
      "owned",
      "finished",
      "finished",
      "finished",
      "opened",
      "gifted",
    ]);
    const closed = acquired + Math.floor(next() * (profileNow - acquired));
    bottleRows.push([
      id("B", index),
      space,
      wine.id,
      user,
      state,
      pick(shelves),
      iso(acquired),
      state === "opened" || state === "finished" ? iso(closed) : null,
      state === "finished" ? iso(closed) : null,
      state === "gifted" ? iso(closed) : null,
      1,
      iso(acquired),
      iso(state === "owned" ? acquired : closed),
    ]);
  }
  const wishlistRows: (number | string | null)[][] = [];
  for (let index = 0; index < sizes.wishlist; index += 1) {
    const added = past(3 * 365);
    const priced = next() < 0.5;
    wishlistRows.push([
      id("H", index),
      space,
      // One item per wine, as the wishlist allows: the newest-written wines.
      living[living.length - 1 - index]!.id,
      user,
      "Recommended at a tasting",
      between(1, 3),
      priced ? between(900, 9_000) : null,
      priced ? "EUR" : null,
      pick([
        "active",
        "active",
        "active",
        "active",
        "active",
        "active",
        "active",
        "purchased",
        "purchased",
        "dismissed",
      ]),
      1,
      iso(added),
      iso(added),
    ]);
  }
  const priceRows: (number | string | null)[][] = [];
  const pricedWines = living.slice(0, 600);
  const pricedWine = pricedWines[0]!;
  for (let index = 0; index < sizes.prices; index += 1) {
    // A fifth of the prices go to one wine, as a wine watched for years does.
    const wine = index % 5 === 0 ? pricedWine : pick(pricedWines);
    const observed = iso(past(4 * 365));
    priceRows.push([
      id("P", index),
      space,
      wine.id,
      user,
      between(600, 12_000),
      "EUR",
      `Botiga de Mostra ${between(1, 40)}`,
      pick(["physical", "online", "unknown"]),
      pick(["yes", "no", "unknown"]),
      "merchant",
      observed,
      observed,
      1,
      observed,
      observed,
    ]);
  }

  let busiest = living[0]!.id;
  for (const [wineId, own] of figures) {
    if (own.count > (figures.get(busiest)?.count ?? 0)) busiest = wineId;
  }

  const statements = [
    ...inserts(
      "wine_records",
      [
        "id",
        "space_id",
        "display_name",
        "normalized_name",
        "producer_name",
        "normalized_producer_name",
        "vintage_year",
        "non_vintage",
        "wine_type",
        "country_code",
        "normalized_country_code",
        "region",
        "normalized_region",
        "identity_status",
        "created_by_user_id",
        "confirmed_by_user_id",
        "version",
        "created_at",
        "updated_at",
        "deleted_at",
        "note_count",
        "last_tasted_at",
        "score_100",
      ],
      wineRows,
    ),
    ...inserts(
      "wine_grapes",
      [
        "id",
        "space_id",
        "wine_id",
        "grape_code",
        "name_snapshot",
        "normalized_name",
        "percentage_milli",
        "position",
        "created_at",
        "updated_at",
      ],
      grapeRows,
    ),
    ...inserts(
      "tasting_sessions",
      [
        "id",
        "space_id",
        "name",
        "venue_text",
        "starts_at",
        "ends_at",
        "status",
        "blind",
        "created_by_user_id",
        "version",
        "created_at",
        "updated_at",
      ],
      sessionRows,
    ),
    ...inserts(
      "session_wines",
      [
        "id",
        "space_id",
        "session_id",
        "wine_id",
        "position",
        "serving_label",
        "created_at",
        "updated_at",
      ],
      sessionWineRows,
    ),
    ...inserts(
      "tasting_notes",
      [
        "id",
        "space_id",
        "wine_id",
        "session_wine_id",
        "author_user_id",
        "mode",
        "state",
        "tasted_at",
        "score_100",
        "sentiment",
        "comment",
        "version",
        "created_at",
        "updated_at",
        "deleted_at",
      ],
      noteRows,
    ),
    ...inserts(
      "bottles",
      [
        "id",
        "space_id",
        "wine_id",
        "created_by_user_id",
        "state",
        "storage_location_text",
        "acquired_at",
        "opened_at",
        "finished_at",
        "gifted_at",
        "version",
        "created_at",
        "updated_at",
      ],
      bottleRows,
    ),
    ...inserts(
      "wishlist_items",
      [
        "id",
        "space_id",
        "wine_id",
        "created_by_user_id",
        "reason",
        "priority",
        "target_amount_minor",
        "target_currency",
        "state",
        "version",
        "created_at",
        "updated_at",
      ],
      wishlistRows,
    ),
    ...inserts(
      "price_observations",
      [
        "id",
        "space_id",
        "wine_id",
        "observer_user_id",
        "amount_minor",
        "currency",
        "merchant_name",
        "channel",
        "vintage_match",
        "source_type",
        "observed_at",
        "retrieved_at",
        "version",
        "created_at",
        "updated_at",
      ],
      priceRows,
    ),
  ];

  return {
    counts: {
      bottles: bottleRows.length,
      events: sessionRows.length,
      grapes: grapeRows.length,
      prices: priceRows.length,
      tastings: noteRows.length,
      wines: wineRows.length,
      wishlist: wishlistRows.length,
    },
    landmarks: { busiestWineId: busiest, pricedWineId: pricedWine.id, sessionId: id("S", 0) },
    statements,
  };
}
