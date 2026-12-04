import type {
  AssistantRecommendation,
  AssistantSearchResult,
  AssistantTasteProfile,
  AssistantTurnRequest,
  AssistantTurnResponse,
  AssistantWineComparison,
  Fact,
  PriceObservation,
  Source,
  WineGrapeSummary,
} from "@vadevi/contracts";
import type {
  AssistantLanguagePort,
  AssistantLanguageStatement,
  FoodIdeasPort,
  FoodPairingPort,
  PairingWineStyle,
  SemanticNotePort,
} from "@vadevi/domain";
import { ulid } from "ulid";

import { describeDish, profileDish, recognisedDish } from "../adapters/dish-profile";
import type { FirebasePrincipal } from "../types";
import { questionIsUnclear } from "./assistant-question";
import { grapeReferencesFor } from "./grape-reference";
import { getSource, listWineFacts } from "./provenance";
import { normalizeWineText } from "./wine-memory";
import { getPersonalStats, getSpaceStats } from "./stats";
import { getTasteDeclaration } from "./taste-declaration";
import { getTasteProfile } from "./taste-profile";
import {
  cappedCitations,
  declaredStatement,
  languageStatements,
  localizedCopy,
  localizedPersonalBasis,
  statsStatement,
  tasteStatement,
  unclearTurn,
} from "./assistant-copy";
import {
  asksAboutThisYear,
  dishFromMessage,
  requestsCollectionOverview,
  requestsComparison,
  requestsPairing,
  requestsPrice,
  requestsRecommendation,
  requestsReferenceComparison,
  requestsStats,
  requestsTasteProfile,
  wineTypeFromMessage,
} from "./assistant-intent";
import { librarySourceId, loadLibraryStatements } from "./assistant-library-statements";
import {
  allowedSpaces,
  auditToolRun,
  buildRecommendations,
  compareSearchResults,
  findStoredPrices,
  getCurrentUserTasteProfile,
  getVisibleWineContext,
  loadCollectionOverview,
  loadReaderTastingNotes,
  matchCellarToPairing,
  ownedBottleCounts,
  searchMemory,
  searchNotesSemantically,
  visibleWineResult,
} from "./assistant-tools";

export async function runDeterministicAssistantTurn(
  database: D1Database,
  options: {
    /** The reader's or the deployment's daily cap on AI replies is reached, so
     *  this turn runs without the model — and must say so, not "the AI could
     *  not answer", which reads as an outage and sends people looking for one. */
    aiBudgetReached?: boolean;
    aiProvider: "cloudflare" | "none";
    externalResearch: boolean;
    foodIdeas?: FoodIdeasPort | null;
    language: AssistantLanguagePort | null;
    pairing: FoodPairingPort | null;
    principal: FirebasePrincipal;
    request: AssistantTurnRequest;
    requestId: string;
    semanticNotes: SemanticNotePort | null;
    spaceId: string;
  },
): Promise<AssistantTurnResponse | null> {
  const spaces = await allowedSpaces(
    database,
    options.principal,
    options.spaceId,
    options.request.context.allowedCrossSpaceIds,
  );
  if (spaces === null) return null;
  const turnId = ulid();
  // A message that asks nothing — "¿qué" sent before the rest was typed — is
  // answered with a request to rephrase: no search, no model, nothing made up.
  if (questionIsUnclear(options.request.message)) {
    return unclearTurn(options, turnId);
  }
  let toolCalls = 0;
  const searchStartedAt = Date.now();
  const overview = requestsCollectionOverview(options.request.message);
  const searchResult = await searchMemory(
    database,
    options.principal,
    spaces,
    options.request.message,
    options.request.context.visibleWineId,
    requestsRecommendation(options.request.message) ||
      requestsPrice(options.request.message) ||
      overview,
  );
  const terms = searchResult.terms;
  let results = searchResult.results;
  // A question about the collection as a whole is answered from the whole
  // collection: load it, rank it by the reader's own score, and hand the model
  // a summary statement it can count from — so "how many have I tried?" and
  // "which did I score highest?" are answered with cited facts, not a guess.
  let collectionStatement: AssistantLanguageStatement | null = null;
  if (overview) {
    const collection = await loadCollectionOverview(database, options.principal, spaces);
    if (collection.total > 0) {
      results = collection.wines.slice(0, 20);
      const top = collection.wines
        .filter((entry) => entry.wine.score100 !== null)
        .slice(0, 5)
        .map((entry) => `${entry.wine.displayName} (${entry.wine.score100})`)
        .join("; ");
      collectionStatement = {
        evidenceClass: "observed",
        id: "collection-overview",
        sampleSize: collection.total,
        sourceIds: [],
        text: `collection total ${collection.total} wines; ${collection.scored} scored; top by your score: ${top || "none scored yet"}`,
      };
    }
  }
  // A question about the reader's numbers is answered from the same counts
  // the numbers page shows: their own everywhere, and — in a shared Space —
  // everyone's there too, each said to be whose it is.
  const statsStatements: AssistantLanguageStatement[] = [];
  if (requestsStats(options.request.message)) {
    const period = asksAboutThisYear(options.request.message)
      ? { from: `${new Date().getUTCFullYear()}-01-01` }
      : {};
    const personal = await getPersonalStats(database, options.principal, period);
    if (personal !== null) {
      statsStatements.push(
        statsStatement(personal, "the reader's own numbers, in all their Spaces"),
      );
    }
    const space = await database
      .prepare(`SELECT type FROM spaces WHERE id = ? AND deleted_at IS NULL`)
      .bind(options.spaceId)
      .first<{ type: string }>();
    if (space !== null && space.type !== "personal") {
      const shared = await getSpaceStats(database, options.principal, options.spaceId, period);
      if (shared !== null) {
        statsStatements.push(
          statsStatement(shared, "everyone's numbers in the shared Space the reader is in"),
        );
      }
    }
  }
  // A note matches by meaning, so "mineral wines" finds a note that says fresh
  // and mineral in any language. It is a fallback for when the term search would
  // MISS a wine — so it runs only when that search found nothing. Letting it ride
  // alongside a search that already answered padded "matching wines" with a
  // note-similar but off-topic bottle — a Rioja surfacing on "¿tengo un vino de
  // Nueva Zelanda?". Skipped too for a whole-collection question, which has it all.
  let semanticStatements: AssistantLanguageStatement[] = [];
  let semanticStatementWineId = new Map<string, string>();
  if (options.semanticNotes !== null && !overview && terms.length > 0 && results.length === 0) {
    const semantic = await searchNotesSemantically(
      database,
      options.principal,
      options.semanticNotes,
      options.request.message,
      spaces,
      5,
    );
    if (semantic.results.length > 0) {
      const merged = new Map(
        results.map((result) => [`${result.spaceId}:${result.wine.id}`, result]),
      );
      for (const result of semantic.results) {
        merged.set(`${result.spaceId}:${result.wine.id}`, result);
      }
      results = [...merged.values()].slice(0, 12);
      semanticStatements = semantic.statements;
      semanticStatementWineId = semantic.statementWineId;
    }
  }
  await auditToolRun(database, {
    actorId: spaces[0]!.actor_user_id,
    arguments: {
      limit: 10,
      ruleVersion: "deterministic-search-2026.1",
      spaceIds: spaces.map((space) => space.id),
      terms,
      visibleWineId: options.request.context.visibleWineId,
    },
    latencyMs: Math.max(0, Date.now() - searchStartedAt),
    outcome: results.length === 0 ? "not_found" : "ok",
    provider: options.aiProvider,
    resultCount: results.length,
    ruleVersion: "deterministic-search-2026.1",
    spaceId: options.spaceId,
    toolName: "search_memory",
    turnId,
  });
  toolCalls += 1;

  // "Which of MY wines go with duck?" — the pairing source says what styles suit
  // the dish, and those criteria rank the reader's OWN wines, never a bottle they
  // do not own. The dish leaves the device; the wines never do. Off unless the
  // deployment enabled the provider.
  let pairingStatements: AssistantLanguageStatement[] = [];
  // Sources behind any cited pairing note surfaced below, merged into the turn's
  // citations so the advice shows where it came from.
  const pairingCitationSources: Source[] = [];
  // "What can I pair the Naltros with?" is the OTHER direction — a wine looking
  // for a dish — and the provider only answers dish → wine styles. Sending the
  // wine's own name as if it were a dish produced nonsense (a bottle unrelated to
  // the question), so that path is answered separately, below.
  const askedType = wineTypeFromMessage(options.request.message);
  // The wine the reader spelled out. Kept apart from the other ways a wine is
  // resolved, because naming a bottle outright is the one unambiguous signal that
  // the question is about that bottle and no other.
  const wineNamedInMessage =
    results.find((result) => {
      const name = normalizeWineText(result.wine.displayName);
      return name.length >= 3 && normalizeWineText(options.request.message).includes(name);
    }) ?? null;
  const namedWine =
    wineNamedInMessage ??
    // "…with that cava?" points at a wine by style rather than by name. When the
    // reader owns exactly one wine of that style, the question is about it.
    (askedType === null
      ? null
      : (() => {
          const ofType = results.filter((result) => result.wine.wineType === askedType);
          return ofType.length === 1 ? ofType[0]! : null;
        })()) ??
    // "…and what can I pair IT with?" names nothing at all, so the antecedent has
    // to come from the screen: the wine last surfaced. But ONLY for a pronoun
    // follow-up like this — a pairing question. A fresh subject question ("¿hay un
    // vino de Marlborough?") must not drag the previously focused wine in and
    // answer about it; that made a Marlborough search show a carried wine's facts.
    //
    // And only when the question names no food. "What do I pair a roast chicken
    // with?" is a dish looking for a wine, not the wine on screen looking for a
    // dish — but with a bottle open on the evidence page it was read as the
    // second, the dish pairing below was skipped entirely, and the answer came
    // back about that bottle with nothing but its own narrative to stand on.
    (requestsPairing(options.request.message) &&
    !recognisedDish(profileDish(dishFromMessage(options.request.message)))
      ? (results.find((result) => result.wine.id === options.request.context.visibleWineId) ??
        (await visibleWineResult(
          database,
          options.principal,
          spaces,
          options.request.context.visibleWineId,
        )))
      : null);
  const namesOwnWine = namedWine !== null;
  // The antecedent may not be among the search hits — "pair it with" matches
  // nothing in particular — so once found it joins the results, or the answer
  // would be about a wine the reader never sees listed.
  if (namedWine !== null && !results.some((result) => result.wine.id === namedWine.wine.id)) {
    results = [namedWine, ...results];
  }
  // A pairing question that names one bottle is about THAT bottle. Search also
  // returns near matches, and handing them all to the model made it answer about
  // another wine entirely ("what can I pair the Naltros with?" opening with El
  // Coto). Narrowed to pairing only: comparisons and recommendations legitimately
  // need the other results.
  // Asking about a wine by name is about THAT wine, whatever is being asked. Only
  // three kinds of question legitimately want the others alongside it: comparing
  // wines, asking for a recommendation, and surveying the whole collection. Any
  // other question naming one bottle — "how did I rate the Kiwi Trail?" — was
  // listing every near match as a "matching wine", which reads as though the
  // answer covers them too.
  const comparesWithReference = requestsReferenceComparison(options.request.message);
  const aboutSeveralWines =
    overview ||
    (requestsComparison(options.request.message) && !comparesWithReference) ||
    requestsRecommendation(options.request.message);
  const focusOne = (wine: AssistantSearchResult) => {
    results = [wine];
    // A note surfaced only because it reads similarly — the reader's note on
    // another wine — must not travel with it. It was what put "no hay información
    // sobre EL COTO" into an answer about the Kiwi Trail.
    semanticStatements = semanticStatements.filter(
      (statement) => semanticStatementWineId.get(statement.id) === wine.wine.id,
    );
  };
  if (requestsPairing(options.request.message) && namedWine !== null) {
    focusOne(namedWine);
  } else if (wineNamedInMessage !== null && !aboutSeveralWines) {
    focusOne(wineNamedInMessage);
  } else if (requestsPairing(options.request.message) && askedType !== null) {
    // Several wines of the named style: still better to answer about those than
    // to hand the model the whole cellar as "matching wines".
    const ofType = results.filter((result) => result.wine.wineType === askedType);
    if (ofType.length > 0) results = ofType;
  }
  if (options.pairing !== null && requestsPairing(options.request.message) && !namesOwnWine) {
    const dish = dishFromMessage(options.request.message);
    try {
      const pairing = await options.pairing.pair({ dish, locale: options.request.locale });
      if (pairing.status === "success" && pairing.data.styles.length > 0) {
        const collection = await loadCollectionOverview(database, options.principal, spaces);
        const matches = matchCellarToPairing(collection.wines, pairing.data.styles);
        if (matches.length > 0) {
          const merged = new Map(
            results.map((result) => [`${result.spaceId}:${result.wine.id}`, result]),
          );
          for (const match of matches) {
            merged.set(`${match.result.spaceId}:${match.result.wine.id}`, match.result);
          }
          results = [...merged.values()].slice(0, 12);
        }
        // How many of each matched wine the reader actually has standing in the
        // cellar. "You have tasted this" and "you can open this tonight" are
        // different answers to a pairing question, and running them together
        // recommends a bottle that is not there.
        const owned = await ownedBottleCounts(
          database,
          matches.map((match) => ({ spaceId: match.result.spaceId, wineId: match.result.wine.id })),
        );

        // The general answer first, the reader's own wines second. Three kinds
        // of statement, in the order the answer should be given: what the plate
        // is, what a wine therefore needs, and only then which of their bottles
        // has it. Without the first two the model can only list wines, which is
        // what it did while the criteria statement threw the reasoning away.
        pairingStatements = [
          {
            evidenceClass: "inferred",
            id: "pairing-dish",
            sampleSize: null,
            sourceIds: [],
            text: `the dish "${dish}" is ${describeDish(dish)}`,
          },
          ...pairing.data.styles.map((style: PairingWineStyle, index: number) => ({
            evidenceClass: "inferred" as const,
            id: `pairing-style-${index + 1}`,
            sampleSize: null,
            sourceIds: [],
            // The description is the rule that chose this style — "high acidity
            // to cut the fat". It is the whole point of the answer.
            text:
              `a wine style that suits "${dish}" in general, whether or not the reader owns one: ` +
              `${style.name}${style.grapes.length > 0 ? ` (${style.grapes.join(", ")})` : ""}` +
              `${style.region === null ? "" : `, for example from ${style.region}`}` +
              `${style.description === null || style.description === "" ? "" : ` — it works because it brings ${style.description}`}`,
          })),
          ...matches.map((match) => {
            const bottles = owned.get(`${match.result.spaceId}:${match.result.wine.id}`) ?? 0;
            return {
              evidenceClass: "inferred" as const,
              id: `pairing-${match.result.wine.id}`,
              sampleSize: null,
              sourceIds: [],
              text:
                `among the reader's own wines, ${match.result.wine.displayName} fits those criteria ` +
                `because it matches ${match.reasons.join(", ")}; ` +
                (bottles > 0
                  ? `they have ${bottles} bottle${bottles === 1 ? "" : "s"} of it in the cellar and could open one tonight`
                  : `they have tasted it but own no bottle of it right now, so it is one to seek out rather than to open`),
            };
          }),
        ];
      } else if (pairing.status === "unavailable" && pairing.reason === "not_found") {
        // The dish was not understood. Saying nothing let the turn quietly become
        // "here is a wine from your cellar", which answers a question the reader
        // did not ask and hides that the food was never looked at.
        pairingStatements = [
          {
            evidenceClass: "inferred",
            id: "pairing-unknown-dish",
            sampleSize: null,
            sourceIds: [],
            text:
              `no wine-style criteria could be worked out for "${dish}", because that dish is ` +
              `not in the pairing vocabulary. Say plainly that you do not know this one, then ` +
              `ask a single closed question the reader can answer in one word, offering the ` +
              `choices: is the main thing on the plate red meat, white meat, oily fish, lean ` +
              `fish, shellfish, cheese, vegetables or pulses — and is it grilled, roasted, ` +
              `fried, stewed, or raw? Their answer will be understood. Do not invent criteria ` +
              `and do not answer with a wine instead.`,
          },
        ];
      }
    } catch {
      // A failed pairing lookup just leaves the turn without pairing statements.
    }
    toolCalls += 1;
  }

  // Pairing the reader asked about THIS bottle, gathered from the open web during
  // research and cited: advice written about the wine, or failing that about its
  // grape. Surfaced whenever it is a pairing question about a named wine, provider
  // or not — the notes exist already and are the most grounded pairing there is,
  // so they lead, ahead of any inferred suggestion below. Retired notes are
  // excluded: the reader discarded them.
  const wantsWinePairing = namedWine !== null && requestsPairing(options.request.message);
  const pairingFacts = wantsWinePairing
    ? await listWineFacts(database, {
        principal: options.principal,
        spaceId: namedWine.spaceId,
        wineId: namedWine.wine.id,
      })
    : null;
  if (pairingFacts !== null) {
    const notes = pairingFacts.data.facts.filter(
      (fact: Fact) => fact.status !== "retired" && fact.predicate === "pairing.note",
    );
    pairingStatements = [
      ...notes.slice(0, 4).map((fact: Fact) => ({
        evidenceClass: "researched" as const,
        id: `pairing-${fact.id}`,
        sampleSize: null,
        sourceIds: fact.citations.map((citation: Fact["citations"][number]) => citation.source.id),
        text: String(fact.value),
      })),
      ...pairingStatements,
    ];
    for (const fact of notes) {
      for (const citation of fact.citations) pairingCitationSources.push(citation.source);
    }
  }

  // The reverse question — "what can I eat with THIS bottle?" — answered from the
  // wine's own recorded attributes. These are suggestions, not facts: they carry
  // the inferred class, which the prompt already treats as "my idea, not
  // established", and nothing here asserts anything new about the bottle.
  const foodIdeas = options.foodIdeas ?? null;
  if (foodIdeas !== null && namedWine !== null && requestsPairing(options.request.message)) {
    const wine = namedWine.wine;
    // What the reader recorded, plus what research found about the bottle — the
    // grape's own traits, the gathered notes, the narrative. A wine registered
    // with little detail is exactly the one whose suggestions were generic, and
    // those researched lines are what make them specific. Retired claims are
    // excluded: the reader discarded them, so they cannot inform a suggestion.
    const researchedLines = (pairingFacts?.data.facts ?? [])
      .filter(
        (fact: Fact) =>
          fact.status !== "retired" &&
          (fact.predicate === "curiosity.highlight" ||
            fact.predicate === "curiosity.note" ||
            fact.predicate === "research.summary"),
      )
      .map((fact: Fact) => String(fact.value))
      .slice(0, 8);
    // What the bottle IS, then what the sources say about it — that is the basis
    // for a pairing. The reader's own tasting lines travel separately and are
    // marked as secondary: a pairing built entirely on one impression of one
    // glass is not what someone asking "what goes with this?" wants back.
    const attributes = [
      wine.wineType === null ? null : `type: ${wine.wineType}`,
      wine.grapes.length === 0
        ? null
        : `grapes: ${wine.grapes.map((grape: WineGrapeSummary) => grape.name).join(", ")}`,
      wine.region === null ? null : `region: ${wine.region}`,
      wine.vintageYear === null ? null : `vintage: ${wine.vintageYear}`,
      ...researchedLines,
    ].filter((attribute): attribute is string => attribute !== null && attribute.length > 0);
    // The reader's own tasting lines for this bottle. They are deliberately
    // secondary — the wine's attributes lead — but they are the difference
    // between a generic suggestion and one that answers what THEY tasted.
    //
    // This used to read `namedWine.notes`, a property a search result has never
    // had, so it was always empty and no tasting ever reached a suggestion. The
    // compiler could not say so while the contract types were `any`.
    //
    // Only the reader's own notes: `loadReaderTastingNotes` already withholds a
    // co-member's written text, and the `personal` class is what marks a note as
    // the reader's own, so a peer's words cannot reach the model here either.
    const readerNotes = (await loadReaderTastingNotes(database, options.principal, [namedWine], 1))
      .filter((statement) => statement.evidenceClass === "personal")
      .map((statement) => statement.text)
      .slice(0, 2);
    if (attributes.length > 0 || readerNotes.length > 0) {
      try {
        const ideas = await foodIdeas.suggest({
          attributes,
          locale: options.request.locale,
          notes: readerNotes,
          wine: wine.displayName,
        });
        if (ideas !== null) {
          pairingStatements = [
            ...pairingStatements,
            ...ideas.map((idea, index) => ({
              evidenceClass: "inferred" as const,
              id: `food-idea-${index}`,
              sampleSize: null,
              sourceIds: [],
              // The idea already comes back in the reader's language; an English
              // wrapper here is what taught the model to answer in English.
              text: `${wine.displayName} — ${idea}`,
            })),
          ];
        }
      } catch {
        // A failed suggestion just leaves the turn without dish ideas.
      }
      toolCalls += 1;
    }
  }

  const contextStartedAt = Date.now();
  const visibleContext = await getVisibleWineContext(
    database,
    options.principal,
    results,
    options.request.context.visibleWineId,
  );
  if (options.request.context.visibleWineId !== null) {
    await auditToolRun(database, {
      actorId: spaces[0]!.actor_user_id,
      arguments: {
        sections: ["identity", "tastings", "facts", "sources"],
        spaceId: options.spaceId,
        wineId: options.request.context.visibleWineId,
      },
      citationIds: visibleContext.citations.map((source) => source.id),
      latencyMs: Math.max(0, Date.now() - contextStartedAt),
      outcome: visibleContext.context === null ? "not_found" : "ok",
      provider: options.aiProvider,
      resultCount: visibleContext.context?.facts.length ?? 0,
      ruleVersion: "wine-context-2026.1",
      spaceId: options.spaceId,
      toolName: "get_wine_context",
      turnId,
    });
    toolCalls += 1;
  }

  let tasteProfile: AssistantTasteProfile | null = null;
  const tasteStatements: AssistantLanguageStatement[] = [];
  if (requestsTasteProfile(options.request.message)) {
    const profileStartedAt = Date.now();
    tasteProfile = await getCurrentUserTasteProfile(database, options.principal);
    const full = await getTasteProfile(database, options.principal, options.request.locale);
    if (full !== null && full.confidence !== "insufficient") {
      tasteStatements.push(tasteStatement(full));
    }
    await auditToolRun(database, {
      actorId: spaces[0]!.actor_user_id,
      arguments: {
        minimumSubmittedNotes: 3,
        spaceId: options.spaceId,
        subject: "current_user",
        timeWindow: "all",
      },
      latencyMs: Math.max(0, Date.now() - profileStartedAt),
      outcome: tasteProfile.confidence === "insufficient" ? "insufficient_data" : "ok",
      provider: options.aiProvider,
      resultCount: tasteProfile.sampleSize,
      ruleVersion: "taste-profile-2026.1",
      spaceId: options.spaceId,
      toolName: "get_taste_profile",
      turnId,
    });
    toolCalls += 1;
  }
  // What they said of their taste counts for a question about it, and for a
  // recommendation — a budget, a dislike — beside what is deduced.
  if (
    requestsTasteProfile(options.request.message) ||
    requestsRecommendation(options.request.message)
  ) {
    const declaration = await getTasteDeclaration(database, options.principal);
    const declared = declaration === null ? null : declaredStatement(declaration);
    if (declared !== null) tasteStatements.push(declared);
  }

  let comparisons: AssistantWineComparison[] = [];
  if (requestsComparison(options.request.message)) {
    const comparisonStartedAt = Date.now();
    comparisons = await compareSearchResults(database, options.principal, results);
    await auditToolRun(database, {
      actorId: spaces[0]!.actor_user_id,
      arguments: {
        criteria: ["personal_match", "style"],
        spaceIds: [...new Set(results.slice(0, 6).map((result) => result.spaceId))],
        wineIds: results.slice(0, 6).map((result) => result.wine.id),
      },
      latencyMs: Math.max(0, Date.now() - comparisonStartedAt),
      outcome: comparisons.length < 2 ? "insufficient_data" : "ok",
      provider: options.aiProvider,
      resultCount: comparisons.length,
      ruleVersion: "wine-comparison-2026.1",
      spaceId: options.spaceId,
      toolName: "compare_wines",
      turnId,
    });
    toolCalls += 1;
  }

  let priceObservations: PriceObservation[] = [];
  if (requestsPrice(options.request.message)) {
    const priceStartedAt = Date.now();
    priceObservations = await findStoredPrices(database, options.principal, results);
    await auditToolRun(database, {
      actorId: spaces[0]!.actor_user_id,
      arguments: {
        freshnessDays: 90,
        includeExternal: false,
        spaceIds: [...new Set(results.slice(0, 6).map((result) => result.spaceId))],
        wineIds: results.slice(0, 6).map((result) => result.wine.id),
      },
      latencyMs: Math.max(0, Date.now() - priceStartedAt),
      outcome: priceObservations.length === 0 ? "not_found" : "ok",
      provider: options.aiProvider,
      resultCount: priceObservations.length,
      ruleVersion: "stored-price-observations-2026.1",
      spaceId: options.spaceId,
      toolName: "find_price_observations",
      turnId,
    });
    toolCalls += 1;
  }

  let recommendations: AssistantRecommendation[] = [];
  if (requestsRecommendation(options.request.message)) {
    const recommendationStartedAt = Date.now();
    recommendations = await buildRecommendations(database, options.principal, results);
    await auditToolRun(database, {
      actorId: spaces[0]!.actor_user_id,
      arguments: {
        candidateWineIds: results.slice(0, 12).map((result) => result.wine.id),
        qualitativeOnly: true,
        ruleVersion: "recommendation-2026.1",
        target: "current_user",
      },
      latencyMs: Math.max(0, Date.now() - recommendationStartedAt),
      outcome:
        recommendations.length === 0 ||
        recommendations.every((item) => item.label === "insufficient")
          ? "insufficient_data"
          : "ok",
      provider: options.aiProvider,
      resultCount: recommendations.length,
      ruleVersion: "recommendation-2026.1",
      spaceId: options.spaceId,
      toolName: "build_recommendation",
      turnId,
    });
    toolCalls += 1;
  }

  const noMatches = results.length === 0;
  const evidence: AssistantTurnResponse["data"]["evidence"] = noMatches
    ? []
    : [
        {
          evidenceClass: "observed",
          label: localizedCopy(options.request.locale, "evidence", results.length),
          sampleSize: results.length,
          sourceIds: [],
        },
      ];
  if (tasteProfile !== null && tasteProfile.confidence !== "insufficient") {
    evidence.push({
      evidenceClass: "personal",
      label: localizedPersonalBasis(options.request.locale, tasteProfile.sampleSize),
      sampleSize: tasteProfile.sampleSize,
      sourceIds: [],
    });
  }
  const citationMap = new Map(visibleContext.citations.map((source) => [source.id, source]));
  for (const source of pairingCitationSources) citationMap.set(source.id, source);
  const priceSourceIds = new Set(
    [...priceObservations, ...recommendations.map((item) => item.latestPrice)]
      .filter((price): price is PriceObservation => price !== null)
      .map((price) => price.sourceId)
      .filter((sourceId): sourceId is string => sourceId !== null),
  );
  for (const sourceId of priceSourceIds) {
    for (const space of spaces) {
      const response = await getSource(database, {
        principal: options.principal,
        sourceId,
        spaceId: space.id,
      });
      if (response !== null) {
        citationMap.set(sourceId, response.data);
        break;
      }
    }
  }
  // The reader's own detailed tasting notes for the wines in hand, so Vicenç can
  // answer "what did I say?" or "why did I score it 58?" from their words and
  // ratings. Skipped for a whole-collection question, which is aggregate.
  const noteStatements =
    options.language === null || overview
      ? []
      : await loadReaderTastingNotes(database, options.principal, results);
  const library = await loadLibraryStatements(
    database,
    options.request.message,
    options.request.locale,
  );
  // The grapes of the wine in question, from the library: what each variety
  // is typically like, so a question setting the reader's tasting against
  // "what you know of its grapes" has that side to stand on. Only for the wine
  // in hand — the one named, the only match, or the one a reference
  // comparison is about — so a list of wines is not crowded out by grapes.
  const winesInHand = overview
    ? []
    : comparesWithReference
      ? results.slice(0, 1)
      : namedWine !== null
        ? [namedWine]
        : results.length === 1
          ? results
          : [];
  const now = new Date().toISOString();
  for (const result of winesInHand) {
    const references = await grapeReferencesFor(
      database,
      result.wine.grapes.map((grape) => grape.name),
    );
    for (const reference of references) {
      if (reference.text === null) continue;
      const cited: string[] = [];
      for (const sourceUrl of reference.sourceUrls) {
        const sourceId = await librarySourceId(
          sourceUrl === reference.card.evidence[0]?.sourceUrl
            ? reference.card.id
            : `${reference.card.id}:${sourceUrl}`,
        );
        cited.push(sourceId);
        if (!library.sources.some((source) => source.id === sourceId)) {
          library.sources.push({
            canonicalUrl: sourceUrl,
            createdAt: now,
            createdByProvider: "wine-library",
            createdByUserId: null,
            id: sourceId,
            licenseIdentifier: "CC-BY-SA-4.0",
            publisher: "Wikipedia",
            retrievedAt: now,
            sourceType: "open_dataset",
            title: `${reference.card.name} — Wikipedia`,
            updatedAt: now,
          });
        }
      }
      library.statements.push({
        evidenceClass: "researched",
        id: `library-wine-${result.wine.id}-${reference.card.id}`,
        sampleSize: null,
        sourceIds: cited,
        text: `wine library, grape of ${result.wine.displayName}: ${reference.text}`,
      });
      if (!library.grapes.some((grape) => grape.id === reference.card.id)) {
        library.grapes.push({ id: reference.card.id, name: reference.card.name });
      }
    }
  }
  library.grapes.splice(3);
  for (const source of library.sources) citationMap.set(source.id, source);
  const groundStatements = [
    ...tasteStatements,
    ...statsStatements,
    ...(collectionStatement === null ? [] : [collectionStatement]),
    ...semanticStatements,
    ...pairingStatements,
    ...noteStatements,
    ...library.statements,
    ...languageStatements(
      results,
      visibleContext.context,
      tasteProfile,
      priceObservations,
      recommendations,
    ),
  ];
  // Nothing found to answer from: the model is not asked, and the reader is
  // told that — not that the AI failed, which it did not.
  const nothingToGroundOn = noMatches && groundStatements.length === 0;
  const languageResult =
    options.language === null
      ? null
      : await options.language.render({
          locale: options.request.locale,
          message: options.request.message,
          statements: groundStatements,
        });
  if (languageResult !== null) {
    await database
      .prepare(`UPDATE assistant_tool_runs SET model_version = ? WHERE turn_id = ?`)
      .bind(languageResult.modelVersion, turnId)
      .run();
  }
  // The model could not tell what was asked: say so, rather than answer
  // something else from whatever the search happened to find.
  if (languageResult?.unclear === true) return unclearTurn(options, turnId);
  const renderedClaims = languageResult?.claims ?? [];
  return {
    data: {
      citations: cappedCitations(citationMap, library.sources),
      comparisons,
      evidence,
      libraryGrapes: library.grapes,
      libraryRegions: library.regions,
      libraryTopics: library.topics,
      mode: languageResult === null ? "deterministic" : "provider",
      priceObservations,
      recommendations,
      renderedClaims,
      renderedText:
        languageResult === null
          ? localizedCopy(
              options.request.locale,
              // "AI is off" is only honest when the provider really is off. When
              // it is configured but produced nothing — a failed call, or simply
              // no matching wines to ground on — the fallback must not claim the
              // AI is disabled.
              options.aiProvider === "none"
                ? noMatches
                  ? "not_found"
                  : "found"
                : options.aiBudgetReached === true
                  ? noMatches
                    ? "not_found_capped"
                    : "found_capped"
                  : nothingToGroundOn
                    ? "not_found_empty"
                    : noMatches
                      ? "not_found_failed"
                      : "found_failed",
              results.length,
            )
          : renderedClaims
              .map((claim) => claim.text)
              .join(" ")
              .slice(0, 4_000),
      results,
      tasteProfile,
      threadId: null,
      toolAvailability: {
        ai:
          options.aiProvider === "none"
            ? "disabled"
            : options.language === null
              ? "unavailable"
              : "available",
        buildRecommendation: "available",
        compareWines: "available",
        createActionDraft: "available",
        externalResearch: options.externalResearch ? "available" : "disabled",
        findPriceObservations: "available",
        getTasteProfile: "available",
        getWineContext: "available",
        researchWine: options.externalResearch ? "available" : "disabled",
        searchMemory: "available",
      },
      turnId,
      usage: {
        externalResearchCalls: 0,
        maxExternalResearchCalls: 2,
        maxToolCalls: 6,
        toolCalls,
      },
      warnings: [
        ...(options.aiProvider === "none" ? (["ai_disabled"] as const) : []),
        "deterministic_search",
        ...(noMatches ? (["no_matches"] as const) : []),
        ...(requestsPrice(options.request.message) ? (["price_coverage_limited"] as const) : []),
        ...(recommendations.length > 0 &&
        recommendations.every((recommendation) => recommendation.label === "insufficient")
          ? (["recommendation_insufficient"] as const)
          : []),
        ...(options.aiProvider === "cloudflare" && languageResult === null
          ? (["provider_unavailable"] as const)
          : []),
      ],
      // The wine this answer was about, for the next turn's pronoun to follow: the
      // one named or resolved this turn, else the top match the answer led with
      // (search ranks it first and the statements reach the model in that order),
      // else the wine carried from before. The top match comes before the carried
      // wine so a fresh subject — "¿hay un vino de Marlborough?" — becomes the new
      // thread, while a pure follow-up, which sets namedWine to the carried wine,
      // still stays on it.
      focusWineId:
        namedWine?.wine.id ?? results[0]?.wine.id ?? options.request.context.visibleWineId ?? null,
      wineContext: visibleContext.context,
    },
  };
}
