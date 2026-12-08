import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  inEuRegister,
  leadIsAboutWine,
  matchKey,
  type RegionEntry,
  type RegionFigureSource,
  type RegisterLevel,
  registerLevels,
  registerCountries,
  registerNames,
  transliterate,
} from "./appellation-names";
import { type GrapeEntry, normalize, slug, summaryOf } from "./grape-validation";
import { regionReadings } from "../../packages/domain/src/region-readings";

import { allowedItem } from "./appellation-exclusions";
import type { TechnicalFileSummaries } from "./extract-technical-file-links";
import { type MonthlyClimate, summarizeClimate } from "./climate";
import { registerCategories, registerGrapes } from "./register-facts";

/**
 * The atlas, step two: one entry per registered wine name, with its names in
 * every language, a summary where Wikipedia has one, and the grapes whose own
 * articles say they are grown there — each with that sentence.
 *
 * Usage: pnpm kb:build-appellations
 */

const cache = resolve(".kb-cache/appellations");
const register = JSON.parse(readFileSync(resolve(cache, "eambrosia.json"), "utf8")) as {
  appUniqueId: string;
  countryId: string;
  geographicalIndicatorTypeCode: string;
  protectedName: string;
  registrationDate: string | null;
  thirdCountry: boolean;
}[];
const wikidata = JSON.parse(readFileSync(resolve(cache, "wikidata.json"), "utf8")) as Record<
  string,
  {
    labels: Record<string, string>;
    latitude: number | null;
    longitude: number | null;
    pointSource?: "area" | "item" | "place" | null;
    qid: string | null;
  }
>;
const grapes = JSON.parse(readFileSync(resolve("data/kb/grapes.json"), "utf8")) as GrapeEntry[];
// Points OpenStreetMap's geocoder found for names Wikidata could not place
// (`pnpm kb:geocode-appellations`, run after a first build). Approximate.
// Alsace's grand crus, placed by their vineyards' coordinates as French
// Wikipedia lists them (`pnpm kb:fetch-grand-crus`).
const grandCrusPath = resolve(cache, "grand-crus.json");
const grandCrus = (
  existsSync(grandCrusPath) ? JSON.parse(readFileSync(grandCrusPath, "utf8")) : {}
) as Record<string, { latitude: number; longitude: number }>;
const geocodedPath = resolve(cache, "geocoded.json");
const geocoded = (
  existsSync(geocodedPath) ? JSON.parse(readFileSync(geocodedPath, "utf8")) : {}
) as Record<string, { latitude: number; longitude: number }>;

// Where nothing else places a name, the NUTS regions the register's
// technical file names for it (`pnpm kb:fetch-appellations`, step 2f): their
// own points, approximate. Regions © EuroGeographics.
const registerAreasPath = resolve(cache, "register-areas.json");
const registerAreas = (
  existsSync(registerAreasPath) ? JSON.parse(readFileSync(registerAreasPath, "utf8")) : {}
) as Record<string, { latitude: number; longitude: number }>;

// Where the register's own text names the places a wine comes from and
// nothing more precise places it, those places, read by hand
// (`appellation-areas.json`, each with its source): the median of their
// points, or the median of the registered names it is made of.
// Beyond the EU the same file holds, by the entry's id, a name its register
// cannot place: the point its own document states ("on the coordinates
// 41°54'…"), or the places its delimitation or its name names; `approximate`
// where that place only stands near the area (a park at its edge).
type CuratedArea = {
  approximate?: boolean;
  /** The point lies inside the boundary the register itself publishes. */
  boundary?: boolean;
  parts?: string[];
  places?: { latitude: number; longitude: number; name: string; wikidata: string }[];
  point?: { latitude: number; longitude: number; text: string };
  source: string;
};
const curatedAreas = (
  JSON.parse(readFileSync(resolve("data/kb/appellation-areas.json"), "utf8")) as {
    areas: Record<string, CuratedArea>;
  }
).areas;
const medianOf = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};
function curatedPoint(id: string) {
  const area = curatedAreas[id];
  if (area?.point !== undefined) {
    return {
      latitude: area.point.latitude,
      longitude: area.point.longitude,
      pointSource:
        area.boundary === true
          ? ("boundary" as const)
          : area.approximate === true
            ? ("area" as const)
            : ("place" as const),
    };
  }
  const places = area?.places ?? [];
  if (places.length === 0) return null;
  return {
    latitude: medianOf(places.map((place) => place.latitude)),
    longitude: medianOf(places.map((place) => place.longitude)),
    pointSource:
      places.length === 1 && area?.approximate !== true ? ("place" as const) : ("area" as const),
  };
}

/** A name its register left without a point takes the one read by hand, if any. */
function placeByHand(list: RegionEntry[]) {
  for (const entry of list) {
    if (entry.latitude !== null || entry.eambrosiaId !== null) continue;
    const point = curatedPoint(entry.id);
    if (point === null) continue;
    entry.latitude = point.latitude;
    entry.longitude = point.longitude;
    entry.pointSource = point.pointSource;
  }
}

function isoDate(value: string | null): string | null {
  const match = value === null ? null : /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return match === null || match === undefined ? null : `${match[3]}-${match[2]}-${match[1]}`;
}

/** The library's languages, by their Wikipedia codes. */
const libraryLanguages = new Set(["ca", "de", "en", "es", "fr", "it", "nl", "pt"]);
const entries: RegionEntry[] = [];
/**
 * A lead whose first sentence presents another product: Wikidata links La
 * Mancha's wine to Manchego, whose article mentions the region's wine.
 */
function aboutAnotherProduct(lead: string): boolean {
  const first = lead.split(/(?<=[.!?])\s/)[0] ?? lead;
  return /\b(cheese|queso|formatge|fromage|formaggio|käse|kaas|queijo|olive oil|aceite de oliva|huile d'olive|olio d'oliva)\b/i.test(
    first,
  );
}

const seen = new Set<string>();
for (const row of register) {
  if (row.thirdCountry) continue; // Third-country names are protected, not EU places.
  const country = registerCountries(row.countryId)[0];
  if (country === undefined) continue;
  const giType = row.geographicalIndicatorTypeCode === "PGI" ? "PGI" : "PDO";
  const names = registerNames(row.protectedName);
  // Ids in Latin letters, unique: a Greek name is transliterated, and a name
  // registered twice (a PDO and a PGI) takes its category, then a number.
  const base = `${country.toLowerCase()}-${slug(transliterate(names[0] ?? row.protectedName)) || row.appUniqueId.toLowerCase()}`;
  let id = seen.has(base) ? `${base}-${giType.toLowerCase()}` : base;
  for (let suffix = 2; seen.has(id); suffix += 1) id = `${base}-${suffix}`;
  seen.add(id);
  // An item excluded by hand since it was fetched stands for nothing here:
  // its names are another thing's, and so is any point it gave.
  const fetched = wikidata[row.appUniqueId] ?? null;
  const linked =
    fetched === null ||
    fetched.qid === null ||
    names.every((name) => allowedItem(name, fetched.qid!))
      ? fetched
      : {
          ...fetched,
          labels: {},
          qid: null,
          ...(fetched.pointSource === "item"
            ? { latitude: null, longitude: null, pointSource: null }
            : {}),
        };
  const leadsPath =
    linked === null || linked.qid === null ? null : resolve(cache, "leads", `${linked.qid}.json`);
  const leads =
    leadsPath !== null && existsSync(leadsPath)
      ? (JSON.parse(readFileSync(leadsPath, "utf8")) as Record<
          string,
          { lead: string; title: string }
        >)
      : {};
  const summaries: RegionEntry["summaries"] = {};
  for (const [locale, { lead, title }] of Object.entries(leads)) {
    // A lead in the country's own language is an original to translate from,
    // not a summary the library shows.
    if (!libraryLanguages.has(locale)) continue;
    const text = summaryOf(lead);
    if (text === null || !leadIsAboutWine(lead) || aboutAnotherProduct(lead)) continue;
    summaries[locale] = {
      text,
      url: `https://${locale}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
    };
  }
  // The wine's own item's point first; then the register's own places.
  const curated =
    linked?.latitude != null && (linked.pointSource ?? "item") === "item"
      ? null
      : curatedPoint(row.appUniqueId);
  entries.push({
    countryCode: country,
    eambrosiaId: row.appUniqueId,
    giType,
    grapes: [],
    id,
    latitude:
      curated?.latitude ??
      linked?.latitude ??
      grandCrus[matchKey(row.protectedName)]?.latitude ??
      geocoded[row.appUniqueId]?.latitude ??
      registerAreas[row.appUniqueId]?.latitude ??
      null,
    legalUrl: `https://ec.europa.eu/agriculture/eambrosia/geographical-indications-register/details/${row.appUniqueId}`,
    longitude:
      curated?.longitude ??
      linked?.longitude ??
      grandCrus[matchKey(row.protectedName)]?.longitude ??
      geocoded[row.appUniqueId]?.longitude ??
      registerAreas[row.appUniqueId]?.longitude ??
      null,
    pointSource:
      curated !== null
        ? curated.pointSource
        : linked?.latitude != null
          ? (linked.pointSource ?? "item")
          : grandCrus[matchKey(row.protectedName)] !== undefined
            ? "item"
            : geocoded[row.appUniqueId] !== undefined
              ? "place"
              : registerAreas[row.appUniqueId] !== undefined
                ? "area"
                : null,
    name: names[0] ?? row.protectedName,
    names: [
      ...names.map((name) => ({ locale: "*", name, source: "register" as const })),
      // The Latin spelling of a Greek or Bulgarian name, the one readers type.
      ...names
        .filter((name) => /[\u0370-\u03ff\u0400-\u04ff]/u.test(name))
        .map((name) => transliterate(name))
        .map((name) => ({ locale: "*", name, source: "register" as const })),
      ...Object.entries(linked?.labels ?? {}).map(([locale, name]) => ({
        locale,
        name,
        source: "wikidata" as const,
      })),
    ],
    prominence: Object.keys(leads).length,
    registeredOn: isoDate(row.registrationDate),
    summaries,
    wikidataId: linked?.qid ?? null,
  });
}

// Beyond the EU, each country's own register (`pnpm kb:fetch-world-appellations`).
// United States: the American Viticultural Areas of 27 CFR part 9, each
// placed inside its official boundary as UC Davis's AVA project draws it.
const worldPath = resolve(".kb-cache/world/us.json");
const avas = (existsSync(worldPath) ? JSON.parse(readFileSync(worldPath, "utf8")) : []) as {
  labels: Record<string, string>;
  latitude: number | null;
  longitude: number | null;
  name: string;
  pointSource: "boundary" | "item" | null;
  qid: string | null;
  registeredOn: string | null;
  section: string;
  within: string[];
}[];
/** A new id for a name beyond the EU: its country and its name. */
function worldId(country: string, name: string): string {
  const base = `${country}-${slug(name)}`;
  let id = base;
  for (let suffix = 2; seen.has(id); suffix += 1) id = `${base}-${suffix}`;
  seen.add(id);
  return id;
}
/** The Wikipedia leads of a name's item that are about its wine, as summaries. */
function wikipediaSummaries(qid: string | null): {
  leads: number;
  summaries: RegionEntry["summaries"];
} {
  const leadsPath = qid === null ? null : resolve(cache, "leads", `${qid}.json`);
  const leads =
    leadsPath !== null && existsSync(leadsPath)
      ? (JSON.parse(readFileSync(leadsPath, "utf8")) as Record<
          string,
          { lead: string; title: string }
        >)
      : {};
  const summaries: RegionEntry["summaries"] = {};
  for (const [locale, { lead, title }] of Object.entries(leads)) {
    if (!libraryLanguages.has(locale)) continue;
    const text = summaryOf(lead);
    if (text === null || !leadIsAboutWine(lead)) continue;
    summaries[locale] = {
      text,
      url: `https://${locale}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
    };
  }
  return { leads: Object.keys(leads).length, summaries };
}

/**
 * A name the regulation's own "(a) Name" paragraph misspells, and the
 * spelling its section heading and every other line use: 27 CFR 9.132 names
 * "Rouge Valley" once and "Rogue Valley" everywhere else (18 October 2026).
 * The misspelling stays as one of its names; the id stays as it was.
 */
const avaNameErrata: Record<string, string> = { "Rouge Valley": "Rogue Valley" };

const avaIds = new Map<string, string>();
for (const ava of avas) {
  const id = worldId("us", ava.name);
  avaIds.set(matchKey(ava.name), id);
  const { leads, summaries } = wikipediaSummaries(ava.qid);
  entries.push({
    countryCode: "US",
    eambrosiaId: null,
    giType: "AVA",
    grapes: [],
    id,
    latitude: ava.latitude,
    legalUrl: `https://www.ecfr.gov/current/title-27/chapter-I/subchapter-A/part-9/subpart-C/section-${ava.section}`,
    longitude: ava.longitude,
    name: avaNameErrata[ava.name] ?? ava.name,
    names: [
      ...(avaNameErrata[ava.name] === undefined
        ? []
        : [{ locale: "*", name: avaNameErrata[ava.name]!, source: "register" as const }]),
      { locale: "*", name: ava.name, source: "register" as const },
      ...Object.entries(ava.labels).map(([locale, name]) => ({
        locale,
        name,
        source: "wikidata" as const,
      })),
    ],
    pointSource: ava.pointSource,
    prominence: leads,
    registerRef: `27 CFR ${ava.section}`,
    registeredOn: ava.registeredOn,
    summaries,
    wikidataId: ava.qid,
  });
}
// The AVAs each lies within, as UC Davis records them, the nearest first: the
// one that itself lies within the most others.
const avaEntries = new Map(
  entries.filter((entry) => entry.giType === "AVA").map((entry) => [entry.id, entry]),
);
avas.forEach((ava) => {
  const entry = avaEntries.get(avaIds.get(matchKey(ava.name))!)!;
  const holders = ava.within
    .map((name) => avaIds.get(matchKey(name)))
    .filter((id): id is string => id !== undefined && id !== entry.id);
  if (holders.length > 0) entry.within = [...new Set(holders)];
});
const depth = (id: string) =>
  avas.find((ava) => avaIds.get(matchKey(ava.name)) === id)?.within.length ?? 0;
for (const entry of avaEntries.values()) {
  entry.within?.sort((left, right) => depth(right) - depth(left));
}
console.info(`  ${avas.length} American Viticultural Areas from 27 CFR part 9.`);

// New Zealand: the geographical indications registered for wine, from
// IPONZ's register (facts only), with their articles where Wikipedia has one
// on their wine; points are approximate, the place each name is.
const nzPath = resolve(".kb-cache/world/nz.json");
const nzNames = (existsSync(nzPath) ? JSON.parse(readFileSync(nzPath, "utf8")) : []) as {
  ipNumber: string;
  latitude: number | null;
  longitude: number | null;
  names: string[];
  qid: string | null;
  registeredOn: string | null;
  url: string;
}[];
for (const gi of nzNames) {
  const { leads, summaries } = wikipediaSummaries(gi.qid);
  entries.push({
    countryCode: "NZ",
    eambrosiaId: null,
    giType: "GI",
    grapes: [],
    id: worldId("nz", gi.names[0]!),
    latitude: gi.latitude,
    legalUrl: gi.url,
    longitude: gi.longitude,
    name: gi.names[0]!,
    names: gi.names.map((name) => ({ locale: "*", name, source: "register" as const })),
    pointSource: gi.latitude === null ? null : "place",
    prominence: leads,
    registerRef: gi.ipNumber,
    registeredOn: gi.registeredOn,
    summaries,
    wikidataId: gi.qid,
  });
}
console.info(`  ${nzNames.length} New Zealand geographical indications from IPONZ's register.`);

// South Africa: the production areas of the Wine of Origin scheme, each with
// the areas it lies in. One without a point of its own is placed at the
// middle of the areas inside it, or else at the area it lies in —
// approximately, as the page says; never at a whole province's.
const zaPath = resolve(".kb-cache/world/za.json");
const zaList = (
  existsSync(zaPath) ? JSON.parse(readFileSync(zaPath, "utf8")) : { records: [], sourceUrl: "" }
) as {
  records: {
    latitude: number | null;
    level: RegisterLevel;
    longitude: number | null;
    names: string[];
    qid: string | null;
    within: string[];
  }[];
  sourceUrl: string;
};
const zaIds = new Map<string, string>();
const zaEntries: RegionEntry[] = [];
for (const area of zaList.records) {
  const id = worldId("za", area.names[0]!);
  zaIds.set(area.names[0]!, id);
  const { leads, summaries } = wikipediaSummaries(area.qid);
  zaEntries.push({
    countryCode: "ZA",
    eambrosiaId: null,
    giType: "WO",
    grapes: [],
    id,
    latitude: area.latitude,
    legalUrl: zaList.sourceUrl,
    longitude: area.longitude,
    name: area.names[0]!,
    names: area.names.map((name) => ({ locale: "*", name, source: "register" as const })),
    pointSource: area.latitude === null ? null : "place",
    prominence: leads,
    registerLevel: area.level,
    registeredOn: null,
    summaries,
    wikidataId: area.qid,
  });
}
zaList.records.forEach((area, index) => {
  const within = area.within.map((name) => zaIds.get(name)!).filter(Boolean);
  if (within.length > 0) zaEntries[index]!.within = within;
});
placeByHand(zaEntries);
// The largest last: a region's middle is that of its districts' and wards'.
for (const entry of [...zaEntries].sort(
  (left, right) =>
    registerLevels.indexOf(right.registerLevel!) - registerLevels.indexOf(left.registerLevel!),
)) {
  if (entry.latitude !== null || ["unit", "overarchingUnit"].includes(entry.registerLevel!))
    continue;
  const inside = zaEntries.filter(
    (other) =>
      other.within?.includes(entry.id) === true &&
      other.latitude !== null &&
      other.pointSource === "place",
  );
  if (inside.length === 0) continue;
  entry.latitude = medianOf(inside.map((other) => other.latitude!));
  entry.longitude = medianOf(inside.map((other) => other.longitude!));
  entry.pointSource = "area";
}
for (const entry of zaEntries) {
  if (entry.latitude !== null) continue;
  const holder = (entry.within ?? [])
    .map((id) => zaEntries.find((other) => other.id === id)!)
    .find(
      (other) =>
        other.latitude !== null && !["unit", "overarchingUnit"].includes(other.registerLevel!),
    );
  if (holder === undefined) continue;
  entry.latitude = holder.latitude;
  entry.longitude = holder.longitude;
  entry.pointSource = "area";
}
entries.push(...zaEntries);

// Chile: the viticultural zoning of Decree 464 of 1994, each placed at the
// middle of the communes or provinces that define it; a region the decree
// draws only through its subregions, at the middle of theirs.
const clPath = resolve(".kb-cache/world/cl.json");
const clList = (
  existsSync(clPath) ? JSON.parse(readFileSync(clPath, "utf8")) : { records: [], sourceUrl: "" }
) as {
  records: {
    labels: Record<string, string>;
    latitude: number | null;
    level: RegisterLevel;
    longitude: number | null;
    names: string[];
    qid: string | null;
    within: string[];
  }[];
  sourceUrl: string;
};
const clIds = new Map<string, string>();
const clEntries: RegionEntry[] = clList.records.map((area) => {
  const id = worldId("cl", area.names[0]!);
  clIds.set(area.names[0]!, id);
  const { leads, summaries } = wikipediaSummaries(area.qid);
  return {
    countryCode: "CL",
    eambrosiaId: null,
    giType: "DO" as const,
    grapes: [],
    id,
    latitude: area.latitude,
    legalUrl: clList.sourceUrl,
    longitude: area.longitude,
    name: area.names[0]!,
    names: [
      ...area.names.map((name) => ({ locale: "*", name, source: "register" as const })),
      // Wikidata's, where they are not the decree's: "Colchagua Valley".
      ...Object.entries(area.labels)
        .filter(([, name]) => !area.names.some((own) => matchKey(own) === matchKey(name)))
        .map(([locale, name]) => ({ locale, name, source: "wikidata" as const })),
    ],
    pointSource: area.latitude === null ? null : ("area" as const),
    prominence: leads,
    registerLevel: area.level,
    registeredOn: null,
    summaries,
    wikidataId: area.qid,
  };
});
clList.records.forEach((area, index) => {
  const within = area.within.map((name) => clIds.get(name)).filter((id) => id !== undefined);
  if (within.length > 0) clEntries[index]!.within = within;
});
const ownPoint = new Set(
  clEntries.filter((entry) => entry.latitude !== null).map((entry) => entry.id),
);
for (const entry of clEntries) {
  if (entry.latitude !== null) continue;
  const inside = clEntries.filter(
    (other) => other.within?.includes(entry.id) === true && ownPoint.has(other.id),
  );
  if (inside.length === 0) continue;
  entry.latitude = medianOf(inside.map((other) => other.latitude!));
  entry.longitude = medianOf(inside.map((other) => other.longitude!));
  entry.pointSource = "area";
}
for (const entry of clEntries) {
  if (entry.latitude !== null) continue;
  const holder = (entry.within ?? [])
    .map((id) => clEntries.find((other) => other.id === id)!)
    .find((other) => other.latitude !== null);
  if (holder === undefined) continue;
  entry.latitude = holder.latitude;
  entry.longitude = holder.longitude;
  entry.pointSource = "area";
}
entries.push(...clEntries);

// Argentina: the indications the INV has recognised, each placed where its
// place or department is; one the map cannot find, at the middle of those it
// holds or else at the one it lies in — approximately.
const arPath = resolve(".kb-cache/world/ar.json");
const arList = (
  existsSync(arPath) ? JSON.parse(readFileSync(arPath, "utf8")) : { records: [], sourceUrl: "" }
) as {
  records: {
    englishNames: string[];
    key: string;
    latitude: number | null;
    longitude: number | null;
    names: string[];
    qid: string | null;
    recognisedOn: string | null;
    resolutions: string[];
    type: "DOC" | "IG";
    within: string[];
  }[];
  sourceUrl: string;
};
const arEntries: RegionEntry[] = arList.records.map((area) => {
  const { leads, summaries } = wikipediaSummaries(area.qid);
  return {
    countryCode: "AR",
    eambrosiaId: null,
    giType: area.type,
    grapes: [],
    id: `ar-${area.key}`,
    latitude: area.latitude,
    legalUrl: arList.sourceUrl,
    longitude: area.longitude,
    name: area.names[0]!,
    names: [
      ...area.names.map((name) => ({ locale: "*", name, source: "register" as const })),
      // The English names the INV's list itself gives: "Uco Valley".
      ...area.englishNames.map((name) => ({ locale: "en", name, source: "register" as const })),
    ],
    pointSource: area.latitude === null ? null : ("place" as const),
    prominence: leads,
    registerRef: area.resolutions.join("; "),
    registeredOn: area.recognisedOn,
    summaries,
    wikidataId: area.qid,
    ...(area.within.length === 0 ? {} : { within: area.within.map((key) => `ar-${key}`) }),
  };
});
for (const entry of arEntries) seen.add(entry.id);
const arOwn = new Set(
  arEntries.filter((entry) => entry.latitude !== null).map((entry) => entry.id),
);
for (const entry of arEntries) {
  if (entry.latitude !== null) continue;
  const inside = arEntries.filter(
    (other) => other.within?.includes(entry.id) === true && arOwn.has(other.id),
  );
  if (inside.length === 0) continue;
  entry.latitude = medianOf(inside.map((other) => other.latitude!));
  entry.longitude = medianOf(inside.map((other) => other.longitude!));
  entry.pointSource = "area";
}
for (const entry of arEntries) {
  if (entry.latitude !== null) continue;
  const holder = (entry.within ?? [])
    .map((id) => arEntries.find((other) => other.id === id)!)
    .find((other) => other.latitude !== null);
  if (holder === undefined) continue;
  entry.latitude = holder.latitude;
  entry.longitude = holder.longitude;
  entry.pointSource = "area";
}
entries.push(...arEntries);
console.info(
  `  ${arEntries.length} Argentine indications from the INV, ` +
    `${arEntries.filter((entry) => entry.latitude !== null).length} placed.`,
);

// The United Kingdom: its own wine names in its register of protected food
// and drink names.
const gbPath = resolve(".kb-cache/world/gb.json");
const gbList = (existsSync(gbPath) ? JSON.parse(readFileSync(gbPath, "utf8")) : []) as {
  designation: "PDO" | "PGI";
  latitude: number | null;
  longitude: number | null;
  name: string;
  qid: string | null;
  registeredOn: string | null;
  url: string;
}[];
for (const name of gbList) {
  const { leads, summaries } = wikipediaSummaries(name.qid);
  entries.push({
    countryCode: "GB",
    eambrosiaId: null,
    giType: name.designation,
    grapes: [],
    id: worldId("gb", name.name),
    latitude: name.latitude,
    legalUrl: name.url,
    longitude: name.longitude,
    name: name.name,
    names: [{ locale: "*", name: name.name, source: "register" as const }],
    pointSource: name.latitude === null ? null : "place",
    prominence: leads,
    registeredOn: name.registeredOn,
    summaries,
    wikidataId: name.qid,
  });
}
console.info(`  ${gbList.length} British wine names from the UK register.`);

// Mexico: the IMPI's declarations of protection for wine, each placed where
// the state its zone is.
const mxPath = resolve(".kb-cache/world/mx.json");
const mxList = (
  existsSync(mxPath) ? JSON.parse(readFileSync(mxPath, "utf8")) : { records: [], sourceUrl: "" }
) as {
  records: {
    declaredOn: string;
    key: string;
    latitude: number | null;
    longitude: number | null;
    names: string[];
    qid: string | null;
    reference: string;
    type: "PGI";
  }[];
  sourceUrl: string;
};
for (const area of mxList.records) {
  const { leads, summaries } = wikipediaSummaries(area.qid);
  seen.add(`mx-${area.key}`);
  entries.push({
    countryCode: "MX",
    eambrosiaId: null,
    giType: area.type,
    grapes: [],
    id: `mx-${area.key}`,
    latitude: area.latitude,
    legalUrl: mxList.sourceUrl,
    longitude: area.longitude,
    name: area.names[0]!,
    names: area.names.map((name) => ({ locale: "*", name, source: "register" as const })),
    pointSource: area.latitude === null ? null : "place",
    prominence: leads,
    registerRef: area.reference,
    registeredOn: area.declaredOn,
    summaries,
    wikidataId: area.qid,
  });
}
console.info(`  ${mxList.records.length} Mexican indications from the IMPI.`);

// The registers transcribed by hand, one file a country (`data/kb/registers/`,
// fetched by `pnpm kb:fetch-registers`): each name placed where its place is,
// or amid the places its delimitation names, or else at the area it lies in.
const registersCache = resolve(".kb-cache/world/registers");
/** The varieties a transcribed register's documents allow, by entry id. */
const transcribedVarieties = new Map<
  string,
  { cards: Record<string, string>; names: string[]; url: string }
>();
for (const file of existsSync(registersCache) ? readdirSync(registersCache).sort() : []) {
  const register = JSON.parse(readFileSync(resolve(registersCache, file), "utf8")) as {
    countryCode: string;
    nameSource?: "article" | "register";
    records: {
      key: string;
      latitude: number | null;
      level: RegisterLevel | null;
      longitude: number | null;
      names: string[];
      pointSource: "area" | "item" | "place" | null;
      qid: string | null;
      ref: string | null;
      registeredOn: string | null;
      summary?: { license?: string; locale: string; text: string; url: string } | null;
      type: RegionEntry["giType"];
      url: string;
      within: string[];
    }[];
  };
  const prefix = register.countryCode.toLowerCase();
  // The varieties a register's own documents allow, transcribed by hand.
  const transcribed = JSON.parse(readFileSync(resolve("data/kb/registers", file), "utf8")) as {
    areas: { grapes?: string[]; grapesUrl?: string; key: string; url?: string }[];
    /** A variety as the documents spell it, and the library's card for it. */
    grapeCards?: Record<string, string>;
    source: { url: string };
  };
  for (const area of transcribed.areas) {
    if ((area.grapes ?? []).length === 0) continue;
    transcribedVarieties.set(`${prefix}-${area.key}`, {
      cards: transcribed.grapeCards ?? {},
      names: area.grapes!,
      url: area.grapesUrl ?? area.url ?? transcribed.source.url,
    });
  }
  const registered: RegionEntry[] = register.records.map((area) => {
    const { leads, summaries } = wikipediaSummaries(area.qid);
    // A region no register holds is described by the sentence that names it,
    // until an article of its own does.
    if (Object.keys(summaries).length === 0 && area.summary != null) {
      summaries[area.summary.locale] = {
        text: area.summary.text,
        url: area.summary.url,
        ...(area.summary.license === undefined ? {} : { license: area.summary.license }),
      };
    }
    seen.add(`${prefix}-${area.key}`);
    return {
      countryCode: register.countryCode,
      eambrosiaId: null,
      giType: area.type,
      grapes: [],
      id: `${prefix}-${area.key}`,
      latitude: area.latitude,
      legalUrl: area.url,
      longitude: area.longitude,
      name: area.names[0]!,
      names: area.names.map((name) => ({
        locale: "*",
        name,
        source: register.nameSource ?? "register",
      })),
      pointSource: area.pointSource,
      prominence: leads,
      ...(area.ref === null ? {} : { registerRef: area.ref }),
      ...(area.level === null ? {} : { registerLevel: area.level }),
      registeredOn: area.registeredOn,
      summaries,
      wikidataId: area.qid,
      ...(area.within.length === 0 ? {} : { within: area.within.map((key) => `${prefix}-${key}`) }),
    };
  });
  placeByHand(registered);
  // One the map cannot find stands, approximately, amid the areas it holds
  // that have a point, or else at the area it lies in.
  const own = new Set(
    registered.filter((entry) => entry.latitude !== null).map((entry) => entry.id),
  );
  for (const entry of registered) {
    if (entry.latitude !== null) continue;
    const inside = registered.filter(
      (other) => other.within?.includes(entry.id) === true && own.has(other.id),
    );
    if (inside.length === 0) continue;
    entry.latitude = medianOf(inside.map((other) => other.latitude!));
    entry.longitude = medianOf(inside.map((other) => other.longitude!));
    entry.pointSource = "area";
  }
  for (const entry of registered) {
    if (entry.latitude !== null) continue;
    const holder = (entry.within ?? [])
      .map((id) => registered.find((other) => other.id === id))
      .find((other) => other !== undefined && other.latitude !== null);
    if (holder === undefined) continue;
    entry.latitude = holder.latitude;
    entry.longitude = holder.longitude;
    entry.pointSource = "area";
  }
  entries.push(...registered);
  console.info(
    `  ${registered.length} names of ${register.countryCode} from its transcribed register, ` +
      `${registered.filter((entry) => entry.latitude !== null).length} placed.`,
  );
}
console.info(
  `  ${clEntries.length} Chilean denominations of origin from Decree 464, ` +
    `${clEntries.filter((entry) => entry.latitude !== null).length} placed.`,
);

// Australia: the Register of Protected Names' geographical indications, each
// placed inside its official boundary (Wine Australia's open data) where it
// has one of its own, and nested as the register lists them.
const auPath = resolve(".kb-cache/world/au.json");
const auList = (existsSync(auPath) ? JSON.parse(readFileSync(auPath, "utf8")) : []) as {
  giNumber: string | null;
  latitude: number | null;
  level: RegisterLevel;
  longitude: number | null;
  name: string;
  pointSource: "area" | "boundary" | "place" | null;
  qid: string | null;
  registeredOn: string | null;
  url: string;
  within: string[];
}[];
const auIds = new Map<string, string>();
const auEntries: RegionEntry[] = auList.map((gi) => {
  const id = worldId("au", gi.name);
  auIds.set(gi.name, id);
  const { leads, summaries } = wikipediaSummaries(gi.qid);
  return {
    countryCode: "AU",
    eambrosiaId: null,
    giType: "GI" as const,
    grapes: [],
    id,
    latitude: gi.latitude,
    legalUrl: gi.url,
    longitude: gi.longitude,
    name: gi.name,
    names: [{ locale: "*", name: gi.name, source: "register" as const }],
    pointSource: gi.pointSource,
    prominence: leads,
    ...(gi.giNumber === null ? {} : { registerRef: gi.giNumber }),
    registerLevel: gi.level,
    registeredOn: gi.registeredOn,
    summaries,
    wikidataId: gi.qid,
  };
});
auList.forEach((gi, index) => {
  const within = gi.within.map((name) => auIds.get(name)).filter((id) => id !== undefined);
  if (within.length > 0) auEntries[index]!.within = within;
});
entries.push(...auEntries);
console.info(
  `  ${auEntries.length} Australian geographical indications from Wine Australia's register.`,
);
console.info(
  `  ${zaEntries.length} Wine of Origin production areas, ` +
    `${zaEntries.filter((entry) => entry.latitude !== null).length} placed.`,
);

// Grapes, by their own articles: a grape's region that is a registered name
// in the same country links the two, with the grape's quoted sentence.
const byName = new Map<string, RegionEntry>();
for (const entry of entries) {
  for (const { name } of entry.names) byName.set(`${entry.countryCode}:${normalize(name)}`, entry);
}
let links = 0;
for (const grape of grapes) {
  for (const region of grape.regions) {
    // "Maipo Valley" as Chile's decree writes it, "Valle del Maipo".
    const entry = [normalize(region.name), ...regionReadings(normalize(region.name))]
      .map((form) => byName.get(`${region.country}:${form}`))
      .find((found) => found !== undefined);
    if (entry === undefined || entry.grapes.some((link) => link.grapeId === grape.id)) continue;
    const evidence = grape.evidence.find(
      (item) => item.field === "regions" && normalize(item.value).includes(normalize(region.name)),
    );
    if (evidence === undefined) continue;
    entry.grapes.push({
      grapeId: grape.id,
      quote: evidence.quote,
      // The article the quote is in: a grape read in its own language too
      // names its regions in that article's words.
      sourceUrl: evidence.sourceUrl ?? grape.wikipediaUrl,
    });
    links += 1;
  }
}

// Articles found for names beyond the EU that no title rule reached, each
// read and chosen by hand (`data/kb/article-items.json`, fetched by
// `pnpm kb:fetch-article-items`): an article whose opening says the name is
// a wine region, district or appellation. Only where nothing else describes
// the name.
const articleItemsPath = resolve("data/kb/article-items.json");
const articleItems = existsSync(articleItemsPath)
  ? (
      JSON.parse(readFileSync(articleItemsPath, "utf8")) as {
        items: Record<string, { qid: string }>;
      }
    ).items
  : {};
let fromArticleItems = 0;
for (const entry of entries) {
  const chosen = articleItems[entry.id];
  if (chosen === undefined || Object.keys(entry.summaries).length > 0) continue;
  const { leads, summaries } = wikipediaSummaries(chosen.qid);
  if (Object.keys(summaries).length === 0) continue;
  entry.summaries = summaries;
  entry.wikidataId ??= chosen.qid;
  entry.prominence = Math.max(entry.prominence, leads);
  fromArticleItems += 1;
}
console.info(`  ${fromArticleItems} names described by an article chosen by hand.`);

// Names no article of their own describes may be described in their
// country's wine article (`pnpm kb:fetch-country-wine`): the sentences that
// name one, about wine, and not a list of names, become its summary.
const countryPath = resolve(cache, "country-wine.json");
const countryArticles = (
  existsSync(countryPath) ? JSON.parse(readFileSync(countryPath, "utf8")) : {}
) as Record<string, { text: string; title: string; url: string }[]>;
/** A name as it is spelled in prose, doubled letters collapsed ("Naousa" = "Naoussa"). */
const spelling = (text: string) => matchKey(text).replace(/(.)\1/g, "$1");
let described = 0;
for (const entry of entries) {
  if (Object.keys(entry.summaries).length > 0) continue;
  // Only where the name's own articles leave almost nothing: elsewhere the
  // country article's sentences add more noise than description.
  // Beyond the EU too (18 October 2026), where most names have no article.
  if (
    ![
      ...["BG", "CY", "GR", "HR", "RO", "SI", "SK"],
      ...["AR", "AU", "BR", "CA", "CH", "CL", "GE", "MD", "NZ", "ZA"],
    ].includes(entry.countryCode)
  ) {
    continue;
  }
  const articles = countryArticles[entry.countryCode] ?? [];
  if (articles.length === 0) continue;
  const keys = [
    ...new Set(
      entry.names
        .flatMap((name) => [name.name, transliterate(name.name)])
        .map(spelling)
        .filter((key) => key.length >= 4 && /^[a-z0-9 ]+$/.test(key)),
    ),
  ];
  if (keys.length === 0) continue;
  for (const article of articles) {
    const sentences = article.text
      // Section headings ("== Wine regions ==") are not prose.
      .split("\n")
      .filter((line) => !/^=+.*=+$/.test(line.trim()))
      .join(" ")
      .split(/(?<=[a-z0-9)][.!?])\s+(?=[A-Z])/)
      .filter((sentence) => {
        const padded = ` ${spelling(sentence)} `;
        return (
          keys.some((key) => padded.includes(` ${key} `)) &&
          sentence.length >= 60 &&
          sentence.length <= 420 &&
          (sentence.match(/,/g) ?? []).length <= 3 &&
          // Not history, statistics or a table: no figures — urns from 700 BC,
          // hectares, alcohol by volume — and no columns of names.
          !/\d/.test(sentence) &&
          !/\s{3,}/.test(sentence) &&
          !/\b(BC|AD|centur(y|ies))\b/.test(sentence) &&
          // A whole sentence that stands on its own: not a fragment, and not
          // one whose subject ("The grape", "It") is in the sentence before.
          /^[A-Z]/.test(sentence) &&
          !/\.\s+[a-z]/.test(sentence) &&
          !/^(The grape|The variety|It|This|These|They)\b/.test(sentence) &&
          // And it says something of the wine itself.
          /\b(grapes?|variet(y|ies|al)|red|white|ros[ée]|sweet|dessert|dry|acid\w*|aroma\w*|bodied|soils?|volcanic|terroir|blend\w*|fruit\w*|spic\w*|tannin\w*)\b/i.test(
            sentence,
          )
        );
      })
      // One sentence: two from different paragraphs read as one account and
      // mixed up Santorini's grapes.
      .slice(0, 1);
    if (sentences.length === 0) continue;
    entry.summaries.en = { text: sentences.join(" "), url: article.url };
    described += 1;
    break;
  }
}
console.info(`  ${described} names described by a sentence of their country's wine article.`);

// The other registers' names a reading by hand places (New Zealand's, the UK's).
placeByHand(entries);

// A registered name the register describes as several others ("Istočna
// kontinentalna Hrvatska consists of two subregions: Hrvatsko Podunavlje and
// Slavonija"): the median of their points, approximate.
for (const entry of entries) {
  const parts = curatedAreas[entry.eambrosiaId ?? entry.id]?.parts;
  if (parts === undefined || entry.pointSource === "item") continue;
  const points = entries.filter(
    (other) =>
      other.eambrosiaId !== null && parts.includes(other.eambrosiaId) && other.latitude !== null,
  );
  if (points.length === 0) continue;
  entry.latitude = medianOf(points.map((other) => other.latitude!));
  entry.longitude = medianOf(points.map((other) => other.longitude!));
  entry.pointSource = "area";
}

// Texts read and found to be about something else, by hand: Friuli
// Isonzo's English article redirects to Friuli wine in general, La Clape's
// articles are those of the former Coteaux du Languedoc AOC, and the English
// leads for Terre Tollesi and Abruzzo call the DOCs grapes.
const notTheirSummary: Record<string, string[] | "all"> = {
  EUGI00000002983: ["en"],
  EUGI00000002941: ["en"],
  EUGI00000006448: ["en"],
  EUGI00000014387: "all",
  // Bairrada's Portuguese article describes the natural sub-region — its
  // municipalities and province — and not its wine.
  EUGI00000004201: ["pt"],
  // Blaye's French article is that of Blaye Côtes de Bordeaux, another name.
  EUGI00000001983: ["fr"],
  // Country-article sentences read by hand and found not to describe the
  // name (18 October 2026): Franschhoek's and Wellington's lean on the
  // sentence before ("its wards"), Stellenbosch's is of its western reaches
  // only, the Niagara Escarpment's is Bruce County's, and Gurjaani's and
  // Kvareli's are about Saamo and Tsinandali.
  "za-franschhoek": ["en"],
  "za-wellington": ["en"],
  "za-stellenbosch": ["en"],
  "ca-niagara-escarpment": ["en"],
  "ge-gurjaani": ["en"],
  "ge-kvareli": ["en"],
};
for (const entry of entries) {
  const dropped = notTheirSummary[entry.eambrosiaId ?? entry.id];
  if (dropped === "all") entry.summaries = {};
  else for (const locale of dropped ?? []) delete entry.summaries[locale];
}

// A text several registered names lead to belongs to the one it is about:
// Beaune's is not Chorey-lès-Beaune's, nor Bordeaux's Sainte-Foy-Bordeaux's.
// Titles cannot tell — Wikipedia follows redirects, and "Lessona (wine)"
// answers with the article on Piedmont wine — so the text itself must name
// the registered name in full. A shared text that names none of them stays
// with none; each keeps its point on the map, and its other languages.
const sharing = new Map<string, RegionEntry[]>();
for (const entry of entries) {
  for (const summary of Object.values(entry.summaries)) {
    sharing.set(summary.text, [...new Set([...(sharing.get(summary.text) ?? []), entry])]);
  }
}
let unshared = 0;
for (const [text, holders] of sharing) {
  if (holders.length < 2) continue;
  const body = ` ${matchKey(transliterate(text))} `;
  for (const entry of holders) {
    // Any of its registered names ("Alto Adige", "Südtirol"), but not the
    // pieces the register's hyphenated names are split into: "Beaune" is in
    // "Chorey-lès-Beaune" and says nothing of it.
    const pieces = new Set(entry.name.split("-").map((piece) => matchKey(piece)));
    // A wine region no register holds is named by the article it comes from.
    const own = entry.names
      .filter((name) => name.source === "register" || name.source === "article")
      .map((name) => matchKey(transliterate(name.name)))
      .filter((key) => key.length > 2 && (key === matchKey(entry.name) || !pieces.has(key)));
    if (own.some((key) => body.includes(` ${key} `))) continue;
    for (const [locale, summary] of Object.entries(entry.summaries)) {
      if (summary.text === text) delete entry.summaries[locale];
    }
    unshared += 1;
  }
}
console.info(`  ${unshared} summaries dropped: the text belongs to another registered name.`);

// A name no article of its own describes, described by the sentence on its
// wine in the article of its place — a town, a valley, a district, or the
// commune, province or wine region it lies in — read and chosen by hand
// (`data/kb/place-sentences.json`, 18 October 2026): a sentence that speaks of
// that place's wine and reads on its own, copied as written, from an article
// on a place in the name's own country. After the texts dropped above, so a
// name whose only text was found not to be its own can still have one.
const placeSentences = (
  JSON.parse(readFileSync(resolve("data/kb/place-sentences.json"), "utf8")) as {
    sentences: Record<string, { locale: string; text: string; title: string }>;
  }
).sentences;
let fromPlaces = 0;
for (const entry of entries) {
  const chosen = placeSentences[entry.id];
  if (chosen === undefined || Object.keys(entry.summaries).length > 0) continue;
  entry.summaries[chosen.locale] = {
    text: chosen.text,
    url: `https://${chosen.locale}.wikipedia.org/wiki/${encodeURIComponent(chosen.title.replaceAll(" ", "_"))}`,
  };
  fromPlaces += 1;
}
console.info(`  ${fromPlaces} names described by the article of their place.`);

const registerAttachments =
  "https://ec.europa.eu/geographical-indications-register/eambrosia-public-api/api/v1/attachments/";

// Where Wikipedia explains a registered name in some of the app's languages
// and not others, a faithful translation of its lead fills the others,
// marked as such (`data/kb/appellation-translations.json`, by register id).
const translations = (
  JSON.parse(readFileSync(resolve("data/kb/appellation-translations.json"), "utf8")) as {
    regions: Record<
      string,
      { from: string; license?: string; sourceUrl: string; texts: Record<string, string> }
    >;
  }
).regions;
let translated = 0;
for (const entry of entries) {
  const translation = translations[entry.eambrosiaId ?? entry.id];
  if (translation === undefined) continue;
  for (const [locale, text] of Object.entries(translation.texts)) {
    const key = locale === "pt-PT" ? "pt" : locale;
    if (entry.summaries[key] !== undefined) continue;
    entry.summaries[key] = {
      text,
      translated: true,
      url: translation.sourceUrl,
      // A translation of the register's own text is reused as the Union's is,
      // and one of another country's official text as that text is.
      ...(translation.sourceUrl.startsWith(registerAttachments)
        ? { license: "EC-reuse-2011-833" }
        : translation.license === undefined
          ? {}
          : { license: translation.license }),
    };
    translated += 1;
  }
}
console.info(`  ${translated} summaries translated from another language's article or document.`);

// A name no article describes takes the opening of its link with the
// geographical area, from its single document as the Official Journal
// publishes it — in each language the Union translated it into
// (`pnpm kb:fetch-register-links`). Never over an article's summary.
const journalSummariesPath = resolve("data/kb/register-summaries.json");
const journalSummaries = existsSync(journalSummariesPath)
  ? (JSON.parse(readFileSync(journalSummariesPath, "utf8")) as Record<
      string,
      { summaries: Record<string, { license?: string; text: string; url: string }> }
    >)
  : {};
let fromJournal = 0;
for (const entry of entries) {
  const journal = journalSummaries[entry.eambrosiaId ?? entry.id];
  if (journal === undefined || Object.keys(entry.summaries).length > 0) continue;
  for (const [locale, summary] of Object.entries(journal.summaries)) {
    const key = locale === "pt-PT" ? "pt" : locale;
    // The Journal's, unless the entry names its own (the UK's, under the OGL).
    entry.summaries[key] = { ...summary, license: summary.license ?? "EC-reuse-2011-833" };
  }
  fromJournal += 1;
}
console.info(`  ${fromJournal} names described from the Official Journal's single document.`);

// The Journal publishes no Catalan, and now and then leaves out another of
// the app's languages: a faithful translation of one it does publish fills
// it, marked as such (`data/kb/journal-translations.json`, by register id) —
// only while that text is still the one shown.
const journalTranslations = (
  JSON.parse(readFileSync(resolve("data/kb/journal-translations.json"), "utf8")) as {
    regions: Record<
      string,
      {
        from: string;
        license?: string;
        original: string;
        sourceUrl: string;
        texts: Record<string, string>;
      }
    >;
  }
).regions;
let journalTranslated = 0;
for (const entry of entries) {
  const translation = journalTranslations[entry.eambrosiaId ?? entry.id];
  if (translation === undefined) continue;
  const from = entry.summaries[translation.from === "pt-PT" ? "pt" : translation.from];
  const license = translation.license ?? "EC-reuse-2011-833";
  if (from?.text !== translation.original || from.license !== license) continue;
  for (const [locale, text] of Object.entries(translation.texts)) {
    const key = locale === "pt-PT" ? "pt" : locale;
    if (entry.summaries[key] !== undefined) continue;
    entry.summaries[key] = { license, text, translated: true, url: translation.sourceUrl };
    journalTranslated += 1;
  }
}
console.info(`  ${journalTranslated} summaries translated from the Journal's own text.`);

// A name neither an article nor the Journal describes takes the opening of
// its link from its technical file in the register, in the language it was
// filed in (`pnpm kb:extract-technical-file-links`). Its translations into
// the app's languages, made from that text, are among the translations above.
const technicalFiles = JSON.parse(
  readFileSync(resolve("data/kb/technical-file-summaries.json"), "utf8"),
) as TechnicalFileSummaries;
let fromTechnicalFile = 0;
for (const entry of entries) {
  const file = technicalFiles[entry.eambrosiaId ?? entry.id];
  if (file === undefined) continue;
  if (Object.values(entry.summaries).some((summary) => summary.license === undefined)) continue;
  entry.summaries[file.language] ??= {
    license: "EC-reuse-2011-833",
    text: file.text,
    url: file.url,
  };
  fromTechnicalFile += 1;
}
console.info(`  ${fromTechnicalFile} names described from their technical file in the register.`);

// What the register's single document says of each name's wines: the
// categories of product it covers and its main grape varieties, read from
// the technical file or, where the register holds none, from the Official
// Journal (`pnpm kb:fetch-register-documents`).
//
// A variety is linked to a library grape only where that is safe: by the
// grape's own name in one of the library's languages, or by a synonym its
// article or Wikidata lists — and then not when the synonym is a family name
// ("Malvasia", "Schiava": a lone one names no single variety), not when the
// colour in the name contradicts the grape's ("Sauvignon Gris" is not
// Sauvignon blanc, "Greco Nero" not Greco), not when the grape itself is
// listed in the same document under its own name (then the synonym is a
// different variety there), and not for the few synonyms below that the
// register uses for a variety of their own. An unlinked variety is shown as
// the register writes it; nothing is lost but the link.
const registerFolder = resolve(cache, "register");
const notTheSameVariety = new Set(
  [
    // Varieties of their own that share a synonym with a library grape.
    "Aglianicone",
    "Biancame",
    "Bonarda",
    "Camarate",
    "Lacrima",
    "Listán",
    "Listrão",
    "Mollar Cano",
    "Moreto",
    "Rossese",
    "Rossese Bianco",
    "Saint-Macaire",
    "Schiava Gentile",
    "Trebbiano Giallo",
    // Colour mutations the register lists apart from the grape.
    "Piquepoul Noir",
    // Synonyms the sources give that the variety's own literature disputes.
    "Castellana Negra",
    "Espadeiro",
    "Guarnaccia",
    "Mavroudi",
    "Padeiro",
    "Perrum",
    "Précoce Noir",
    // Wikidata aliases the variety catalogues give to a variety of its own.
    "Forcallat Blanca",
    "Pinot",
    "Preto Martinho",
  ].map((name) => matchKey(name)),
);
const wikidataNames = (
  JSON.parse(readFileSync(resolve("data/kb/grape-wikidata-labels.json"), "utf8")) as {
    grapes: Record<string, { aliases: string[]; labels: string[] }>;
  }
).grapes;
const grapeById = new Map(grapes.map((grape) => [grape.id, grape]));
const primaryName = new Map<string, string | null>();
const synonymName = new Map<string, string | null>();
for (const grape of grapes) {
  const add = (target: Map<string, string | null>, name: string) => {
    const key = matchKey(name);
    if (key.length < 3) return;
    const known = target.get(key);
    target.set(key, known === undefined || known === grape.id ? grape.id : null);
  };
  for (const name of Object.values(grape.names)) add(primaryName, name);
  for (const synonym of grape.synonyms) add(synonymName, synonym.name);
}
// Its names in the registers' own languages (Wikidata, CC0): a label is the
// variety's name there, an alias no more than a synonym. They come after the
// grape's own names and synonyms and never stand in for one: where Wikidata
// gives another grape a name the articles already use, that name keeps its link.
const labelName = new Map<string, string | null>();
const wikidataSynonym = new Map<string, string | null>();
for (const grape of grapes) {
  const add = (target: Map<string, string | null>, name: string) => {
    const key = matchKey(name);
    if (key.length < 3 || primaryName.has(key) || synonymName.has(key)) return;
    const known = target.get(key);
    target.set(key, known === undefined || known === grape.id ? grape.id : null);
  };
  const wikidata = wikidataNames[grape.id];
  for (const label of wikidata?.labels ?? []) add(labelName, label);
  for (const alias of wikidata?.aliases ?? []) add(wikidataSynonym, alias);
}
const allVarieties = new Set<string>();
const colourWords = {
  grey: /\b(gris|grigio|grigia|grauer|grau|sivi|rose|rosa|roz)\b/,
  red: /\b(noir|nero|nera|negro|negra|tinto|tinta|rouge|rosso|rossa|rot|roter|blauer|crni|negru|mavro|preto|cerna|modry)\b/,
  white:
    /\b(blanc|blanche|bianco|bianca|blanco|blanca|branco|weisser|weiss|bijeli|alb|beli|bila|giallo|gialla)\b/,
};
function colourAgrees(name: string, grapeId: string): boolean {
  const colour = grapeById.get(grapeId)?.color ?? null;
  const key = matchKey(name);
  if (colour === null) return true;
  if (colourWords.red.test(key) && colour === "white") return false;
  if (colourWords.white.test(key) && colour !== "white") return false;
  // "Grauer Burgunder" is Pinot gris, which the sources call white; "Sauvignon
  // Gris" is not Sauvignon blanc. A grey name needs a grey grape or one whose
  // own names say grey.
  const greyNamed = Object.values(grapeById.get(grapeId)?.names ?? {}).some((own) =>
    colourWords.grey.test(matchKey(own)),
  );
  if (colourWords.grey.test(key) && colour !== "pink" && !greyNamed) return false;
  return true;
}
function linkVariety(name: string, listed: Set<string>, families: Set<string>): string | null {
  const key = matchKey(name);
  const primary = primaryName.get(key) || labelName.get(key);
  if (primary) return primary;
  const synonym = synonymName.get(key) ?? wikidataSynonym.get(key);
  if (!synonym) return null;
  if (families.has(key) || notTheSameVariety.has(key)) return null;
  if (!colourAgrees(name, synonym) || listed.has(synonym)) return null;
  return synonym;
}
const documents = new Map<string, { text: string; url: string }>();
for (const entry of entries.filter(inEuRegister)) {
  const recordPath = resolve(registerFolder, `${entry.eambrosiaId}.json`);
  if (!existsSync(recordPath)) continue;
  const record = JSON.parse(readFileSync(recordPath, "utf8")) as {
    singleDocTechFile?: { uri: string }[] | null;
  };
  const document = record.singleDocTechFile?.[0]?.uri;
  const technicalFile = document === undefined ? null : resolve(registerFolder, `${document}.txt`);
  const journal = resolve(registerFolder, `oj-${entry.eambrosiaId}.txt`);
  if (technicalFile !== null && existsSync(technicalFile)) {
    documents.set(entry.eambrosiaId, {
      text: readFileSync(technicalFile, "utf8"),
      url: `https://ec.europa.eu/geographical-indications-register/eambrosia-public-api/api/v1/attachments/${document}`,
    });
  } else if (existsSync(journal)) {
    documents.set(entry.eambrosiaId, {
      text: readFileSync(journal, "utf8"),
      url: readFileSync(resolve(registerFolder, `oj-${entry.eambrosiaId}.url`), "utf8").trim(),
    });
  }
}
const varietiesOf = new Map<string, string[]>();
for (const [id, document] of documents) {
  const names = registerGrapes(document.text);
  varietiesOf.set(id, names);
  for (const name of names) allVarieties.add(matchKey(name));
}
// A word that opens three or more of the register's variety names is a family.
const openings = new Map<string, number>();
for (const key of allVarieties) {
  const words = key.split(" ");
  if (words.length > 1) openings.set(words[0]!, (openings.get(words[0]!) ?? 0) + 1);
}
const families = new Set([...openings].filter(([, count]) => count >= 3).map(([word]) => word));
// Beyond the EU: the varieties a transcribed register's own documents allow,
// linked to the grape cards the same way.
for (const entry of entries) {
  const transcribed = transcribedVarieties.get(entry.id);
  if (transcribed === undefined || entry.register !== undefined) continue;
  const listed = new Set(
    transcribed.names
      .map((name) => primaryName.get(matchKey(name)))
      .filter((id): id is string => Boolean(id)),
  );
  entry.register = {
    categories: [],
    grapes: transcribed.names.map((name) => ({
      grapeId: transcribed.cards[name] ?? linkVariety(name, listed, families),
      name,
    })),
    sourceUrl: transcribed.url,
  };
}
let documented = 0;
let linkedVarieties = 0;
for (const entry of entries) {
  const document = documents.get(entry.eambrosiaId ?? entry.id);
  if (document === undefined) continue;
  const categories = registerCategories(document.text);
  const names = varietiesOf.get(entry.eambrosiaId ?? entry.id) ?? [];
  if (categories.length === 0 && names.length === 0) continue;
  const listed = new Set(
    names.map((name) => primaryName.get(matchKey(name))).filter((id): id is string => Boolean(id)),
  );
  const varieties = names.map((name) => ({ grapeId: linkVariety(name, listed, families), name }));
  entry.register = { categories, grapes: varieties, sourceUrl: document.url };
  documented += 1;
  linkedVarieties += varieties.filter((variety) => variety.grapeId !== null).length;
}
console.info(
  `  ${documented} names described from the register's single document; ${linkedVarieties} varieties linked to a grape card.`,
);

// The climate at each name's point, read while the point was where it is
// (`pnpm kb:fetch-climate` after points move), and the planted area and
// production its article's infobox gives (`pnpm kb:fetch-region-figures`).
const climates = (
  JSON.parse(readFileSync(resolve("data/kb/region-climate.json"), "utf8")) as {
    regions: Record<
      string,
      MonthlyClimate & { elevation?: number | null; point: [number, number] }
    >;
  }
).regions;
const figures = (
  JSON.parse(readFileSync(resolve("data/kb/region-figures.json"), "utf8")) as {
    regions: Record<
      string,
      Record<"planted" | "production", (RegionFigureSource & { language: string }) | null>
    >;
  }
).regions;
// The soil at the same points (`pnpm kb:fetch-soil`), attached with the climate
// it was read beside.
const soils = existsSync(resolve("data/kb/region-soil.json"))
  ? (
      JSON.parse(readFileSync(resolve("data/kb/region-soil.json"), "utf8")) as {
        regions: Record<
          string,
          { clay: number; nearKm?: number; phh2o: number; sand: number; silt: number; soc: number }
        >;
      }
    ).regions
  : {};
let withClimate = 0;
let withFigures = 0;
let withSoil = 0;
for (const entry of entries) {
  const climate = climates[entry.id];
  if (
    climate !== undefined &&
    entry.latitude !== null &&
    entry.longitude !== null &&
    Math.abs(climate.point[0] - entry.latitude) < 0.001 &&
    Math.abs(climate.point[1] - entry.longitude) < 0.001
  ) {
    entry.climate = {
      ...summarizeClimate(climate, entry.latitude),
      elevation: climate.elevation ?? null,
      pr: climate.pr,
      tas: climate.tas,
    };
    withClimate += 1;
    const soil = soils[entry.id];
    if (soil !== undefined) {
      entry.soil = {
        clay: soil.clay,
        nearKm: soil.nearKm ?? null,
        organicCarbon: soil.soc,
        ph: soil.phh2o,
        sand: soil.sand,
        silt: soil.silt,
      };
      withSoil += 1;
    }
  }
  const figure = figures[entry.id];
  if (figure !== undefined) {
    const strip = (value: (RegionFigureSource & { language: string }) | null) =>
      value === null
        ? null
        : {
            amount: value.amount,
            quote: value.quote,
            sourceUrl: value.sourceUrl,
            year: value.year,
          };
    entry.figures = { planted: strip(figure.planted), production: strip(figure.production) };
    withFigures += 1;
  }
}
// Spain's PDOs: their registered vineyard area from the Ministry of
// Agriculture's yearly report (`data/kb/es-dop-figures.json`), newer and
// official, in place of an article's; and, where nothing else gives the
// production, the wine the PDO qualified that campaign — the volume it
// certified as its own, which is the PDO's production as a PDO, said as such.
const spanish = JSON.parse(readFileSync(resolve("data/kb/es-dop-figures.json"), "utf8")) as {
  campaign: string;
  regions: Record<string, { plantedHa: number | null; qualifiedHl?: number | null }>;
  sourceUrl: string;
};
let official = 0;
for (const entry of entries) {
  const figures = spanish.regions[entry.id];
  if (figures === undefined) continue;
  const area = figures.plantedHa;
  const qualified = figures.qualifiedHl;
  const production =
    entry.figures?.production ??
    (qualified === null || qualified === undefined
      ? null
      : {
          amount: qualified,
          publisher: "mapa" as const,
          quote: `Vino calificado como DOP en la campaña (hl): ${qualified}`,
          sourceUrl: spanish.sourceUrl,
          year: spanish.campaign,
        });
  entry.figures = {
    planted:
      area === null || area === undefined
        ? (entry.figures?.planted ?? null)
        : {
            amount: area,
            publisher: "mapa",
            quote: `Superficie inscrita al final de campaña (ha): ${area}`,
            sourceUrl: spanish.sourceUrl,
            year: spanish.campaign,
          },
    production,
  };
  official += 1;
}
// France's PDOs: area in production and volume produced, from the customs'
// harvest declarations (`data/kb/fr-aop-figures.json`, Licence Ouverte 2.0),
// newer and official, in place of an article's.
const french = JSON.parse(readFileSync(resolve("data/kb/fr-aop-figures.json"), "utf8")) as {
  campaign: string;
  regions: Record<string, { plantedHa: number; producedHl: number }>;
  sourceUrl: string;
};
let customs = 0;
for (const entry of entries) {
  const figures = french.regions[entry.id];
  if (figures === undefined) continue;
  const source = {
    publisher: "douane" as const,
    sourceUrl: french.sourceUrl,
    year: french.campaign,
  };
  entry.figures = {
    planted: {
      ...source,
      amount: figures.plantedHa,
      quote: `Superficies en production (ha): ${figures.plantedHa}`,
    },
    production: {
      ...source,
      amount: figures.producedHl,
      quote: `Volumes totaux produits (hl): ${figures.producedHl}`,
    },
  };
  customs += 1;
}
// Argentina's indications named after a department or a province: its
// vineyard area, and the wine made there, from the wine institute's yearly reports
// (`data/kb/ar-ig-figures.json`, transcribed by hand, CC BY 4.0).
const argentine = JSON.parse(readFileSync(resolve("data/kb/ar-ig-figures.json"), "utf8")) as {
  campaign: string;
  production?: {
    campaign: string;
    regions: Record<string, { amountHl: number }>;
    sourceUrl: string;
  };
  regions: Record<string, { department: string | null; plantedHa: number; province: string }>;
  sourceUrl: string;
};
let institute = 0;
for (const entry of entries) {
  const area = argentine.regions[entry.id];
  if (area === undefined) continue;
  const place =
    area.department === null
      ? `provincia de ${area.province}`
      : `departamento ${area.department} (${area.province})`;
  entry.figures = {
    planted: {
      amount: area.plantedHa,
      publisher: "inv",
      quote: `Superficie cultivada con vid, ${place} (ha): ${area.plantedHa}`,
      sourceUrl: argentine.sourceUrl,
      year: argentine.campaign,
    },
    production: entry.figures?.production ?? null,
  };
  // And the wine made there that year, by where it was made.
  const made = argentine.production?.regions[entry.id];
  if (made !== undefined && argentine.production !== undefined) {
    entry.figures.production = {
      amount: made.amountHl,
      publisher: "inv",
      quote: `Elaboración de vinos, total vinos, ${place} (hl): ${made.amountHl}`,
      sourceUrl: argentine.production.sourceUrl,
      year: argentine.production.campaign,
    };
  }
  institute += 1;
}
// Germany's 13 wine-growing regions: their vineyard area (and, for most, the
// wine they produced) from the Federal Statistical Office
// (`data/kb/de-anbaugebiete-figures.json`, transcribed by hand; reproduction
// allowed with the source named), in place of an article's.
const german = JSON.parse(
  readFileSync(resolve("data/kb/de-anbaugebiete-figures.json"), "utf8"),
) as {
  campaign: string;
  production?: {
    campaign: string;
    regions: Record<string, { amountHl: number; quote: string }>;
    sourceUrl: string;
  };
  regions: Record<string, { name: string; plantedHa: number }>;
  sourceUrl: string;
};
let destatis = 0;
for (const entry of entries) {
  const area = german.regions[entry.id];
  if (area === undefined) continue;
  entry.figures = {
    planted: {
      amount: area.plantedHa,
      publisher: "destatis",
      quote: `Mit Keltertrauben bestockte Rebfläche, ${area.name}, Insgesamt (ha): ${area.plantedHa}`,
      sourceUrl: german.sourceUrl,
      year: german.campaign,
    },
    production: entry.figures?.production ?? null,
  };
  destatis += 1;
}
// And the wine and must each produced, from its yearly press release.
for (const entry of entries) {
  const made = german.production?.regions[entry.id];
  if (made === undefined || german.production === undefined) continue;
  entry.figures = {
    planted: entry.figures?.planted ?? null,
    production: {
      amount: made.amountHl,
      publisher: "destatis",
      quote: made.quote,
      sourceUrl: german.production.sourceUrl,
      year: german.production.campaign,
    },
  };
  destatis += 1;
}
// Austria's wine-growing regions, areas and states: their vineyard area from
// Statistik Austria (`data/kb/at-weinbau-figures.json`, an extract transcribed
// by hand; reuse allowed with the source named).
const austrian = JSON.parse(readFileSync(resolve("data/kb/at-weinbau-figures.json"), "utf8")) as {
  campaign: string;
  production?: {
    campaign: string;
    regions: Record<string, { amountHl: number; name: string }>;
    sourceUrl: string;
  };
  regions: Record<string, { name: string; plantedHa: number }>;
  sourceUrl: string;
};
let statistikAustria = 0;
for (const entry of entries) {
  const area = austrian.regions[entry.id];
  if (area === undefined) continue;
  entry.figures = {
    planted: {
      amount: area.plantedHa,
      publisher: "statistik-austria",
      quote: `Weingärten insgesamt, Fläche, ${area.name} (ha): ${area.plantedHa}`,
      sourceUrl: austrian.sourceUrl,
      year: austrian.campaign,
    },
    production: entry.figures?.production ?? null,
  };
  statistikAustria += 1;
}
// And the wine harvested in each, from its yearly harvest report.
for (const entry of entries) {
  const made = austrian.production?.regions[entry.id];
  if (made === undefined || austrian.production === undefined) continue;
  entry.figures = {
    planted: entry.figures?.planted ?? null,
    production: {
      amount: made.amountHl,
      publisher: "statistik-austria",
      quote: `Weinernte (insgesamt), ${made.name}, ${austrian.production.campaign} (hl): ${made.amountHl}`,
      sourceUrl: austrian.production.sourceUrl,
      year: austrian.production.campaign,
    },
  };
  statistikAustria += 1;
}
// Hungary's wine regions: their vineyard area in 2020 from the Central
// Statistical Office (`data/kb/hu-borvidek-figures.json`, CC BY 4.0, «Forrás:
// KSH»), on the protected name that bears the region's name.
const hungarian = JSON.parse(readFileSync(resolve("data/kb/hu-borvidek-figures.json"), "utf8")) as {
  campaign: string;
  regions: Record<string, { name: string; plantedHa: number }>;
  sourceUrl: string;
};
let ksh = 0;
for (const entry of entries) {
  const area = hungarian.regions[entry.id];
  if (area === undefined) continue;
  entry.figures = {
    planted: {
      amount: area.plantedHa,
      publisher: "ksh",
      quote: `Az ültetvények területe, ${area.name}, ${hungarian.campaign} (ha): ${area.plantedHa}`,
      sourceUrl: hungarian.sourceUrl,
      year: hungarian.campaign,
    },
    production: entry.figures?.production ?? null,
  };
  ksh += 1;
}
// Italian names from the regions that publish their area by name as open data
// (`data/kb/it-regional-figures.json`, `pnpm kb:fetch-it-regional-figures`):
// Tuscany's harvest declarations (ARTEA, CC BY 4.0) and Lombardy's claimed
// area (CC0), where nothing else gives one.
const italianRegions = JSON.parse(
  readFileSync(resolve("data/kb/it-regional-figures.json"), "utf8"),
) as {
  production?: Record<
    string,
    {
      amountHl: number;
      publisher: "regione-umbria";
      quote: string;
      sourceUrl: string;
      year: string;
    }
  >;
  regions: Record<
    string,
    {
      plantedHa: number;
      publisher: "artea" | "regione-lombardia";
      quote: string;
      sourceUrl: string;
      year: string;
    }
  >;
};
let italianRegional = 0;
for (const entry of entries) {
  const figure = italianRegions.regions[entry.id];
  if (figure === undefined || entry.figures?.planted) continue;
  entry.figures = {
    planted: {
      amount: figure.plantedHa,
      publisher: figure.publisher,
      quote: figure.quote,
      sourceUrl: figure.sourceUrl,
      year: figure.year,
    },
    production: entry.figures?.production ?? null,
  };
  italianRegional += 1;
}
// Umbria's names: the wine each certified as fit for its DO, in place of an
// article's figure.
for (const entry of entries) {
  const figure = italianRegions.production?.[entry.id];
  if (figure === undefined) continue;
  const known = entry.figures?.production as { publisher?: string } | null | undefined;
  if (known && known.publisher !== undefined) continue;
  entry.figures = {
    planted: entry.figures?.planted ?? null,
    production: {
      amount: figure.amountHl,
      publisher: figure.publisher,
      quote: figure.quote,
      sourceUrl: figure.sourceUrl,
      year: figure.year,
    },
  };
  italianRegional += 1;
}
// Area and production a name's own Wikipedia article gives in its text rather
// than its infobox («Im Jahr 2017 wurden von 908 Hektar Rebfläche 35.859
// Hektoliter DOC-Wein erzeugt»), read from the article's sentences
// (`data/kb/region-text-figures.json`) where nothing else gives one, or where
// another article's figure is older. Each
// quote must stand in the article as `fetch-region-articles.ts` cached it.
const textFigures = JSON.parse(
  readFileSync(resolve("data/kb/region-text-figures.json"), "utf8"),
) as {
  regions: Record<
    string,
    Partial<
      Record<
        "planted" | "production",
        { amount: number; quote: string; sourceUrl: string; year: string | null }
      >
    >
  >;
};
let fromText = 0;
for (const entry of entries) {
  const found = textFigures.regions[entry.id];
  if (found === undefined) continue;
  for (const field of ["planted", "production"] as const) {
    const figure = found[field];
    if (figure === undefined) continue;
    // A newer year than another article's figure takes its place; an
    // official source's never gives way.
    const known = entry.figures?.[field] as { publisher?: string; year?: string | null } | null;
    const yearOf = (year: string | null | undefined) => Number(/\d{4}/.exec(year ?? "")?.[0] ?? 0);
    if (known && (known.publisher !== undefined || yearOf(figure.year) <= yearOf(known.year))) {
      continue;
    }
    const lang = /^https:\/\/([a-z-]+)\.wikipedia\.org\//.exec(figure.sourceUrl)?.[1];
    const path = resolve(cache, "articles", `${entry.wikidataId}.${lang}.json`);
    if (lang === undefined || !existsSync(path)) continue;
    const { text } = JSON.parse(readFileSync(path, "utf8")) as { text: string };
    if (!text.replace(/\s+/g, " ").includes(figure.quote)) {
      throw new Error(`region-text-figures: ${entry.id}'s ${field} quote is not in its article`);
    }
    entry.figures = {
      planted: entry.figures?.planted ?? null,
      production: entry.figures?.production ?? null,
      [field]: { ...figure },
    };
    fromText += 1;
  }
}
// American Viticultural Areas with no area from Wikipedia: the acres of
// vineyards the Federal Register rule that established each one gives, read
// by hand (`data/kb/us-ava-figures.json`; US federal works, public domain in
// the United States). The quote must stand in the rule as cached by
// `fetch-ava-rules.ts`, where the cache is present.
const usRules = JSON.parse(readFileSync(resolve("data/kb/us-ava-figures.json"), "utf8")) as {
  regions: Record<
    string,
    { acres: number; name: string; quote: string; section: string; sourceUrl: string; year: string }
  >;
};
const flat = (text: string) =>
  text
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/``|''/g, '"')
    .replace(/\s+/g, " ");
let federalRegister = 0;
for (const entry of entries) {
  const rule = usRules.regions[entry.id];
  if (rule === undefined || entry.figures?.planted) continue;
  const cachedRule = resolve(".kb-cache/us-fr", `${rule.section}.htm`);
  if (
    existsSync(cachedRule) &&
    !flat(readFileSync(cachedRule, "utf8")).includes(flat(rule.quote))
  ) {
    throw new Error(`${rule.name}: the quote is not in its rule.`);
  }
  entry.figures = {
    planted: {
      amount: Math.round(rule.acres * 0.40468564224 * 10) / 10,
      publisher: "federal-register",
      quote: rule.quote,
      sourceUrl: rule.sourceUrl,
      year: rule.year,
    },
    production: entry.figures?.production ?? null,
  };
  federalRegister += 1;
}
// Swiss cantonal AOCs: their canton's vineyard area and harvest from the
// Federal Office for Agriculture's 2025 harvest report
// (`data/kb/ch-canton-figures.json`, transcribed by hand; reports of federal
// authorities are not protected by copyright), in place of any other figure.
const swissCantons = JSON.parse(
  readFileSync(resolve("data/kb/ch-canton-figures.json"), "utf8"),
) as {
  campaign: string;
  regions: Record<string, { amountHl: number; plantedHa: number; rows: string }>;
  sourceUrl: string;
};
let blw = 0;
for (const entry of entries) {
  const canton = swissCantons.regions[entry.id];
  if (canton === undefined) continue;
  const said = (what: string, unit: string, value: number) =>
    `${what}, ${canton.rows}, ${swissCantons.campaign} (${unit}): ${value}`;
  entry.figures = {
    planted: {
      amount: canton.plantedHa,
      publisher: "blw",
      quote: said("Rebfläche", "ha", canton.plantedHa),
      sourceUrl: swissCantons.sourceUrl,
      year: swissCantons.campaign,
    },
    production: {
      amount: canton.amountHl,
      publisher: "blw",
      quote: said("Erntemenge", "hl", canton.amountHl),
      sourceUrl: swissCantons.sourceUrl,
      year: swissCantons.campaign,
    },
  };
  blw += 1;
}
// Portuguese names whose ground Statistics Portugal's table can be read for:
// the PDO (or PGI) wine declared in the municipalities of their demarcated
// area, where no other name of the kind lies (`data/kb/pt-production-figures.json`,
// CC BY 4.0, `pnpm kb:fetch-pt-production`).
const portuguese = JSON.parse(
  readFileSync(resolve("data/kb/pt-production-figures.json"), "utf8"),
) as {
  campaign: string;
  regions: Record<string, { amountHl: number; quote: string }>;
  sourceUrl: string;
};
let inePortugal = 0;
for (const entry of entries) {
  const made = portuguese.regions[entry.id];
  if (made === undefined || entry.figures?.production) continue;
  entry.figures = {
    planted: entry.figures?.planted ?? null,
    production: {
      amount: made.amountHl,
      publisher: "ine-portugal",
      quote: made.quote,
      sourceUrl: portuguese.sourceUrl,
      year: portuguese.campaign,
    },
  };
  inePortugal += 1;
}
// Where nothing above gives an area: the bearing area of the region of the
// name's own name in the University of Adelaide's database of winegrape areas
// by region and variety (`data/kb/adelaide.json`, CC BY 4.0,
// `pnpm kb:read-adelaide`) — an Australian or New Zealand GI, a Slovenian or
// Czech district, a Portuguese region, a Japanese prefecture, a Swiss canton.
const adelaide = JSON.parse(readFileSync(resolve("data/kb/adelaide.json"), "utf8")) as {
  regions: Record<
    string,
    {
      area: boolean;
      grapes: { grapeId: string; ha: number; prime: string }[];
      totalHa: number;
      unit: string;
      year: string;
    }
  >;
  sourceUrl: string;
};
let fromAdelaide = 0;
for (const entry of entries) {
  const region = adelaide.regions[entry.id];
  if (region === undefined || !region.area || entry.figures?.planted) continue;
  entry.figures = {
    planted: {
      amount: region.totalHa,
      publisher: "adelaide",
      quote: `Bearing area, all varieties, ${region.unit}, ${region.year} (ha): ${region.totalHa}`,
      sourceUrl: adelaide.sourceUrl,
      year: region.year,
    },
    production: entry.figures?.production ?? null,
  };
  fromAdelaide += 1;
}
// Australian states, GI zones and regions with no other area: the total area
// of wine grapes in 2014-15 from the Australian Bureau of Statistics' data
// cube (`data/kb/au-gi-figures.json`, CC BY 4.0; estimates with a relative
// standard error of 25 % or more left out).
const australian = JSON.parse(readFileSync(resolve("data/kb/au-gi-figures.json"), "utf8")) as {
  campaign: string;
  regions: Record<string, { plantedHa: number; rows: string }>;
  sourceUrl: string;
};
let abs = 0;
for (const entry of entries) {
  const region = australian.regions[entry.id];
  if (region === undefined || entry.figures?.planted) continue;
  entry.figures = {
    planted: {
      amount: region.plantedHa,
      publisher: "abs",
      quote: `Wine grapes - Total - Total area (ha), ${region.rows}, ${australian.campaign}: ${region.plantedHa}`,
      sourceUrl: australian.sourceUrl,
      year: australian.campaign,
    },
    production: entry.figures?.production ?? null,
  };
  abs += 1;
}
// Where no official source gives a figure, the appellation's own body may:
// a consorzio's or a regulatory council's page, read under the operator's
// rule of the fact alone (`data/kb/web-region-figures.json`, private: the
// public mirror leaves it out). Each sentence must still be on our copy of
// its page with the figure in it; the card shows the figure and who gives
// it, never the sentence. `KB_WEB=0` builds without them.
const webFiguresFile = resolve("data/kb/web-region-figures.json");
const webFigures: Record<
  string,
  Partial<
    Record<
      "planted" | "production",
      {
        /** Given in acres: `amount` is then the acres, converted to hectares here. */
        acres?: boolean;
        amount: number;
        /** Production as tonnes of grapes harvested: kept as tonnes, never turned into hl. */
        tonnes?: boolean;
        by: string;
        quote: string;
        /**
         * An official figure this one takes the place of, when newer: the
         * German Wine Institute's 2024 areas, Destatis's own (the Institute
         * reprints them), over the 2022 ones Destatis published openly.
         */
        replaces?: "destatis";
        sourceUrl: string;
        volume: string;
        year: string | null;
      }
    >
  >
> = process.env.KB_WEB === "0" || !existsSync(webFiguresFile)
  ? {}
  : (JSON.parse(readFileSync(webFiguresFile, "utf8")) as { regions: typeof webFigures }).regions;
let fromBodies = 0;
for (const entry of entries) {
  for (const field of ["planted", "production"] as const) {
    const figure = webFigures[entry.id]?.[field];
    if (figure === undefined) continue;
    const official = entry.figures?.[field];
    const newer =
      official !== null &&
      official !== undefined &&
      figure.replaces !== undefined &&
      official.publisher === figure.replaces &&
      Number(figure.year) > Number(official.year);
    if (official && !newer) continue;
    if (newer) destatis -= 1;
    const page = resolve(".kb-cache/web", `${figure.volume}.txt`);
    const flat = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
    const written = (amount: number) => [
      String(amount),
      amount.toLocaleString("en-US"),
      amount.toLocaleString("de-DE"),
      amount.toLocaleString("fr-FR").replace(/\u202f/g, " "),
    ];
    if (
      !existsSync(page) ||
      !flat(readFileSync(page, "utf8")).includes(flat(figure.quote)) ||
      !written(figure.amount).some((form) => figure.quote.includes(form))
    ) {
      console.warn(`  ${entry.id} ${field}: the body's figure is not on its page; left out.`);
      continue;
    }
    entry.figures = {
      planted: entry.figures?.planted ?? null,
      production: entry.figures?.production ?? null,
      [field]: {
        ...(figure.acres === true ? { acres: figure.amount } : {}),
        amount:
          figure.acres === true
            ? Math.round(figure.amount * 0.40468564224 * 10) / 10
            : figure.amount,
        by: figure.by,
        publisher: "web",
        ...(field === "production" && figure.tonnes === true ? { tonnes: true as const } : {}),
        quote: "",
        sourceUrl: figure.sourceUrl,
        year: figure.year,
      },
    };
    fromBodies += 1;
  }
}
console.info(
  `  ${withClimate} names with their climate (${withSoil} with their soil), ${withFigures} with area or production; ${official} Spanish areas from the Ministry, ${customs} French from the customs, ${institute} Argentine from the INV, ${destatis} German from Destatis, ${statistikAustria} Austrian from Statistik Austria, ${ksh} Hungarian from the KSH, ${italianRegional} Italian from Tuscany, Lombardy and Umbria, ${fromText} from articles' text, ${federalRegister} American from the Federal Register, ${fromAdelaide} from the University of Adelaide, ${inePortugal} Portuguese from the INE, ${blw} Swiss from the BLW, ${abs} Australian from the ABS, ${fromBodies} from appellation bodies' pages (the fact alone).`,
);

// Grapes a region's own article names as grown or made there — its opening,
// or a whole article (`.kb-cache/appellations/articles`) — read
// by hand (`data/kb/region-grape-sentences.json`) for names whose register
// lists no varieties. Each quote must still be in the cached article.
const regionSentences = JSON.parse(
  readFileSync(resolve("data/kb/region-grape-sentences.json"), "utf8"),
) as { regions: Record<string, { grapeId: string; quote: string; sourceUrl: string }[]> };
const entryById = new Map(entries.map((entry) => [entry.id, entry]));
const grapeIds = new Set(grapes.map((grape) => grape.id));
let fromRegionArticles = 0;
for (const [id, found] of Object.entries(regionSentences.regions)) {
  const entry = entryById.get(id);
  if (entry === undefined) throw new Error(`region-grape-sentences: no name ${id}`);
  const leadsPath = resolve(cache, "leads", `${entry.wikidataId}.json`);
  const leads = existsSync(leadsPath)
    ? Object.values(JSON.parse(readFileSync(leadsPath, "utf8")) as Record<string, { lead: string }>)
    : [];
  // Or a whole article, in any language, cached for names beyond the EU.
  const articles = resolve(cache, "articles");
  for (const file of existsSync(articles) ? readdirSync(articles) : []) {
    if (!file.startsWith(`${entry.wikidataId}.`)) continue;
    const { text } = JSON.parse(readFileSync(resolve(articles, file), "utf8")) as { text: string };
    leads.push({ lead: text });
  }
  for (const link of found) {
    if (!leads.some(({ lead }) => lead.includes(link.quote))) {
      throw new Error(`region-grape-sentences: ${id}'s quote is not in its article`);
    }
    if (!grapeIds.has(link.grapeId))
      throw new Error(`region-grape-sentences: no grape ${link.grapeId}`);
    if (entry.grapes.some((known) => known.grapeId === link.grapeId)) continue;
    entry.grapes.push(link);
    fromRegionArticles += 1;
    links += 1;
  }
}
console.info(`  ${fromRegionArticles} grape links from regions' own articles.`);

// Swiss names whose canton's own wine law lists the varieties authorised in
// its AOC (`data/kb/ch-cantonal-grapes.json`): each list's quote must stand in
// the law's text as cached in `.kb-cache/ch-law/`.
const cantonal = JSON.parse(readFileSync(resolve("data/kb/ch-cantonal-grapes.json"), "utf8")) as {
  laws: Record<string, { cache: string; encoding?: BufferEncoding; sourceUrl: string }>;
  regions: Record<string, { law: string; lists: { grapes: string[]; quote: string }[] }>;
};
let fromCantonalLaw = 0;
for (const [id, { law, lists }] of Object.entries(cantonal.regions)) {
  const entry = entryById.get(id);
  if (entry === undefined) throw new Error(`ch-cantonal-grapes: no name ${id}`);
  const source = cantonal.laws[law];
  if (source === undefined) throw new Error(`ch-cantonal-grapes: no law ${law}`);
  const path = resolve(".kb-cache/ch-law", source.cache);
  if (!existsSync(path)) continue;
  const text = readFileSync(path, source.encoding ?? "utf8")
    .replace(/<[^>]+>/g, " ")
    .replace(/&([a-z]+|#\d+);/gi, (entity: string, name: string) =>
      name.startsWith("#")
        ? String.fromCharCode(Number(name.slice(1)))
        : (({ amp: "&", gt: ">", lt: "<", nbsp: " ", quot: '"' } as Record<string, string>)[name] ??
          entity),
    )
    .replace(/\s+/g, " ");
  for (const { grapes: listed, quote } of lists) {
    if (!text.includes(quote)) throw new Error(`ch-cantonal-grapes: ${id}'s list is not in ${law}`);
    for (const grapeId of listed) {
      if (!grapeIds.has(grapeId)) throw new Error(`ch-cantonal-grapes: no grape ${grapeId}`);
      if (entry.grapes.some((known) => known.grapeId === grapeId)) continue;
      entry.grapes.push({ grapeId, quote, sourceUrl: source.sourceUrl });
      fromCantonalLaw += 1;
      links += 1;
    }
  }
}
console.info(`  ${fromCantonalLaw} grape links from Swiss cantonal wine laws.`);

// The grapes a name's English Wikipedia infobox lists, where nothing above
// gives any (`data/kb/region-infobox-grapes.json`,
// `pnpm kb:fetch-region-infobox-grapes`).
const infoboxGrapes = JSON.parse(
  readFileSync(resolve("data/kb/region-infobox-grapes.json"), "utf8"),
) as { regions: Record<string, { grapes: string[]; quote: string; sourceUrl: string }> };
let fromInfoboxes = 0;
for (const [id, { grapes: listed, quote, sourceUrl }] of Object.entries(infoboxGrapes.regions)) {
  const entry = entryById.get(id);
  if (entry === undefined) throw new Error(`region-infobox-grapes: no name ${id}`);
  if ((entry.register?.grapes.length ?? 0) > 0) continue;
  for (const grapeId of listed) {
    if (!grapeIds.has(grapeId)) throw new Error(`region-infobox-grapes: no grape ${grapeId}`);
    if (entry.grapes.some((known) => known.grapeId === grapeId)) continue;
    entry.grapes.push({ grapeId, quote, sourceUrl });
    fromInfoboxes += 1;
    links += 1;
  }
}
console.info(`  ${fromInfoboxes} grape links from regions' infoboxes.`);

// The library's grapes most planted in the region of the name's own name, in
// the University of Adelaide's database, where the register lists none: those
// covering at least 2 % of its bearing area, the twelve largest, beside any an
// article names (Vaud's one article grape, Marselan, gains its Chasselas).
let fromAdelaideGrapes = 0;
for (const [id, region] of Object.entries(adelaide.regions)) {
  const entry = entryById.get(id);
  if (entry === undefined) throw new Error(`adelaide: no name ${id}`);
  if ((entry.register?.grapes.length ?? 0) > 0) continue;
  for (const { grapeId, ha, prime } of region.grapes) {
    if (!grapeIds.has(grapeId)) throw new Error(`adelaide: no grape ${grapeId}`);
    if (entry.grapes.some((known) => known.grapeId === grapeId)) continue;
    entry.grapes.push({
      grapeId,
      quote: `Bearing area, ${region.unit}, ${region.year}: ${prime} ${ha} ha of ${region.totalHa} ha`,
      sourceUrl: adelaide.sourceUrl,
    });
    fromAdelaideGrapes += 1;
    links += 1;
  }
}
console.info(`  ${fromAdelaideGrapes} grape links from the University of Adelaide.`);

// Where nothing above names a grape, the varieties Candiago et al.'s inventory
// of the EU's PDOs lists for it (CC0, as of November 2021; `pnpm kb:read-candiago`).
const candiago = (
  JSON.parse(readFileSync(resolve("data/kb/candiago-region-grapes.json"), "utf8")) as {
    regions: Record<string, { pdo: string; varieties: string[] }>;
  }
).regions;
let fromCandiago = 0;
for (const [id, { varieties }] of Object.entries(candiago)) {
  const entry = entryById.get(id);
  if (entry === undefined) throw new Error(`candiago-region-grapes: no name ${id}`);
  if ((entry.register?.grapes.length ?? 0) > 0 || entry.grapes.length > 0) continue;
  const listed = new Set(
    varieties
      .map((name) => primaryName.get(matchKey(name)))
      .filter((grapeId): grapeId is string => Boolean(grapeId)),
  );
  for (const name of varieties) {
    const grapeId = linkVariety(name, listed, families);
    if (grapeId === null || entry.grapes.some((known) => known.grapeId === grapeId)) continue;
    entry.grapes.push({
      by: "Candiago et al., 2022",
      grapeId,
      quote: "",
      sourceUrl: "https://doi.org/10.1038/s41597-022-01513-0",
    });
    fromCandiago += 1;
    links += 1;
  }
}
console.info(`  ${fromCandiago} grape links from Candiago et al.'s inventory.`);

// Where nothing above names a grape, the varieties a name's own body gives
// on its pages (Wine Growers British Columbia, VQA Ontario, Wines of South
// Africa), under the operator's rule of the fact alone
// (`data/kb/web-region-grapes.json`, private like the bodies' figures): the
// sentence or list must still be on our copy of the page and name each grape;
// the card shows the grapes and who gives them, never the sentence.
// `KB_WEB=0` builds without them.
const webGrapesFile = resolve("data/kb/web-region-grapes.json");
const webGrapes: Record<
  string,
  { by: string; grapes: string[]; quote: string; sourceUrl: string; volume: string }
> =
  process.env.KB_WEB === "0" || !existsSync(webGrapesFile)
    ? {}
    : (JSON.parse(readFileSync(webGrapesFile, "utf8")) as { regions: typeof webGrapes }).regions;
const plain = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").toLowerCase();
let fromBodyGrapes = 0;
for (const [id, { by, grapes: listed, quote, sourceUrl, volume }] of Object.entries(webGrapes)) {
  const entry = entryById.get(id);
  if (entry === undefined) throw new Error(`web-region-grapes: no name ${id}`);
  if ((entry.register?.grapes.length ?? 0) > 0 || entry.grapes.length > 0) continue;
  const page = resolve(".kb-cache/web", `${volume}.txt`);
  if (!existsSync(page) || !plain(readFileSync(page, "utf8")).includes(plain(quote))) {
    console.warn(`  ${id}: the body's list is not on its page; left out.`);
    continue;
  }
  for (const grapeId of listed) {
    const grape = grapeById.get(grapeId);
    if (grape === undefined) throw new Error(`web-region-grapes: no grape ${grapeId}`);
    const named = [...Object.values(grape.names), ...grape.synonyms.map(({ name }) => name)].some(
      (name) => plain(quote).includes(plain(name)),
    );
    if (!named) throw new Error(`web-region-grapes: ${id}'s quote does not name ${grapeId}`);
    if (entry.grapes.some((known) => known.grapeId === grapeId)) continue;
    entry.grapes.push({ by, grapeId, quote: "", sourceUrl });
    fromBodyGrapes += 1;
    links += 1;
  }
}
console.info(`  ${fromBodyGrapes} grape links from appellation bodies' pages (the fact alone).`);

writeFileSync(resolve("data/kb/appellations.json"), `${JSON.stringify(entries, null, 2)}\n`);
const withSummary = entries.filter((entry) => Object.keys(entry.summaries).length > 0).length;
const withPoint = entries.filter((entry) => entry.latitude !== null).length;
console.info(
  `${entries.length} registered wine names: ${withSummary} with a summary, ${withPoint} on the map, ${links} grape links.`,
);
