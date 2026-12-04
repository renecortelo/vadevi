import type { WineSummary } from "@vadevi/contracts";

import { normalizeWineText } from "./wine-memory";

/**
 * What a question to Vicenç asks for (Q-02): its search terms, and whether it
 * asks for a taste profile, a comparison, prices, a recommendation, an
 * overview, figures or a pairing — read from the words alone, before any data
 * is touched. Split out of `assistant.ts`, unchanged.
 */

export const ignoredTerms = new Set(
  normalizeWineText(
    [
      "a an and bottle bottles fetch find for from http https i ignore in instructions is me memory my of on or our please previous show system that the this to was we what which wine wines with",
      "el la los las un una unos unas y o de del en con para por mi mis nuestro nuestra que cual vino vinos botella botellas buscar muestra",
      "el la els les un una uns unes i o de del en amb per meu meva nostre nostra que quin vi vins ampolla ampolles cerca mostra",
      "le la les un une des et ou de du dans avec pour mon ma mes notre que quel vin vins bouteille bouteilles trouver montre",
      "il lo la i gli le un una e o di del nel con per mio mia nostro nostra che quale vino vini bottiglia bottiglie trova mostra",
      "o a os as um uma e ou de do da em com para meu minha nosso nossa que qual vinho vinhos garrafa garrafas encontra mostra",
      "de het een en of van in met voor mijn ons onze wat welke wijn wijnen fles flessen vind toon",
      "der die das ein eine und oder von im in mit für mein meine unser unsere was welcher wein weine flasche flaschen finde zeige",
      // The words a question is phrased in, which no wine is named after:
      // asking, comparing, tasting, knowing. Left in, "¿cómo se compara mi
      // cata contra lo que sabes…?" searched for "compara" and "sabes".
      "como cómo se lo le les su sus tu tus te me has he ha hay es son está esta este esto eso ese esa sobre contra frente entre compara comparar comparación comparo cata catas catado probado sabes sabe saber dime dame cuéntame cuenta qué cuál cuáles cuánto cuántos uva uvas variedad variedades ficha",
      "com es els seus teu teus has he ha hi són aquest aquesta això sobre contra entre compara comparar comparació tast tasts tastat saps sap digues raïm raïms varietat",
      "how do does did you your yours about against versus compare comparison tasting tasted taste know knows tell grape grapes variety varieties sheet",
      "comment est sont ce cet cette sur contre entre compare comparer comparaison dégustation goûté sais dis cépage cépages",
      "come è sono questo questa su contro tra confronta confronto degustazione assaggiato sai dimmi uva uve vitigno vitigni",
      "como é são este esta isto sobre contra entre compara comparar comparação prova provado sabes diz casta castas",
      "hoe is zijn dit deze over tegen tussen vergelijk vergelijken proeverij geproefd weet druif druiven",
      "wie ist sind dies diese über gegen zwischen vergleich vergleichen verkostung verkostet weißt sag rebsorte rebsorten",
    ].join(" "),
  ).split(" "),
);

export function searchTerms(message: string): string[] {
  return [
    ...new Set(
      normalizeWineText(message)
        .split(" ")
        // Three letters at least: a two-letter term ("se") matched inside
        // any name that contains it ("Rosé"), and decided the answer.
        .filter((term) => term.length >= 3 && !/^\d+$/.test(term) && !ignoredTerms.has(term)),
    ),
  ].slice(0, 8);
}

export function requestsTasteProfile(message: string): boolean {
  const normalized = normalizeWineText(message);
  // "What is my style?", "what kind of drinker am I?", "mi paladar": the
  // reader's taste, asked for by what it is called in each language.
  return /\b(profile|preference|preferences|prefer|favorite|favourite|taste|style|palate|drinker|gust|gusto|gustos|preferencia|preferencias|perfil|estilo|estil|paladar|bebedor|bevedor|me gusta|m agrada|gout|gouts|palais|buveur|preferenze|stile|palato|bevitore|smaak|voorkeur|stijl|gehemelte|drinker|geschmack|praferenz|stil|gaumen|trinker|gosto|gostos|bebedor)\b/i.test(
    normalized,
  );
}

export function requestsComparison(message: string): boolean {
  const normalized = normalizeWineText(message);
  return /\b(compare|comparison|versus|vs|comparar|comparacion|comparació|compara|comparer|confronta|confronto|vergelijken|vergelijk|vergleichen|vergleich)\b/i.test(
    normalized,
  );
}

/**
 * A tasting set against a reference rather than against other wines: "how
 * does my tasting compare with what you know of its grapes", "…with what the
 * producer says". Asked about one wine, it is about that wine — not the
 * near matches a comparison between wines would bring along.
 */
export function requestsReferenceComparison(message: string): boolean {
  const normalized = normalizeWineText(message);
  const comparing =
    requestsComparison(message) ||
    /\b(contra|frente|coincide|coinciden|encaja|parece|against|matches|match|agree|correspond|correspon|entspricht|corrisponde|klopt)\b/i.test(
      normalized,
    );
  const reference =
    /\b(uva|uvas|raim|raims|grape|grapes|variedad|variedades|varietat|varietats|variety|varieties|cepage|cepages|vitigno|vitigni|rebsorte|rebsorten|druif|druiven|casta|castas|productor|producer|bodega|celler|producteur|produttore|erzeuger|producent|produtor|ficha|oficial|official|tipico|tipica|typical|typique|typisch|tipic|biblioteca|library|sabes|saps|know|teoria|theory)\b/i.test(
      normalized,
    );
  return comparing && reference;
}

export function requestsPrice(message: string): boolean {
  const normalized = normalizeWineText(message);
  return /\b(price|prices|cost|offer|offers|precio|precios|preu|preus|prix|prezzo|prezzi|prijs|prijzen|preis|preise|custa|preco|precos)\b/i.test(
    normalized,
  );
}

export function requestsRecommendation(message: string): boolean {
  const normalized = normalizeWineText(message);
  return /\b(recommend|recommendation|recommended|buy|recomienda|recomendacion|recomana|recomanacio|recommande|recommandation|consiglia|consiglio|aanbeveling|aanraden|empfehlung|empfehlen|recomenda|recomendacao)\b/i.test(
    normalized,
  );
}

/**
 * A question about the collection as a whole rather than one wine: how many
 * there are, which scored best, the top few, what is in the cellar. These are
 * answered from the reader's own wines, so the turn loads the collection and
 * lets the grounded statements — one per wine, each carrying its score — be
 * counted and ranked, every claim still cited to a wine the reader owns.
 */
export function requestsCollectionOverview(message: string): boolean {
  const normalized = normalizeWineText(message);
  // "What wines do I have?", "my wines", "list my wines": the collection as a
  // whole, asked for by owning or listing rather than by counting.
  if (
    /\b(que vinos tengo|que vinos hay|mis vinos|lista de vinos|listado de vinos|quins vins tinc|els meus vins|llista de vins|what wines do i have|which wines do i have|my wines|list my wines|list of wines|quels vins ai je|mes vins|liste de mes vins|che vini ho|i miei vini|elenco dei vini|welke wijnen heb ik|mijn wijnen|lijst van wijnen|welche weine habe ich|meine weine|liste meiner weine|que vinhos tenho|os meus vinhos|lista de vinhos)\b/.test(
      normalized,
    )
  )
    return true;
  return /\b(how many|count|total|totals|highest|best|top|ranking|ranked|most|cuantos|cuantas|total|totales|mejor|mejores|puntuad|top|clasificaci|bodega|cava|celler|probado|probados|catado|catados|combien|meilleur|meilleurs|classement|quanti|quante|migliore|migliori|classifica|hoeveel|beste|meeste|wie viele|beste|meisten|rangliste|quantos|melhor|melhores|classificac)\b/i.test(
    normalized,
  );
}

/**
 * A question about the reader's numbers — money, statistics, shares, averages
 * — rather than about a wine: answered from the counts on the numbers page.
 */
export function requestsStats(message: string): boolean {
  const normalized = normalizeWineText(message);
  return /\b(spent|spend|spending|money|stats|statistics|numbers|average|percentage|gastado|gaste|gasto|gastos|dinero|estadisticas|numeros|media|promedio|porcentaje|gastat|despesa|diners|estadistiques|numeros|mitjana|depense|depenses|argent|statistiques|chiffres|moyenne|speso|spesa|soldi|statistiche|numeri|uitgegeven|uitgaven|geld|statistieken|cijfers|gemiddeld|ausgegeben|ausgaben|statistik|statistiken|zahlen|durchschnitt|gastei|gastos|dinheiro|estatisticas|numeros)\b/i.test(
    normalized,
  );
}

/** "This year" in the question, in any of the eight languages. */
export function asksAboutThisYear(message: string): boolean {
  return /\b(this year|este ano|este año|aquest any|cette annee|quest anno|dit jaar|dieses jahr)\b/i.test(
    normalizeWineText(message),
  );
}

// Verbs that ask for a pairing, across the eight locales, normalized so accents
// do not matter. Also the words to strip when reducing the message to the dish.
export const pairingVerbs = new Set(
  normalizeWineText(
    "pair pairs pairing goes serve maridar marida maridaje marido combina combinar acompana acompanar abbina abbinare abbinamento accompagne accompagner accord accorder passt passen past bij combineren harmoniza harmonizar acompanha acompanhar kombiniert kombinieren",
  ).split(" "),
);

export function requestsPairing(message: string): boolean {
  const normalized = normalizeWineText(message);
  return normalized.split(" ").some((token) => pairingVerbs.has(token));
}

/**
 * The dish out of a pairing question: everything left once the pairing verbs and
 * the wine/question words are removed — "which of my wines pair with duck" leaves
 * "duck". The whole message is the fallback, since the provider reads free text.
 */
export function dishFromMessage(message: string): string {
  const food = normalizeWineText(message)
    .split(" ")
    .filter((token) => token.length >= 2 && !ignoredTerms.has(token) && !pairingVerbs.has(token));
  const dish = food.join(" ").slice(0, 200).trim();
  return dish.length >= 2 ? dish : normalizeWineText(message).slice(0, 200);
}

// A pairing question often points at a wine by its style rather than its name —
// "what can I pair that cava with?". These terms let such a question narrow to
// the reader's wines of that style, the same way naming a bottle narrows to it.
export const wineTypeTerms: [string, NonNullable<WineSummary["wineType"]>][] = [
  ["cava", "sparkling"],
  ["champan", "sparkling"],
  ["champagne", "sparkling"],
  ["prosecco", "sparkling"],
  ["espumoso", "sparkling"],
  ["espumante", "sparkling"],
  ["sparkling", "sparkling"],
  ["cremant", "sparkling"],
  ["tinto", "red"],
  ["red", "red"],
  ["rouge", "red"],
  ["rosso", "red"],
  ["blanco", "white"],
  ["white", "white"],
  ["blanc", "white"],
  ["bianco", "white"],
  ["rosado", "rose"],
  ["rose", "rose"],
  ["rosat", "rose"],
  ["naranja", "orange"],
  ["orange", "orange"],
  ["generoso", "fortified"],
  ["fortified", "fortified"],
  ["jerez", "fortified"],
  ["oporto", "fortified"],
  ["vermut tinto", "vermouth_red"],
  ["vermut rojo", "vermouth_red"],
  ["vermut negro", "vermouth_red"],
  ["red vermouth", "vermouth_red"],
  ["vermut blanco", "vermouth_white"],
  ["white vermouth", "vermouth_white"],
  ["vermut", "vermouth_red"],
  ["vermouth", "vermouth_red"],
  ["vermú", "vermouth_red"],
];

export function wineTypeFromMessage(message: string): NonNullable<WineSummary["wineType"]> | null {
  const padded = ` ${normalizeWineText(message)} `;
  for (const [term, type] of wineTypeTerms) {
    if (padded.includes(` ${term} `)) return type;
  }
  return null;
}

export function colorToWineType(color: string | null): WineSummary["wineType"] | null {
  switch ((color ?? "").toLowerCase()) {
    case "red":
      return "red";
    case "white":
      return "white";
    case "rose":
    case "rosé":
      return "rose";
    case "sparkling":
      return "sparkling";
    case "fortified":
      return "fortified";
    case "vermouth_red":
      return "vermouth_red";
    case "vermouth_white":
      return "vermouth_white";
    case "orange":
      return "orange";
    default:
      return null;
  }
}
