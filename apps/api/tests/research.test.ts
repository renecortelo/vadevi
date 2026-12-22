import {
  BootstrapResponseSchema,
  type CreateResearchJobRequest,
  CreateWineResponseSchema,
  type Fact,
  ResearchJobResponseSchema,
  WineFactsResponseSchema,
} from "@vadevi/contracts";
import type { ResearchPorts } from "@vadevi/domain";
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { ulid } from "ulid";
import { beforeAll, describe, expect, it } from "vitest";

import {
  createResearchJob,
  regenerateNarrative,
  regenerateTastingComparison,
} from "../src/repositories/research";
import { randomOpaqueToken } from "../src/security/opaque-token";
import type { FirebasePrincipal } from "../src/types";
import { emulatorIdToken } from "./fixtures/firebase-token";

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

const ownerUid = "firebase-emulator-user-phase-4-research-owner";
const ownerToken = emulatorIdToken({
  email: "research-owner@example.test",
  name: "Research Owner",
  sub: ownerUid,
});
const outsiderToken = emulatorIdToken({
  email: "research-outsider@example.test",
  name: "Research Outsider",
  sub: "firebase-emulator-user-phase-4-research-outsider",
});
const principal: FirebasePrincipal = {
  authTime: Math.floor(Date.now() / 1_000),
  emailVerified: true,
  displayName: "Research Owner",
  email: "research-owner@example.test",
  firebaseUid: ownerUid,
};

function headers(token: string, idempotencyKey?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    ...(idempotencyKey === undefined ? {} : { "Idempotency-Key": idempotencyKey }),
  };
}

async function bootstrap(token: string) {
  const response = await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status).toBe(200);
  return BootstrapResponseSchema.parse(await response.json());
}

async function createWine(spaceId: string) {
  const response = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
    body: JSON.stringify({
      barcode: "8410000000099",
      displayName: "Research Wine",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Synthetic Research Estate",
      vintageYear: 2022,
      wineType: "red",
    }),
    headers: headers(ownerToken, randomOpaqueToken()),
    method: "POST",
  });
  expect(response.status).toBe(201);
  return CreateWineResponseSchema.parse(await response.json()).data.wine;
}

async function createWineWithGrape(spaceId: string) {
  const response = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
    body: JSON.stringify({
      barcode: "8410000000099",
      displayName: "Research Wine",
      grapes: [{ name: "Tempranillo", percentage: 100 }],
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Synthetic Research Estate",
      vintageYear: 2022,
      wineType: "red",
    }),
    headers: headers(ownerToken, randomOpaqueToken()),
    method: "POST",
  });
  expect(response.status).toBe(201);
  return CreateWineResponseSchema.parse(await response.json()).data.wine;
}

describe("bounded wine research jobs", () => {
  it("degrades explicitly with providers disabled and protects the job from outsiders", async () => {
    const owner = await bootstrap(ownerToken);
    await bootstrap(outsiderToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWine(spaceId);
    const key = randomOpaqueToken();
    const request = () =>
      SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/research-jobs`, {
        body: JSON.stringify({ locale: "en", topics: ["identity", "producer"] }),
        headers: headers(ownerToken, key),
        method: "POST",
      });

    const firstResponse = await request();
    const first = ResearchJobResponseSchema.parse(await firstResponse.json());
    expect(firstResponse.status).toBe(201);
    expect(first.data).toMatchObject({
      attempts: [],
      factIds: [],
      providerMode: "none",
      sourceIds: [],
      status: "degraded",
      warnings: expect.arrayContaining(["provider_disabled", "no_results"]),
    });

    const replay = await request();
    expect(replay.status).toBe(201);
    expect(replay.headers.get("Idempotency-Replayed")).toBe("true");
    expect(ResearchJobResponseSchema.parse(await replay.json()).data.id).toBe(first.data.id);

    const ownerRead = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/research-jobs/${first.data.id}`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    expect(ownerRead.status).toBe(200);
    const outsiderRead = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/research-jobs/${first.data.id}`,
      { headers: { Authorization: `Bearer ${outsiderToken}` } },
    );
    expect(outsiderRead.status).toBe(404);
  });

  it("persists enabled-provider output only as cited proposed facts and replays safely", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const retrievedAt = "2026-08-14T07:00:00.000Z";
    const source = {
      canonicalUrl: "https://www.wikidata.org/wiki/Q999",
      licenseIdentifier: "CC0-1.0",
      publisher: "Wikidata",
      retrievedAt,
      sourceType: "open_dataset" as const,
      title: "Tempranillo",
    };
    const ports: ResearchPorts = {
      knowledge: {
        research: async () => ({
          cached: false,
          data: [
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source,
              value: "color: tinta",
            },
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source,
              value: "origen: Espana",
            },
          ],
          status: "success",
        }),
        searchEntities: async () => ({
          cached: false,
          data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
          status: "success",
        }),
      },
      product: {
        lookupBarcode: async ({ barcode }) => ({
          cached: false,
          data: {
            barcode,
            brands: ["Synthetic Research Estate"],
            categories: ["en:wines"],
            countryTags: ["en:spain"],
            name: "Research Wine",
            provider: "open_food_facts",
            source: {
              canonicalUrl: `https://world.openfoodfacts.org/product/${barcode}`,
              licenseIdentifier: "ODbL-1.0",
              publisher: "Open Food Facts",
              retrievedAt,
              sourceType: "open_dataset",
              title: "Research Wine",
            },
            warnings: ["coverage_and_accuracy_uncertain"],
          },
          status: "success",
        }),
      },
      providerMode: "open_data",
    };
    const idempotencyKey = randomOpaqueToken();
    const request: CreateResearchJobRequest = {
      locale: "en",
      maxSources: 4,
      topics: ["identity", "grapes"],
    };
    const options = {
      idempotencyKey,
      ports,
      principal,
      request,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    };

    const first = await createResearchJob(env.DB, options);
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    expect(first).toMatchObject({ replayed: false, response: { data: { status: "completed" } } });
    expect(first.response.data.factIds).toHaveLength(3);
    expect(first.response.data.sourceIds).toHaveLength(2);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    expect(facts).toHaveLength(3);
    expect(facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          citations: [expect.objectContaining({ supportStrength: "direct" })],
          evidenceClass: "researched",
          status: "proposed",
          verifiedAt: null,
          verifiedByUserId: null,
        }),
      ]),
    );
    expect(facts.every((fact: Fact) => fact.citations[0]?.source.createdByProvider !== null)).toBe(
      true,
    );

    const replay = await createResearchJob(env.DB, {
      ...options,
      ports: { knowledge: null, product: null, providerMode: "none" },
      requestId: randomOpaqueToken(),
    });
    expect(replay).toMatchObject({
      kind: "success",
      replayed: true,
      response: { data: { id: first.response.data.id, status: "completed" } },
    });
    const counts = await env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM facts WHERE subject_id = ?) AS facts,
        (SELECT COUNT(*) FROM fact_citations citation
          JOIN facts fact ON fact.id = citation.fact_id WHERE fact.subject_id = ?) AS citations,
        (SELECT COUNT(*) FROM audit_events WHERE target_id = ? AND action = 'research.completed') AS audits`,
    )
      .bind(wine.id, wine.id, first.response.data.id)
      .first<{ audits: number; citations: number; facts: number }>();
    expect(counts).toEqual({ audits: 1, citations: 3, facts: 3 });
  });

  it("never asks Wikidata about the producer or the region", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWine(spaceId);
    const searchedSubjects: string[] = [];
    const ports: ResearchPorts = {
      knowledge: {
        research: async () => ({ cached: false, data: [], status: "success" }),
        searchEntities: async ({ subjectType }) => {
          searchedSubjects.push(subjectType);
          return { cached: false, data: [], status: "success" };
        },
      },
      product: null,
      providerMode: "open_data",
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "en",
        maxSources: 4,
        topics: ["producer", "region"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    // Producer and region name lookups caused the wrong-entity noise (a flower
    // genus for "Áster", a winery head office read as the wine's appellation),
    // so they are gone: only grapes are ever resolved through Wikidata.
    expect(searchedSubjects).toEqual([]);
  });

  it("adds the region's country and category from eAmbrosia, cited, without a network call", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: "Rioja Reserva",
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Bodega Ejemplo",
        region: "Rioja",
        vintageYear: 2019,
        wineType: "red",
      }),
      headers: headers(ownerToken, randomOpaqueToken()),
      method: "POST",
    });
    expect(created.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.json()).data.wine;
    // Knowledge port returns nothing, so any place fact can only come from the
    // offline eAmbrosia register — no network involved.
    const ports: ResearchPorts = {
      knowledge: {
        research: async () => ({ cached: false, data: [], status: "success" }),
        searchEntities: async () => ({ cached: false, data: [], status: "success" }),
      },
      product: null,
      providerMode: "open_data",
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "en",
        maxSources: 4,
        topics: ["region"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const country = facts.find((fact: Fact) => fact.predicate === "region.country");
    expect(country?.value).toBe("Spain");
    expect(country?.citations[0]?.source.publisher).toBe("eAmbrosia (European Commission)");
    expect(facts.some((fact: Fact) => fact.predicate === "region.classification")).toBe(true);
  });

  it("resolves the wine's grapes by name and researches them for highlights", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: "Varietal Red",
        grapes: [{ name: "Tempranillo", percentage: 100 }],
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Bodega Ejemplo",
        vintageYear: 2019,
        wineType: "red",
      }),
      headers: headers(ownerToken, randomOpaqueToken()),
      method: "POST",
    });
    expect(created.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.json()).data.wine;

    const searchedGrapes: string[] = [];
    const ports: ResearchPorts = {
      knowledge: {
        research: async ({ subjectType }) =>
          subjectType === "grape"
            ? {
                cached: false,
                data: [
                  {
                    confidenceMilli: 800,
                    predicate: "curiosity.highlight",
                    researchMethod: "wikidata.highlight.v1",
                    source: {
                      canonicalUrl: "https://www.wikidata.org/wiki/Q1122",
                      licenseIdentifier: "CC0-1.0",
                      publisher: "Wikidata",
                      retrievedAt: "2026-08-14T07:00:00.000Z",
                      sourceType: "open_dataset",
                      title: "Tempranillo",
                    },
                    value: "color: tinta",
                  },
                ],
                status: "success",
              }
            : { cached: false, data: [], status: "success" },
        searchEntities: async ({ subjectType, term }) => {
          if (subjectType === "grape") {
            searchedGrapes.push(term);
            return {
              cached: false,
              data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
              status: "success",
            };
          }
          return { cached: false, data: [], status: "success" };
        },
      },
      product: null,
      providerMode: "open_data",
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "en",
        maxSources: 4,
        topics: ["grapes"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    expect(searchedGrapes).toEqual(["Tempranillo"]);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const highlight = facts.find((fact: Fact) => fact.predicate === "curiosity.highlight");
    expect(highlight?.value).toBe("color: tinta");
  });

  it("proposes a discarded claim again when the reader researches from scratch", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const source = {
      canonicalUrl: "https://www.wikidata.org/wiki/Q1122",
      licenseIdentifier: "CC0-1.0",
      publisher: "Wikidata",
      retrievedAt: "2026-08-23T10:00:00.000Z",
      sourceType: "open_dataset" as const,
      title: "Tempranillo",
    };
    const ports: ResearchPorts = {
      knowledge: {
        research: async () => ({
          cached: false,
          data: [
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source,
              value: "color: tinta",
            },
          ],
          status: "success",
        }),
        searchEntities: async () => ({
          cached: false,
          data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
          status: "success",
        }),
      },
      product: null,
      providerMode: "open_data",
    };
    const request: CreateResearchJobRequest = {
      locale: "es",
      maxSources: 4,
      topics: ["grapes"],
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    const factId = first.response.data.factIds[0]!;

    const rejected = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/facts/${factId}/reject`,
      {
        body: JSON.stringify({ version: 1 }),
        headers: headers(ownerToken),
        method: "POST",
      },
    );
    expect(rejected.status).toBe(200);

    // Researching again is a fresh start: the discarded claim is proposed once
    // more, rather than counted while staying invisible on the screen.
    const second = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(second.kind).toBe("success");
    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const revived = facts.find((fact: Fact) => fact.id === factId);
    expect(revived?.status).toBe("proposed");
  });

  it("rewrites the narrative from the facts that are still live", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const source = {
      canonicalUrl: "https://www.wikidata.org/wiki/Q1122",
      licenseIdentifier: "CC0-1.0",
      publisher: "Wikidata",
      retrievedAt: "2026-08-23T10:00:00.000Z",
      sourceType: "open_dataset" as const,
      title: "Tempranillo",
    };
    const ports: ResearchPorts = {
      knowledge: {
        research: async () => ({
          cached: false,
          data: [
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source,
              value: "color: tinta",
            },
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source,
              value: "origen: Espana",
            },
          ],
          status: "success",
        }),
        searchEntities: async () => ({
          cached: false,
          data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
          status: "success",
        }),
      },
      product: null,
      providerMode: "open_data",
    };
    const job = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "es",
        maxSources: 4,
        topics: ["grapes"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(job.kind).toBe("success");

    let writtenFrom: string[] = [];
    const outcome = await regenerateNarrative(env.DB, {
      locale: "es",
      narrative: {
        compare: async () => null,
        compose: async ({ statements }) => {
          writtenFrom = statements;
          return "Un tinto de Tempranillo, de origen español.";
        },
      },
      principal,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(outcome).toBe("ok");
    // Written from the live highlights, with no trip back out to the sources.
    expect(writtenFrom).toEqual(["color: tinta", "origen: Espana"]);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const summaries = facts.filter(
      (fact: Fact) => fact.predicate === "research.summary" && fact.status !== "retired",
    );
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.value).toBe("Un tinto de Tempranillo, de origen español.");
    expect(summaries[0]?.citations.length).toBeGreaterThan(0);
  });

  it("writes a narrative from web material when there is no encyclopedia summary", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: "El Espino",
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Bodega Pequena",
        vintageYear: 2020,
        wineType: "red",
      }),
      headers: headers(ownerToken, randomOpaqueToken()),
      method: "POST",
    });
    expect(created.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.json()).data.wine;

    let composedFrom: string[] = [];
    const ports: ResearchPorts = {
      knowledge: null,
      narrative: {
        compare: async () => null,
        compose: async ({ statements }) => {
          composedFrom = statements;
          return "El Espino es un tinto de una bodega familiar.";
        },
      },
      product: null,
      providerMode: "open_data",
      webSearch: {
        search: async () => ({
          cached: false,
          data: [
            {
              snippet: "El Espino proviene de una bodega familiar.",
              source: {
                canonicalUrl: "https://example-winery.test/el-espino-sin-wiki",
                publisher: "example-winery.test",
                retrievedAt: "2026-08-23T10:00:00.000Z",
                sourceType: "other_web",
                title: "El Espino sin wiki",
              },
              title: "El Espino sin wiki",
            },
          ],
          status: "success",
        }),
      },
    };
    const job = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "es",
        maxSources: 4,
        topics: ["identity"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(job.kind).toBe("success");
    expect(composedFrom).toEqual(["El Espino proviene de una bodega familiar."]);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const summary = facts.find((fact: Fact) => fact.predicate === "research.summary");
    // A wine with no encyclopedia article still gets a paragraph, cited to the
    // web source the material came from.
    expect(summary?.value).toBe("El Espino es un tinto de una bodega familiar.");
    expect(summary?.citations[0]?.source.canonicalUrl).toBe(
      "https://example-winery.test/el-espino-sin-wiki",
    );
  });

  it("falls back to the grape for pairing when the wine itself yields none", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId); // Tempranillo

    const queries: string[] = [];
    const ports: ResearchPorts = {
      knowledge: null,
      product: null,
      providerMode: "open_data",
      webSearch: {
        search: async ({ query }) => {
          queries.push(query);
          // The wine itself and the general search find nothing; only the grape's
          // pairing query returns anything, which is the honest fallback.
          if (!query.includes("Tempranillo")) {
            return { cached: false, data: [], status: "success" };
          }
          return {
            cached: false,
            data: [
              {
                snippet: "Tempranillo suits grilled lamb and aged cheeses.",
                source: {
                  canonicalUrl: "https://example-grape.test/tempranillo-food",
                  publisher: "example-grape.test",
                  retrievedAt: "2026-08-24T10:00:00.000Z",
                  sourceType: "other_web",
                  title: "Tempranillo pairings",
                },
                title: "Tempranillo pairings",
              },
            ],
            status: "success",
          };
        },
      },
    };
    const job = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: { locale: "en", maxSources: 4, topics: ["identity", "grapes"] },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(job.kind).toBe("success");
    // The wine pairing query ran and found nothing, so the grape was asked.
    expect(
      queries.some((query) => query.endsWith("food pairing") && !query.includes("Tempranillo")),
    ).toBe(true);
    expect(queries).toContain("Tempranillo wine food pairing");

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const pairing = facts.find((fact: Fact) => fact.predicate === "pairing.note");
    expect(pairing?.value).toBe("Tempranillo suits grilled lamb and aged cheeses.");
  });

  it("replaces its own earlier harvest when the wording of a fact changes", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const source = {
      canonicalUrl: "https://www.wikidata.org/wiki/Q1122",
      licenseIdentifier: "CC0-1.0",
      publisher: "Wikidata",
      retrievedAt: "2026-08-24T10:00:00.000Z",
      sourceType: "open_dataset" as const,
      title: "Tempranillo",
    };
    const portsFor = (value: string): ResearchPorts => ({
      knowledge: {
        research: async () => ({
          cached: false,
          data: [
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source,
              value,
            },
          ],
          status: "success",
        }),
        searchEntities: async () => ({
          cached: false,
          data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
          status: "success",
        }),
      },
      product: null,
      providerMode: "open_data",
    });
    const request: CreateResearchJobRequest = {
      locale: "es",
      maxSources: 4,
      topics: ["grapes"],
    };

    // The first run stores the old wording.
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports: portsFor("color: tinta"),
      principal,
      request,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");

    // The second run returns the same fact worded better; the old one must go
    // rather than sit on screen beside it.
    const second = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports: portsFor("Tempranillo · color: tinta"),
      principal,
      request,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(second.kind).toBe("success");

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const live = facts.filter(
      (fact: Fact) => fact.predicate === "curiosity.highlight" && fact.status !== "retired",
    );
    expect(live.map((fact: Fact) => fact.value)).toEqual(["Tempranillo · color: tinta"]);
  });

  it("does not research a grape name that matches something other than a grape", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: "Varietal Red",
        grapes: [{ name: "Garnacha", percentage: 100 }],
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Bodega Ejemplo",
        vintageYear: 2019,
        wineType: "red",
      }),
      headers: headers(ownerToken, randomOpaqueToken()),
      method: "POST",
    });
    expect(created.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.json()).data.wine;

    const researchedIds: string[] = [];
    const ports: ResearchPorts = {
      knowledge: {
        research: async ({ entityId }) => {
          researchedIds.push(entityId);
          return { cached: false, data: [], status: "success" };
        },
        // "Garnacha" is also a Mexican antojito; the label matches exactly but the
        // description never says grape, so it must not be attached to the wine.
        searchEntities: async () => ({
          cached: false,
          data: [
            { description: "Mexican dish made of fried tortilla", id: "Q77", label: "Garnacha" },
          ],
          status: "success",
        }),
      },
      product: null,
      providerMode: "open_data",
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "es",
        maxSources: 4,
        topics: ["grapes"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    expect(researchedIds).toEqual([]);
    expect(first.response.data.factIds).toHaveLength(0);
  });

  it("brings cited open-web snippets when a search provider is configured", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: "El Espino",
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Áster",
        vintageYear: 2020,
        wineType: "red",
      }),
      headers: headers(ownerToken, randomOpaqueToken()),
      method: "POST",
    });
    expect(created.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.json()).data.wine;

    const queries: string[] = [];
    const ports: ResearchPorts = {
      knowledge: null,
      product: null,
      providerMode: "open_data",
      webSearch: {
        search: async ({ query }) => {
          queries.push(query);
          return {
            cached: false,
            data: [
              {
                snippet: "El Espino es un tinto de la bodega Áster en Ribera del Duero.",
                source: {
                  canonicalUrl: "https://example-winery.test/el-espino",
                  publisher: "example-winery.test",
                  retrievedAt: "2026-08-22T10:00:00.000Z",
                  sourceType: "other_web",
                  title: "El Espino — Áster",
                },
                title: "El Espino — Áster",
              },
            ],
            status: "success",
          };
        },
      },
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "es",
        maxSources: 4,
        topics: ["identity"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    // The general search, then a second one for what to eat with this bottle.
    expect(queries).toEqual(["Áster El Espino", "Áster El Espino food pairing"]);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const note = facts.find((fact: Fact) => fact.predicate === "curiosity.note");
    expect(note?.value).toBe("El Espino es un tinto de la bodega Áster en Ribera del Duero.");
    expect(note?.citations[0]?.source.sourceType).toBe("other_web");
    expect(note?.citations[0]?.source.canonicalUrl).toBe("https://example-winery.test/el-espino");
    // The pairing search stores its own cited note, ready for Vicenç.
    const pairing = facts.find((fact: Fact) => fact.predicate === "pairing.note");
    expect(pairing?.value).toBe("El Espino es un tinto de la bodega Áster en Ribera del Duero.");
    expect(pairing?.citations[0]?.source.canonicalUrl).toBe(
      "https://example-winery.test/el-espino",
    );
  });

  it("translates web snippets into the reader's locale when a translator is present", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      body: JSON.stringify({
        displayName: "El Espino",
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Áster",
        vintageYear: 2020,
        wineType: "red",
      }),
      headers: headers(ownerToken, randomOpaqueToken()),
      method: "POST",
    });
    expect(created.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.json()).data.wine;

    let asked: string[] = [];
    const ports: ResearchPorts = {
      knowledge: null,
      product: null,
      providerMode: "open_data",
      translation: {
        // The batch carries the note's page title and its snippet, in order.
        translate: async ({ texts }) => {
          asked = texts;
          return ["El Espino — Áster", "El Espino es un tinto de Bodegas Áster."];
        },
      },
      webSearch: {
        // The pairing search finds nothing here, so the one note is the whole
        // batch — the pairing note's own translation is covered elsewhere.
        search: async ({ query }) => ({
          cached: false,
          data: query.includes("pairing")
            ? []
            : [
                {
                  snippet: "El Espino is a red from Bodegas Áster.",
                  source: {
                    canonicalUrl: "https://example-winery.test/el-espino",
                    publisher: "example-winery.test",
                    retrievedAt: "2026-08-23T10:00:00.000Z",
                    sourceType: "other_web",
                    title: "El Espino red wine",
                  },
                  title: "El Espino red wine",
                },
              ],
          status: "success",
        }),
      },
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "es",
        maxSources: 4,
        topics: ["identity"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    expect(asked).toEqual(["El Espino red wine", "El Espino is a red from Bodegas Áster."]);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const note = facts.find((fact: Fact) => fact.predicate === "curiosity.note");
    expect(note?.value).toBe("El Espino es un tinto de Bodegas Áster.");
    // The page title used as the card heading is translated too.
    expect(note?.citations[0]?.source.title).toBe("El Espino — Áster");
    // And the card says a model translated it.
    expect(note?.researchMethod).toBe("web_search.v1+translated");
    expect(note?.modelText).toBe("translated");
  });

  it("composes the research summary from the summary and highlights when AI is on", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const wikipedia = {
      canonicalUrl: "https://es.wikipedia.org/wiki/Bodegas_Aster",
      licenseIdentifier: "CC-BY-SA-4.0",
      publisher: "Wikipedia",
      retrievedAt: "2026-08-23T10:00:00.000Z",
      sourceType: "open_dataset" as const,
      title: "Bodegas Áster",
    };
    const wikidata = {
      canonicalUrl: "https://www.wikidata.org/wiki/Q999",
      licenseIdentifier: "CC0-1.0",
      publisher: "Wikidata",
      retrievedAt: "2026-08-23T10:00:00.000Z",
      sourceType: "open_dataset" as const,
      title: "Bodegas Áster",
    };
    let composedFrom: string[] = [];
    const ports: ResearchPorts = {
      knowledge: {
        research: async () => ({
          cached: false,
          data: [
            {
              confidenceMilli: 700,
              predicate: "research.summary",
              researchMethod: "wikipedia.summary.v1",
              source: wikipedia,
              value: "Aster is a winery in the Ribera del Duero region.",
            },
            {
              confidenceMilli: 800,
              predicate: "curiosity.highlight",
              researchMethod: "wikidata.highlight.v1",
              source: wikidata,
              value: "Fundación: 1870",
            },
          ],
          status: "success",
        }),
        searchEntities: async () => ({
          cached: false,
          data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
          status: "success",
        }),
      },
      narrative: {
        compare: async () => null,
        compose: async ({ statements }) => {
          composedFrom = statements;
          return "Bodegas Áster, fundada en 1870, elabora en la Ribera del Duero.";
        },
      },
      product: null,
      providerMode: "open_data",
    };
    const first = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports,
      principal,
      request: {
        locale: "es",
        maxSources: 4,
        topics: ["grapes"],
      },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") throw new Error("Expected a completed research job.");
    // The model was given the raw summary plus the highlight to weave.
    expect(composedFrom).toEqual([
      "Aster is a winery in the Ribera del Duero region.",
      "Fundación: 1870",
    ]);

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const summary = facts.find((fact: Fact) => fact.predicate === "research.summary");
    expect(summary?.value).toBe("Bodegas Áster, fundada en 1870, elabora en la Ribera del Duero.");
    // Still cited to Wikipedia — the narrative only rephrases cited material.
    expect(summary?.citations[0]?.source.publisher).toBe("Wikipedia");
    // But the method says a model wrote it, and the fact carries the label.
    expect(summary?.researchMethod).toBe("wikipedia.summary.composed.v1");
    expect(summary?.modelText).toBe("composed");
  });

  it("sets the tasting against the sources, for its author alone or named for the group", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const source = {
      canonicalUrl: "https://www.wikidata.org/wiki/Q1122",
      licenseIdentifier: "CC0-1.0",
      publisher: "Wikidata",
      retrievedAt: "2026-08-23T10:00:00.000Z",
      sourceType: "open_dataset" as const,
      title: "Tempranillo",
    };
    const job = await createResearchJob(env.DB, {
      idempotencyKey: randomOpaqueToken(),
      ports: {
        knowledge: {
          research: async () => ({
            cached: false,
            data: [
              {
                confidenceMilli: 800,
                predicate: "curiosity.highlight",
                researchMethod: "wikidata.highlight.v1",
                source,
                value: "Tempranillo · country of origin: Spain",
              },
              {
                confidenceMilli: 400,
                predicate: "curiosity.note",
                researchMethod: "web_search.v1",
                source,
                value: "The producer describes it as ripe and full-bodied.",
              },
            ],
            status: "success",
          }),
          searchEntities: async () => ({
            cached: false,
            data: [{ description: "a grape variety", id: "Q1122", label: "Tempranillo" }],
            status: "success",
          }),
        },
        product: null,
        providerMode: "open_data",
      },
      principal,
      request: { locale: "es", maxSources: 4, topics: ["grapes"] as const },
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(job.kind).toBe("success");

    // The reader's own note, alone in their Space: the paragraph is theirs.
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO tasting_notes
        (id, space_id, wine_id, author_user_id, mode, state, tasted_at, score_100, comment,
         version, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'quick', 'submitted', ?, 84, ?, 1, ?, ?)`,
    )
      .bind(
        ulid(),
        spaceId,
        wine.id,
        owner.data.user.id,
        now,
        "Me pareció más ligero de lo que esperaba.",
        now,
        now,
      )
      .run();

    let sawAudience: string | null = null;
    let sawSources: string[] = [];
    let sawTasting: string[] = [];
    const compareFor = () =>
      regenerateTastingComparison(env.DB, {
        locale: "es",
        narrative: {
          compare: async ({ audience, sources, tasting }) => {
            sawAudience = audience;
            sawSources = sources;
            sawTasting = tasting;
            return "Lo encontraron más ligero; el productor lo describe maduro y con cuerpo.";
          },
          compose: async () => null,
        },
        principal,
        requestId: randomOpaqueToken(),
        spaceId,
        wineId: wine.id,
      });
    expect(await compareFor()).toBe("ok");
    expect(sawAudience).toBe("reader");
    expect(sawSources).toContain("The producer describes it as ripe and full-bodied.");
    // A data point — a country, a founding year — is not something a tasting
    // can be set against, and it used to reach the paragraph anyway.
    expect(sawSources).not.toContain("Tempranillo · country of origin: Spain");
    expect(sawTasting).toHaveLength(1);
    expect(sawTasting[0]).toMatch(/^The reader's own tasting/);
    expect(sawTasting[0]).toContain("Me pareció más ligero");

    // A co-member joins, with a note of their own: now everyone reads the
    // paragraph, so it is written for the group.
    const peerId = ulid();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (
          id, firebase_uid, email_normalized, display_name, avatar_url, preferred_locale,
          active_space_id, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, 'Ana', NULL, 'es', NULL, ?, ?, NULL)`,
      ).bind(
        peerId,
        `firebase-emulator-user-peer-${peerId}`,
        `peer-${peerId}@example.test`,
        now,
        now,
      ),
      env.DB.prepare(
        `INSERT INTO space_memberships (
          space_id, user_id, role, status, joined_at, removed_at, version, created_at, updated_at
        ) VALUES (?, ?, 'member', 'active', ?, NULL, 1, ?, ?)`,
      ).bind(spaceId, peerId, now, now, now),
      env.DB.prepare(
        `INSERT INTO tasting_notes
          (id, space_id, wine_id, author_user_id, mode, state, tasted_at, score_100, comment,
           version, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'quick', 'submitted', ?, 91, ?, 1, ?, ?)`,
      ).bind(ulid(), spaceId, wine.id, peerId, now, "ANA_PRIVATE_PROSE about plums", now, now),
    ]);
    expect(await compareFor()).toBe("ok");
    expect(sawAudience).toBe("group");
    const tastingText = sawTasting.join(" || ");
    // Scores travel, by name; nobody's prose does — not even the asker's,
    // since everyone reads the paragraph.
    expect(tastingText).toContain("Ana rated it 91");
    expect(tastingText).toContain("rated it 84");
    expect(tastingText).not.toContain("ANA_PRIVATE_PROSE");
    expect(tastingText).not.toContain("Me pareció más ligero");
    // Nobody is "the reader": each tasting is someone's, by name.
    expect(sawTasting.every((line) => line.startsWith("Tasting by "))).toBe(true);
    expect(tastingText).not.toContain("you rated");

    const factsResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}/facts`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const facts = WineFactsResponseSchema.parse(await factsResponse.json()).data.facts;
    const comparisons = facts.filter(
      (fact: Fact) => fact.predicate === "tasting.comparison" && fact.status !== "retired",
    );
    expect(comparisons).toHaveLength(1);
    expect(comparisons[0]?.evidenceClass).toBe("inferred");
    expect(comparisons[0]?.citations.length).toBeGreaterThan(0);
  });

  it("writes no comparison when the wine has been researched but never tasted", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const wine = await createWineWithGrape(spaceId);
    const outcome = await regenerateTastingComparison(env.DB, {
      locale: "es",
      narrative: {
        compare: async () => {
          throw new Error("The model must not be called with one side missing.");
        },
        compose: async () => null,
      },
      principal,
      requestId: randomOpaqueToken(),
      spaceId,
      wineId: wine.id,
    });
    expect(outcome).toBe("no_material");
  });
});
