import {
  BootstrapResponseSchema,
  CreateWineResponseSchema,
  type WineSummary,
  WineMemoryResponseSchema,
} from "@vadevi/contracts";
import {
  compareListedWines,
  type WineListFilters,
  type WineListSort,
  wineListMatcher,
} from "@vadevi/domain";
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { ulid } from "ulid";
import { beforeAll, describe, expect, it } from "vitest";

import { randomOpaqueToken } from "../src/security/opaque-token";
import { emulatorIdToken } from "./fixtures/firebase-token";

/**
 * The device's copy of the list answers as the server does (D-03).
 *
 * The same wines are asked for twice: from the API, which filters and orders
 * in SQL, and from the whole list filtered and ordered by the shared rules
 * the offline screen uses. Each filter, and each order, must give the same
 * wines in the same places. The wines are chosen for the edges the two used
 * to disagree on: no vintage, no country, no score, no grapes, accents.
 */
const token = emulatorIdToken({
  email: "filter-parity@example.test",
  sub: "firebase-emulator-user-filter-parity",
});
const reading = { Authorization: `Bearer ${token}` };
const writing = () => ({
  ...reading,
  "Content-Type": "application/json",
  "Idempotency-Key": randomOpaqueToken(),
});

let spaceId = "";

async function createWine(body: Record<string, unknown>): Promise<string> {
  const response = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
    body: JSON.stringify({ identityStatus: "confirmed", ...body }),
    headers: writing(),
    method: "POST",
  });
  expect(response.status, JSON.stringify(body)).toBe(201);
  return CreateWineResponseSchema.parse(await response.json()).data.wine.id;
}

async function taste(wineId: string, score100: number, tastedAt: string) {
  const response = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/tasting-notes`, {
    body: JSON.stringify({
      mode: "quick",
      score100,
      sentiment: "like",
      state: "submitted",
      tastedAt,
      wineId,
    }),
    headers: writing(),
    method: "POST",
  });
  expect(response.status).toBe(201);
}

/** A photograph ready to show, as an upload would leave it. */
async function readyPhotograph(ownerId: string): Promise<string> {
  const id = ulid();
  await env.DB.prepare(
    `INSERT INTO media_assets (
      id, space_id, owner_user_id, kind, r2_key, mime_type, byte_size, sha256,
      width, height, processing_status, expires_at, created_at, updated_at, deleted_at
    ) VALUES (?, ?, ?, 'label', ?, 'image/jpeg', 3, 'synthetic-hash', 10, 10, 'ready',
      '2030-01-01T00:00:00.000Z', '2026-08-14T00:00:00.000Z', '2026-08-14T00:00:00.000Z', NULL)`,
  )
    .bind(id, spaceId, ownerId, `private/${id}`)
    .run();
  return id;
}

async function serverList(query: Record<string, string>): Promise<string[]> {
  const parameters = new URLSearchParams({ limit: "100", ...query });
  const response = await SELF.fetch(
    `https://vadevi.test/api/v1/spaces/${spaceId}/wines?${parameters}`,
    { headers: reading },
  );
  expect(response.status, parameters.toString()).toBe(200);
  const page = WineMemoryResponseSchema.parse(await response.json());
  expect(page.page.nextCursor).toBeNull();
  return page.data.map((wine) => wine.id);
}

let everything: WineSummary[] = [];

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  const bootstrap = BootstrapResponseSchema.parse(
    await (
      await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", { headers: reading })
    ).json(),
  );
  spaceId = bootstrap.data.user.activeSpaceId;

  const reserva = await createWine({
    countryCode: "ES",
    displayName: "Reserva",
    grapes: [{ name: "Tempranillo" }, { name: "Graciano" }],
    nonVintage: false,
    producerName: "Bodegas Ábalos",
    region: "Rioja Alta",
    vintageYear: 2015,
    wineType: "red",
  });
  await taste(reserva, 91, "2026-03-01T20:00:00.000Z");
  await createWine({
    countryCode: "FR",
    displayName: "Côte de Beaune Blanc",
    grapes: [{ name: "Chardonnay" }],
    nonVintage: true,
    producerName: "Domaine Énée",
    region: "Côte de Beaune",
    wineType: "white",
  });
  const negre = await createWine({
    countryCode: "ES",
    displayName: "Negre",
    nonVintage: false,
    producerName: "Celler Mar",
    vintageYear: 2020,
    wineType: "red",
  });
  await taste(negre, 78, "2026-05-10T20:00:00.000Z");
  await createWine({
    displayName: "Rosé de Provence",
    grapes: [{ name: "Grenache" }, { name: "Cinsault" }],
    mediaId: await readyPhotograph(bootstrap.data.user.id),
    nonVintage: false,
    producerName: "Château Lumière",
    region: "Provence",
    vintageYear: 2010,
    wineType: "rose",
  });
  const prosecco = await createWine({
    countryCode: "IT",
    displayName: "Prosecco Brut",
    nonVintage: true,
    producerName: "Cantina Bolle",
    wineType: "sparkling",
  });
  await taste(prosecco, 85, "2026-01-15T20:00:00.000Z");
  await createWine({
    countryCode: "ES",
    displayName: "Garnatxa Blanca",
    grapes: [{ name: "Garnacha Blanca" }],
    identityStatus: "draft",
    nonVintage: false,
    producerName: "Celler Mar",
    region: "Terra Alta",
    vintageYear: 2022,
    wineType: "white",
  });

  const response = await SELF.fetch(
    `https://vadevi.test/api/v1/spaces/${spaceId}/wines?limit=100`,
    { headers: reading },
  );
  everything = WineMemoryResponseSchema.parse(await response.json()).data;
  expect(everything).toHaveLength(6);
});

const cases: [string, Record<string, string>, WineListFilters][] = [
  ["no filter", {}, {}],
  ["type", { wineType: "red" }, { wineType: "red" }],
  ["country, any case", { countryCode: "es" }, { countryCode: "es" }],
  ["region, without its accent", { region: "cote" }, { region: "cote" }],
  ["region, part of a word", { region: "alta" }, { region: "alta" }],
  ["grape, part of a name", { grape: "garna" }, { grape: "garna" }],
  ["grape, accent and case", { grape: "GRÉNACHE" }, { grape: "GRÉNACHE" }],
  ["vintage from", { vintageFrom: "2015" }, { vintageFrom: 2015 }],
  ["vintage up to: no undated wine", { vintageTo: "2016" }, { vintageTo: 2016 }],
  [
    "vintage between",
    { vintageFrom: "2011", vintageTo: "2020" },
    { vintageFrom: 2011, vintageTo: 2020 },
  ],
  ["score from: no unscored wine", { minScore: "80" }, { minScore: 80 }],
  ["score up to: no unscored wine", { maxScore: "86" }, { maxScore: 86 }],
  ["with a photograph", { hasMedia: "true" }, { hasMedia: "true" }],
  ["without a photograph", { hasMedia: "false" }, { hasMedia: "false" }],
  ["search, producer", { query: "celler" }, { query: "celler" }],
  ["search, producer and name", { query: "mar negre" }, { query: "mar negre" }],
  ["search, accent", { query: "lumiere" }, { query: "lumiere" }],
  ["identity", { identityStatus: "draft" }, { identityStatus: "draft" }],
  [
    "several at once",
    { countryCode: "ES", grape: "a", wineType: "white" },
    { countryCode: "ES", grape: "a", wineType: "white" },
  ],
];

describe("the device's copy and the server list the same wines", () => {
  for (const [name, query, filters] of cases) {
    it(name, async () => {
      const { matches, unapplied } = wineListMatcher(filters);
      expect(unapplied).toEqual([]);
      const copy = everything
        .filter(matches)
        .sort(compareListedWines("recent"))
        .map((wine) => wine.id);
      expect(copy).toEqual(await serverList({ ...query, sort: "recent" }));
    });
  }

  for (const sort of ["recent", "name", "score", "tasted"] as WineListSort[]) {
    it(`in the same order, by ${sort}`, async () => {
      const copy = [...everything].sort(compareListedWines(sort)).map((wine) => wine.id);
      expect(copy).toEqual(await serverList({ sort }));
    });
  }

  it("names what it cannot decide instead of letting it through", () => {
    expect(
      wineListMatcher({ hue: "ruby", sentiment: "like", tastedFrom: "2026-01-01" }).unapplied,
    ).toEqual(["hue", "sentiment", "tastedFrom"]);
  });

  it("orders a copy saved before `updatedAt` was sent by when the wine was made", () => {
    const old = everything.map((wine) => {
      const copy: Partial<Pick<WineSummary, "updatedAt">> & Omit<WineSummary, "updatedAt"> = {
        ...wine,
      };
      delete copy.updatedAt;
      return copy;
    });
    expect(everything.every((wine) => typeof wine.updatedAt === "string")).toBe(true);
    const byCreation = [...everything]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .map((wine) => wine.id);
    // Nothing above was edited after it was made, so the two orders agree.
    expect([...old].sort(compareListedWines("recent")).map((wine) => wine.id)).toEqual(byCreation);
  });
});
