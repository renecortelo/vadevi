import type { RegionLevel, Source } from "@vadevi/contracts";
import type { AssistantLanguageStatement } from "@vadevi/domain";

import {
  getLibraryGrape,
  getLibraryRegion,
  getLibraryTopic,
  grapesMentionedIn,
  regionsMentionedIn,
  topicsMentionedIn,
} from "./library";
import { citedWines } from "./assistant-copy";

/**
 * What the library says, as Vicenç cites it (Q-02): grape, region and topic
 * statements with their sources and publishers. Split out of `assistant.ts`,
 * unchanged.
 */

/** The kinds of area a register names, in its own words. */
export const levelWords: Record<RegionLevel, string> = {
  area: "area",
  cantonal: "cantonal AOC",
  country: "country",
  district: "district",
  local: "local AOC",
  multiStateZone: "multi-state zone",
  state: "state",
  superZone: "super zone",
  zone: "zone",
  overarchingRegion: "overarching region",
  overarchingUnit: "overarching geographical unit",
  region: "region",
  regional: "regional AOC",
  subregion: "subregion",
  unit: "geographical unit",
  ward: "ward",
};

/**
 * What the wine library says about grapes the question names — "¿a qué huele
 * un Ull de Llebre?" — as statements Vicenç may use. A source's values are
 * `researched`, and every one of them was quoted from its article when the
 * library was built; what the pairing rules suggest is `inferred`, and says
 * so, so the answer never presents a rule of thumb as somebody's finding.
 */
/**
 * A stable resource id for a library card's source, so a claim built on it
 * cites something the response can show — the same id for the same grape on
 * every turn, in the format every other source id has.
 */
/** Annex VII, Part II of Regulation (EU) No 1308/2013, in its English text. */
export const annexSevenCategories: Record<number, string> = {
  1: "wine",
  3: "liqueur wine",
  4: "sparkling wine",
  5: "quality sparkling wine",
  6: "quality aromatic sparkling wine",
  7: "aerated sparkling wine",
  8: "semi-sparkling wine",
  9: "aerated semi-sparkling wine",
  15: "wine from raisined grapes",
  16: "wine of overripe grapes",
};

export async function librarySourceId(grapeId: string): Promise<string> {
  const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wine-library:${grapeId}`)),
  );
  // The first character of a ULID carries at most three bits.
  let id = crockford[digest[0]! % 8]!;
  for (let index = 1; index < 26; index += 1) id += crockford[digest[index]! % 32]!;
  return id;
}

export async function loadLibraryStatements(
  database: D1Database,
  message: string,
  locale: string,
): Promise<{
  grapes: { id: string; name: string }[];
  regions: { id: string; name: string }[];
  topics: { id: string; name: string }[];
  sources: Source[];
  statements: AssistantLanguageStatement[];
}> {
  const ids = (await grapesMentionedIn(database, message)).slice(0, 2);
  const grapes: { id: string; name: string }[] = [];
  const regions: { id: string; name: string }[] = [];
  const topics: { id: string; name: string }[] = [];
  const sources: Source[] = [];
  const statements: AssistantLanguageStatement[] = [];
  const now = new Date().toISOString();
  for (const id of ids) {
    const card = await getLibraryGrape(database, id, locale);
    if (card === null) continue;
    grapes.push({ id: card.id, name: card.name });
    // Each statement cites the article its facts were read from: a card's
    // facts may come from its English article and from the grape's article in
    // its own language (Mencía's aromas are the Spanish one's).
    // The card's own article: the Wikipedia page most of its facts are read
    // from (the facts come sorted by field, so a paper's may come first).
    const quoted = new Map<string, number>();
    for (const entry of card.evidence) {
      if (new URL(entry.sourceUrl).hostname.endsWith("wikipedia.org")) {
        quoted.set(entry.sourceUrl, (quoted.get(entry.sourceUrl) ?? 0) + 1);
      }
    }
    const mainUrl =
      [...quoted].sort((one, other) => other[1] - one[1])[0]?.[0] ??
      card.summary?.sourceUrl ??
      null;
    const sourceIdByUrl = new Map<string, string>();
    // Who says a fact taken from a page that is not openly licensed, where
    // the card names them rather than the address.
    const publisherOf = new Map(
      card.evidence.flatMap((entry) =>
        entry.publisher === null ? [] : [[entry.sourceUrl, entry.publisher] as const],
      ),
    );
    const sourceFor = async (url: string): Promise<string> => {
      const known = sourceIdByUrl.get(url);
      if (known !== undefined) return known;
      const id = await librarySourceId(url === mainUrl ? card.id : `${card.id}:${url}`);
      sourceIdByUrl.set(url, id);
      sources.push({
        canonicalUrl: url,
        createdAt: now,
        createdByProvider: "wine-library",
        createdByUserId: null,
        id,
        ...librarySourceKind(url, card.name, publisherOf.get(url)),
        retrievedAt: now,
        sourceType: "open_dataset",
        updatedAt: now,
      });
      return id;
    };
    const citing = async (fields: string[]): Promise<string[]> => {
      const urls = [
        ...new Set(
          card.evidence
            // A field its sources dispute is not said, so not cited.
            .filter((entry) => fields.includes(entry.field) && entry.basis !== "disputed")
            // A fact taken from wines is cited to each of them.
            .flatMap((entry) => citedWines(entry) ?? [entry.sourceUrl]),
        ),
      ];
      // Every source a statement's facts come from, so each fact is cited to
      // its own — a profile may gather six (Wikipedia in two languages, a
      // paper, a book, the EU register).
      const chosen = urls.length > 0 ? urls : mainUrl === null ? [] : [mainUrl];
      return Promise.all(chosen.map(sourceFor));
    };
    const about = `wine library, grape ${card.name}`;
    const say = async (
      suffix: string,
      text: string,
      evidenceClass: "inferred" | "researched" = "researched",
      cited: string[] = [],
    ) =>
      statements.push({
        evidenceClass,
        id: `library-${card.id}-${suffix}`,
        sampleSize: null,
        // A researched statement must carry its source; a rule's suggestion has none.
        sourceIds: evidenceClass === "researched" ? cited : [],
        text: `${about}: ${text}`,
      });
    if (card.summary !== null) {
      await say("summary", card.summary.text, "researched", [
        await sourceFor(card.summary.sourceUrl),
      ]);
    }
    // A value read from one place's wine says so: "said of the wine of Tokaj";
    // one taken from the grape's single-variety wines says how many agree.
    const placeOf = (field: string) =>
      card.evidence.find((entry) => entry.field === field && entry.place !== null)?.place ?? null;
    const producersOf = (field: string) =>
      card.evidence.find(
        (entry) => entry.field === field && entry.basis !== null && entry.basis !== "disputed",
      ) ?? null;
    const placed = (field: string, text: string) => {
      const place = placeOf(field);
      const producers = producersOf(field);
      const count = producers?.wines?.length ?? 0;
      return place !== null
        ? `${text} (said of the wine of ${place})`
        : producers?.basis === "producers-abv"
          ? `${text} (from the alcohol of the wines of ${count} producers, on WSET's scale)`
          : producers?.basis === "producers-sugar"
            ? `${text} (from the residual sugar of the wines of ${count} producers, by the EU's terms)`
            : producers !== null
              ? `${text} (according to the wines of ${count} producers)`
              : text;
    };
    const structure = (["acidity", "tannin", "body", "alcohol"] as const)
      .filter((axis) => card[axis] !== null)
      .map((axis) => placed(axis, `${axis} ${card[axis]}`));
    if (card.sweetness !== null) {
      structure.push(
        placed(
          "sweetness",
          card.sweetness.from === card.sweetness.to
            ? card.sweetness.from
            : `from ${card.sweetness.from} to ${card.sweetness.to}`,
        ),
      );
    }
    if (card.color !== null || card.originCountryCode !== null || structure.length > 0) {
      await say(
        "profile",
        [
          card.color === null ? null : `${card.color === "red" ? "black" : card.color}-skinned`,
          card.originCountryCode === null ? null : `originally from ${card.originCountryCode}`,
          structure.length === 0 ? null : `its wine typically has ${structure.join(", ")}`,
        ]
          .filter(Boolean)
          .join("; "),
        "researched",
        await citing(["color", "origin", "acidity", "tannin", "body", "alcohol", "sweetness"]),
      );
    }
    // A field its sources contradict on: no value is given for it, and it is
    // not left out either — the card says the sources disagree, and so does
    // Vicenç, with what each says and each cited.
    for (const field of ["acidity", "tannin", "body", "alcohol", "sweetness"] as const) {
      const disputed = card.evidence.filter(
        (entry) => entry.field === field && entry.basis === "disputed",
      );
      if (disputed.length === 0) continue;
      const values = [...new Set(disputed.map((entry) => entry.value))];
      await say(
        `disputed-${field}`,
        `its sources disagree on its ${field === "sweetness" ? "dryness or sweetness" : field}: ${values.join(", ")}, depending on the source`,
        "researched",
        // Each source as the others are cited: a figure read from wines, to them.
        await Promise.all(
          [...new Set(disputed.flatMap((entry) => citedWines(entry) ?? [entry.sourceUrl]))].map(
            sourceFor,
          ),
        ),
      );
    }
    if (card.aromas.length > 0) {
      await say(
        "aromas",
        // Aromas read from one place's wine say so, as the card does: Elbling's
        // are the Moselle's in Luxembourg, not every Elbling's.
        placed("aromas", `typical aromas: ${card.aromas.join(", ")}`),
        "researched",
        await citing(["aromas"]),
      );
    }
    if (card.regions.length > 0) {
      await say(
        "regions",
        `notably grown in: ${card.regions.map((region) => `${region.name}${region.countryCode === null ? "" : ` (${region.countryCode})`}`).join(", ")}`,
        "researched",
        await citing(["regions"]),
      );
    }
    if (card.styles.length > 0) {
      await say(
        "styles",
        `its sources say it is made into: ${card.styles.join(", ")} wine`,
        "researched",
        await citing(["styles"]),
      );
    }
    if (card.synonyms.length > 0) {
      await say(
        "names",
        `also known as: ${card.synonyms.slice(0, 8).join(", ")}`,
        "researched",
        await citing(["synonyms"]),
      );
    }
    if (card.pairings.length > 0) {
      await say(
        "pairings",
        placed("pairings", `its source says it goes with: ${card.pairings.join(", ")}`),
        "researched",
        await citing(["pairings"]),
      );
    }
    if (card.suggestedPairings !== null) {
      // Per style: a sweet Riesling's dishes are not a dry one's.
      await say(
        "suggested",
        `the app's pairing rules, which cite open sources, suggest: ${card.suggestedPairings.groups
          .map(
            (group) =>
              `for ${group.style.replaceAll("_", " ")} wines, ${group.families
                .map((family) => family.replaceAll("_", " "))
                .join(", ")}`,
          )
          .join("; ")}`,
        "inferred",
      );
    }
  }
  // Registered wine names the question names: what their register says —
  // the EU's, or the country's own — cited to it, and the grapes their own
  // articles place there.
  for (const regionId of await regionsMentionedIn(database, message)) {
    const region = await getLibraryRegion(database, regionId, locale);
    if (region === null || region.legalUrl === null) continue;
    const registerId = await librarySourceId(`region:${region.id}`);
    // Each name's own register: the EU's, or its country's.
    const own: Record<string, { license: string; publisher: string; title: string }> = {
      // The INV's list and resolutions: official texts; only their facts are used.
      AR: {
        license: "AR-official-text",
        publisher: "Instituto Nacional de Vitivinicultura (INV), Ley 25.163",
        title: `${region.name} — ${region.registerRef ?? "INV"}`,
      },
      // Wine Australia's register; its boundaries are CC BY 4.0.
      AU: {
        license: "CC-BY-4.0",
        publisher: "Wine Australia, Register of Protected GIs and Other Terms",
        title: `${region.name} — Australian geographical indication`,
      },
      // Brazil's lists of recognised indications are official acts (INPI).
      BR: {
        license: "BR-official-text",
        publisher: "Instituto Nacional da Propriedade Industrial (INPI), Brazil",
        title: `${region.name} — INPI ${region.registerRef ?? ""}`.trim(),
      },
      // Ontario's VQA regulation, on e-Laws: only its facts are taken.
      CA:
        region.giType === "GI"
          ? {
              license: "CA-BC-Kings-Printer",
              publisher: "Wines of Marked Quality Regulation, B.C. Reg. 168/2018, s. 56 (BC Laws)",
              title: `${region.name} — British Columbia geographical indication`,
            }
          : {
              license: "CA-ON-official-facts",
              publisher:
                "O. Reg. 406/00, Table 1 (Vintners Quality Alliance Act, 1999), Ontario e-Laws",
              title: `${region.name} — Ontario VQA viticultural area`,
            },
      // Switzerland's federal directory of the cantonal AOCs: only its facts.
      CH: {
        license: "CH-official-facts",
        publisher: "Office fédéral de l'agriculture (OFAG), Répertoire suisse des AOC",
        title: `${region.name} — Swiss AOC`,
      },
      // Chile's zoning is a decree; only its facts are used, linked to Ley Chile.
      CL: {
        license: "CL-official-text",
        publisher: "Decreto 464 de 1994, Ministerio de Agricultura de Chile (Ley Chile)",
        title: `${region.name} — Decreto 464 de 1994`,
      },
      // Georgia's state registry (Sakpatenti): official documents.
      GE: {
        license: "GE-official-text",
        publisher: "Sakpatenti, National Intellectual Property Center of Georgia (state registry)",
        title: `${region.name} — Sakpatenti ${region.registerRef ?? ""}`.trim(),
      },
      // Japan's National Tax Agency list of geographical indications: its facts.
      JP: {
        license: "JP-official-facts",
        publisher: "National Tax Agency, Japan (list of geographical indications for liquor)",
        title: `${region.name} — Japanese geographical indication`,
      },
      // Moldova's AGEPI register of geographical indications: its facts.
      MD: {
        license: "MD-official-facts",
        publisher: "AGEPI, Republic of Moldova (register of geographical indications)",
        title: `${region.name} — AGEPI ${region.registerRef ?? ""}`.trim(),
      },
      // The UK's register of protected food and drink names, on GOV.UK.
      GB: {
        license: "OGL-UK-3.0",
        publisher: "UK protected food and drink names register (GOV.UK)",
        title: `${region.name} — UK protected wine name`,
      },
      // Mexico's declarations are official texts, published in the DOF.
      MX: {
        license: "MX-official-text",
        publisher:
          "Instituto Mexicano de la Propiedad Industrial (IMPI), Diario Oficial de la Federación",
        title: `${region.name} — ${region.registerRef ?? "DOF"}`,
      },
      // IPONZ's register is Crown copyright: only its facts are used.
      NZ: {
        license: "NZ-Crown-copyright",
        publisher: "Intellectual Property Office of New Zealand (IPONZ)",
        title: `${region.name} — IP ${region.registerRef ?? ""}`.trim(),
      },
      // The Code of Federal Regulations is a work of the US government.
      US: {
        license: "public-domain",
        publisher: "US Code of Federal Regulations (eCFR)",
        title: `${region.name} — ${region.registerRef ?? "27 CFR 9"}`,
      },
      // Official texts of a legislative nature have no copyright in South Africa.
      ZA: {
        license: "public-domain",
        publisher: "SA Wine Industry Information & Systems (SAWIS), Wine of Origin scheme",
        title: `${region.name} — Wine of Origin production areas`,
      },
    };
    const european = region.eambrosiaId !== null;
    // A wine region no register protects: the article that names it is its source.
    const unprotected = region.giType === "WR";
    const register = (unprotected
      ? {
          license: "CC-BY-SA-4.0",
          publisher: "Wikipedia",
          title: `${region.name} — a wine region named in Wikipedia`,
        }
      : european
        ? undefined
        : own[region.countryCode]) ?? {
      license: "EC-reuse-2011-833",
      publisher: "European Commission (eAmbrosia)",
      title: `${region.name} — eAmbrosia`,
    };
    sources.push({
      canonicalUrl: region.legalUrl,
      createdAt: now,
      createdByProvider: "wine-library",
      createdByUserId: null,
      id: registerId,
      licenseIdentifier: register.license,
      publisher: register.publisher,
      retrievedAt: now,
      sourceType: unprotected ? "open_dataset" : "regulator",
      title: register.title,
      updatedAt: now,
    });
    const about = `wine library, registered wine name ${region.name}`;
    const say = (suffix: string, text: string, sourceIds: string[]) =>
      statements.push({
        evidenceClass: "researched",
        id: `library-region-${region.id}-${suffix}`,
        sampleSize: null,
        sourceIds,
        text: `${about}: ${text}`,
      });
    const since = (verb: string) =>
      region.registeredOn === null ? "" : `, ${verb} on ${region.registeredOn}`;
    const kind = region.registerLevel === null ? "" : ` (${levelWords[region.registerLevel]})`;
    say(
      "register",
      unprotected
        ? `a wine region of ${region.countryCode} that no register protects (not a protected name); Wikipedia's articles name it as a wine-growing area`
        : european
          ? `a ${region.giType === "PDO" ? "protected designation of origin (PDO)" : "protected geographical indication (PGI)"} of ${region.countryCode}${since("registered")}`
          : region.countryCode === "US"
            ? `an American Viticultural Area (AVA) of the United States${since("established")}`
            : region.countryCode === "NZ"
              ? `a geographical indication of New Zealand, in IPONZ's register${since("registered")}`
              : region.countryCode === "CL"
                ? `a denomination of origin of Chile's viticultural zoning (Decree 464 of 1994)${kind}`
                : region.countryCode === "AU"
                  ? `an Australian geographical indication${kind}, in Wine Australia's Register of Protected GIs${since("entered")}`
                  : region.countryCode === "AR"
                    ? `${region.giType === "DOC" ? "a controlled denomination of origin (DOC)" : "a geographical indication (IG)"} of Argentina, recognised by the INV${region.registerRef === null ? "" : ` (${region.registerRef})`}${since("recognised")}`
                    : region.countryCode === "CA" && region.giType === "GI"
                      ? `a geographical indication of British Columbia, Canada, under its Wines of Marked Quality Regulation (B.C. Reg. 168/2018, ${region.registerRef ?? "s. 56"})`
                      : region.countryCode === "CA"
                        ? `a viticultural area of Ontario, Canada, under its VQA rules (O. Reg. 406/00, ${region.registerRef ?? "Table 1"})`
                        : region.countryCode === "CH"
                          ? `an appellation d'origine contrôlée (AOC) of Switzerland${kind}, in the federal directory of the cantonal AOCs`
                          : region.countryCode === "GE"
                            ? `${region.giType === "PDO" ? "an appellation of origin" : "a geographical indication"} for wine of Georgia, in Sakpatenti's state registry${region.registerRef === null ? "" : ` (${region.registerRef})`}${since("registered")}`
                            : region.countryCode === "JP"
                              ? `a geographical indication for wine of Japan, designated by the National Tax Agency${since("designated")}`
                              : region.countryCode === "MD"
                                ? `${region.giType === "PDO" ? "a protected designation of origin (DO)" : "a protected geographical indication (IGP)"} of Moldova, in AGEPI's register${region.registerRef === null ? "" : ` (${region.registerRef})`}${since("registered")}`
                                : region.countryCode === "BR"
                                  ? `${region.giType === "DO" ? "a denomination of origin (DO)" : "an indication of provenance (IP)"} of Brazil, in the INPI's list of recognised geographical indications${region.registerRef === null ? "" : ` (${region.registerRef})`}${since("registered")}`
                                  : region.countryCode === "MX"
                                    ? `a protected geographical indication (IGP) of Mexico, declared by the IMPI in the Diario Oficial de la Federación${since("published")}`
                                    : region.countryCode === "GB"
                                      ? `a ${region.giType === "PDO" ? "protected designation of origin (PDO)" : "protected geographical indication (PGI)"} of the United Kingdom, in its register of protected food and drink names${since("registered")}`
                                      : `a production area of South Africa's Wine of Origin scheme${kind}`,
      [registerId],
    );
    if (region.within.length > 0) {
      say(
        "within",
        `lies within ${region.within
          .map((holder) =>
            holder.level === null ? holder.name : `${holder.name} (${levelWords[holder.level]})`,
          )
          .join(", ")}`,
        [registerId],
      );
    }
    if (region.register !== null) {
      // The name's own document in the register: what its wines may be, and
      // the main varieties as it writes them.
      const documentId = await librarySourceId(`region-document:${region.id}`);
      sources.push({
        canonicalUrl: region.register.sourceUrl,
        createdAt: now,
        createdByProvider: "wine-library",
        createdByUserId: null,
        id: documentId,
        licenseIdentifier: "EC-reuse-2011-833",
        publisher: "European Commission (eAmbrosia)",
        retrievedAt: now,
        sourceType: "regulator",
        title: `${region.name} — single document`,
        updatedAt: now,
      });
      const categories = region.register.categories
        .map((category) => annexSevenCategories[category])
        .filter(Boolean);
      if (categories.length > 0) {
        say(
          "categories",
          `its single document in the register covers these categories of grapevine product: ${categories.join(", ")}`,
          [documentId],
        );
      }
      if (region.register.grapes.length > 0) {
        say(
          "varieties",
          `its single document in the register lists these main grape varieties: ${region.register.grapes
            .slice(0, 25)
            .map((variety) => variety.name)
            .join(", ")}`,
          [documentId],
        );
      }
    }
    if (region.summary !== null) {
      const summaryId = await librarySourceId(`region-summary:${region.id}`);
      // A name no article describes is summarised from its own single
      // document — in the Official Journal, or else its technical file in the
      // register: the regulator's text, not Wikipedia's.
      const official = region.summary.license === "EC-reuse-2011-833";
      const fromRegister = official && region.summary.sourceUrl.includes("/eambrosia-public-api/");
      sources.push({
        canonicalUrl: region.summary.sourceUrl,
        createdAt: now,
        createdByProvider: "wine-library",
        createdByUserId: null,
        id: summaryId,
        licenseIdentifier: region.summary.license,
        publisher: fromRegister
          ? "European Commission (eAmbrosia)"
          : official
            ? "Official Journal of the European Union"
            : "Wikipedia",
        retrievedAt: now,
        sourceType: official ? "regulator" : "open_dataset",
        title: `${region.name} — ${fromRegister ? "technical file" : official ? "single document" : "Wikipedia"}`,
        updatedAt: now,
      });
      say("summary", region.summary.text, [summaryId]);
    }
    if (region.grapes.length > 0) {
      // Each grape cited to its own article, listed so the citation resolves.
      const grapeSources = await Promise.all(
        region.grapes.slice(0, 6).map(async (grape) => {
          const id = await librarySourceId(grape.id);
          if (!sources.some((source) => source.id === id)) {
            sources.push({
              canonicalUrl: grape.sourceUrl,
              createdAt: now,
              createdByProvider: "wine-library",
              createdByUserId: null,
              id,
              // A body's page that is not openly licensed: the fact, linked.
              ...librarySourceKind(grape.sourceUrl, grape.name, grape.by),
              retrievedAt: now,
              sourceType: grape.by === undefined ? "open_dataset" : "other_web",
              updatedAt: now,
            });
          }
          return id;
        }),
      );
      say(
        "grapes",
        `grapes its sources (articles, laws, vineyard tables or its own body) say are grown there: ${region.grapes.map((grape) => grape.name).join(", ")}`,
        grapeSources,
      );
    }
    // Its vineyards and wine, each figure cited to whoever gives it.
    for (const [suffix, figure, unit, what] of [
      ["planted", region.figures.planted, "ha", "vineyard area"],
      // Tonnes of grapes where a survey counts them so, never hl of wine.
      region.figures.production?.tonnes === true
        ? (["production", region.figures.production, "t", "grapes harvested"] as const)
        : (["production", region.figures.production, "hl", "wine produced"] as const),
    ] as const) {
      if (figure === null) continue;
      const figureId = await librarySourceId(`region-${suffix}:${region.id}`);
      // An appellation body's page that is not openly licensed: the figure
      // and who gives it.
      const credit =
        figure.publisher === "web" && figure.by !== undefined
          ? { license: "fact-only", publisher: figure.by }
          : (figurePublishers[figure.publisher ?? "wikipedia"] ?? figurePublishers.wikipedia!);
      sources.push({
        canonicalUrl: figure.sourceUrl,
        createdAt: now,
        createdByProvider: "wine-library",
        createdByUserId: null,
        id: figureId,
        licenseIdentifier: credit.license,
        publisher: credit.publisher,
        retrievedAt: now,
        sourceType:
          figure.publisher === "web"
            ? "other_web"
            : credit.publisher === "Wikipedia"
              ? "open_dataset"
              : "regulator",
        title: `${region.name} — ${what}`,
        updatedAt: now,
      });
      say(
        suffix,
        `${what}: ${figure.amount} ${unit}${figure.year === null ? "" : ` (${figure.year})`}`,
        [figureId],
      );
    }
    if (region.climate !== null) {
      const climateId = await librarySourceId(`region-climate:${region.id}`);
      sources.push({
        canonicalUrl: "https://doi.org/10.16904/envidat.228",
        createdAt: now,
        createdByProvider: "wine-library",
        createdByUserId: null,
        id: climateId,
        licenseIdentifier: "CC0-1.0",
        publisher: "CHELSA V2.1 (Karger et al.)",
        retrievedAt: now,
        sourceType: "open_dataset",
        title: `${region.name} — climate 1981–2010 at its point`,
        updatedAt: now,
      });
      const { climate } = region;
      say(
        "climate",
        `climate at its point on the map, 1981–2010 (one point: a guide for a large area): Köppen ${climate.koppen}, ${climate.rainfall} mm of rain a year, mean ${climate.meanTemperature} °C, ${climate.growingDegreeDays} growing degree days (Winkler ${climate.winkler ?? "below I"})${climate.elevation === null ? "" : `, ${climate.elevation} m above the sea`}`,
        [climateId],
      );
    }
    if (region.soil !== null) {
      const soilId = await librarySourceId(`region-soil:${region.id}`);
      sources.push({
        canonicalUrl: "https://doi.org/10.5194/soil-7-217-2021",
        createdAt: now,
        createdByProvider: "wine-library",
        createdByUserId: null,
        id: soilId,
        licenseIdentifier: "CC-BY-4.0",
        publisher: "ISRIC SoilGrids 2.0 (Poggio et al.)",
        retrievedAt: now,
        sourceType: "open_dataset",
        title: `${region.name} — soil at its point`,
        updatedAt: now,
      });
      const { soil } = region;
      const reaction = soil.ph < 6.5 ? "acid" : soil.ph > 7.5 ? "alkaline" : "neutral";
      say(
        "soil",
        `soil ${soil.nearKm === null ? "at its point on the map" : `${soil.nearKm} km from its point on the map, which falls in a town or on water`}, top 30 cm (one point: a guide for a large area): clay ${soil.clay} %, silt ${soil.silt} %, sand ${soil.sand} %, pH ${soil.ph} (${reaction}), organic carbon ${soil.organicCarbon} g/kg`,
        [soilId],
      );
    }
    regions.push({ id: region.id, name: region.name });
  }
  // Styles and methods — "¿qué es un vino natural?", "la maloláctica" — from
  // their explanation, cited to its article.
  for (const topicId of await topicsMentionedIn(database, message)) {
    const topic = await getLibraryTopic(database, topicId, locale);
    if (topic?.summary == null) continue;
    const id = await librarySourceId(`topic:${topic.id}`);
    sources.push({
      canonicalUrl: topic.summary.sourceUrl,
      createdAt: now,
      createdByProvider: "wine-library",
      createdByUserId: null,
      id,
      ...librarySourceKind(topic.summary.sourceUrl, topic.name),
      retrievedAt: now,
      sourceType: "open_dataset",
      updatedAt: now,
    });
    statements.push({
      evidenceClass: "researched",
      id: `library-topic-${topic.id}`,
      sampleSize: null,
      sourceIds: [id],
      text: `wine library, ${topic.name}: ${topic.summary.text}`,
    });
    topics.push({ id: topic.id, name: topic.name });
  }
  return { grapes, regions, sources, statements, topics };
}

/**
 * Who a library fact's source is and under what licence, from its address:
 * a grape's facts come from Wikipedia and Wikivoyage, from open-access papers,
 * from public-domain books and from the EU's register, not all from one.
 */
/** The page an Internet Archive address keeps, or null for any other address. */
export function archivedUrl(url: string): string | null {
  const match = /^https?:\/\/web\.archive\.org\/web\/\d+[a-z_]*\/(https?:\/\/.+)$/.exec(url);
  return match?.[1] ?? null;
}

export function librarySourceKind(
  url: string,
  name: string,
  /** Who says it, for a page that is not openly licensed: the fact, linked. */
  publisher?: string,
): { licenseIdentifier: string; publisher: string; title: string } {
  if (publisher !== undefined) {
    return { licenseIdentifier: "fact-only", publisher, title: `${name} — ${publisher}` };
  }
  const host = new URL(url).hostname;
  // A page kept by the Internet Archive because its publisher took it down
  // (the Ministry's variety sheets): credited to that publisher, as a copy.
  const archived = archivedUrl(url);
  if (archived !== null) {
    const kind = librarySourceKind(archived, name);
    return { ...kind, title: `${kind.title} (Internet Archive copy)` };
  }
  if (host.endsWith("wikipedia.org")) {
    return {
      licenseIdentifier: "CC-BY-SA-4.0",
      publisher: "Wikipedia",
      title: `${name} — Wikipedia`,
    };
  }
  if (host.endsWith("wikivoyage.org")) {
    return {
      licenseIdentifier: "CC-BY-SA-4.0",
      publisher: "Wikivoyage",
      title: `${name} — Wikivoyage`,
    };
  }
  // The University of Adelaide's winegrape database (its DOI is figshare's).
  if (host === "doi.org" && new URL(url).pathname.startsWith("/10.25909/")) {
    return {
      licenseIdentifier: "CC-BY-4.0",
      publisher: "University of Adelaide",
      title: `${name} — winegrape database`,
    };
  }
  if (host === "doi.org") {
    return {
      licenseIdentifier: "CC-BY-4.0",
      publisher: "Open-access article",
      title: `${name} — doi:${new URL(url).pathname.slice(1)}`,
    };
  }
  if (host.endsWith("archive.org")) {
    return {
      licenseIdentifier: "public-domain",
      publisher: "Internet Archive",
      title: `${name} — public-domain ampelography`,
    };
  }
  if (host === "ec.europa.eu") {
    return {
      licenseIdentifier: "CC-BY-4.0",
      publisher: "EU register of geographical indications (eAmbrosia)",
      title: `${name} — single document`,
    };
  }
  // A Spanish name's specification (pliego de condiciones), as the Ministry
  // publishes it.
  if (host === "www.mapa.gob.es") {
    return {
      licenseIdentifier: "ES-reuse-citing-source",
      publisher: "Spain's Ministry of Agriculture (MAPA)",
      title: `${name} — specification (pliego de condiciones)`,
    };
  }
  return { licenseIdentifier: "see-source", publisher: host, title: `${name} — ${host}` };
}

/** Who gives a registered name's vineyard figures, and under what terms. */
export const figurePublishers: Record<string, { license: string; publisher: string }> = {
  abs: { license: "CC-BY-4.0", publisher: "Australian Bureau of Statistics" },
  adelaide: { license: "CC-BY-4.0", publisher: "University of Adelaide" },
  artea: { license: "CC-BY-4.0", publisher: "ARTEA, Regione Toscana" },
  blw: { license: "CH-official-report", publisher: "Swiss Federal Office for Agriculture" },
  destatis: { license: "DL-DE-BY-2.0", publisher: "Destatis" },
  douane: { license: "Licence-Ouverte-2.0", publisher: "French customs (DGDDI)" },
  "federal-register": { license: "US-public-domain", publisher: "US Federal Register" },
  "ine-portugal": { license: "CC-BY-4.0", publisher: "Statistics Portugal (INE)" },
  inv: { license: "CC-BY-4.0", publisher: "Instituto Nacional de Vitivinicultura (INV)" },
  ksh: { license: "CC-BY-4.0", publisher: "Hungarian Central Statistical Office (KSH)" },
  mapa: { license: "ES-reuse-citing-source", publisher: "Spain's Ministry of Agriculture (MAPA)" },
  "regione-lombardia": { license: "CC0-1.0", publisher: "Regione Lombardia" },
  "regione-umbria": { license: "CC-BY-4.0", publisher: "Regione Umbria" },
  "statistik-austria": { license: "AT-reuse-citing-source", publisher: "Statistik Austria" },
  wikipedia: { license: "CC-BY-SA-4.0", publisher: "Wikipedia" },
};
