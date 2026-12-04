import type {
  AssistantRecommendation,
  AssistantSearchResult,
  AssistantTasteProfile,
  AssistantTurnResponse,
  AssistantWineContext,
  Fact,
  PriceObservation,
  Source,
  SupportedLocale,
  TasteDeclaration,
  TasteProfile,
  TasteTrait,
  WineStats,
} from "@vadevi/contracts";
import type { AssistantLanguageStatement } from "@vadevi/domain";

import type { runDeterministicAssistantTurn } from "./assistant";

/**
 * How Vicenç's answer is worded (Q-02): the statements made from a taste
 * profile, a declaration or figures, the citations kept, the reader's
 * language, and the answer to a question it could not read. Split out of
 * `assistant.ts`, unchanged.
 */

/**
 * The wines a fact taken from them is cited to: the first three that bear
 * it — for a level read from the sheets' figures (a grape may have 170), the
 * first three that reach it, alcohol on WSET's scale, residual sugar by the
 * EU's labelling terms — enough to bear it, as the card lists all.
 */
export function citedWines(entry: {
  basis: "producers" | "producers-abv" | "producers-sugar" | "disputed" | null;
  value: string;
  wines: { abv?: number | undefined; sourceUrl: string; sugar?: number | undefined }[] | null;
}): string[] | null {
  if (entry.wines === null) return null;
  if (entry.basis === "producers-abv") {
    const level = (abv: number) => (abv < 11 ? "low" : abv < 14 ? "medium" : "high");
    return entry.wines
      .filter((wine) => wine.abv !== undefined && level(wine.abv) === entry.value)
      .slice(0, 3)
      .map((wine) => wine.sourceUrl);
  }
  if (entry.basis === "producers-sugar") {
    const level = (grams: number) =>
      grams <= 4 ? "dry" : grams <= 9 ? null : grams <= 45 ? "medium" : "sweet";
    const ends = entry.value.split("-");
    return entry.wines
      .filter((wine) => wine.sugar !== undefined && ends.includes(level(wine.sugar) ?? ""))
      .slice(0, 3)
      .map((wine) => wine.sourceUrl);
  }
  // Words three producers or more agree on: the first three bear the fact.
  return entry.wines.slice(0, 3).map((wine) => wine.sourceUrl);
}

/**
 * An answer's citations, in the order they were gathered: every library
 * source its statements lean on (a grape's facts may come from fifteen),
 * then the others while there is room, sixteen at most.
 */
export function cappedCitations(all: Map<string, Source>, library: { id: string }[]): Source[] {
  const kept = new Set(library.map((source) => source.id));
  let room = Math.max(0, 8 - kept.size);
  return [...all.values()].filter((source) => kept.has(source.id) || room-- > 0).slice(0, 16);
}

/** What the reader says of their own taste, as theirs and apart from what is deduced. */
export function declaredStatement(
  declaration: TasteDeclaration,
): AssistantLanguageStatement | null {
  const money = (minor: number | null, currency: string) =>
    minor === null ? null : `${(minor / 100).toFixed(2)} ${currency}`;
  const budget =
    declaration.budget === null
      ? null
      : [
          money(declaration.budget.lowMinor, declaration.budget.currency),
          money(declaration.budget.highMinor, declaration.budget.currency),
        ]
          .map((value) => value ?? "…")
          .join(" to ");
  const parts = [
    declaration.likes === null ? null : `likes: ${declaration.likes}`,
    declaration.dislikes === null ? null : `dislikes: ${declaration.dislikes}`,
    declaration.exploring === null ? null : `exploring: ${declaration.exploring}`,
    budget === null ? null : `usual budget a bottle: ${budget}`,
    declaration.note === null ? null : `note: ${declaration.note}`,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return null;
  return {
    evidenceClass: "personal",
    id: "taste-declared",
    sampleSize: null,
    sourceIds: [],
    text: `what the reader says of their own taste, in their own words — declared by them, not deduced from their tastings: ${parts.join("; ")}. Where it and their tastings disagree, say both, and that they differ`,
  };
}

/** The full profile as one statement the model can say and qualify. */
export function tasteStatement(profile: TasteProfile): AssistantLanguageStatement {
  const trait = (entry: TasteTrait) =>
    `${entry.kind} ${entry.label} ${entry.pointsVersusAverage > 0 ? "+" : ""}${entry.pointsVersusAverage} points over ${entry.notes} tastings (${entry.wines.map((wine) => wine.wineName).join(", ")})`;
  const money = (minor: number, currency: string) => `${(minor / 100).toFixed(2)} ${currency}`;
  const parts = [
    `the reader's taste, read from ${profile.sampleSize} of their own submitted tastings in all their Spaces; confidence ${profile.confidence}; average score ${profile.averageScore ?? "none"}${profile.scoreSpread === null ? "" : `, usually within ${profile.scoreSpread} points of it`}`,
    `scored above their own average: ${profile.likes.map(trait).join("; ") || "nothing clear yet"}`,
    `scored below their own average: ${profile.dislikes.map(trait).join("; ") || "nothing clear yet"}`,
    `what they taste most: ${profile.habits.mostTasted.map((entry) => `${entry.kind} ${entry.label} ${Math.round(entry.share * 100)}% of tastings`).join(", ") || "too few to say"}`,
    ...(profile.tensions.length === 0
      ? []
      : [
          `among what they taste most, scored below their average: ${profile.tensions.map((entry) => `${entry.kind} ${entry.label}`).join(", ")}`,
        ]),
    ...profile.habits.prices.map(
      (price) =>
        `a bottle usually costs them ${money(price.medianUnitMinor, price.currency)} (median of ${price.purchases} purchases)`,
    ),
    ...(profile.habits.rebought.length === 0
      ? []
      : [
          `bought more than once: ${profile.habits.rebought.map((wine) => `${wine.wineName} (${wine.purchases})`).join(", ")}`,
        ]),
    ...(profile.habits.boughtNotLiked.length === 0
      ? []
      : [
          `bought, then scored well below their average: ${profile.habits.boughtNotLiked.map((wine) => `${wine.wineName} (${wine.score})`).join(", ")}`,
        ]),
    ...(profile.evolution === null
      ? []
      : [
          `last twelve months (${profile.evolution.recentNotes} tastings, average ${profile.evolution.recentAverage ?? "none"}) against before (${profile.evolution.earlierNotes}, average ${profile.evolution.earlierAverage ?? "none"}): ${profile.evolution.shifts.map((shift) => `${shift.kind} ${shift.label} from ${Math.round(shift.earlierShare * 100)}% to ${Math.round(shift.recentShare * 100)}%`).join(", ") || "no clear shift"}`,
        ]),
    ...(profile.inCellar.length === 0
      ? []
      : [
          `unopened in their cellars and sharing what they like: ${profile.inCellar.map((wine) => `${wine.wineName} (${wine.matches.map((match) => `${match.kind} ${match.label}`).join(", ")})`).join("; ")}`,
        ]),
    "speak of these as tendencies in the reader's own tastings, never as facts about wine; say how many tastings a tendency rests on, and that few tastings make it tentative",
  ];
  return {
    evidenceClass: "personal",
    id: "taste-profile-full",
    sampleSize: profile.sampleSize,
    sourceIds: [],
    text: parts.join("; "),
  };
}

/** The numbers page as one statement the model can count and quote from. */
export function statsStatement(stats: WineStats, whose: string): AssistantLanguageStatement {
  const money = (minor: number, currency: string) => `${(minor / 100).toFixed(2)} ${currency}`;
  const list = (rows: { count: number; key: string }[]) =>
    rows.map((row) => `${row.key} ${row.count}`).join(", ") || "none recorded";
  const tastings = stats.tastings;
  const parts = [
    `${whose}${stats.period.from === null ? "" : ` since ${stats.period.from}`}`,
    `${stats.wines.total} wines recorded, tasted, bought or kept`,
    `${tastings.total} tastings, ${tastings.scored} scored, average score ${tastings.averageScore ?? "none"}`,
    `${tastings.atOrAbove90} scored 90 or more`,
    `scores: ${tastings.scoreBands.map((band) => `${band.band.replace("_", "–").replace("under–", "under ")} ${band.count}`).join(", ")}`,
    `would buy again: yes ${tastings.wouldBuy.yes}, no ${tastings.wouldBuy.no}; would drink again: yes ${tastings.wouldDrinkAgain.yes}, no ${tastings.wouldDrinkAgain.no}; memorable ${tastings.memorable}`,
    `best scored: ${tastings.topWines.map((wine) => `${wine.wineName} (${wine.score})`).join("; ") || "none"}`,
    `by type: ${list(stats.wines.byType)}`,
    `by country: ${list(stats.wines.byCountry)}${stats.wines.countriesInferred === 0 ? "" : ` (${stats.wines.countriesInferred} of them have no country recorded and are placed by their region)`}`,
    `by region: ${list(stats.wines.byRegion)}`,
    `by grape: ${list(stats.wines.byGrape)}`,
    ...(stats.spending.length === 0
      ? ["no purchases recorded"]
      : stats.spending.map(
          (row) =>
            `spent ${money(row.totalMinor, row.currency)} in ${row.purchases} purchases (${row.bottles} bottles${row.averageBottleMinor === null ? "" : `, ${money(row.averageBottleMinor, row.currency)} a bottle on average`}); by year ${row.byYear.map((year) => `${year.year} ${money(year.totalMinor, row.currency)}`).join(", ")}; most at ${row.topMerchants.map((merchant) => `${merchant.name} ${money(merchant.totalMinor, row.currency)}`).join(", ")}`,
        )),
    `best value (price for each point, among wines at or above the average score): ${stats.bestValue.map((wine) => `${wine.wineName} ${wine.score} points for ${money(wine.unitAmountMinor, wine.currency)}`).join("; ") || "none"}`,
    `cellar: ${stats.cellar.owned} bottles waiting, ${stats.cellar.opened} open, ${stats.cellar.finished} finished, ${stats.cellar.gifted} given away${stats.cellar.averageDaysToOpen === null ? "" : `; a bottle waits ${stats.cellar.averageDaysToOpen} days on average before it is opened`}`,
    `wishlist ${stats.wishlist.active}`,
    "amounts in different currencies are never added together",
  ];
  return {
    evidenceClass: "observed",
    id: `stats-${stats.scope}`,
    sampleSize: tastings.total,
    sourceIds: [],
    text: parts.join("; "),
  };
}

export function confidenceForSample(sampleSize: number): AssistantTasteProfile["confidence"] {
  if (sampleSize < 3) return "insufficient";
  if (sampleSize < 5) return "low";
  if (sampleSize < 10) return "medium";
  return "high";
}

export function localizedPersonalBasis(locale: SupportedLocale, count: number): string {
  const copy: Record<SupportedLocale, string> = {
    ca: `Basat en ${count} notes de tast enviades per tu`,
    de: `Basierend auf ${count} deiner eingereichten Verkostungsnotizen`,
    en: `Based on ${count} of your submitted tasting notes`,
    es: `Basado en ${count} notas de cata tuyas enviadas`,
    fr: `Basé sur ${count} de vos notes de dégustation envoyées`,
    it: `Basato su ${count} tue note di degustazione inviate`,
    nl: `Gebaseerd op ${count} van je ingediende proefnotities`,
    "pt-PT": `Baseado em ${count} notas de prova submetidas por si`,
  };
  return copy[locale]!;
}

export function localizedCopy(
  locale: SupportedLocale,
  kind:
    | "evidence"
    | "found"
    | "found_capped"
    | "found_failed"
    | "not_found"
    | "not_found_capped"
    | "not_found_empty"
    | "not_found_failed"
    | "unclear",
  count: number,
): string {
  const copy: Record<SupportedLocale, Record<typeof kind, string>> = {
    ca: {
      evidence: `${count} registres coincidents de la Memòria del vi`,
      found: `He trobat ${count} ${count === 1 ? "vi coincident" : "vins coincidents"} a la Memòria del vi autoritzada. La IA està desactivada: és una cerca estructurada directa, no una resposta generada.`,
      found_failed: `He trobat ${count} ${count === 1 ? "vi coincident" : "vins coincidents"} a la Memòria del vi autoritzada. La IA no ha pogut respondre ara mateix: és una cerca estructurada directa.`,
      found_capped: `He trobat ${count} ${count === 1 ? "vi coincident" : "vins coincidents"} a la Memòria del vi autoritzada. Avui ja s’ha arribat al límit diari de respostes de la IA; demà torna. Mentrestant, això és una cerca estructurada directa.`,
      not_found:
        "No he trobat cap coincidència estructurada a la Memòria del vi autoritzada. La IA està desactivada, però el registre i la cerca normals continuen disponibles.",
      not_found_capped:
        "No he trobat cap coincidència estructurada a la Memòria del vi autoritzada. Avui ja s’ha arribat al límit diari de respostes de la IA; demà torna. El registre i la cerca normals continuen disponibles.",
      not_found_empty:
        "No he trobat en aquest Espai vins que responguin a aquesta pregunta. Prova amb el nom d’un vi, un celler, un raïm o una regió, o pregunta «quins vins tinc?».",
      not_found_failed:
        "No he trobat cap coincidència estructurada a la Memòria del vi autoritzada. La IA no ha pogut respondre ara mateix; el registre i la cerca normals continuen disponibles.",
      unclear:
        "No t’he entès bé. Pots tornar a formular la pregunta? Per exemple: «Què saps de la garnatxa?» o «Quin vi obro amb una paella?»",
    },
    de: {
      evidence: `${count} passende Einträge im Weingedächtnis`,
      found: `Ich habe ${count} passende ${count === 1 ? "Wein" : "Weine"} im autorisierten Weingedächtnis gefunden. KI ist deaktiviert: Das ist eine direkte strukturierte Suche, keine generierte Antwort.`,
      found_failed: `Ich habe ${count} passende ${count === 1 ? "Wein" : "Weine"} im autorisierten Weingedächtnis gefunden. Die KI konnte gerade nicht antworten: Das ist eine direkte strukturierte Suche.`,
      found_capped: `Ich habe ${count} passende ${count === 1 ? "Wein" : "Weine"} im autorisierten Weingedächtnis gefunden. Das Tageslimit für KI-Antworten ist für heute erreicht; morgen geht es weiter. Bis dahin ist das eine direkte strukturierte Suche.`,
      not_found:
        "Ich habe im autorisierten Weingedächtnis keine strukturierte Übereinstimmung gefunden. KI ist deaktiviert, aber Protokollierung und normale Suche bleiben verfügbar.",
      not_found_capped:
        "Ich habe im autorisierten Weingedächtnis keine strukturierte Übereinstimmung gefunden. Das Tageslimit für KI-Antworten ist für heute erreicht; morgen geht es weiter. Protokollierung und normale Suche bleiben verfügbar.",
      not_found_empty:
        "Ich habe in diesem Bereich keine Weine gefunden, die diese Frage beantworten. Versuchen Sie es mit dem Namen eines Weins, Erzeugers, einer Rebsorte oder Region, oder fragen Sie „Welche Weine habe ich?“.",
      not_found_failed:
        "Ich habe im autorisierten Weingedächtnis keine strukturierte Übereinstimmung gefunden. Die KI konnte gerade nicht antworten; Protokollierung und normale Suche bleiben verfügbar.",
      unclear:
        "Das habe ich nicht ganz verstanden. Können Sie Ihre Frage anders formulieren? Zum Beispiel: „Was weißt du über Grenache?“ oder „Welchen Wein öffne ich zu Paella?“",
    },
    en: {
      evidence: `${count} matching Wine Memory ${count === 1 ? "record" : "records"}`,
      found: `I found ${count} matching ${count === 1 ? "wine" : "wines"} in your authorized Wine Memory. AI is off, so this is a direct structured search—not a generated answer.`,
      found_failed: `I found ${count} matching ${count === 1 ? "wine" : "wines"} in your authorized Wine Memory. The AI could not answer just now, so this is a direct structured search.`,
      found_capped: `I found ${count} matching ${count === 1 ? "wine" : "wines"} in your authorized Wine Memory. Today's limit on AI replies has been reached; it is back tomorrow. Until then this is a direct structured search.`,
      not_found:
        "I did not find a structured match in your authorized Wine Memory. AI is off, but logging and ordinary search remain available.",
      not_found_capped:
        "I did not find a structured match in your authorized Wine Memory. Today's limit on AI replies has been reached; it is back tomorrow. Logging and ordinary search remain available.",
      not_found_empty:
        "I found no wines in this Space that answer that question. Try a wine, producer, grape or region by name, or ask “what wines do I have?”.",
      not_found_failed:
        "I did not find a structured match in your authorized Wine Memory. The AI could not answer just now; logging and ordinary search remain available.",
      unclear:
        "I didn’t quite understand that. Could you rephrase your question? For example: “What do you know about Garnacha?” or “Which wine should I open with paella?”",
    },
    es: {
      evidence: `${count} ${count === 1 ? "registro coincidente" : "registros coincidentes"} de la Memoria del vino`,
      found: `He encontrado ${count} ${count === 1 ? "vino coincidente" : "vinos coincidentes"} en la Memoria del vino autorizada. La IA está desactivada: es una búsqueda estructurada directa, no una respuesta generada.`,
      found_failed: `He encontrado ${count} ${count === 1 ? "vino coincidente" : "vinos coincidentes"} en la Memoria del vino autorizada. La IA no pudo responder ahora mismo: es una búsqueda estructurada directa.`,
      found_capped: `He encontrado ${count} ${count === 1 ? "vino coincidente" : "vinos coincidentes"} en la Memoria del vino autorizada. Hoy ya se ha llegado al límite diario de respuestas de la IA; mañana vuelve. Mientras tanto, esto es una búsqueda estructurada directa.`,
      not_found:
        "No he encontrado ninguna coincidencia estructurada en la Memoria del vino autorizada. La IA está desactivada, pero el registro y la búsqueda normales siguen disponibles.",
      not_found_capped:
        "No he encontrado ninguna coincidencia estructurada en la Memoria del vino autorizada. Hoy ya se ha llegado al límite diario de respuestas de la IA; mañana vuelve. El registro y la búsqueda normales siguen disponibles.",
      not_found_empty:
        "No he encontrado en este Espacio vinos que respondan a esa pregunta. Prueba con el nombre de un vino, una bodega, una uva o una región, o pregunta «¿qué vinos tengo?».",
      not_found_failed:
        "No he encontrado ninguna coincidencia estructurada en la Memoria del vino autorizada. La IA no pudo responder ahora mismo; el registro y la búsqueda normales siguen disponibles.",
      unclear:
        "No te he entendido bien. ¿Puedes reformular la pregunta? Por ejemplo: «¿Qué sabes de la garnacha?» o «¿Qué vino abro con una paella?»",
    },
    fr: {
      evidence: `${count} ${count === 1 ? "entrée correspondante" : "entrées correspondantes"} dans la Mémoire du vin`,
      found: `J’ai trouvé ${count} ${count === 1 ? "vin correspondant" : "vins correspondants"} dans la Mémoire du vin autorisée. L’IA est désactivée : il s’agit d’une recherche structurée directe, pas d’une réponse générée.`,
      found_failed: `J’ai trouvé ${count} ${count === 1 ? "vin correspondant" : "vins correspondants"} dans la Mémoire du vin autorisée. L’IA n’a pas pu répondre à l’instant : il s’agit d’une recherche structurée directe.`,
      found_capped: `J’ai trouvé ${count} ${count === 1 ? "vin correspondant" : "vins correspondants"} dans la Mémoire du vin autorisée. La limite quotidienne de réponses de l’IA est atteinte pour aujourd’hui ; elle revient demain. D’ici là, il s’agit d’une recherche structurée directe.`,
      not_found:
        "Je n’ai trouvé aucune correspondance structurée dans la Mémoire du vin autorisée. L’IA est désactivée, mais la saisie et la recherche ordinaires restent disponibles.",
      not_found_capped:
        "Je n’ai trouvé aucune correspondance structurée dans la Mémoire du vin autorisée. La limite quotidienne de réponses de l’IA est atteinte pour aujourd’hui ; elle revient demain. La saisie et la recherche ordinaires restent disponibles.",
      not_found_empty:
        "Je n’ai trouvé dans cet Espace aucun vin qui réponde à cette question. Essayez le nom d’un vin, d’un domaine, d’un cépage ou d’une région, ou demandez « quels vins ai-je ? ».",
      not_found_failed:
        "Je n’ai trouvé aucune correspondance structurée dans la Mémoire du vin autorisée. L’IA n’a pas pu répondre à l’instant ; la saisie et la recherche ordinaires restent disponibles.",
      unclear:
        "Je n’ai pas bien compris. Pouvez-vous reformuler votre question ? Par exemple : « Que sais-tu du grenache ? » ou « Quel vin ouvrir avec une paella ? »",
    },
    it: {
      evidence: `${count} ${count === 1 ? "record corrispondente" : "record corrispondenti"} della Memoria del vino`,
      found: `Ho trovato ${count} ${count === 1 ? "vino corrispondente" : "vini corrispondenti"} nella Memoria del vino autorizzata. L’IA è disattivata: questa è una ricerca strutturata diretta, non una risposta generata.`,
      found_failed: `Ho trovato ${count} ${count === 1 ? "vino corrispondente" : "vini corrispondenti"} nella Memoria del vino autorizzata. L’IA non ha potuto rispondere ora: questa è una ricerca strutturata diretta.`,
      found_capped: `Ho trovato ${count} ${count === 1 ? "vino corrispondente" : "vini corrispondenti"} nella Memoria del vino autorizzata. Il limite giornaliero di risposte dell’IA è stato raggiunto per oggi; torna domani. Nel frattempo questa è una ricerca strutturata diretta.`,
      not_found:
        "Non ho trovato corrispondenze strutturate nella Memoria del vino autorizzata. L’IA è disattivata, ma la registrazione e la ricerca normali restano disponibili.",
      not_found_capped:
        "Non ho trovato corrispondenze strutturate nella Memoria del vino autorizzata. Il limite giornaliero di risposte dell’IA è stato raggiunto per oggi; torna domani. La registrazione e la ricerca normali restano disponibili.",
      not_found_empty:
        "Non ho trovato in questo Spazio vini che rispondano a questa domanda. Prova con il nome di un vino, un produttore, un vitigno o una regione, oppure chiedi «che vini ho?».",
      not_found_failed:
        "Non ho trovato corrispondenze strutturate nella Memoria del vino autorizzata. L’IA non ha potuto rispondere ora; la registrazione e la ricerca normali restano disponibili.",
      unclear:
        "Non ho capito bene. Puoi riformulare la domanda? Per esempio: «Cosa sai del grenache?» o «Che vino apro con una paella?»",
    },
    nl: {
      evidence: `${count} overeenkomende ${count === 1 ? "vermelding" : "vermeldingen"} in het Wijngeheugen`,
      found: `Ik vond ${count} overeenkomende ${count === 1 ? "wijn" : "wijnen"} in het geautoriseerde Wijngeheugen. AI staat uit: dit is een directe gestructureerde zoekopdracht, geen gegenereerd antwoord.`,
      found_failed: `Ik vond ${count} overeenkomende ${count === 1 ? "wijn" : "wijnen"} in het geautoriseerde Wijngeheugen. De AI kon nu geen antwoord geven: dit is een directe gestructureerde zoekopdracht.`,
      found_capped: `Ik vond ${count} overeenkomende ${count === 1 ? "wijn" : "wijnen"} in het geautoriseerde Wijngeheugen. De daglimiet voor AI-antwoorden is voor vandaag bereikt; morgen is die er weer. Tot dan is dit een directe gestructureerde zoekopdracht.`,
      not_found:
        "Ik vond geen gestructureerde overeenkomst in het geautoriseerde Wijngeheugen. AI staat uit, maar vastleggen en normaal zoeken blijven beschikbaar.",
      not_found_capped:
        "Ik vond geen gestructureerde overeenkomst in het geautoriseerde Wijngeheugen. De daglimiet voor AI-antwoorden is voor vandaag bereikt; morgen is die er weer. Vastleggen en normaal zoeken blijven beschikbaar.",
      not_found_empty:
        "Ik vond in deze Ruimte geen wijnen die op die vraag antwoorden. Probeer de naam van een wijn, producent, druif of streek, of vraag ‘welke wijnen heb ik?’.",
      not_found_failed:
        "Ik vond geen gestructureerde overeenkomst in het geautoriseerde Wijngeheugen. De AI kon nu geen antwoord geven; vastleggen en normaal zoeken blijven beschikbaar.",
      unclear:
        "Dat begreep ik niet helemaal. Kun je je vraag anders stellen? Bijvoorbeeld: ‘Wat weet je over garnacha?’ of ‘Welke wijn open ik bij paella?’",
    },
    "pt-PT": {
      evidence: `${count} ${count === 1 ? "registo correspondente" : "registos correspondentes"} da Memória do vinho`,
      found: `Encontrei ${count} ${count === 1 ? "vinho correspondente" : "vinhos correspondentes"} na Memória do vinho autorizada. A IA está desativada: esta é uma pesquisa estruturada direta, não uma resposta gerada.`,
      found_failed: `Encontrei ${count} ${count === 1 ? "vinho correspondente" : "vinhos correspondentes"} na Memória do vinho autorizada. A IA não conseguiu responder agora: esta é uma pesquisa estruturada direta.`,
      found_capped: `Encontrei ${count} ${count === 1 ? "vinho correspondente" : "vinhos correspondentes"} na Memória do vinho autorizada. O limite diário de respostas da IA foi atingido por hoje; volta amanhã. Até lá, esta é uma pesquisa estruturada direta.`,
      not_found:
        "Não encontrei correspondências estruturadas na Memória do vinho autorizada. A IA está desativada, mas o registo e a pesquisa normais continuam disponíveis.",
      not_found_capped:
        "Não encontrei correspondências estruturadas na Memória do vinho autorizada. O limite diário de respostas da IA foi atingido por hoje; volta amanhã. O registo e a pesquisa normais continuam disponíveis.",
      not_found_empty:
        "Não encontrei neste Espaço vinhos que respondam a essa pergunta. Experimente o nome de um vinho, produtor, casta ou região, ou pergunte «que vinhos tenho?».",
      not_found_failed:
        "Não encontrei correspondências estruturadas na Memória do vinho autorizada. A IA não conseguiu responder agora; o registo e a pesquisa normais continuam disponíveis.",
      unclear:
        "Não percebi bem. Pode reformular a pergunta? Por exemplo: «O que sabes sobre a garnacha?» ou «Que vinho abro com uma paella?»",
    },
  };
  return copy[locale]![kind];
}

export function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function languageStatements(
  results: AssistantSearchResult[],
  context: AssistantWineContext | null,
  profile: AssistantTasteProfile | null,
  prices: PriceObservation[],
  recommendations: AssistantRecommendation[],
): AssistantLanguageStatement[] {
  const statements: AssistantLanguageStatement[] = results.map((result) => ({
    evidenceClass: "observed",
    id: `wine-${result.wine.id}`,
    sampleSize: result.wine.noteCount,
    sourceIds: [],
    text: [
      result.wine.displayName,
      result.wine.producerName,
      result.wine.vintageYear,
      result.wine.wineType,
      result.wine.region,
      result.wine.score100 === null ? null : `score ${result.wine.score100}`,
    ]
      .filter((value) => value !== null)
      .join("; "),
  }));
  // These predicates already read as a full phrase or "label: value" pair, so the
  // raw predicate name would only add noise; other predicates keep it as a label.
  const selfDescribing = new Set([
    "curiosity.highlight",
    "curiosity.note",
    "pairing.note",
    "research.summary",
    "further_reading.summary",
  ]);
  for (const fact of context?.facts ?? []) {
    const value = Array.isArray(fact.value) ? fact.value.join(", ") : String(fact.value);
    statements.push({
      evidenceClass: fact.evidenceClass,
      id: `fact-${fact.id}`,
      sampleSize: null,
      sourceIds: fact.citations.map((citation: Fact["citations"][number]) => citation.source.id),
      text: selfDescribing.has(fact.predicate) ? value : `${fact.predicate}: ${value}`,
    });
  }
  if (profile !== null && profile.confidence !== "insufficient") {
    statements.push({
      evidenceClass: "personal",
      id: "taste-profile-current-user",
      sampleSize: profile.sampleSize,
      sourceIds: [],
      // The confidence and how many notes back it travel with the profile, so
      // the reader is told how firm it is — "from 4 notes, low confidence" —
      // rather than a bare average that reads more certain than it is.
      text: [
        `taste profile inferred from ${profile.sampleSize} submitted notes`,
        `confidence ${profile.confidence}`,
        `average submitted score ${profile.averageScore ?? "unavailable"}`,
        `would buy yes ${profile.wouldBuyYesCount ?? "unavailable"}`,
        `top descriptors ${profile.descriptorCodes.join(", ") || "unavailable"}`,
      ].join("; "),
    });
  } else if (profile !== null) {
    // Cold start: the profile exists but rests on too few notes to describe.
    // Say so plainly instead of guessing a preference from one or two bottles.
    statements.push({
      evidenceClass: "personal",
      id: "taste-profile-current-user",
      sampleSize: profile.sampleSize,
      sourceIds: [],
      text: `not enough submitted tasting notes yet to infer a taste profile: ${profile.sampleSize} of ${profile.minimumSubmittedNotes} needed. Say there is not enough history yet rather than describing a preference.`,
    });
  }
  for (const price of prices.slice(0, 10)) {
    statements.push({
      evidenceClass: "observed",
      id: `price-${price.id}`,
      sampleSize: 1,
      sourceIds: price.sourceId === null ? [] : [price.sourceId],
      text: [
        `price ${price.amountMinor} ${price.currency} minor units`,
        `observed ${price.observedAt}`,
        `source type ${price.sourceType}`,
        price.merchantName,
        `vintage match ${price.vintageMatch}`,
      ]
        .filter((value) => value !== null)
        .join("; "),
    });
  }
  for (const recommendation of recommendations.slice(0, 6)) {
    statements.push({
      // A recommendation is a derived suggestion, not a fact the reader recorded,
      // so it is always inferred — the model frames it as advice, never as one of
      // the reader's own entries, however much of their history it rests on. How
      // much history that is still travels in sampleSize.
      evidenceClass: "inferred",
      id: `recommendation-${recommendation.wineId}`,
      sampleSize: recommendation.sampleSize,
      sourceIds:
        recommendation.latestPrice?.sourceId == null ? [] : [recommendation.latestPrice.sourceId],
      text: `${recommendation.wineName}; qualitative label ${recommendation.label}; ${recommendation.availableBottles > 0 ? `${recommendation.availableBottles} unopened bottles in the cellar to open` : "no unopened bottles in the cellar — one to seek out, not to open"}; reasons ${recommendation.reasonCodes.join(", ")}`,
    });
  }
  return statements.slice(0, 30);
}

/** The reply to a question that could not be understood: ask again. */
export function unclearTurn(
  options: Parameters<typeof runDeterministicAssistantTurn>[1],
  turnId: string,
): AssistantTurnResponse {
  return {
    data: {
      citations: [],
      comparisons: [],
      evidence: [],
      // The wine in hand stays in hand, so the rephrased question still follows it.
      focusWineId: options.request.context.visibleWineId ?? null,
      libraryGrapes: [],
      libraryRegions: [],
      libraryTopics: [],
      mode: "deterministic",
      priceObservations: [],
      recommendations: [],
      renderedClaims: [],
      renderedText: localizedCopy(options.request.locale, "unclear", 0),
      results: [],
      tasteProfile: null,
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
        toolCalls: 0,
      },
      warnings: ["unclear_question"],
      wineContext: null,
    },
  };
}
