import type {
  AssistantRecommendation,
  AssistantSearchResult,
  AssistantTasteProfile,
  AssistantWineComparison,
  AssistantWineContext,
  Fact,
  PriceObservation,
  Source,
  WineSummary,
} from "@vadevi/contracts";
import type {
  AssistantLanguageStatement,
  PairingWineStyle,
  SemanticNotePort,
} from "@vadevi/domain";
import { ulid } from "ulid";

import { sha256Base64Url } from "../security/opaque-token";
import type { FirebasePrincipal } from "../types";
import { appellationsForCountry, resolveAppellationCountries } from "./appellation-terms";
import { listPriceObservations } from "./cellar";
import { resolveCountryCodes } from "./country-terms";
import { resolveGrapeNamesFromMessage } from "./grape-terms";
import { listWineFacts } from "./provenance";
import { getWineSummary, listWines, normalizeWineText } from "./wine-memory";
import { jsonList } from "../services/sql-list";
import { clip, confidenceForSample } from "./assistant-copy";
import { colorToWineType, searchTerms } from "./assistant-intent";

/**
 * Vicenç's tools on the reader's own data (Q-02): the Spaces they may read,
 * their collection, tastings, notes found by meaning, prices, cellar and
 * recommendations — each run audited. Split out of `assistant.ts`, unchanged.
 */

export type AllowedSpaceRow = {
  actor_user_id: string;
  id: string;
  name: string;
};

/**
 * How many unopened bottles the reader has of each of these wines.
 *
 * A pairing answer that cannot tell "you have tasted this" from "you have one
 * standing in the cellar" recommends bottles that are not there. One query for
 * the whole set rather than one per wine, because a pairing can match a dozen.
 */
export async function ownedBottleCounts(
  database: D1Database,
  wines: ReadonlyArray<{ spaceId: string; wineId: string }>,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (wines.length === 0) return counts;
  const placeholders = wines.map(() => "(?, ?)").join(", ");
  const rows = await database
    .prepare(
      `SELECT space_id, wine_id, COUNT(*) AS owned FROM bottles
      WHERE state = 'owned' AND deleted_at IS NULL
        AND (space_id, wine_id) IN (VALUES ${placeholders})
      GROUP BY space_id, wine_id`,
    )
    .bind(...wines.flatMap((wine) => [wine.spaceId, wine.wineId]))
    .all<{ owned: number; space_id: string; wine_id: string }>();
  for (const row of rows.results ?? []) counts.set(`${row.space_id}:${row.wine_id}`, row.owned);
  return counts;
}

/**
 * The reader's own wines that suit a dish, by the styles the pairing source
 * returned: a wine matches when its type, one of its grapes, or its region lines
 * up with a suggested style. Grounded entirely in the wine's own attributes; the
 * styles only decide what to look for, never add a wine the reader does not own.
 */
export function matchCellarToPairing(
  wines: AssistantSearchResult[],
  styles: PairingWineStyle[],
): Array<{ reasons: string[]; result: AssistantSearchResult }> {
  const styleGrapes = new Set(
    styles.flatMap((style) => style.grapes.map((grape) => normalizeWineText(grape))),
  );
  const styleTypes = new Set(
    styles.map((style) => colorToWineType(style.color)).filter((type) => type !== null),
  );
  const styleRegions = styles
    .map((style) => normalizeWineText(style.region ?? ""))
    .filter((region) => region.length >= 3);
  const matched: Array<{ reasons: string[]; result: AssistantSearchResult }> = [];
  for (const result of wines) {
    const reasons: string[] = [];
    if (result.wine.wineType !== null && styleTypes.has(result.wine.wineType)) {
      reasons.push(`type ${result.wine.wineType}`);
    }
    for (const grape of result.wine.grapes) {
      if (styleGrapes.has(normalizeWineText(grape.name))) reasons.push(`grape ${grape.name}`);
    }
    const region = normalizeWineText(result.wine.region ?? "");
    if (
      region.length >= 3 &&
      styleRegions.some((candidate) => candidate.includes(region) || region.includes(candidate))
    ) {
      reasons.push(`region ${result.wine.region}`);
    }
    if (reasons.length > 0) matched.push({ reasons: [...new Set(reasons)], result });
  }
  return matched
    .sort(
      (left, right) =>
        right.reasons.length - left.reasons.length ||
        (right.result.wine.score100 ?? -1) - (left.result.wine.score100 ?? -1),
    )
    .slice(0, 6);
}

export async function allowedSpaces(
  database: D1Database,
  principal: FirebasePrincipal,
  activeSpaceId: string,
  allowedCrossSpaceIds: string[],
): Promise<AllowedSpaceRow[] | null> {
  const requestedIds = [...new Set([activeSpaceId, ...allowedCrossSpaceIds])];
  const requested = jsonList(requestedIds);
  const result = await database
    .prepare(
      `SELECT actor.id AS actor_user_id, space.id, space.name
      FROM users actor
      JOIN space_memberships membership ON membership.user_id = actor.id
      JOIN spaces space ON space.id = membership.space_id
      WHERE actor.firebase_uid = ? AND actor.deleted_at IS NULL
        AND membership.status = 'active' AND space.deleted_at IS NULL
        AND space.id IN ${requested.sql}`,
    )
    .bind(principal.firebaseUid, requested.bind)
    .all<AllowedSpaceRow>();
  if (!result.results.some((space) => space.id === activeSpaceId)) return null;
  const order = new Map(requestedIds.map((id, index) => [id, index]));
  return result.results.sort((left, right) => order.get(left.id)! - order.get(right.id)!);
}

/**
 * The reader's whole collection across the Spaces they may see, ranked by their
 * own score, with the total and how many are scored. The whole of it: the
 * list is followed page by page to its end (bounded far above any household
 * cellar), so "how many wines do I have" is a count, not a first page
 * presented as one.
 */
export const overviewPageLimit = 100;
export const overviewMaxPages = 20;

export async function loadCollectionOverview(
  database: D1Database,
  principal: FirebasePrincipal,
  spaces: AllowedSpaceRow[],
): Promise<{ scored: number; total: number; wines: AssistantSearchResult[] }> {
  const all = new Map<string, AssistantSearchResult>();
  for (const space of spaces) {
    let cursor: string | undefined;
    for (let page = 0; page < overviewMaxPages; page += 1) {
      const response = await listWines(database, {
        ...(cursor === undefined ? {} : { cursor }),
        limit: overviewPageLimit,
        principal,
        sort: "recent",
        spaceId: space.id,
      });
      for (const wine of response?.data ?? []) {
        all.set(`${space.id}:${wine.id}`, { spaceId: space.id, spaceName: space.name, wine });
      }
      const next = response?.page.nextCursor;
      if (!response?.page.hasMore || next === null || next === undefined) break;
      cursor = next;
    }
  }
  const wines = [...all.values()].sort(
    (left, right) => (right.wine.score100 ?? -1) - (left.wine.score100 ?? -1),
  );
  return {
    scored: wines.filter((entry) => entry.wine.score100 !== null).length,
    total: wines.length,
    wines,
  };
}

/**
 * The reader's own notes that match the question by meaning, and the wines they
 * belong to. The vector index returns note ids; the text and the wine are read
 * back from the database behind the same membership check AND the author
 * check, so a note is only ever surfaced as the reader's own personal evidence,
 * cited to their note. The author check is the one that keeps a co-member's
 * note in a shared Space — indexed like any other, and as close in meaning —
 * from being read to the wrong person as "your note".
 */
export async function searchNotesSemantically(
  database: D1Database,
  principal: FirebasePrincipal,
  port: SemanticNotePort,
  message: string,
  spaces: AllowedSpaceRow[],
  limit: number,
): Promise<{
  results: AssistantSearchResult[];
  statements: AssistantLanguageStatement[];
  // Which wine each statement is about, so a pairing question narrowed to one
  // bottle can drop a semantically-similar note that belongs to a different wine.
  statementWineId: Map<string, string>;
}> {
  const spaceIds = spaces.map((space) => space.id);
  const readerId = spaces[0]?.actor_user_id;
  if (readerId === undefined) return { results: [], statements: [], statementWineId: new Map() };
  const matches = await port.search({ authorUserId: readerId, limit, query: message, spaceIds });
  if (matches.length === 0) return { results: [], statements: [], statementWineId: new Map() };
  const wantedNotes = jsonList(matches.map((match) => match.noteId));
  const wantedSpaces = jsonList(spaceIds);
  const notes = await database
    .prepare(
      `SELECT note.id, note.comment, note.space_id, note.wine_id
        FROM tasting_notes note
        WHERE note.id IN ${wantedNotes.sql} AND note.space_id IN ${wantedSpaces.sql}
          AND note.author_user_id = ? AND note.state = 'submitted'
          AND note.deleted_at IS NULL AND note.comment IS NOT NULL AND note.comment <> ''`,
    )
    .bind(wantedNotes.bind, wantedSpaces.bind, readerId)
    .all<{ comment: string; id: string; space_id: string; wine_id: string }>();
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  const results = new Map<string, AssistantSearchResult>();
  const statements: AssistantLanguageStatement[] = [];
  const statementWineId = new Map<string, string>();
  for (const note of notes.results) {
    const wine = await getWineSummary(database, principal, note.space_id, note.wine_id);
    if (wine === null) continue;
    const space = spaceById.get(note.space_id);
    results.set(`${note.space_id}:${wine.id}`, {
      spaceId: note.space_id,
      spaceName: space?.name ?? "",
      wine,
    });
    const statementId = `note-${note.id}`;
    statements.push({
      evidenceClass: "personal",
      id: statementId,
      sampleSize: null,
      sourceIds: [],
      text: `your note on ${wine.displayName}: ${note.comment}`,
    });
    statementWineId.set(statementId, wine.id);
  }
  return { results: [...results.values()], statements, statementWineId };
}

export type TastingNoteDetailRow = {
  acidity: number | null;
  appearance_text: string | null;
  author_name: string | null;
  body: number | null;
  comment: string | null;
  conclusion_text: string | null;
  nose_swirled_text: string | null;
  nose_text: string | null;
  finish_length: number | null;
  food_text: string | null;
  id: string;
  palate_text: string | null;
  palate_texture: string | null;
  score_100: number | null;
  sweetness: number | null;
  tannin_level: number | null;
  tannin_texture: string | null;
  is_self: number;
  wine_id: string;
  would_buy: string | null;
  would_drink_again: string | null;
};

/**
 * The readable descriptor labels the reader picked, per note and phase — "lemon,
 * green apple" for the nose, "oak, vanilla" for the palate. Uses label_snapshot,
 * the human label saved at tasting time, so no code or ontology lookup is needed.
 */
export async function loadNoteDescriptors(
  database: D1Database,
  noteIds: string[],
): Promise<Map<string, { nose: string[]; palate: string[] }>> {
  const byNote = new Map<string, { nose: string[]; palate: string[] }>();
  if (noteIds.length === 0) return byNote;
  const wanted = jsonList(noteIds);
  const rows = await database
    .prepare(
      `SELECT tasting_note_id, phase, label_snapshot FROM tasting_descriptors
        WHERE tasting_note_id IN ${wanted.sql} ORDER BY phase`,
    )
    .bind(wanted.bind)
    .all<{ label_snapshot: string; phase: string; tasting_note_id: string }>();
  for (const row of rows.results) {
    const label = row.label_snapshot.trim();
    if (label.length === 0) continue;
    const entry = byNote.get(row.tasting_note_id) ?? { nose: [], palate: [] };
    if (row.phase === "nose" && entry.nose.length < 8) entry.nose.push(label);
    else if (row.phase === "palate" && entry.palate.length < 8) entry.palate.push(label);
    byNote.set(row.tasting_note_id, entry);
  }
  return byNote;
}

/**
 * The tasting notes for the wines in hand, across the group.
 *
 * Everyone who shares a Space sees each other's SCORES and structured tasting —
 * the rating, the verdicts, the acidity/tannin/body, the descriptors — so Vicenç
 * can average them or compare them by person ("you rated it 88, Ana 92"). What
 * stays private is the free text: each member's own written notes are theirs, so
 * another member's comment and prose sections never travel. The reader's own note
 * still carries its full text. One note per member per wine, bounded overall.
 */
export async function loadReaderTastingNotes(
  database: D1Database,
  principal: FirebasePrincipal,
  results: AssistantSearchResult[],
  limit = 6,
): Promise<AssistantLanguageStatement[]> {
  const top = results.slice(0, limit);
  if (top.length === 0) return [];
  const wineById = new Map(top.map((result) => [result.wine.id, result.wine]));
  const wineIds = [...wineById.keys()];
  const wanted = jsonList(wineIds);
  const rows = await database
    .prepare(
      `SELECT note.id, note.wine_id, note.score_100, note.would_buy, note.would_drink_again,
        note.comment, note.sweetness, note.acidity, note.tannin_level,
        note.tannin_texture, note.body, note.palate_texture, note.finish_length, note.palate_text,
        note.appearance_text, note.nose_text, note.nose_swirled_text, note.conclusion_text,
        ctx.food_text, author.display_name AS author_name,
        CASE WHEN author.firebase_uid = ? THEN 1 ELSE 0 END AS is_self
      FROM tasting_notes note
      JOIN users author ON author.id = note.author_user_id AND author.deleted_at IS NULL
      JOIN space_memberships author_member ON author_member.space_id = note.space_id
        AND author_member.user_id = author.id AND author_member.status = 'active'
      -- The reader must actively belong to the note's Space to see it at all.
      JOIN space_memberships reader_member ON reader_member.space_id = note.space_id
        AND reader_member.status = 'active'
      JOIN users reader ON reader.id = reader_member.user_id
        AND reader.firebase_uid = ? AND reader.deleted_at IS NULL
      LEFT JOIN tasting_contexts ctx ON ctx.tasting_note_id = note.id
      WHERE note.wine_id IN ${wanted.sql} AND note.state = 'submitted' AND note.deleted_at IS NULL
      ORDER BY (CASE WHEN author.firebase_uid = ? THEN 0 ELSE 1 END), note.tasted_at DESC
      LIMIT 24`,
    )
    .bind(principal.firebaseUid, principal.firebaseUid, wanted.bind, principal.firebaseUid)
    .all<TastingNoteDetailRow>();
  // The notes that will become statements, capped to two per wine.
  const kept: TastingNoteDetailRow[] = [];
  const seenWineAuthor = new Set<string>();
  for (const row of rows.results) {
    if (!wineById.has(row.wine_id)) continue;
    // The most recent note each member wrote for a wine, so several people show
    // without one prolific taster crowding out the rest.
    const key = `${row.wine_id}:${row.author_name ?? ""}:${row.is_self}`;
    if (seenWineAuthor.has(key)) continue;
    seenWineAuthor.add(key);
    kept.push(row);
    if (kept.length >= 12) break;
  }
  const descriptorsByNote = await loadNoteDescriptors(
    database,
    kept.map((row) => row.id),
  );
  const statements: AssistantLanguageStatement[] = [];
  for (const row of kept) {
    const wine = wineById.get(row.wine_id)!;
    const descriptors = descriptorsByNote.get(row.id);
    const self = row.is_self === 1;
    // Who the note belongs to. The reader is "you"; another member is named, so
    // the model attributes each rating to the right person and never speaks a
    // peer's rating in the second person.
    const who = self ? "you" : (row.author_name ?? "a group member");
    const rated = self ? "you rated it" : `${who} rated it`;
    // The scores and structured tasting are shared across the group. The written
    // sections are not: only the reader's own free text is included, so no member
    // ever reads another's prose.
    const parts = [
      row.score_100 === null ? null : `${rated} ${row.score_100}`,
      row.would_buy === null ? null : `${who} would buy: ${row.would_buy}`,
      row.would_drink_again === null ? null : `${who} would drink again: ${row.would_drink_again}`,
      row.acidity === null ? null : `acidity ${row.acidity}/5`,
      row.tannin_level === null
        ? null
        : `tannin ${row.tannin_level}/5${row.tannin_texture === null ? "" : ` (${row.tannin_texture})`}`,
      row.body === null ? null : `body ${row.body}/5`,
      row.sweetness === null ? null : `sweetness ${row.sweetness}/5`,
      row.finish_length === null ? null : `finish ${row.finish_length}/5`,
      row.palate_texture === null ? null : `palate ${row.palate_texture}`,
      descriptors === undefined || descriptors.nose.length === 0
        ? null
        : `aromas ${who} noted: ${descriptors.nose.join(", ")}`,
      descriptors === undefined || descriptors.palate.length === 0
        ? null
        : `flavours ${who} noted: ${descriptors.palate.join(", ")}`,
      !self || row.appearance_text === null || row.appearance_text.length === 0
        ? null
        : `appearance note: ${clip(row.appearance_text, 160)}`,
      !self || row.nose_text === null || row.nose_text.length === 0
        ? null
        : `nose note: ${clip(row.nose_text, 160)}`,
      !self || row.nose_swirled_text === null || row.nose_swirled_text.length === 0
        ? null
        : `nose after swirling: ${clip(row.nose_swirled_text, 160)}`,
      !self || row.palate_text === null || row.palate_text.length === 0
        ? null
        : `palate note: ${clip(row.palate_text, 160)}`,
      !self || row.conclusion_text === null || row.conclusion_text.length === 0
        ? null
        : `your conclusion: ${clip(row.conclusion_text, 200)}`,
      !self || row.food_text === null || row.food_text.length === 0
        ? null
        : `you had it with: ${clip(row.food_text, 120)}`,
      !self || row.comment === null || row.comment.length === 0
        ? null
        : `you wrote: ${clip(row.comment, 200)}`,
    ].filter((part): part is string => part !== null);
    if (parts.length === 0) continue;
    statements.push({
      // The reader's own note is personal; a peer's shared scores are an
      // observation, never the reader's own — so the model does not fold another
      // member's rating into "your" record.
      evidenceClass: self ? "personal" : "observed",
      id: `note-detail-${row.id}`,
      sampleSize: 1,
      sourceIds: [],
      text: self
        ? `your tasting note on ${wine.displayName}: ${parts.join("; ")}`
        : `${who}'s tasting note on ${wine.displayName}: ${parts.join("; ")}`,
    });
  }
  return statements;
}

/** The wine the screen says the reader is looking at, as a search result. */
export async function visibleWineResult(
  database: D1Database,
  principal: FirebasePrincipal,
  spaces: { id: string; name: string }[],
  visibleWineId: string | null,
): Promise<AssistantSearchResult | null> {
  if (visibleWineId === null) return null;
  for (const space of spaces) {
    const wine = await getWineSummary(database, principal, space.id, visibleWineId);
    if (wine !== null) return { spaceId: space.id, spaceName: space.name, wine };
  }
  return null;
}

export async function searchMemory(
  database: D1Database,
  principal: FirebasePrincipal,
  spaces: AllowedSpaceRow[],
  message: string,
  visibleWineId: string | null,
  broadFallback: boolean,
): Promise<{ results: AssistantSearchResult[]; terms: string[] }> {
  const terms = searchTerms(message);
  // A place name the reader typed that the cellar records only as an ISO country
  // code — "México" for a wine filed under MX. Resolved from the whole message
  // so multi-word names ("estados unidos") survive the per-term split. A named
  // appellation ("Rioja") also resolves to its country, so it reaches wines
  // filed under Spain even when worded differently.
  const countryCodes = [
    ...new Set([...resolveCountryCodes(message), ...resolveAppellationCountries(message)]),
  ].slice(0, 3);
  // The appellations of each named country, so naming the country also reaches a
  // wine whose region is one of them but whose country was never recorded — a
  // Parras wine surfaces from "algo de México" even with no country code on it.
  const appellationRegions = [
    ...new Set(countryCodes.flatMap((code) => appellationsForCountry(code))),
  ].slice(0, 8);
  // The grape names to search: every variety named in the question expanded by
  // its known synonyms (so "Tinto Fino" finds a "Tempranillo"), plus the raw
  // terms so an unlisted grape the reader named is still matched by its own name.
  const grapeNames = [...new Set([...resolveGrapeNamesFromMessage(message), ...terms])].slice(0, 8);
  const results = new Map<string, AssistantSearchResult>();
  for (const space of spaces) {
    const queries = terms.length === 0 ? [undefined] : terms;
    for (const query of queries) {
      // A term is matched against the wine's name, producer and aliases and,
      // separately, its region — so "Parras" finds a wine from Parras even
      // when the word is nowhere in its producer or name. Without the second
      // pass the assistant looked rigid: it knew wines it could not be asked
      // about by where they are from.
      const passes = await Promise.all([
        listWines(database, {
          limit: 10,
          principal,
          ...(query === undefined ? {} : { query }),
          sort: "recent",
          spaceId: space.id,
        }),
        query === undefined
          ? null
          : listWines(database, {
              limit: 10,
              principal,
              region: query,
              sort: "recent",
              spaceId: space.id,
            }),
      ]);
      for (const response of passes) {
        for (const wine of response?.data ?? []) {
          results.set(`${space.id}:${wine.id}`, {
            spaceId: space.id,
            spaceName: space.name,
            wine,
          });
        }
      }
    }
    // Every wine the reader owns from a country they named, by its stored code.
    for (const countryCode of countryCodes) {
      const response = await listWines(database, {
        countryCode,
        limit: 10,
        principal,
        sort: "recent",
        spaceId: space.id,
      });
      for (const wine of response?.data ?? []) {
        results.set(`${space.id}:${wine.id}`, { spaceId: space.id, spaceName: space.name, wine });
      }
    }
    // …and by the region text of that country's appellations, for wines whose
    // country was never recorded but whose region names the place.
    for (const region of appellationRegions) {
      const response = await listWines(database, {
        limit: 10,
        principal,
        region,
        sort: "recent",
        spaceId: space.id,
      });
      for (const wine of response?.data ?? []) {
        results.set(`${space.id}:${wine.id}`, { spaceId: space.id, spaceName: space.name, wine });
      }
    }
    // …and by grape, synonyms included, so a variety the reader named reaches
    // their wines made from it however that grape was written down.
    for (const grape of grapeNames) {
      const response = await listWines(database, {
        grape,
        limit: 10,
        principal,
        sort: "recent",
        spaceId: space.id,
      });
      for (const wine of response?.data ?? []) {
        results.set(`${space.id}:${wine.id}`, { spaceId: space.id, spaceName: space.name, wine });
      }
    }
  }
  // Whether the question found wines on its own terms. A fresh subject does; a
  // pronoun follow-up ("…and pair it?") finds nothing, and leans on the wine
  // carried from before instead.
  const foundOwnMatches = results.size > 0;
  // The carried wine resolves that follow-up — but ONLY when the question found
  // nothing itself. Forcing it in, and to the front, on every turn is what made a
  // conversation cling to one bottle: a later "¿hay un vino de Marlborough?" kept
  // answering about the wine from three turns ago and showed its facts.
  if (visibleWineId !== null && !foundOwnMatches) {
    for (const space of spaces) {
      if (results.has(`${space.id}:${visibleWineId}`)) continue;
      const response = await listWines(database, {
        limit: 100,
        principal,
        sort: "recent",
        spaceId: space.id,
      });
      const wine = response?.data.find((candidate: WineSummary) => candidate.id === visibleWineId);
      if (wine !== undefined) {
        results.set(`${space.id}:${wine.id}`, { spaceId: space.id, spaceName: space.name, wine });
      }
    }
  }
  if (results.size === 0 && broadFallback) {
    for (const space of spaces) {
      const response = await listWines(database, {
        limit: 10,
        principal,
        sort: "recent",
        spaceId: space.id,
      });
      for (const wine of response?.data ?? []) {
        results.set(`${space.id}:${wine.id}`, {
          spaceId: space.id,
          spaceName: space.name,
          wine,
        });
      }
    }
  }
  // The best match first: a wine whose whole name the question spells out,
  // then the wine matching more of its terms. Results used to keep the order
  // the passes found them in, so a wine matching one stray word could lead.
  const spelled = ` ${normalizeWineText(message)} `;
  const relevance = (result: AssistantSearchResult) => {
    const name = normalizeWineText(result.wine.displayName);
    const text = normalizeWineText(
      [result.wine.displayName, result.wine.producerName ?? "", result.wine.region ?? ""].join(" "),
    );
    return (
      (name.length >= 3 && spelled.includes(` ${name} `) ? 100 : 0) +
      terms.filter((term) => text.includes(term)).length
    );
  };
  const ordered = [...results.values()].sort((left, right) => {
    // Bring the carried wine to the front only when it IS the subject — the
    // follow-up case where the question found nothing of its own. On a fresh
    // subject the genuine top match must lead, not the wine held from before.
    if (visibleWineId !== null && !foundOwnMatches) {
      return Number(right.wine.id === visibleWineId) - Number(left.wine.id === visibleWineId);
    }
    return relevance(right) - relevance(left);
  });
  return { results: ordered.slice(0, 10), terms };
}

export type AssistantToolName =
  | "build_recommendation"
  | "compare_wines"
  | "create_action_draft"
  | "find_price_observations"
  | "get_taste_profile"
  | "get_wine_context"
  | "research_wine"
  | "search_memory";

export async function auditToolRun(
  database: D1Database,
  options: {
    actorId: string;
    arguments: unknown;
    citationIds?: string[];
    latencyMs: number;
    outcome: "error" | "forbidden" | "insufficient_data" | "not_found" | "ok";
    provider: "cloudflare" | "none";
    resultCount: number;
    ruleVersion: string;
    spaceId: string;
    toolName: AssistantToolName;
    turnId: string;
  },
) {
  const argumentsHash = await sha256Base64Url(JSON.stringify(options.arguments));
  await database
    .prepare(
      `INSERT INTO assistant_tool_runs (
        id, space_id, actor_user_id, turn_id, tool_name, arguments_hash,
        outcome, result_count, citation_ids_json, provider, model_version,
        rule_version, latency_ms, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    )
    .bind(
      ulid(),
      options.spaceId,
      options.actorId,
      options.turnId,
      options.toolName,
      argumentsHash,
      options.outcome,
      options.resultCount,
      JSON.stringify(options.citationIds ?? []),
      options.provider,
      options.ruleVersion,
      options.latencyMs,
      new Date().toISOString(),
    )
    .run();
}

export async function getVisibleWineContext(
  database: D1Database,
  principal: FirebasePrincipal,
  results: AssistantSearchResult[],
  visibleWineId: string | null,
): Promise<{ citations: Source[]; context: AssistantWineContext | null }> {
  if (visibleWineId === null) return { citations: [], context: null };
  const visible = results.find((result) => result.wine.id === visibleWineId);
  if (visible === undefined) return { citations: [], context: null };
  const response = await listWineFacts(database, {
    principal,
    spaceId: visible.spaceId,
    wineId: visibleWineId,
  });
  if (response === null) return { citations: [], context: null };
  // A discarded (retired) fact must never reach Vicenç — the reader threw it out,
  // so the assistant should not repeat it as if it were still evidence.
  const liveFacts = response.data.facts.filter((fact: Fact) => fact.status !== "retired");
  const citations = new Map<string, Source>();
  for (const fact of liveFacts) {
    for (const citation of fact.citations) citations.set(citation.source.id, citation.source);
  }
  return {
    citations: [...citations.values()].slice(0, 8),
    context: {
      conflicts: response.data.conflicts.slice(0, 25),
      facts: liveFacts.slice(0, 50),
      spaceId: visible.spaceId,
      wineId: visibleWineId,
    },
  };
}

/**
 * The summary card beside Vicenç's answer: the reader's own submitted
 * tastings in every Space they are a member of — their taste is theirs, not
 * one Space's — the same tastings the full profile reads.
 */
export async function getCurrentUserTasteProfile(
  database: D1Database,
  principal: FirebasePrincipal,
): Promise<AssistantTasteProfile> {
  const aggregate = await database
    .prepare(
      `SELECT COUNT(*) AS sample_size, AVG(note.score_100) AS average_score,
        SUM(CASE WHEN note.would_buy = 'yes' THEN 1 ELSE 0 END) AS would_buy_yes_count
      FROM tasting_notes note
      JOIN users actor ON actor.id = note.author_user_id
      JOIN space_memberships membership ON membership.space_id = note.space_id
        AND membership.user_id = actor.id
      JOIN spaces space ON space.id = note.space_id
      WHERE actor.firebase_uid = ? AND actor.deleted_at IS NULL
        AND membership.status = 'active' AND space.deleted_at IS NULL
        AND note.state = 'submitted' AND note.deleted_at IS NULL`,
    )
    .bind(principal.firebaseUid)
    .first<{
      average_score: number | null;
      sample_size: number;
      would_buy_yes_count: number | null;
    }>();
  const sampleSize = aggregate?.sample_size ?? 0;
  const sufficient = sampleSize >= 3;
  const descriptors = sufficient
    ? await database
        .prepare(
          `SELECT descriptor.descriptor_code, COUNT(*) AS uses
          FROM tasting_descriptors descriptor
          JOIN tasting_notes note ON note.id = descriptor.tasting_note_id
            AND note.space_id = descriptor.space_id
          JOIN users actor ON actor.id = note.author_user_id
          WHERE actor.firebase_uid = ? AND actor.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM space_memberships membership
              WHERE membership.space_id = note.space_id AND membership.user_id = actor.id
                AND membership.status = 'active')
            AND note.state = 'submitted' AND note.deleted_at IS NULL
          GROUP BY descriptor.descriptor_code
          ORDER BY uses DESC, descriptor.descriptor_code
          LIMIT 10`,
        )
        .bind(principal.firebaseUid)
        .all<{ descriptor_code: string; uses: number }>()
    : { results: [] };
  return {
    averageScore: sufficient ? (aggregate?.average_score ?? null) : null,
    confidence: confidenceForSample(sampleSize),
    descriptorCodes: descriptors.results.map((row) => row.descriptor_code),
    minimumSubmittedNotes: 3,
    sampleSize,
    subject: "current_user",
    wouldBuyYesCount: sufficient ? (aggregate?.would_buy_yes_count ?? 0) : null,
  };
}

export async function compareSearchResults(
  database: D1Database,
  principal: FirebasePrincipal,
  results: AssistantSearchResult[],
): Promise<AssistantWineComparison[]> {
  if (results.length < 2) return [];
  const comparisons: AssistantWineComparison[] = [];
  for (const result of results.slice(0, 6)) {
    const personal = await database
      .prepare(
        `SELECT COUNT(*) AS sample_size, AVG(note.score_100) AS average_score
        FROM tasting_notes note
        JOIN users actor ON actor.id = note.author_user_id
        JOIN space_memberships membership ON membership.space_id = note.space_id
          AND membership.user_id = actor.id
        WHERE actor.firebase_uid = ? AND actor.deleted_at IS NULL
          AND membership.status = 'active' AND note.space_id = ? AND note.wine_id = ?
          AND note.state = 'submitted' AND note.deleted_at IS NULL`,
      )
      .bind(principal.firebaseUid, result.spaceId, result.wine.id)
      .first<{ average_score: number | null; sample_size: number }>();
    const sampleSize = personal?.sample_size ?? 0;
    comparisons.push({
      factual: {
        noteCount: result.wine.noteCount,
        region: result.wine.region,
        score100: result.wine.score100,
        vintageYear: result.wine.vintageYear,
        wineType: result.wine.wineType,
      },
      personal: {
        averageScore: sampleSize >= 3 ? (personal?.average_score ?? null) : null,
        confidence: confidenceForSample(sampleSize),
        sampleSize,
      },
      spaceId: result.spaceId,
      wineId: result.wine.id,
      wineName: result.wine.displayName,
    });
  }
  return comparisons;
}

export async function findStoredPrices(
  database: D1Database,
  principal: FirebasePrincipal,
  results: AssistantSearchResult[],
): Promise<PriceObservation[]> {
  const observations: PriceObservation[] = [];
  for (const result of results.slice(0, 6)) {
    const response = await listPriceObservations(database, {
      freshnessDays: 90,
      principal,
      spaceId: result.spaceId,
      wineId: result.wine.id,
    });
    observations.push(...(response?.data.observations.slice(0, 5) ?? []));
  }
  return observations
    .sort(
      (left, right) =>
        right.observedAt.localeCompare(left.observedAt) || left.id.localeCompare(right.id),
    )
    .slice(0, 25);
}

export async function buildRecommendations(
  database: D1Database,
  principal: FirebasePrincipal,
  results: AssistantSearchResult[],
): Promise<AssistantRecommendation[]> {
  const ranked: Array<AssistantRecommendation & { deterministicScore: number }> = [];
  for (const result of results.slice(0, 12)) {
    const aggregate = await database
      .prepare(
        `SELECT COUNT(*) AS sample_size, AVG(note.score_100) AS average_score,
          SUM(CASE WHEN note.would_buy = 'yes' THEN 1 ELSE 0 END) AS would_buy_yes_count
        FROM tasting_notes note
        JOIN users actor ON actor.id = note.author_user_id
        JOIN space_memberships membership ON membership.space_id = note.space_id
          AND membership.user_id = actor.id
        WHERE actor.firebase_uid = ? AND actor.deleted_at IS NULL
          AND membership.status = 'active' AND note.space_id = ? AND note.wine_id = ?
          AND note.state = 'submitted' AND note.deleted_at IS NULL`,
      )
      .bind(principal.firebaseUid, result.spaceId, result.wine.id)
      .first<{
        average_score: number | null;
        sample_size: number;
        would_buy_yes_count: number | null;
      }>();
    const sampleSize = aggregate?.sample_size ?? 0;
    const averageScore = sampleSize >= 3 ? (aggregate?.average_score ?? null) : null;
    const wouldBuyYesCount = sampleSize >= 3 ? (aggregate?.would_buy_yes_count ?? 0) : 0;
    const prices = await listPriceObservations(database, {
      freshnessDays: 90,
      principal,
      spaceId: result.spaceId,
      wineId: result.wine.id,
    });
    const latestPrice = prices?.data.observations[0] ?? null;
    // How many unopened bottles the reader actually has, so a recommendation to
    // open one is only ever made for a wine they can open — a finished, gifted,
    // or never-stocked wine is one to seek out again, not to reach for tonight.
    const availability = await database
      .prepare(
        `SELECT COUNT(*) AS owned FROM bottles
        WHERE space_id = ? AND wine_id = ? AND state = 'owned' AND deleted_at IS NULL`,
      )
      .bind(result.spaceId, result.wine.id)
      .first<{ owned: number }>();
    const availableBottles = availability?.owned ?? 0;
    const reasonCodes: AssistantRecommendation["reasonCodes"] = [];
    if (availableBottles > 0) reasonCodes.push("in_cellar");
    else reasonCodes.push("not_in_cellar");
    if (sampleSize < 3) reasonCodes.push("limited_history");
    if (averageScore !== null && averageScore >= 85) reasonCodes.push("personal_high_score");
    if (wouldBuyYesCount > 0) reasonCodes.push("would_buy_history");
    if (latestPrice === null) reasonCodes.push("price_unknown");
    else if (!latestPrice.isStale) reasonCodes.push("recent_price");
    const deterministicScore =
      (averageScore ?? 0) * 10 +
      wouldBuyYesCount * 25 +
      (latestPrice !== null && !latestPrice.isStale ? 5 : 0);
    const label: AssistantRecommendation["label"] =
      sampleSize < 3
        ? "insufficient"
        : averageScore !== null && averageScore >= 88 && wouldBuyYesCount > 0
          ? "strong"
          : averageScore !== null && averageScore >= 82
            ? "good"
            : "explore";
    ranked.push({
      availableBottles,
      averageScore,
      deterministicScore,
      label,
      latestPrice,
      rank: 1,
      reasonCodes: reasonCodes.length === 0 ? ["limited_history"] : reasonCodes,
      sampleSize,
      spaceId: result.spaceId,
      wineId: result.wine.id,
      wineName: result.wine.displayName,
      wouldBuyYesCount,
    });
  }
  return ranked
    .sort(
      (left, right) =>
        right.deterministicScore - left.deterministicScore ||
        left.wineName.localeCompare(right.wineName) ||
        left.wineId.localeCompare(right.wineId),
    )
    .map((recommendation, index) => ({
      availableBottles: recommendation.availableBottles,
      averageScore: recommendation.averageScore,
      label: recommendation.label,
      latestPrice: recommendation.latestPrice,
      rank: index + 1,
      reasonCodes: recommendation.reasonCodes,
      sampleSize: recommendation.sampleSize,
      spaceId: recommendation.spaceId,
      wineId: recommendation.wineId,
      wineName: recommendation.wineName,
      wouldBuyYesCount: recommendation.wouldBuyYesCount,
    }));
}
