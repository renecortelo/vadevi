import type { AssistantLanguageStatement } from "@vadevi/domain";
import { BootstrapResponseSchema } from "@vadevi/contracts";
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";

import { librarySql } from "../../../scripts/kb/library-sql";
import { runDeterministicAssistantTurn } from "../src/repositories/assistant";
import { randomOpaqueToken } from "../src/security/opaque-token";
import { emulatorIdToken } from "./fixtures/firebase-token";

/**
 * Vicenç and the wine library: a question that names a grape gets that
 * grape's card as evidence — the sourced values as researched and cited, the
 * pairing rules' suggestion as inferred — and the answer links the card.
 */
const grape = {
  acidity: "low" as const,
  aromas: ["plum", "tobacco"],
  body: "high" as const,
  color: "red" as const,
  evidence: [{ field: "aromas", quote: "aromas can include plum, tobacco", value: "plum" }],
  id: "tempranillo",
  names: { en: "Tempranillo", es: "Tempranillo" },
  origin: "ES",
  pairings: [],
  prominence: 31,
  regions: [{ country: "ES", name: "Rioja" }],
  styles: [],
  summaries: {
    en: {
      text: "Tempranillo is a black grape variety.",
      url: "https://en.wikipedia.org/wiki/Tempranillo",
    },
  },
  synonyms: [{ name: "Ull de Llebre", source: "article" as const }],
  tannin: null,
  alcohol: null,
  sweetness: null,
  wikidataId: "Q519874",
  wikipediaUrl: "https://en.wikipedia.org/wiki/Tempranillo",
};

// A grape whose body is said of one place's wine, read from a paper.
const furmint = {
  ...grape,
  acidity: null,
  alcohol: "high" as const,
  aromas: ["plum"],
  body: "high" as const,
  evidence: [
    // Two sources that disagree on its acidity: no value, and it says so.
    {
      basis: "disputed" as const,
      field: "acidity",
      quote: "",
      sourceUrl: "https://en.wikipedia.org/wiki/Furmint",
      value: "high",
    },
    {
      basis: "disputed" as const,
      field: "acidity",
      quote: "",
      sourceUrl: "https://example.org/furmint-medium",
      value: "medium",
    },
    {
      field: "summary",
      quote: "Furmint is a white grape.",
      value: "summary",
    },
    // An aroma read from one place's wine: said of it, as the card says.
    {
      field: "aromas",
      place: "Tokaj",
      placeId: "hu-tokaj",
      quote: "Tokaji Furmint smells of plum",
      sourceUrl: "https://doi.org/10.0000/furmint",
      value: "plum",
    },
    {
      field: "body",
      place: "Tokaj",
      placeId: "hu-tokaj",
      quote: "Dry varietal Tokaji Furmint is full-bodied",
      sourceUrl: "https://doi.org/10.0000/furmint",
      value: "high",
    },
    // And one from a name's specification, as the Spanish Ministry publishes it.
    {
      field: "alcohol",
      place: "Tokaj",
      placeId: "hu-tokaj",
      quote: "vinos de graduación alcohólica alta",
      sourceUrl: "https://www.mapa.gob.es/es/alimentacion/temas/calidad-diferenciada/test.pdf",
      value: "high",
    },
  ],
  id: "furmint",
  names: { en: "Furmint" },
  regions: [],
  summaries: {
    en: { text: "Furmint is a white grape.", url: "https://en.wikipedia.org/wiki/Furmint" },
  },
  synonyms: [],
  wikidataId: "Q940015",
  wikipediaUrl: "https://en.wikipedia.org/wiki/Furmint",
};

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  for (const statement of librarySql([grape, furmint], "test")) {
    await env.DB.prepare(statement).run();
  }
});

const sub = "firebase-emulator-user-library-assistant";
const token = emulatorIdToken({ email: "library-assistant@example.test", name: "Reader", sub });

describe("Vicenç with the wine library", () => {
  it("answers about a grape named by a synonym from its card, cited", async () => {
    const me = BootstrapResponseSchema.parse(
      await (
        await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).json(),
    );
    let seen: AssistantLanguageStatement[] = [];
    const response = await runDeterministicAssistantTurn(env.DB, {
      aiProvider: "cloudflare",
      externalResearch: false,
      language: {
        render: async (input) => {
          seen = input.statements;
          return { claims: [], modelVersion: "@cf/example/model" };
        },
      },
      pairing: null,
      principal: {
        authTime: Math.floor(Date.now() / 1_000),
        displayName: "Reader",
        email: "library-assistant@example.test",
        emailVerified: true,
        firebaseUid: sub,
      },
      request: {
        context: { allowedCrossSpaceIds: [], visibleWineId: null },
        locale: "es",
        message: "¿A qué huele un Ull de Llebre?",
        saveHistory: false,
        threadId: null,
      },
      requestId: randomOpaqueToken(),
      semanticNotes: null,
      spaceId: me.data.user.activeSpaceId,
    });

    const library = seen.filter((statement) => statement.id.startsWith("library-tempranillo-"));
    expect(library.map((statement) => statement.text).join(" ")).toContain("plum, tobacco");
    // Every sourced statement cites the card's source; the suggestion cites none.
    const researched = library.filter((statement) => statement.evidenceClass === "researched");
    expect(researched.length).toBeGreaterThan(0);
    expect(researched.every((statement) => statement.sourceIds.length === 1)).toBe(true);
    const suggestion = library.find((statement) => statement.id.endsWith("-suggested"));
    expect(suggestion?.evidenceClass).toBe("inferred");
    expect(suggestion?.text).toContain("red meat");

    expect(response?.data.libraryGrapes).toEqual([{ id: "tempranillo", name: "Tempranillo" }]);
    expect(response?.data.citations.map((source) => source.canonicalUrl)).toContain(
      "https://en.wikipedia.org/wiki/Tempranillo",
    );
    expect(response?.data.citations[0]?.id).toBe(researched[0]?.sourceIds[0]);
  });

  it("asks to rephrase a message that asks nothing, without searching or the model", async () => {
    const me = BootstrapResponseSchema.parse(
      await (
        await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).json(),
    );
    let called = false;
    const response = await runDeterministicAssistantTurn(env.DB, {
      aiProvider: "cloudflare",
      externalResearch: false,
      language: {
        render: async () => {
          called = true;
          return { claims: [], modelVersion: "@cf/example/model" };
        },
      },
      pairing: null,
      principal: {
        authTime: Math.floor(Date.now() / 1_000),
        displayName: "Reader",
        email: "library-assistant@example.test",
        emailVerified: true,
        firebaseUid: sub,
      },
      request: {
        context: { allowedCrossSpaceIds: [], visibleWineId: null },
        locale: "es",
        message: "¿Qué",
        saveHistory: false,
        threadId: null,
      },
      requestId: randomOpaqueToken(),
      semanticNotes: null,
      spaceId: me.data.user.activeSpaceId,
    });
    expect(called).toBe(false);
    expect(response?.data.renderedText).toContain("reformular");
    expect(response?.data.warnings).toEqual(["unclear_question"]);
    expect(response?.data.results).toEqual([]);
  });

  it("asks to rephrase when the model says it could not tell what was asked", async () => {
    const me = BootstrapResponseSchema.parse(
      await (
        await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).json(),
    );
    const response = await runDeterministicAssistantTurn(env.DB, {
      aiProvider: "cloudflare",
      externalResearch: false,
      language: {
        render: async () => ({ claims: [], modelVersion: "@cf/example/model", unclear: true }),
      },
      pairing: null,
      principal: {
        authTime: Math.floor(Date.now() / 1_000),
        displayName: "Reader",
        email: "library-assistant@example.test",
        emailVerified: true,
        firebaseUid: sub,
      },
      request: {
        context: { allowedCrossSpaceIds: [], visibleWineId: null },
        locale: "en",
        message: "¿Qué sabes del Ull de Llebre azul marino?",
        saveHistory: false,
        threadId: null,
      },
      requestId: randomOpaqueToken(),
      semanticNotes: null,
      spaceId: me.data.user.activeSpaceId,
    });
    expect(response?.data.renderedText).toContain("rephrase");
    expect(response?.data.warnings).toEqual(["unclear_question"]);
  });
  it("gives a grape's alcohol, says a place's wine as such, and credits a paper as a paper", async () => {
    const me = BootstrapResponseSchema.parse(
      await (
        await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).json(),
    );
    let seen: AssistantLanguageStatement[] = [];
    const response = await runDeterministicAssistantTurn(env.DB, {
      aiProvider: "cloudflare",
      externalResearch: false,
      language: {
        render: async (input) => {
          seen = input.statements;
          return { claims: [], modelVersion: "@cf/example/model" };
        },
      },
      pairing: null,
      principal: {
        authTime: Math.floor(Date.now() / 1_000),
        displayName: "Reader",
        email: "library-assistant@example.test",
        emailVerified: true,
        firebaseUid: sub,
      },
      request: {
        context: { allowedCrossSpaceIds: [], visibleWineId: null },
        locale: "en",
        message: "What is Furmint like?",
        saveHistory: false,
        threadId: null,
      },
      requestId: randomOpaqueToken(),
      semanticNotes: null,
      spaceId: me.data.user.activeSpaceId,
    });
    const profile = seen.find((statement) => statement.id === "library-furmint-profile");
    expect(profile?.text).toContain("body high (said of the wine of Tokaj)");
    const aromas = seen.find((statement) => statement.id === "library-furmint-aromas");
    expect(aromas?.text).toContain("(said of the wine of Tokaj)");
    // Where its sources disagree, it says so — as the card does — citing each.
    const disputed = seen.find((statement) => statement.id === "library-furmint-disputed-acidity");
    expect(disputed?.text).toContain("its sources disagree on its acidity: high, medium");
    expect(disputed?.sourceIds).toHaveLength(2);
    expect(response?.data.citations.map((source) => source.canonicalUrl)).toEqual(
      expect.arrayContaining(["https://example.org/furmint-medium"]),
    );
    expect(profile?.text).toContain("alcohol high");
    const paper = response?.data.citations.find(
      (source) => source.canonicalUrl === "https://doi.org/10.0000/furmint",
    );
    expect(paper?.publisher).toBe("Open-access article");
    expect(paper?.licenseIdentifier).toBe("CC-BY-4.0");
    const specification = response?.data.citations.find((source) =>
      source.canonicalUrl.startsWith("https://www.mapa.gob.es/"),
    );
    expect(specification?.publisher).toBe("Spain's Ministry of Agriculture (MAPA)");
  });
});
