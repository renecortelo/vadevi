# Changelog

What changed between releases, for readers and for anyone running their own
deployment. Each release lists what you will notice first; the commit history
has the reasons.

## Unreleased

### Vicenç says it is an AI

- **Vicenç says it is an AI, not a person**: a line under its name, in all
  eight languages, says so and that it answers from your Wine Memory and the
  Wine library, showing where each fact comes from. The EU AI Act asks this of
  every chatbot from 2 August 2026 (art. 50(1)).
- **An answer worded by a model says so**: under it, «Written by an AI model
  from the facts shown». A direct search, with no model, carries no such line.
  The taste summary Vicenç tells and the comparison of a tasting against the
  sources now say they were written by an AI model as well.
- **The paragraph about a wine, and the notes research found, say when a
  model wrote or translated them**: «Written by an AI model from the cited
  sources» under a paragraph a model composed, «Translated by an AI model; the
  original is at the source» under text it translated, on the evidence page
  and in Vicenç's summary. Each fact in the API now carries `modelText`
  (`composed` or `translated`) when a model touched its wording. Paragraphs
  and notes researched before 22 December 2026 did not record this and stay
  unlabelled until the wine is researched again.

### The library

- **Treixadura's and Parellada's "also known as" no longer show a whole list
  as one name**: two Wikidata aliases held a pasted list of synonyms; the
  build now splits such an alias on its commas. Every name in them was
  already listed on its own, so nothing is lost.
- **Treixadura, Castelão, Listán Prieto and Pignolo are dry**: each now has
  three or more wineries whose sheets give the residual sugar of a
  single-variety wine at under 4 g/l. Treixadura: Leive, Dominio do Bibei,
  Casal de Armán and Ramón do Casar, with Coto de Gomariz's sweet Gomariz 12
  (80 g/l) listed as disagreeing. Castelão: Monte Branco, Companhia das
  Lezírias and Quinta do Piloto. Listán Prieto, through Chile's País: Miguel
  Torres, Kodkod and Bouchon. Pignolo: Radikon, Sant'Elena and Cozzarolo.
  The sugar reader now also understands a unit in brackets, as in «0.6
  (g/L)» or «(g/l): 4,1», and one written out («1,5 gramas de açúcar
  residual por litro»).

- **Alfrocheiro, Prieto Picudo, Sousão and Žilavka are dry too**:
  Alfrocheiro by five wineries (Quinta das Queimas, Quinta da Fonte Souto,
  Quinta das Camélias, Herdade de Ceuta, Ermo); Prieto Picudo by Bodega
  Valmadrigal, Bodegas Crisálidas and 100 Cepas, with Crisálidas's
  semi-sweet rosé (67 g/l) listed as disagreeing; Sousão by Quinta do
  Vallado, Quinta da Pacheca and Ponte de Lima's Vinhão, with Quinta de
  Carapeços's (9.1 g/l, off-dry) disagreeing; Žilavka by Hercegovina vino's
  page on the grape («uglavnom suho»). With them the library scores 85.0.

- **Freisa's alcohol is medium**: five wineries' Freisas give 13 to 13.5 %
  (La Miraja, Borgogno, Cascina Gilli, Scarpa, Cavallotto).

- **Germany's wine regions with their 2024 vineyard area**: the 13 regions
  showed Destatis's 2022 areas. Destatis now gives them by region only behind
  a login, so the 2024 ones come from the German Wine Institute's «Deutscher
  Wein Statistik 2025/2026», which reprints Destatis's figures (Rheinhessen
  27,671 ha, Mosel 8,445 ha…), each with its link.

- **Mavrud's acidity and Canaiolo's tannin**: Mavrud is a high-acid grape
  (Mavrud Day), and Canaiolo's tannins are soft (Italy Abroad and
  Quattrocalici agree). Syrah's acidity, among the best-known gaps, stays
  empty: its sources say anything from low to high.

- **Wineries' legal pages read, not just scanned**: the legal pages of all
  554 wineries the cards cite were found from their home pages and read for
  bans on robots, mining or commercial use. Weingut Lamberth and Leopard's
  Leap forbid using their content for commercial purposes and leave.
  Pinotage kept its high alcohol with a third winery, Kanonkop.

- **Four of the eleven facts back, from other sources**: Touriga Francesa
  with game (a third winery, Herdade São Miguel, in the Alentejo
  commission's catalogue) and its full body (Baur au Lac Vins), Encruzado dry
  (Quinta da Alameda's page on the grape: under 1.5 g/l) and Sumoll's high
  acidity (Club de Catas Torrejón). Monica, Rondo, Mandilaria, Treixadura,
  Žilavka and Mtsvane's seafood stay empty: what was found were tasting
  notes, importers' sheets or blends.

- **Sources checked again against their terms and robots.txt**: every page
  the grape cards cite was checked again. Five sources leave: Diccionario
  del Vino (its robots.txt now refuses ClaudeBot), vinograd.info (it now
  answers with an anti-bot challenge), House of Townend (its terms ask for
  consent for any other use and forbid links past its home page, and the
  card links to the page it read), the Institut d'Estudis Catalans' journal
  (CC BY-NC-ND) and Sogrape's sheets (no public or commercial use). One more
  winery, Vazisubani, was still counted in Mtsvane's pairings despite its
  terms. Eleven facts go with them: Monica's acidity and alcohol, Touriga
  Francesa's body and pairings, Sumoll's and Rondo's acidity, Mandilaria's
  tannin, Encruzado and Žilavka dry, Treixadura's pairings, and seafood for
  Mtsvane. Wines of Portugal joins the sources page.

- **Four more facts for lesser-known grapes**: Parellada is dry (Vine&Wine),
  Ruché's tannins are low (Italy Abroad), Baga's alcohol is medium (Vine to
  Wine Circle), and Tinta Amarela pairs with fish, stews, white and red meat,
  duck and cured meats (Wines of Portugal, under its other name, Trincadeira).
  For Tinta Cão, Mandilaria, Athiri, Pamid and Black Muscat, the pairings
  found were on sites that cannot stand as a grape's only source, or on a
  single winery's page; they stay empty.

- **Photographs for Marzemino and Ortega**: Viala and Vermorel's plate of
  Berzamino, Marzemino's other name (public domain), and the Geisenheim
  institute's photograph of Ortega's grapes (CC BY-SA 3.0), each looked at
  and credited on the card. The other grapes without a photograph were
  searched on Wikimedia Commons too: what is there is bottles, labels,
  landscapes and namesakes, not the fruit.

- **Vicenç says where the sources disagree**: a grape's acidity or tannin
  its sources contradict on was left out of his answer, while the card said
  «the sources disagree». He now says so too, with what each source says and
  each cited. And he answers about the grape asked: «Listán negro» brought
  Palomino along (also called Listán), and «Nerello Mascalese», Frappato.

- **Vicenç says where a grape's aromas come from when they are one place's**:
  aromas read from one place's wine — Elbling's from the Moselle in
  Luxembourg, Mandilaria's from the Aegean islands — were given as the
  grape's own, though the card said whose they were. Vicenç now says so too,
  as it already did for the gauges.

- **A grape's card says what no source gives yet**: a card dropped a part
  its sources gave nothing for — a grape with no structure, aromas or
  pairings on record showed none of those sections, which reads as «does
  not apply». Each part is there now, saying the sources have nothing yet;
  where there is no pairing to suggest either, it says why.

- **Glasses**: a new shelf in the library explains nine glasses — the ISO
  tasting glass, Bordeaux, Burgundy, white wine, flute, coupe, tulip, the
  sherry copita (and Andalusia's catavino) and the stemless glass — each
  drawn, with what it is, its history where the source tells it, and the
  wines it is for. A short introduction says what a wine glass is, where it
  came from, and that the effect of a glass's shape on taste remains
  unproven. Every passage is quoted from Wikipedia (English, and Spanish for
  the catavino) and translated faithfully into the other languages, marked
  as such. Red, white, sparkling, fortified wine and fino now say which
  glasses they are served in, linking to each; a kind of wine no source pairs
  with a glass says nothing.

- **Pinot Meunier's alcohol** (medium) from three still reds: Dalrymple
  (13 %), Oakridge (13.5 %) and Best's Old Vine (12 %, as Campbell
  Mattinson's review gives it).

- **Fernão Pires's alcohol** (medium) from four producers: Casa Cadaval
  (12 %), Ode (13.5 %), Quinta do Rol (13 %) and Pinhal da Torre (12.5 %).

- **Ruby Cabernet is dry** (seven South African producers, 2.9 to 5.1 g/l)
  **and goes with pasta, pizza and red meat**, from the producers' own entries
  on wine.co.za.

- **Tinta Barroca goes with game and cheese**: game from Allesverloren,
  Dornier and Fraga Alta, cheese from Quinta de Ventozelo, Boplaas and
  Louiesenhof.

- **Gamaret's alcohol** (medium) from three producers: Grand'Cour
  (13.5 %), Les Parcelles (13.8 %) and the Staatskellerei Zürich (12.5 %).

- **Hondarrabi Zuri goes with fish**, from three Basque txakolis: Rezabal,
  Txomin Etxaniz and Marqués de Riscal's.

- **Sousão goes with stews**, from three producers: Quinta da Pacheca,
  Quinta de Ventozelo (Winehouse Portugal's sheet) and Maçanita's Letra A
  (its importer Olé & Obrigado).

- **Touriga Franca goes with game**, from three Douro producers' sheets:
  Casa Ferreirinha's Quinta da Leda, Quinta da Pacheca and Quinta de
  Ventozelo.

- **Chinuri's alcohol** (medium) from three producers: Armazuli (13.2 %),
  Tedzami (12.5 %) and Barbale (12.5 %).

- **Goruli Mtsvane is dry**: Avandi, Napheri and Doesi Estate label theirs
  dry (Wineland's shop).

- **Listán Prieto's alcohol** (medium) from four wines of the grape, all
  between 12 and 13.9 %: Miguel Torres's Millapoa País, and Bouchon, Huaso
  de Sauzal and La Marchigiana as Amanda Barnes's South America Wine Guide
  lists them. Envínate's Benje, first counted, is a blend (90 % Listán
  Prieto) and was taken out.

- **Listán Negro is dry**, from six producers' sheets on the Tenerife
  appellation's open data portal (0.2 to 1.5 g/l): Atrevino, Linaje del
  Pago, Monje, Tafuriaste, Bodegas Insulares de Tenerife and Viñátigo.

- **Tinto Cão is dry**, from three Douro producers' sheets, all at 0.6 g/l:
  Quinta do Noval, Real Companhia Velha (read from an image-only PDF) and
  Quinta da Romaneira.

- **Three alcohol levels withdrawn**: Fetească Neagră (high), Agiorgitiko and
  Baga (medium). A few producers' sheets agreed, but a wider sample of
  declared figures, read before that source was dropped for its terms, split
  each grape below two thirds; GAIA's Agiorgitiko at 14 % had also been left
  out. The library does not pick the sheets that agree.

- **Durif is dry**, and pairs with steak, lamb and beef, from De Bortoli's
  own guide to the grape. Its levels agree with the library's checked values
  13 times in 14; three more of its facts fell on fields where sources
  already disagree, so they were not used.
- **Glera's alcohol** (medium) from eight Prosecco producers' sheets, all
  between 11 and 12 %: Santa Margherita, Casalina, Gli Allori, Adami, Nino
  Franco, Bortolomiol, Valdo and Dolceriva.
- **Alexandrouli pairs with grilled and roasted meats, lamb and pork**
  (Wineland).

- **Georgian grapes from Wineland's grape academy** (wineland.ge, a Tbilisi
  wine merchant): acidity of Goruli Mtsvane (high), Kisi (medium) and
  Mujuretuli (high); medium body for Ojaleshi, Usakhelauri, Mtsvane and
  Tsolikouri; pairings for seven grapes. Its levels agree with the library's
  checked values 10 times in 13; ranges («light- to medium-bodied») and any
  value another source contradicts were left out.
- **Fetească Neagră's alcohol** (high) from five Romanian producers' sheets
  (13 to 15.45 %), and **Plavac Mali goes with game**, from three Dalmatian
  producers.

- **Xarel·lo is dry**, from Segura Viudas, Vallformosa and Canals Nadal's
  sheets (0.4 to 1.2 g/l).
- **Kadarka and Frühburgunder are dry**: four Hungarian estates label their
  Kadarka «száraz»; three German estates give their Frühburgunder 0.2–0.5 g/l
  of residual sugar.
- **Five more facts from producers' sheets**: Zierfandler's alcohol (medium,
  four of five estates) and pairings (fish, beef and Asian cooking, three
  estates each); Neuburger's alcohol (medium, five estates); Bacchus's alcohol
  (medium, five Franconian estates); Acolon is dry by the EU's acidity rule in
  four of six estates' sheets.
- **Tinta Barroca is dry**, from three producers' sheets: Plansel (0.5 g/l),
  Quinta de Ventozelo (under 0.6 g/l) and Muxagat (0.6 g/l).
- **Listán Negro's alcohol** (medium) from five producers' sheets, three of
  them read from the Tenerife appellation's own data portal.
- **Three facts withdrawn**: Petit Manseng's alcohol and Sumoll's tannin came
  from the Vitis Navarra nursery, whose catalogue agrees with the library's
  checked values only 60 % of the time; Airén's light body, because the Club
  de Catas Torrejón calls its wines full («con cuerpo»).
- **Trincadeira's alcohol** (high) from three producers' sheets: Plansel and
  Cartuxa at 15.5 %, Fita Preta at 14 %. The figure reader now also takes
  «Alcohol (%) – 15,5».
- **Monica's pairings** (pecorino, cured meats, pasta) from Vino.it's guide to
  the grape.
- **Seven more facts about grapes**: Concord's body and pairings from the
  Missouri Wine and Grape Board; Sercial's and Boal's pairings from Madeira's
  wine institute, said of Madeira; Treixadura's from the Diccionario del Vino,
  said of Ribeiro; Mavrud's from International Mavrud Day's sommeliers;
  Grolleau's aromas from VinePair.
- **Nineteen more facts about grapes**: a wine its source calls light now
  counts as light-bodied when the sentence is read by hand (never a light
  colour, never a model's proposal), which gives Elbling, Pamid, Trepat,
  Chasselas, Airén, Listán Prieto, Muscat Hamburg, Muscadelle and Bourboulenc
  their body. Quattrocalici's descriptions, read again against every gap, add
  acidity for Pignolo, Poulsard, Savagnin and Tinta Cão, body for Koshu,
  Auxerrois and Erbaluce, Molinara's tannin and Ancellotta's pairings; the
  Club de Catas Torrejón adds Frappato's acidity.
- **Four more facts about grapes, two withdrawn**: Petit Manseng's alcohol and
  Sumoll's tannin from the Vitis Navarra nursery; Mandilaria's tannin and
  Rondo's acidity from vinograd.info. Niagara's and Canaiolo's acidity are gone
  again: vinograd.info says low where Quattrocalici said moderate, and when
  two pages disagree the card says nothing.
- **Fifty-six more facts about grapes**: Xynisteri has aromas, acidity, pairings
  and dry at last, from Cypriot wines and two importers. Kisi, Mtsvane and
  Tsolikouri gain alcohol, body and pairings from three producers' wines in
  Wines of Georgia's directory. The rest come from Quattrocalici, Vinum, a
  Spanish tasting club and Wikipedia in Bulgarian, German, Hungarian and
  Ukrainian. Aromas and pairings may now be said of one place's wine, and the
  card names the place: Elbling from Luxembourg, Mandilaria from the Aegean.
- **Twelve more facts about grapes**: Hondarrabi Zuri (light, dry),
  Roussanne (dry), Petit Verdot (full-bodied) and Trebbiano (citrus) from Wine
  Paradigm; Usakhelauri's plum from its Georgian appellation; alcohol for
  Garnacha Roja, Rondo and Nero d'Avola; and lamb, beef and fish for Mencía.

### Security

- **No known advisory left in the dependencies**: Vite moves to 8.4.4, past a
  critical one on its development server (GHSA-p4f5-76q4-ffq7), and glob,
  minimatch and semver, all under development tooling, move past six moderate
  ones. Nothing in the Worker or the app's bundle used them. On 22 December,
  parse5, under the test tooling only, moves to 8.1.1, past a high one
  (GHSA-wp8c-jm64-5g84).

- **Nothing the API answers is kept in a cache**: every response from
  `/api/` now says `Cache-Control: private, no-store` unless the route says
  otherwise (map tiles may be cached publicly, a bottle photo privately for ten
  minutes), so a shared machine, a browser cache or a proxy keeps no wine, note
  or Space of yours.

- **Signing out empties what the app remembered**: answers kept in memory
  (a taste profile, statistics) are now dropped when you sign out or another
  account signs in on the same device, so the next person never sees the
  last one's, even for a moment.

- **Every call to the API goes to the address it names**: the app wrote
  each address by hand, pasting ids in as they came, so an id holding a
  «/» or a «..» would have sent your sign-in to another address on the API.
  Ids come from the server and never held one; now the app could not send
  such an address anyway. Every value is encoded as one part of the
  address, a part that is empty, «.» or «..» is refused before anything is
  sent, and an upload address the server hands back is taken only if it is
  a plain address on the API. Building an address by hand outside this one
  place fails the lint.

- **React Router 8.5.3** in the app (was 8.4.0): it closes an
  unauthenticated denial of service in route matching and a prototype
  pollution in its vendored turbo-stream (GHSA-2rq8-3rm6-2w8f,
  GHSA-qhgm-jj2j-75wj). The Firebase SDK's websocket-driver goes to 0.8
  (six advisories). In the tooling only: cross-spawn, ws, terser,
  @hono/node-server and node-tar (8.x, under the Firebase emulator) move to
  patched releases. What the audit still lists is moderate and in tooling
  (minimatch and glob, whose fixes are majors).

- **Hono 4.13.18** for the API (was 4.13.13). It closes five advisories,
  among them one where the router could skip wildcard middleware for some
  routes (GHSA-h7mg-cq63-vhpq): the API puts sign-in and the access list on
  wildcard paths. Also `mount()` path forwarding, `csrf()` and hyperlink
  auditing, `validator('form')` with multipart bodies and the `css` helper.
  The production audit is clean; what remains is in build and development
  tools only (deepmerge, glob, minimatch, @hono/node-server under
  firebase-tools).

### Lists that hold up

- **A read that fails says so**: five places showed what an empty answer
  looks like when the connection or the server failed — «no tastings» for a
  wine that has them, «this tasting is not available» for one the network
  lost, none of your wines from a region, a region map with nothing on it,
  and an atlas that said it could not load but offered no way to try again.
  Each now says what did not load, with «Try again». «Not available» is kept
  for a tasting that is gone or not yours to read.
- **An event with no wines yet compares as empty**: opening its comparison
  answered with a server error, because saving the summaries of no wines
  asked the database to run no statements, which it refuses. Found in the
  new error lines of the logs.
- **Offline, My wines answers as it does online**: with no connection the
  list comes from the copy on your phone, and that copy used to answer
  differently. A grape filter was ignored, a wine with no vintage passed
  «up to 2015», and the order you chose was not kept. Now the copy follows
  the same rules as the server, written once and checked against it. The
  impression filter depends on your tastings, which only the server reads:
  offline it cannot be chosen, says it needs a connection, and if it was
  already set the list says it is not being applied.
- **No flash while a screen loads**: moving to a screen whose code has not
  arrived showed a page-wide «Opening…» heading for a moment. Now nothing
  shows for the first fifth of a second, which is all most screens need,
  and after that the outline of the page.
- **Bottles and wishlist items keep their names**: the cards read "unknown
  wine" for anything past the hundred latest wines, and for everything the
  moment the picker's search was used. The lists now carry the name.
- **The cellar, wishlist, prices and sessions no longer stop at a limit**: each
  has a «Load more» button, a page at a time. The export is no longer the only
  way to see the rest.
- **Offline, the whole cellar comes along**: a device kept the hundred latest
  wines and dropped the rest; it now keeps up to two thousand, and a failed
  refresh leaves the copy it had.
- **Memory stays as you left it**: coming back to the tab no longer swaps the
  list for the local copy in another order, changing a filter mid-load no
  longer mixes old results in or shows the offline notice, and merging
  duplicates keeps the filters on screen.
- **A first sign-in stays in your language**: the app no longer turns to
  English after signing in, and the welcome form starts on the language you
  arrived in. Your personal Space now takes that language too when you finish
  the welcome form, instead of keeping the English it was created with; one
  you have already edited keeps what it has. Migration 0050 does the same
  for personal Spaces created before, where the owner finished in another
  language and nobody had edited the Space.
- **A confirmed deletion no longer waits on anything else**: it runs first on
  the schedule, and one task failing does not stop the others.
- **Bottle-photo previews only for members**: the preview proxy now checks the
  Space and the wine, and stops reading a photo past the size limit.
- **Idle tabs ask less**: with nothing to send, a device refreshes at most
  every five minutes.

### On a phone

- **Two tabs of the app sync as one**: with two tabs open, each synced the
  phone's queue on its own — on reconnecting both sent the same changes, and
  could even introduce themselves to the server as two different devices.
  One tab now syncs for both. Coming back to a tab skips the refresh if any
  tab refreshed the copy in the last few minutes; opening or reloading the
  app still brings it up to date.

- **The sign-in screen waits for half the styling**: it loaded every
  screen's styles before showing anything — 20.7 KiB compressed. It now loads
  only its own and the shared basics, 10.3 KiB; the signed-in screens' styles
  come with them. Nothing looks different: 96 screenshots of every screen, in
  both palettes and at laptop and phone width, match those taken before.

- **Updates download what changed, not the whole app**: each new version
  used to fetch every file again — about 2.4 MB, the catalogues of all seven
  other languages included — whether it had changed or not. Now an update
  keeps the files it already has and downloads the rest: on a small change,
  23 files instead of 145. Only your language's catalogue is kept on the
  phone, as soon as the app runs in it; choosing another language keeps that
  one too.

- **Wine photographs come small, once, and stay on the phone**: a wine's
  card used to fetch the whole photograph — up to 2048 pixels — every time
  the list was drawn, cards far below the screen included, and kept
  nothing. A card now asks for a small copy (480 pixels on its longest
  side, a few tens of kilobytes) only as it comes near the screen, and
  keeps it on the device for you: back on the list, or offline, it is there
  at once. A photograph that has no small copy yet comes whole once; your
  phone makes the small copy and sends it back, so no one in the Space has
  to fetch the whole photograph for a card again. A wine's page still shows
  the whole photograph, kept the same way; offline, if it was never
  fetched, the card's small copy stands in. Up to 40 MB of photographs are
  kept per reader, the ones looked at longest ago leaving first, and
  signing out removes them.

- **Buttons that need a connection say so, and come back with it**: in the
  cellar, the wishlist, prices and «Load more», an action disabled offline
  now reads «Needs a connection» beside it, and is enabled again the moment
  the connection returns — it used to stay disabled until something else
  redrew the screen. A purchase with a price or quantity that is not one
  says so beside the fields.

- **A list that did not load says so, with «Try again»**: the library's
  wheels, the quick log's wines and events, the cellar, the wishlist, your
  events and your wines used to stay empty or greyed out when the server did
  not answer, as if there were nothing to show. An event with no copy on the
  device no longer says it is «opening» for ever.

- **Your cellar, wishlist, tastings and memory come back as you left
  them**: back on one of them — or on a tasting or a wine's page — it is
  drawn at once from what the app already has, pages loaded with «Load more»
  included, instead of a blank list that asked for its first page again.
  Without a connection they show this device's copy as before, and the next
  look asks the server again. The tastings list keeps its «Load more» button
  online; it used to vanish as soon as the list was saved to the device. And
  offline, a screen that has no copy says the server could not be reached
  rather than «loading» for as long as the connection stays away.

- **The library opens again at once**: back from a grape, a region, a
  style or a glass, the shelf is drawn from what the app already has instead
  of asking the server again, and a card opened twice is asked for once; the
  library is kept for an hour. Every other answer the app keeps is used for
  half a minute and asked for again after any change you make.

- **Measured every night**: the performance budgets (`pnpm perf`: the
  sign-in page on a throttled phone profile, the common reads, the memory's
  view switch, a quick-log save) run every night in CI on the public
  repository, keeping each night's figures for 90 days with a table in the
  run's summary, so a slowdown shows as a step in the series.

- **The sign-in page loads a quarter less JavaScript**: 164 KiB gzipped
  instead of 222. The two checks it ran at start — the build's settings and
  the deployment's runtime configuration — used Zod, which brought Zod and
  the session contract along (58 KiB). They are now plain checks; a test
  holds the runtime configuration's to the contract's own answers, and
  `pnpm bundle:check` fails if Zod reaches the first page again.

- **Typing no longer zooms the page**: iOS zoomed into any field with text
  under 16 px and left the screen shifted; on a touch screen every field is
  now 16 px or more. While the keyboard is up, the bottom bar steps aside
  instead of riding on top of it, and comes back when it closes.
- **A grape's card names its colour and its origin on two lines.**

### Logging a wine

- **One type scale, two page widths, one name for your Space**: 36 font
  sizes that sat between the scale's steps now use them (and the smallest
  labels, down to 9.6 px, are 11 px); pages of reading and settings share one
  width and lists and records another, where they had six between them; and
  the personal Space is called the same on its own page as in the switcher.
- **A wine's page says nothing it does not know**: «No country given» is gone,
  and a wine never tasted shows «Taste this wine» beside «Edit» instead of a
  title over an empty list.
- **The API says its version**: `/openapi.json` said 0.1.0 at 0.5.0.

- **A tasting event made on this phone opens without asking the server for
  it**: right after creating one, its page asked the server for an event the
  phone had not sent yet, and the browser logged the server's «not found». It
  now shows the phone's copy until the event has gone.

- **«Data and privacy» opens without an error behind it**: asking whether a
  deletion was scheduled answered 404 when none was, which the browser logged
  as an error on every visit. It now answers that there is none, at
  `GET /api/v1/me/deletion/latest` and `GET /api/v1/spaces/{spaceId}/deletion/latest`.
  The older reads, `GET /api/v1/me/deletion` and
  `GET /api/v1/spaces/{spaceId}/deletion`, stayed nine days for app versions
  already installed and are now gone; scheduling and cancelling are unchanged.

- **The navigation is named in your language, and the shell has no loose
  parts**: the bar was called «Primary» in every language; it now has a
  name in yours. The wordmark and the Space's menu sat outside every
  landmark of the page: the menu is now a named region, and the wordmark,
  the same way home as «Home» in the bar, is left to a finger or a pointer.

- **Usage and budgets fit a phone, and say what is off**: the table cut the
  daily cap and the state on a phone, and listed capabilities this deployment
  does not have as budgets. Now one row a capability that is on — yours and
  everyone's, each as «used of cap», the state only when it matters — and
  the ones that are off in one line. The reset time is shown in your language
  and clock instead of as the server writes it.

- **A deep tasting says which step you are on**: moving to the next step
  replaced the whole form while the focus stayed on the button, so a screen
  reader heard nothing. The new step's title now takes the focus, and it is a
  heading between the page's title and the step's groups.

- **A wine's card is read once, by its name**: its picture was a link a
  screen reader announced as «Evidence» while it showed the wine's name, and
  a third stop for the keyboard to the page the name and the «Evidence»
  button already open. It still opens the wine for a finger or a pointer.

- **Nothing you move to hides behind the bars at the bottom**: on a phone, a
  field reached with Tab could end under the navigation (a select on the
  wishlist kept 14 px in sight), and in a deep tasting under its bar of
  actions. The page now leaves room for both and scrolls just enough.

- **A spoken note keeps everything said of the nose**: when the nose came up
  twice in a note ("smells of red fruit… it has a mineral, spicy nose"), only
  the first reached the form. Every time it was said now does, up to where
  the mouth or another subject begins, and "al gusto" starts the mouth. A
  spice said as an adjective («especiado», «spicy», «würzig») now ticks
  «Spice»; «picante» does not, as it speaks of heat.

- **The glass is chosen by its drawing**: a deep tasting's glass was a
  drop-down list; it is now a row of drawings, with four more glasses to
  choose from (ISO tasting glass, white wine glass, coupe, copita) and a
  link to the library's explanation of each.

- **The producer field knows seven times as many wineries**: 13,303, from
  Wikidata and now OpenStreetMap (© OpenStreetMap contributors, ODbL), not
  shops, bars or restaurants that also carry the tag. The list is one small
  file the browser fetches the first time the field is used and searches
  itself, so typing a producer no longer asks the server anything.

### Lighter on the database

- **Statistics read a sixth of what they did**: a view of a large Space's
  statistics read 471,027 rows; it now reads 81,038, and 50 ms instead of
  184 locally (personal statistics: 406,362 to 61,333). Nine statements each
  worked out which wines were in scope; it is now worked out once and the
  wines counted by type, country, region and grape in the Worker. Every
  figure is the same: the old and the new code were run side by side on the
  large Space with fourteen filters, in both scopes, and agreed on each.

- **A large Space to measure against**: `pnpm seed:demo --large` writes an
  invented Space of 2,000 wines with their tastings, cellar, wishlist,
  prices and events into the local database (`--email` puts it in a local
  user's own Space). A test writes the same Space and checks the rows each
  of 19 routes reads against a recorded baseline, failing when one reads
  more than a tenth over it. It found the statistics pages reading over
  400,000 rows a view (fixed, above); the figures are in
  `docs/performance-evidence.md`.

- **Every request measures itself**: the API writes one line per request
  with the route it matched (the pattern, never the URL), its status, how
  long it took, and how many statements it ran on D1 and how many rows
  they read and wrote. Workers Logs keeps them, so the dashboard can rank
  routes by what they cost in real use instead of by estimates. Self-hosters
  get it from `"observability"` in `wrangler.example.jsonc`; how to read it
  is in `docs/performance-evidence.md`.

- **Lists read in the order they show**: the cellar, the wishlist and a
  wine's prices sorted every row of the Space before returning the first
  page; each now reads its own index in its own order (migration 0055).
  They were found by a new test that runs the repositories behind the most
  used routes — the bootstrap, the memory in its four orders, search and
  filters, the pickers' lookup, a wine, the cellar, the wishlist, prices,
  events and a wine's tastings, personal statistics, and every page of the
  library — records every statement they execute and fails on any that
  reads a whole table or sorts a page after reading it. The few that read
  a whole table because the answer is the whole table (every grape, every
  topic) are listed in the test with why.

- **Clean-ups read only what they clean**: the scheduled run looked for
  expired photographs and for wines whose region is not yet linked by
  reading every photograph and every wine, and clearing an expired action
  draft — which also happens before every read of a draft — read every
  user's drafts. Each now reads a partial index holding just the rows it
  may act on (migration 0054), and a test reads the three plans.

- **A wine knows its own figures**: how many times a wine was tasted, when
  last, and its average score were worked out again for every wine on every
  page of the memory, of an event and of a merge's answer — and sorting by
  last tasting or by score sorted the whole Space first. They are now kept
  on the wine, refreshed by every write that can change them, and each of
  the memory's orders reads its own index, a page at a time (migration
  0053). A test writes notes by every path — Quick Log, deep tastings,
  edits, submitting, the offline queue, merges — and checks the figures
  against the notes after each.

- **No more change log nobody read**: every change to a wine, a tasting,
  a bottle, a source or a profile also wrote a row to a change log meant
  for a future incremental sync. Nothing ever applied it — the offline
  copy refreshes from the Wine Memory list — and it never recorded a
  deletion, so it could not have served that purpose as it was. It is no
  longer written; `/sync` still answers with an empty `changes` list so
  installed clients keep working, and the table is dropped (migration
  0052).

- **Pickers ask for labels, not whole wines**: the cellar, the wishlist,
  the price list, Quick Log's prefill and the event screens filled their wine dropdown by
  asking the memory list for a hundred wines, each with its tastings,
  average score, last tasting, first photo, grapes and last venue — read
  again on every search. They now use `wines/lookup`, which reads
  producer, name and vintage from the wine table alone, newest first and
  searched like the list. Prefilling Quick Log reads the one wine chosen.
  The event screens do the same: they keep each chosen wine whole in the
  event's offline copy, and take it from the wines already on the device,
  asking the server only for one the device does not hold yet.

- **Opening the app writes nothing when nothing changed**: each launch used
  to rewrite the account's row (e-mail, picture and update time) even when
  they were the same; now it only does when the sign-in brings a different
  e-mail or picture.

- **A wine's photo without reading every photo**: the memory list, a wine's
  card and a session's wines found each wine's first photo by reading all
  the Space's ready photos and sorting them, wine by wine; an index in the
  photo order lets each wine read its own links and stop at the first. The
  scheduled clean-up of expired uploads also stops reading the whole link
  table for each one (migration 0051).

- **The library reads up to a thousand times fewer rows**: a grape's card,
  the library search, linking a wine to its registered name and the
  assistant's reading of names now use the indexes they were meant to (a
  grape's regions: 18,000 rows read before, 29 now); a region's card finds
  the names inside it from a table of its own; and «The atlas in figures» is
  counted once per library version and language, not on every visit.

### Library

- **Dry follows the EU's rule all the way up to 9 g/l**: between 4 and 9 g/l of
  sugar a wine is dry when the sheet's acidity is within 2 g/l of it. With it,
  and more producers' sheets, eight grapes are now dry: Cabernet Dorsa, Corvina,
  Tempranillo, Mourvèdre, Frappato, Grillo, Tannat and Marselan. Agiorgitiko,
  Baga, Xinomavro and Irsai Olivér are moderate in alcohol, from their
  producers' figures.

- **Muskat Trollinger has its first aroma, fruity**, from the German plant
  variety office's descriptive list of vines.

- **Twelve more registered names have their grapes**, from Candiago et al.'s
  inventory of the EU's wine PDOs (CC0): most of Slovakia's, Chozas Carrascal,
  Vera de Estenas, Însurăței and Muškat momjanski among them.

- **Sources whose terms forbid commercial use of their data, robots or
  data mining are no longer used**, even for the fact alone: the SAQ, the
  Decanter World Wine Awards (Future plc's terms), Vinerra, iDealwine,
  Wine&more, Stanley's Wet Goods, Berry Bros. & Rudd, Les Grappes, Inter
  Rhône, Drink Michigan, Wine.com and Magyar Bor (bor.hu and Wines of
  Hungary's Osaka Expo catalogue). About a hundred facts go with
  them — most of the alcohol levels agreed from competition entries,
  Vinerra's profiles — and those fields are gaps again unless another
  source says the same. The same goes for forty wineries' own sites with such
  a clause, Menin and Barbadillo among them. Shops and wineries that only
  forbid copying their text are still cited for the fact alone, with a link.

- **Sites whose robots.txt shuts out Anthropic's crawler are no longer used**:
  the Georgian Wine Association, Bodegas Ayuso, Oller del Mas, Jordan,
  Vinogina, Odfjell and Anselmo Mendes, and Kir-Yianni, which now refuses
  automated access altogether. Chinuri's and Tsolikouri's alcohol and
  Loureira's pairing are gaps again.

- **Wine Australia's region pages are no longer quoted**: their default terms
  allow personal, non-commercial use only. Murray Darling and Swan Hill lose
  their grapes; Wine Australia's boundaries, under CC BY, stay.

- **Winery sheets take over from the removed sources**: Pinot Noir moderate
  in alcohol from sixty producers, Encruzado, Arneis, Mtsvane, Erbaluce,
  Grechetto and Aligoté moderate, Khikhvi dry, Assyrtiko with seafood and
  Tempranillo with cheese.

- **Prieto Picudo goes with stews and roasts**, from three producers'
  bottles as Vinissimus and Vinopremier describe them (Dominio Dostares,
  Tridente, Raíces Ibéricas). Roasts is a new word in the library's
  pairings, in all eight languages.

- **Body for Blaufränkisch and Xinomavro (medium)**, from The Wine
  Society's bottles: four Austrian and German producers of five, and six
  Greek producers of seven.

- **Body for Silvaner and Vernaccia (medium) and Moscato Giallo (light)**,
  from the bottles Vino.com describes — five, seven and seven producers'
  single-variety wines — and Cinsault's acidity now says the sources
  disagree (Wine Paradigm high, Vine&Wine moderate).

- **Thirty-one acidity and tannin levels now say the sources disagree**:
  where Vine&Wine's variety profile gives another level than the one the
  card held — Merlot's acidity, Montepulciano's and Nero d'Avola's acidity
  and tannin, Teroldego's tannin and more — the card shows both sides,
  linked, and claims neither. Alcohol keeps the producers' own figures:
  Vine&Wine's bands are not WSET's.

- **Nerello Mascalese joins the library**: dry, high in acidity, medium in
  tannin, with game, red meat and mushrooms (six producers' wines). Its
  body and alcohol are where the sources disagree — Vino.com's bottles say
  medium and robust, three producers' sheets give medium alcohol and the
  French Wikipedia «riche en alcool» — and the card says so.
- **Tannin for Merlot, St. Laurent and Tinta Barroca (medium), alcohol for
  Verdicchio (medium)**, from Vine&Wine's variety profiles, the level only.

- **Ortega joins the library**: German, low in acidity, medium-bodied, of
  medium alcohol, made from dry to sweet — English producers' dry wines
  (Davenport, Westwell, Gutter & Stars) and German growers' sweet ones on
  WirWinzer — with peach, apricot and elderflower, and soft cheese, poultry
  and seafood (Vinerra).
- **Passerina joins the library**: dry, high in acidity, with citrus
  aromas, seafood and pasta, medium alcohol — from three producers'
  sheets each (Barone di Valforte, Carminucci, Tenuta del Priore; Pasetti,
  Tenuta Cervelli, Cantine Roveri) and Italy Abroad.
- **A grape's card says when its sources disagree**: where pages the
  library would take disagree on a field — Passerina's body is full for
  Citra, medium for Cantina Tollo, light for a Belisario — the gauge says
  «the sources disagree» and the evidence lists each side, linked, instead
  of picking one. The field still counts as missing.
- **Alcohol on French sheets written in degrees** («Degré d'alcool 11°»)
  is read like a percentage, never a serving temperature.
- **Teroldego joins the library**, the first grape added because the
  registers name it: from Trentino, dry, low in tannin, full-bodied and
  high in acidity, with red meat and hard cheese. Each fact cites its
  source — Wikipedia in Italian, Mezzacorona's page on the grape, Grand
  Cru Wijnen, and three producers' sheets (Villa Corniole, Cavit, Cantine
  Monfort) for the pairings and its medium alcohol.
- **Acidity for Zweigelt (high) and Marselan (medium), body for Saperavi
  (full) and Trebbiano (light)**, from Wine Paradigm's grape profiles.
- **A region's grapes link to their cards in the register's own language**:
  «Каберне совиньон», «Frankovka», «Rulandské šedé», «Гъмза» and 64 more
  names now open Cabernet Sauvignon, Blaufränkisch, Pinot Gris or Kadarka —
  787 more links across Bulgarian, Czech, Slovak, Croatian, Slovenian,
  Hungarian, Romanian and Greek regions. The names are the grapes' own
  labels and aliases on Wikidata (CC0), never ahead of a name the articles
  give another grape.
- **Dry or sweet from the residual sugar on producers' sheets**: a sheet's
  «1,5 g/l» read by the EU's own labelling terms (dry up to 4 g/l, sweet
  above 45), on three producers' wines and two thirds of all those that
  give one. Garnacha, Petit Verdot, Malbec, Mourvèdre and Tempranillo are
  dry; the card lists each wine with its grams a litre.
- **More from New World producers**, found through their regions' own
  directories (Wines of South Africa, Lodi, Sonoma, Wine BC, Hawke's Bay
  and others): Marselan and Nero d'Avola medium in alcohol, Fiano high in
  acidity, Pinotage medium-bodied, Cinsaut with duck.
- **New Zealand's 2026 harvest, region by region**: tonnes of grapes, as
  New Zealand Winegrowers' vintage survey counts them — Marlborough 354,521 t,
  the country 440,000 t — shown as tonnes of grapes, never turned into
  hectolitres of wine.
- **Traits from the grape pages of the wine bodies themselves**: Wines of
  Greece (Athiri medium-bodied, moderate in alcohol, soft in acidity;
  Mavrodafni high in alcohol, medium in acidity), Inter Rhône (Bourboulenc
  low in alcohol and dry, Marselan dry, Roussanne dry to sweet), the
  Georgian Wine Association (Mtsvane and Tsolikouri high in alcohol) and
  Swiss Wine (Gamaret with grilled meats and desserts) and Magyar Bor (Irsai Olivér light in body and alcohol, Zierfandler high in alcohol with spicy and Asian dishes, Kadarka with vegetables, stews, pasta, pizza and soups, Hárslevelű soft in acidity) — the fact and its
  link, as for every page that is not openly licensed.
- **Traits from wine merchants' grape guides**, the shop's page on the
  grape itself, never a bottle's: The Wine Society (Albariño light-bodied),
  Berry Bros. & Rudd (Hondarribi Zuri light-bodied, dry, with seafood;
  Grillo dry to sweet; Frappato high in acidity), Weinfreunde (Cinsault low
  in tannin, Vermentino high in acidity), the SAQ (Savagnin high in
  acidity), Vinissimus (Mencía medium-bodied, Rondinella firm in tannin),
  iDealwine (Ansonica soft in acidity) and Wine.com (Pinot Noir moderate in
  alcohol), Mövenpick Wein (Tempranillo high in tannin; Müller-Thurgau and
  Palomino light-bodied; Marsanne and Grillo full-bodied) and Vinatis
  (Colombard full-bodied, Trebbiano with fish, shellfish, pork and poultry)
  — the fact and its link. Where two shops disagree (Dolcetto's tannin,
  Merlot's) or give a range, nothing is taken.
- **And from producers' and wine routes' pages on a grape**, not on one of
  their wines: Quinta da Alameda (Alfrocheiro medium-bodied, with game, red
  meat, sausages and cheese; Arinto and Fernão Pires medium-bodied; Baga
  with suckling pig; Encruzado with seafood and fish), Douloufakis (Mandilari
  high in acidity), Winemakers of Northern Greece (Xinomavro with lamb, beef
  and game) and the Península de Setúbal's wine route (Castelão full-bodied,
  with red meat, game, stews, cheese and sausages). Then Bodegas Monje
  (Listán Negro with aged cheese and grilled meats), Siston Brook (Rondo
  medium in tannin), Bulgaria's Institute of Vine and Wine (Pamid dry),
  BurdiVino (Mauzac dry to sweet) and Martel (Malbec medium in acidity).
- **And from Vinerra's school profiles of a grape and its wines**: body for
  Rondo, Croatina and Verdicchio (medium), Petit Verdot and Ancellotta
  (full); Mavro and Sagrantino's acidity, Concord's low tannin, Cabernet
  Franc's moderate alcohol and Glera's low; dry or sweet for Xynisteri,
  Niagara, Acolon, Frappato and Tannat; and what Mavro, Xynisteri, Niagara,
  Concord, Rondo, Croatina, Mencía, Airén, Colombard, Sémillon, Ancellotta
  and Fetească Neagră go with. Ranges («light to medium», «13–15 %»), a
  region's style and two levels for one grape on the same site are left out.
- **More merchants' grape pages**: House of Townend (Touriga Franca
  full-bodied and high in acidity; Monica low in acidity, high in alcohol;
  Žilavka dry), Martinez Wines (Molinara high in acidity, Bobal full-bodied,
  Boal — Malvasia Fina — moderate in acidity) and Baur au Lac Vins (Grenache
  Gris full-bodied). Their bottles' notes on the same pages are not used.
- **And from wine bodies, a producer and a merchant on a grape**: Madeira
  Wine Company (Sercial light-bodied and Boal medium-bodied, as Madeira's),
  Taste Trentino (Marzemino dry, as Trentino's), the D.O. Ribeiro's
  regulating council (Palomino low in alcohol) and Indigene Wines (Fetească
  Albă dry, Fetească Regală low in alcohol).
- **And Vinissimus's grape pages and the Lombardy sommeliers**: Grechetto
  high in acidity, Molinara light-bodied, Ruché dry and Garganega dry to
  sweet (Vinissimus); Croatina low in acidity, from AIS Lombardia's
  ViniPlus magazine.
- **Sumoll's high acidity**, from the Institut d'Estudis Catalans' Dossiers
  Agraris («l'elevada acidesa», one of the two traits that define it), and
  **aromas for Baga and Prieto Picudo** from Vine to Wine Circle's variety
  sheets. Their «potential alcohol» is the grape's, not the wine's, and is
  left out.
- **Ruché high in alcohol, Kadarka moderate and dry**, each from three
  producers' sheets or more: Vinchio Vaglio, La Miraja and Tenuta Montemagno
  (14–15 %); six Szekszárd and other Hungarian wineries' Kadarka in Wines of
  Hungary's fair catalogues (11–13.2 %, under 1.5 g/l of sugar).
- **Alcohol for eighteen more grapes, from the figures wineries entered in
  the Decanter World Wine Awards**: one single-variety wine per producer, up
  to 25, and a level only when two thirds of them or more agree. High for
  Aglianico, Malbec, Mavrud and Tinta Amarela; moderate for Arneis, Bacchus,
  Encruzado, Erbaluce, Fernão Pires, Gamaret, Goruli Mtsvane, Grechetto,
  Kisi, Mavro, Neuburger, Pinot Meunier, Xinomavro and Xynisteri. The jury's
  notes and medals are not used. Two more by the same rule, found under
  other names: Aligoté and Mauzac, both moderate.
- **Dry, from the residual sugar on producers' technical sheets**, three
  producers or more for each and every figure under 4 g/l but one: Arinto,
  Alicante Bouschet, Trincadeira, Encruzado, Baga, Fernão Pires, Carmenère,
  Godello and Mencía. Some come from the sheets wineries publish in Vinhos do
  Alentejo's wine catalogue, on the Rota da Bairrada and with the Tejo's
  wine commission, and from the figures entered in Wines from Spain's
  Bottlebooks tasting catalogue (figures only). Sheets that give the sugar in g/dm³, the same as g/l, now
  count.
- **Ten Ontario sub-appellations described by their own regulation**: Lake
  Erie North Shore, Niagara-on-the-Lake, Niagara River, Beamsville Bench and
  six more take, as their summary, the description of the area in Table 1
  of O. Reg. 406/00 (© King's Printer for Ontario; not an official version),
  translated into the app's other languages and marked as translated.
- **Freisa with cured meats, cheese, white meat and antipasti**, as at
  least three producers' sheets for their single-variety Freisa say: Terre
  dei Santi, Cascina Gilli, Cascina Quarino, La Montagnetta and Tamburnin, as
  the Più Freisa producers' association publishes them, and Vinchio Vaglio.
- **Castelão's aromas, from the Península de Setúbal wine commission's page
  on its grapes**: cherry, plum, blackberry and raspberry.
- **Pairings for six more grapes, each from three producers' sheets or
  more**: Graciano with red meat (Marqués del Atrio, Bodegas Paiva,
  Navajas); Fernão Pires with fish and seafood (Casal Monteiro, Quinta Vale
  Benfeito, Casal Branco, from the Casa do Vinho de Almeirim's catalogue);
  Bacchus with fish and cheese (Krollmann, Woodchester Valley, Schloss
  Wackerbarth, Christ, Merz); Siegerrebe with cheese and desserts (Chaberton,
  Mühlmichel, Fuchs, Cleres); Corvina with mushrooms and game (Albino Piona,
  Montresor, Monte del Frà, Schenk, Giarola, Alser); Mauzac with cheese
  (Vinovalie, Labarthe, Mas d'Aurel).
- **Xarel·lo with fish and white meat**, as three producers' sheets for
  their single-variety still wines say: Segura Viudas, Covides (Duc de Foix)
  and Fermí Bohigas.
- **And from merchants' and a wine body's grape pages**: Enotria&Coe
  (Ciliegiolo and Marzemino medium-bodied with low tannin, Dolcetto's firm
  tannin, Trepat's low tannin, Grillo's high acidity, Loureira light and dry,
  Petit Manseng with foie gras, cheese and spicy dishes), Stanley's Wet Goods
  (aromas for Grolleau and Listán Prieto, low tannin for Listán Prieto and
  Agiorgitiko, Souzão light-bodied), Italy Abroad (Rondinella medium-bodied),
  Tannico (Monica's low tannin and blackberry and plum) and Wines of Germany
  (Dornfelder full-bodied).
- **Mencía's tannin, from the Ribeira Sacra's own specification**: «ligeros
  taninos dulces», as the EU register's document describes its red wines;
  the card says it is said of the Ribeira Sacra's wine.
- **Aromas from producers' tasting notes**, each on three producers'
  wines, for grapes no other source gives aromas for: Falanghina's citrus,
  peach, pineapple and floral notes.

- **The grapes of 51 regions that had none, from their own wine bodies**:
  Wine BC's varietals for 18 British Columbia sub-regions, VQA Ontario's
  common varieties for 16 Ontario appellations, and what Wines of South
  Africa, Wine Australia and New Zealand Winegrowers say is grown in 17
  more (Elgin, Constantia, Murray Darling, Martinborough…). The card lists
  them with who gives them, linked, never their sentence. Nine British
  Columbia regions and the Niagara Peninsula gain their vineyard area too,
  given in acres and shown converted.

- **The wineries of each appellation's own members' list**: some 4,900
  producers' sites the library had never read, found through their
  consorzi and regulatory councils. Alcohol for Marzemino, Refosco,
  Vernaccia, Kerner and Canaiolo (medium); pairings for Negroamaro (lamb),
  Canaiolo (soups), Ciliegiolo and Marzemino (cured meats), Alicante
  Bouschet (cheese) and Macabeo (fish); Siegerrebe semi-dry. Producers are
  named as their own pages name them, and shops are left out of every
  count.

- **More of the producers' technical sheets read** (321 PDFs from 1,153
  wineries' sites): alcohol for Arinto (medium); Bacchus semi-dry, from
  thirteen German producers; Auxerrois from dry to semi-dry.

- **An appellation's own body, where no official source gives a figure**:
  the vineyard area of Roero and Lugana from their consorzi and of Nemea
  from Wines of Greece, as the figure and who gives it, linked. An official
  figure is never replaced by a body's.

- **The last of the producers' pages read**: a deeper pass over the 1,632
  wineries' sites that had single-variety wines (up to 120 pages each, no
  PDFs) adds alcohol for Albana, Carménère and Sémillon (medium) and Pinotage
  (high), and fish for Assyrtiko and Loureiro. Distributors' and shops'
  pages are left out of every count.

- **A grape's bars read at a glance**: one line under each. Alcohol read
  from producers' sheets shows the degrees of most of its wines (the lowest
  and highest, a tenth of each end left out) under the two ends of its fill,
  on an axis whose thirds are WSET's low, medium and high; dry or sweet is
  a level filled from the left like the others (dry empty, semi-dry half,
  sweet full; a grape made both ways fills to the middle of its range, and
  the line says the range). Where each value comes from («according to the
  wines of six producers», «said of the wine of Tokaj»), for the bars and the
  pairings alike, moves to the sources at the foot of the card.
- **Alcohol for thirty grapes, from their producers' technical sheets**: a
  sheet gives the alcohol as a figure («13,5 % vol»), which the library now
  turns into a level on WSET's scale (low below 11 %, medium to 13.9 %,
  high from 14 %), from still, dry single-variety wines only; a level stands
  when three producers and two thirds of all those with a figure reach it
  (Riesling medium, from 170 producers' wines; Durif and Graciano high;
  Pinot Noir, split between medium and high, gets none). The card says so
  and lists each wine with its figure, the first six and the rest a tap
  away. Also: St. Laurent from dry to semi-dry, medium body for Grenache,
  Riesling and Pecorino, and pairings for Bobal, Carignan, Monastrell,
  Touriga Nacional and Frappato. Vicenç cites up to sixteen sources.
- **Twenty-two more grape facts agreed by producers' own wines**, found by
  visiting the websites of some 9,000 wineries and importers (those Wikidata
  and OpenStreetMap list, and a hand list), `robots.txt` honoured. Each
  stands on three producers' single-variety wines or more: Chenin Blanc,
  Fiano and Zweigelt medium-bodied, Montepulciano full-bodied, Refosco and
  Sangiovese dry, Blauer Portugieser from dry to semi-dry (three producers'
  «trocken», three others' «halbtrocken» or «lieblich»), and pairings for
  Lagrein, Pignolo, Refosco, Tempranillo, Silvaner, Grenache, Verdelho,
  Bastardo (Trousseau), Marselan, Petit Verdot, Godello, Grenache Blanc,
  Pinotage and Roussanne. Pignolo's alcohol comes from the Italian
  ministry's register of vine varieties. Vicenç now cites every source a
  grape's facts come from, up to twelve.
- **Facts from pages that are not openly licensed, as the fact alone**: a
  grape's fact may now come from an interprofessional body's page about it
  (the Georgian Wine Association: Chinuri's alcohol medium, Khikhvi dry to
  sweet) or from its single-variety wines when three producers or more say
  the same of theirs (Grillo with fish, from four; Verdejo with cheese, from
  three). The card and Vicenç give the value and who says it, linked, never
  the page's sentence, and name the producers; a page whose terms forbid
  extraction is not used.

- **Eight grape facts from the Ministry's own variety sheets**: the
  «potencial enológico» of its exhibition «La vid» (Godello and Chenin Blanc
  alcoholic, Pedro Ximénez's must too, Sousón's alcohol medium, Pinot Noir's
  acidity medium, Moscatel de grano menudo's and Sultanina's high, Ugni Blanc
  dry). The Ministry has taken the sheets down; they are read and linked from
  the Internet Archive's copy, credited to the Ministry.
- **The soil counts in the library's score**, as an eighth field of a
  registered name (97 %).

- **Godello's body, from Valdeorras's specification**: «perfectamente
  estructurados… vinos plenos», as Spain's Ministry publishes the
  specification, shown as said of the wine of Valdeorras and credited to it
  in «Sources and licences» and by Vicenç.
- **Sagrantino's body and Trollinger's sweetness**: the full body of
  Montefalco Sagrantino, a DOCG of Sagrantino alone, and the off-dry wine of
  Württemberg, where nearly all Trollinger grows, each shown as said of that
  place's wine.

### Vicenç

- **Every fact of a grape's card, said as the card says it**: Vicenç now
  gives a grape's alcohol and sweetness as well as its acidity, tannin and
  body, says a fact read from one place's wine as such («said of the wine of
  Tokaj»), and credits each source as what it is — a paper, a public-domain
  book, the EU register, Wikivoyage — rather than all as Wikipedia.
- **A registered name's vineyards and climate**: asked about a name, Vicenç
  now has its vineyard area, production and climate, as its card shows them,
  each cited to whoever gives it (Spain's Ministry, the French customs, the
  ABS, CHELSA…); its grapes are credited to their own sources.
- **The lees in French**: «sur lies» and «élevage sur lies» find the lees,
  as «sur lie» and «lías» already did.
- **Each grape fact cited to its own source**: a grape's profile cited at
  most three sources, and some gather six; now each is cited, and its wine
  styles reach Vicenç too.
- **A grape by its own name first**: «Sauvignon vert» now finds Sauvignon
  vert, not Muscadelle, whose synonym it also is — on a tie, a grape's own
  name wins over another's synonym.
- **A question bank** (`pnpm eval:vicenc`, `docs/assistant-evaluation.md`):
  every grape asked about in the eight languages, by synonym, a sample of
  registered names and grapes that do not exist; all 209 grapes found, every
  card fact given and cited to its own source.

### Maintenance

- **The browser tests check every screen with axe and fail on a console
  error**: all 27 signed-in screens, with a wine in the account, in both
  palettes, at every impact (it was six empty screens, serious failures only);
  and an error in the browser's console now fails the test that caused it,
  except the ones a test makes on purpose and names.

- **Vicenç's question bank runs in `pnpm check`**, so on every push and in
  CI: some 450 questions in about seven seconds, every measure at 100 %
  (`docs/assistant-evaluation.md`).

- **Nothing is named after the phase it was built in any more**: the offline
  module for events and deep tastings was `offline/phase3.ts` and is
  `offline/sessions-and-deep-notes.ts`; the queue's two paths are
  `isSyncMutation` (created through `/sync`) and `applyDirectMutation` (sent
  to their own endpoint); the cellar, wishlist and price screens' shared
  classes are `collection-*`, not `phase5-*`. Screens unchanged, checked by
  screenshot.

- **Every dependency names its range**: 26 were declared as `*`, so a fresh
  install could have taken any major version that came out. Each now names
  the one installed (`^` and the version), with nothing installed changing;
  the lockfile's resolutions are the same. `.nvmrc` names Node 24, the
  version CI runs and `engines` asks for, and CI now reads it from there.

- **The four largest files split by what they do**, with no change in
  behaviour: Vicenç's `assistant.ts` (3,265 lines) into the question's
  intent, the wording of the answer, the library's statements and the tools
  on the reader's data, keeping the turn itself (901 lines); My wines
  (1,316 → 465) into its filters, sync bar, duplicates, cards, table,
  timeline, map and events; the deep tasting (1,411 → 534) into its steps;
  the quick log (937 → 531) into its wine, photograph and note. The moves
  were made by script, declaration by declaration, and the API's tests,
  Vicenç's question bank and every end-to-end test read the same before and
  after.

- **zod 4.6.7**: closes GHSA-mrhx-c7xc-m3w5 (memory exhausted validating an
  oversized constrained collection), which reached the Worker's request
  validation. The browser bundle keeps zod's English messages alone (the
  other 48 locales were loaded with `z` and never used), so the first load
  is 221.9 KiB, down from 230.6. undici 7.30.1 under wrangler and miniflare
  (two development-only advisories).
- Playwright 1.64 and axe 4.14. Three end-to-end tests waited, after
  «Confirm», for the first status on the page, which is the draft's autosave
  line; they now wait for the saved notice. The quick-log save had been
  timed the same way: it takes 64/80 ms (median/p95), not 25/35 ms.
- Vitest 5 with `@cloudflare/vitest-plugin` (the renamed Workers test pool),
  firebase 13, vite-plugin-pwa 2 and dotenv 18; TypeScript 7 waits for
  typescript-eslint to support it.
- Patch and minor releases at least a week old (eslint, prettier, i18next,
  react-router, firebase-tools, dexie…); React 19.3 and React Query 5.104
  are held, as they add 9 KiB to the first load.
- Vitest 4.1.12 (two moderate advisories in its mocker closed) and Wrangler
  4.151.3; the web app's build config imports its helper with its extension,
  as Vite's native config loader will require.

### Finding your way

- **From one country to the next on the atlas's map**: once a country was
  chosen, no other could be; now touching another country with names moves
  the map there and shows its points (the chosen one's own land still does
  not, so a touch meant for a point never throws the map elsewhere).
- **Room under a name's figures**: the credit under «At a glance» no longer
  sits against the last figure.

- **A bar in the cellar book takes you to the top**: touching «Red» or a
  country narrowed the whole book but left you deep in it, so it was not
  clear anything had changed; now the page goes back to the top, where the
  filter shows the choice, and focus moves to the filters (to their group:
  a phone opens a focused select as its picker, which stayed open).

- **Section tabs in even rows**: when a section's tabs do not fit on one row
  («Me» on a phone), they sit two and two rather than three and one; where
  they fit, they stay on one row.
- **The home's group names set as labels**: «Log», «My wines», «Discover»
  were small capitals in the display serif; they are now the app's label
  style, like the eyebrow above them, muted.

- **Dialogs scroll on a phone**: an edit window (correcting a wine, adopting
  a photo, discarding a fact…) sat inside the page's own layer, so the bottom
  bar covered its foot and a swipe scrolled the page behind it. Every dialog
  is now drawn above the whole app, scrolls on its own from its top, and the
  page behind holds still while it is open.
- **Cellar, wishlist and prices without their cross-links**: the buttons to
  the other two pages under each heading are gone; the section tabs at the
  top already lead there.

- **A wine's page, laid out like its card**: the photo is a tall column at the
  left, so the bottle shows whole, with the name, provenance, grapes, atlas
  and last tasting beside it, each fact on its own line at one size, and
  «Edit» on its own line after them; the way back runs across the top.
- **Every place link the size of the links beside it**: a tasting's venue
  («📍 Casa Muntaner») took its line's size and came out larger than the
  grape and atlas links; venues and map links now read like every other
  inline link, wherever they appear, with the underline under the name only.

- **The sign-in screen at once**: a device that holds no session to restore
  draws it without waiting for the configuration and Google's sign-in script
  (the wait that kept the first paint over 2.5 s on a phone); «Continue with
  Google» waits for them if touched first. A device with a session waits as
  before, so it never flashes the sign-in screen.

- **Sources and licences**, a page of its own under About: every source the
  library is built from — texts, registers, vineyard figures, climate, maps
  and photographs — each with what it gives and its terms, said in the
  reader's language where they are not a licence's own name, and how they
  are used (Wikipedia's share-alike, the pairing rules, the licences
  declined). Each card still credits its own beside what it shows.

### Logging a wine

- **The producer field suggests wineries as you type**: part of a name is
  enough («Antin» → Marchesi Antinori), accents and case do not count, and
  picking one fills in its country when none is chosen. 1,897 wineries,
  champagne houses and wine companies from Wikidata (CC0), in the quick log,
  the label reader, the wine editor and wherever a wine is added. Only a
  suggestion: any producer can still be typed.

### The library

- **Nine grape facts read again from their own articles**, in the languages
  read least: Carménère's and Alfrocheiro's soft tannins (de, nl), Nero
  d'Avola's (uk), Pignolo's firm ones (it), Albariño's high alcohol (es),
  Garganega's full and Blatina's medium body (bg, de), Glera's high acidity
  (uk, said of the juice) and Gamay's pairings — cured meats and fresh cheese
  (fr).
- **The soil of every registered name**: its card shows the top 30 cm at
  its point — clay, silt and sand as one bar, its pH in words (acid, neutral,
  alkaline) and its organic carbon — from ISRIC's SoilGrids 2.0 (CC BY 4.0),
  with a note that one point is a guide for a large area; Vicenç has it too,
  cited. Where the point falls in a town or on water, the nearest soil a
  kilometre or two away is read, and the card says how far: 2,543 of the
  2,613 names on the map have a soil, 829 of them read nearby (Rioja, whose
  point is in Logroño, 1.4 km away).
- **Twelve more styles and methods with a picture** (31 of 41): ageing,
  biodynamic and organic wine, clarification, dosage, fermentation,
  maceration, sweetness, terroir, the traditional method, vegan wine and the
  vintage — chosen on Wikimedia Commons where Wikidata gives none, each
  showing the thing itself and credited on its page.
- **Facts said of one place's wine, and labelled so**: where no source
  speaks of a grape everywhere, its card may take a value from what one
  place's wine is — a single-variety DOC's, as its specification describes
  it, or the region where nearly all of it grows — and says so beside it,
  «Said of the wine of Tokaj», linked to that place. Twenty-four so far:
  Furmint's body and pairings and Hárslevelű's pairings (Tokaj, from
  Wikivoyage); from the articles of single-variety DOCs, Glera's body,
  sweetness and pairings (Conegliano Valdobbiadene, Prosecco), Greco's body
  and pairings (Greco di Tufo), Montepulciano's dry wines and pairings
  (Montepulciano d'Abruzzo), Aleatico's body and pairings (Elba, Puglia),
  Ansonica's dry wines, and the pairings of Vernaccia, Barbera, Moscato
  bianco and giallo, Friulano and Garganega; Melon de Bourgogne's moderate
  alcohol (Muscadet) and Clairette's pairings (Clairette de Bellegarde);
  Moscato bianco's low alcohol (Asti); and, from the EU register's single
  documents, Xinomavro's dry to off-dry wines (Naoussa) and Cabernet
  Franc's supple structure (Orléans-Cléry).
- **Each grape fact links its own source**: in «Where each fact comes from»,
  a fact read from a book or an article links it even when it comes first in
  the list, and «Read the article on Wikipedia» always opens the grape's
  Wikipedia article (it could open a paper's address instead).
- **Each grape fact in your language**: «Where each fact comes from» shows
  each value as the card does — «High», «Dry to sweet», the aroma, the dish,
  the country — instead of the source's English term; an aroma the source
  writes its own way («cassis», «apples») is shown as the library's term.
- **Australia's vineyard area, from the Australian Bureau of Statistics**:
  32 states, GI zones and regions that had no area — South Australia,
  Barossa, Limestone Coast, Big Rivers, Hunter, King Valley… — show their
  wine grapes' area in 2014-15 (CC BY 4.0).
- **Eight traits from open-access research articles** (CC BY 4.0, most read
  from Europe PMC): Cabernet Franc's acidity (high) and tannins (moderate),
  Carménère's acidity (low), Negroamaro's body (full), Palomino's and
  Carignan's wines (dry), Muscat Ottonel's acidity (low) and Falanghina's
  (high), each from a sentence about the variety itself.
- **Petit Manseng's acidity, from an open-access article**: a 2024 study of
  grape acidity in a changing climate (Frontiers in Plant Science, CC BY 4.0)
  names Alvarinho and Petit Manseng as «two white varieties known for their
  high acidity».
- **Aramon's body, from Guyot's «Étude des vignobles de France»** (1876,
  public domain): its wines «n'ont pas assez d'alcool, de corps ni de
  couleur», as its articles also say.
- **Alfrocheiro's acidity, from an open-access article**: Kreidlmayer's study
  of the Canary Islands' volcanic terroirs (Ecocycles, 2026, CC BY 4.0) says
  the wines of Baboso Negro — Alfrocheiro — are known for their high natural
  acidity. Book and article readings can now link their own address.
- **Switzerland's cantons, from the 2025 harvest report**: the 21 cantonal
  AOCs show their canton's vineyard area and harvest in 2025, from the Federal
  Office for Agriculture (its reports are free of copyright under Swiss law),
  in place of the University of Adelaide's 2022 area; 20 of them had no
  production before.
- **Dolcetto's alcohol, from an 1875 ampelography**: Demaria and Leardi's
  «Ampelografia della provincia di Alessandria» (public domain) gives
  «mediocremente spiritoso»; the check now reads «spiritoso» as alcohol and
  «mediocremente» as moderate.
- **Portugal's wine by name, from its statistics office**: 15 Portuguese
  names show the wine declared in 2025 (INE, CC BY 4.0) — Alentejo and
  Alentejano, Tejo, Península de Setúbal, Algarve and four of its PDOs, the
  Azores and three of their islands' PDOs, Bucelas, Carcavelos and Colares —
  each only where its demarcated area is whole municipalities or districts no
  other name of its kind shares.
- **Austria's wine harvest of 2025**: 20 wine-growing regions and states
  show the wine they made (Statistik Austria, «Weinernte und Weinbestand
  2025»), credited as the harvest report beside the 2020 vineyard survey;
  each row checked by its area and yield. Leithaberg and Rosalia share one
  row in the report and take none.
- **Argentina's vineyards in 2025**: the 66 indications named after a
  department or a province show the INV's «Informe anual de superficie
  2025» (31 December 2025) instead of 2024's, each province's departments
  checked against its total; and 56 show the wine made in 2025 («Informe
  anual de cosecha y elaboración 2025»), each row checked against its own
  sums. Coronel Felipe Varela made only must in 2025, so it shows no wine.
- **Vineyards by region and variety, from the University of Adelaide**:
  Anderson, Nelgen and Puga's database of winegrape bearing areas (CC BY
  4.0) gives 99 names their area where nothing else did — Australian and New
  Zealand GIs, Slovenian and Czech districts, Portugal's wine regions,
  Japanese prefectures, Swiss cantons — and 118 names the grapes most planted
  there (each at least 2 % of the area, the twelve largest), Argentina's
  departments and South Africa's districts among them, matched by province
  and department, never by a name alone. Region grapes now 82 %, from 77 %.
  Twenty-one grapes without an origin in any article take the country its
  table gives (Fiano, Aglianico, Koshu, Pinot Meunier, Zierfandler…); those
  whose origin is disputed stay without one. «Sources and licences» credits
  it, and says what was changed. Each quote names the Swiss canton
  («Vaud (VD)») and says South Africa's units are SAWIS's statistical
  regions.
- **Swiss names say their level in words**: the names a Swiss AOC contains
  read «Lavaux · regional AOC», not the text's key.
- **The pairing wheel's suggestions, best known first**: a dish's grapes
  that the pairing rules suggest by style (up to 65 for some) show twelve at
  first, the most prominent, with «Show all 59» for the rest and «Show
  fewer» to fold them again. What the grapes' own sources say is shown whole,
  as before.
- **Grapes read in eleven more languages**: their Wikipedia articles in
  Russian, Ukrainian, Bulgarian, Hungarian, Croatian, Romanian, Czech,
  Slovenian, Greek, Polish and Georgian, read by hand where the other
  languages left a gap, each value from a sentence that says it and checked
  against the article as before — 44 levels, 32 dry-or-sweet ranges, 38 lists
  of what a grape goes with (Pinot Noir, Merlot, Syrah, Nebbiolo, Malbec
  among them; 35 % of grapes now say, from 17 %), 11 aroma lists and 12
  origins. The check knows those languages' words for each level and a
  country's name declined or in another script («z Włoch», «іспанським»).
  Nineteen dishes join the vocabulary in the eight languages (poultry, veal,
  steak, risotto, cured meats, soft and hard cheese among them), each tied
  to its family on the pairing wheel.
- **And in ten more**: Dutch, Swedish, Japanese, Turkish, Finnish,
  Norwegian, Danish, Chinese, Galician and Basque, read the same way — 13
  more levels and ranges (Koshu's high acidity and low alcohol, Garganega's
  and Vernaccia's acidity, Nebbiolo dry), what Sagrantino, Marsanne and
  Öküzgözü go with, Gouais Blanc's aromas and six more origins. A Chinese
  or Japanese quote, written without spaces, counts by its length.
- **Fifteen more levels and lists from the earlier languages**, read
  again by hand: Prieto Picudo's notable acidity, Castelão's medium alcohol,
  Sémillon's weight, Poulsard's light structure; what Tannat, Pedro Ximénez
  and Scheurebe go with.
- **Germany's and Argentina's production**: the wine and must each German
  wine-growing region produced in 2025, from the Federal Statistical
  Office's press release (nine regions; Mosel left out, as the release says
  its merchant wineries also process other regions' grapes), and the wine
  made in 2024 in each department or province an Argentine indication is
  named after, from the wine institute's yearly harvest report (57
  indications, CC BY 4.0) — counted where it was made, as the table counts
  it.
- **Spain's figures for 2023/2024**: each PDO's registered vineyard area and
  qualified wine from the Ministry of Agriculture's newest report, in place
  of 2022/2023's; the PDOs it counts together (Jerez with Manzanilla, Málaga
  with Sierras de Málaga) still take none.
- **Umbria's production**: the wine each Umbrian name certified as fit for
  its DO in 2020 («Produzioni Certificate», Regione Umbria, CC BY 4.0), said
  as such — eleven names, Montefalco's and Montefalco Sagrantino's in place
  of older article figures. On the sources page.
- **Grapes of 102 more names from their Wikipedia infobox**: where nothing
  else gives varieties, the «grapes» line of the English article's wine
  region infobox — 101 American Viticultural Areas, Western Plains and
  Sussex, 893 links — each name matched to a library grape by its own names
  or a fixed alias («Shiraz», «Primitivo», «Petite Sirah»); a family name
  («Muscat», «Pinot») and the hybrids the library has no page for are left
  out.
- **Vaud's and Fribourg's varieties**: Côtes-de-l'Orbe, Bonvillars and
  Dézaley-Marsens list the varieties Vaud's wine regulation admits in AOC
  (its 2018 annex), Vully and Cheyres those of Fribourg's ordinance (annex 1,
  2024), mapped by hand as Geneva's.
- **Geneva's varieties**: the AOC Genève and its 22 premiers crus list the
  grapes Geneva's wine law authorises in them (its annex: Chasselas,
  Gamay, Pinot Noir, Gamaret, Merlot and 25 more), each name mapped by hand
  — «muscat», «auxerrois» and «arvine», which could be more than one of the
  library's grapes, left out. On the sources page.
- **Grapes of seven more names from their whole articles**: Drôme (its
  specification's main varieties), Puget Sound, Naches Heights (the
  varieties «currently grown»), San Miguel, Templeton Gap, San Luis Rey and
  Auckland (its most planted) — 61 links; a variety an article only calls
  suitable, or one an estate grows, is left out.
- **Area and production from the body of each name's article**: where the
  infobox says nothing, the sentence that does — the German articles'
  «Im Jahr 2017 wurden von 908 Hektar Rebfläche 35.859 Hektoliter DOC-Wein
  erzeugt», the French «La superficie plantée en vignes est de … hectares»,
  and some eighty more read one by one (Barolo, Barbaresco, Prosecco,
  Valpolicella, the Mosel, the Dão, the Balearic islands, Lavaux, the Paso
  Robles districts) — 207 figures, each with its year and a link; a newer
  one replaces an older article's (Primitivo di Manduria's 2017 for its
  1996/97). Left out: history («at the outset», the nineteenth century), a
  province's or a department's figure, a sum of villages, a yield, an area
  that would mean an impossible yield, and Chile's (its national register's
  licence was declined).
- **Wikipedia in every language a grape is written in**: the articles of
  grapes still missing a fact, in some forty more languages (Hebrew,
  Serbian, Slovak, Occitan, Cantonese, Indonesian, Vietnamese, Persian…),
  read the same way — Durif's and Falanghina's full body, Pošip's moderate
  acidity, what Grüner Veltliner goes with, Acolon's aromas, Aramon's French
  origin — and the University of California's viticultural reports of the
  1890s for three more (the Mission grape's low acid, Alicante Bouschet's
  tannin, Ploussard's).
- **A century-old ampelography as a source**: where no article says a
  grape's acidity, alcohol or body, Viala and Vermorel's «Ampélographie»
  (1901–1910, public domain) read by hand from the Internet Archive's scans
  — Mourvèdre's full body, Merlot's high alcohol, Melon's light body and
  five more, each with its quote and a link to the volume — and three more
  levels from Wikipedia now that the check reads «acide», «tanniques» and
  «alcoolique» as levels. On the sources page.
- **Vineyard area for 89 Italian names**, from the two regions that publish
  it by name as open data: Tuscany's grape-harvest declarations (ARTEA,
  2025, CC BY 4.0) — each wine's types summed on its registered name, so
  Chianti Classico never falls into Chianti — and the area Lombardy's names
  claimed at the 2013 harvest (CC0). A name that spans another region (Colli
  di Luni, Lugana, Garda, San Martino della Battaglia) takes none. Both are
  on the sources page.
- **Italy's production**: where an Italian article lists its wine's volume by
  province and season («Provincia, stagione, volume in ettolitri»), the
  latest season's, from the yearly statistics of the 1990s — shown with its
  season, so it reads as the history it is. Only an article titled as the
  registered name counts, never one of its types («Montescudaio bianco»),
  whose volume would be only part of it.
- **Spain's production**: each PDO's wine qualified that campaign, from the
  Ministry of Agriculture's yearly report, said as such, where no other
  source gives its production.
- **Where 27 more grapes come from**, read by hand from their articles in
  any of the library's languages, each from a sentence that says it plainly —
  the country's name, its adjective («autóctona española», «di origine
  spagnola») or a region wholly within it («autòctona de Catalunya») — and
  checked against the article; a grape whose articles disagree or hedge
  keeps none (77 % of grapes now have an origin, from 64 %).
- **A few more grape facts read by hand**: Torrontés's light body
  («körperarm»), what Neuburger and Müller-Thurgau go with (from the
  pairing sections of their Italian and French articles), and Mavrud's
  grapey aroma.
- **Nine more grape levels read by hand** (acidity, tannin, body, alcohol)
  from their articles in Spanish, French, German and English; the check now
  also knows «rich in tannin», «richesse tannique», «noticeable acidity» and
  «moderadamente alcohólicos».
- **Every grape named in all eight languages**: a cultivar whose name is a
  proper name (Concord, Delaware, Niagara, Campbell Early, Rondo, Koshu…)
  takes it where Wikidata has no label; and a name taken from an article's
  title loses the «Uva» in front («Monastrell», not «Uva monastrell»).
- **The pairing wheel**, third of the library's wheels: the dishes by meal
  (meat; fish and seafood; rice, pasta and vegetables; spicy, Asian and
  tapas; cheese; desserts), each family of the pairing rules as large as the
  grapes that go with it; a dish chosen shows its grapes — first those whose
  own sources say so, then those the pairing rules suggest from the grape's
  style, said as a suggestion (`GET /api/v1/library/pairings`).
- **Hungary's 22 wine regions with their vineyard area** in 2020, from the
  Central Statistical Office (KSH, «Szőlőültetvények, 2020», CC BY 4.0,
  credited «Forrás: KSH»), each on the protected name that bears its wine
  region's name; a name that is part of a region or spans several takes
  none.
- **Eleven more American Viticultural Areas with their vineyard area** (47
  in all) from the rule that established each one: where a page of the
  Federal Register holds two rules, the day's whole issue, from govinfo's
  bulk data, names the right one.

### For operators

- **Migration 0057** drops `kb_wineries`, which nothing has loaded or read
  since the previous release. Applied by `scripts/deploy.ts` before the
  Worker, as usual.

- **One list of wineries**: the producer field has searched the static
  list `apps/web/public/library/wineries.json` (Wikidata and OpenStreetMap,
  13,302, usable offline) for some time; the API still loaded Wikidata's
  1,897 into D1 and answered `GET /api/v1/library/wineries`, which nothing
  called. The endpoint is gone and `kb:load` no longer fills `kb_wineries`;
  the table is dropped in the next release (a table stops being used in one
  release and is dropped in the next). The README's library figures are
  now checked against the data by `pnpm docs:check`.

- **`pnpm kb:score --gaps [count]`** lists what the grape cards lack, the
  best-known grapes first (by Wikipedia editions), marking the gaps whose
  sources disagree: the order to look for sources in. The check now fails if
  a rebuild of the data lowers what the fifty best-known cards show
  (`scripts/kb/grape-coverage.test.ts`; raise its numbers as gaps fill).

- **Alerts on server errors and refusals**: the per-request log line now
  carries the refusal's error code and, for a signed-in request, a
  pseudonym of the account (sixteen hex digits of a hash of its Firebase
  uid), and its level follows the status — a 5xx is written as an error, a
  403 as a warning. Workers **Issues** is on in the example configuration
  (`observability.issues.enabled`) and groups the errors; a deployment that
  leaves the key out has it off. Two e-mail alerts, set in the Cloudflare
  dashboard, are described in `docs/self-hosting.md` («8. Alerts»), and
  `docs/privacy.md` now says what the logs keep.

- **`VITE_API_BASE_URL` is gone**: it was checked at start and read
  nowhere, so setting it never moved the app's calls. The API is always at
  `/api/v1` on the app's own origin. A `.env` that still sets it is
  accepted; the value is ignored, as it always was.

- **Migration 0056** adds `media_assets.thumbnail_byte_size`: a
  photograph's small copy lives in the bucket beside it, under its key with
  `.thumbnail` appended, and a Space's purge deletes both. New endpoint
  `PUT /api/v1/spaces/{spaceId}/media/{mediaId}/thumbnail` (any active
  member, once per photograph; a metadata-free JPEG at exactly the
  photograph's proportions, 480 pixels on its longest side, at most
  256 KiB); `GET …/content?size=thumbnail` answers with the small copy, or
  with the photograph and `X-Media-Size: original` while there is none.
  Applied by `scripts/deploy.ts` before the Worker, as usual.

- Hono at 4.13.13 and pinned to at least 4.13.11 everywhere
  (GHSA-5r4p-p66f-jhc7: `serveStatic` decoded a path twice). The API serves
  no static files through Hono, so it was never reachable; the copies under
  firebase-tools are lifted too.
- **The self-hosting and preview guides load the wine library**: they
  deploy with `scripts/deploy.ts` (migrations, library, bundle, Worker), and
  say the first load writes about 49,000 rows, so it goes on a fresh day of
  D1's free allowance. Before, a deployment that followed them by hand had an
  empty library. The data dictionary now covers the library's tables and
  `voice_reviews`; the architecture notes the library's and voice's
  boundaries; `data/kb/README.md` lists every build, file and source.
- `pnpm kb:score` now splits each field's gaps by cause (awaiting
  permission, permission not asked yet, licence declined, no open source)
  and prints the score every permission would give: 74.8, or 75.6 with
  Chile's licence too.

## 0.5.0 — 20 October 2026

### First impressions

- **The sign-in card, with the reel in it**: one card instead of two. Its head
  is the reel, told with the logo's bottles: it opens on the word, and with
  each of six quick steps — a tasting, a label, the library, Vicenç, your
  cellar on the map, your taste — a small bottle drops into its place in a
  row until all seven are there; then the bottles stretch up or shrink down,
  each by its own measure and a moment apart, and the row grows into the logo, the letters falling across it, above a one-line close and
  «Continue with Google», and the logo stays a while. Under twenty seconds a
  pass, it loops, with one quiet pause button in its corner; still for
  reduced motion, and the logo holds its place until it loads.
- **Light or dark before signing in**: the sun-and-moon button sits beside
  the language on the sign-in screen; the choice stays on the device until
  the account's own preference takes over.

### The library

- **Vineyard areas for 36 American Viticultural Areas** from the Federal
  Register rule that established each one (govinfo.gov, US federal works),
  read by hand: only the acres planted within the whole AVA count, not land
  «plantable to vines», a historical figure or one grower's vineyard. Shown
  with the rule's year and its sentence (`pnpm kb:fetch-ava-rules`).
- **The data score says why a gap is there**: beside a field, how many of its
  gaps are a licence we declined (Chile's, non-commercial) or data awaiting a
  publisher's permission (IVV, VIVC); the score itself is unchanged.
- **A small aroma ring on the grape card**: the grape's aromas by family,
  each as large as the aromas of it the sources name, in the wheel's colours,
  with the families and their counts beside it and the way to the whole
  wheel, which leads back to the grape («← Back to Grenache»). The library's
  page shows the way back to wherever the reader came in from, and keeps it
  while they switch shelves. The ways back now chain: each card, the wheels,
  the atlas and a wine's page leave a way back to themselves that leads on to
  where they were reached from (a wine → its grape → the wheel → another
  grape, and back step by step), never going round in circles and at most
  eight steps deep.
- **Your wheels, in the taste profile**: the aromas you chose and the colours
  you saw in your own tastings, each part as large as the tastings that name
  it, and nothing you did not note. The profile (`GET /api/v1/me/taste-profile`)
  gains `wheels`: each cue's and each colour's count of tastings, the colour
  read back to its code from the name it was written in.
- **The wheels in the detailed tasting**: the colour is chosen on the colour
  wheel, with only the colours that kind of wine shows (a red's five, no
  white's), and names its colour family when none was chosen; a colour saved
  earlier in other words is kept and shown until another is chosen. The nose
  finds its aromas on the aroma wheel, folded away until asked for: each one
  chosen becomes one of the nose's cues, beside the ones the form offers, with
  its intensity. Saved notes, the profile and the sessions name these aromas
  in the reader's language, from the library's vocabulary, offline too.
- **The wheels and the atlas in figures are tabs of the library's page**,
  like the grapes and the names: the page stays as it is and only what is
  beneath the tabs changes (`/library?tab=wheels`, `/library?tab=atlas`; the
  old addresses lead there).
- **Aroma and colour wheels**: a new shelf of the library. The aroma wheel
  narrows the vocabulary by family and group to one aroma, drawn and named,
  with the grapes whose sources name it; aromas no grape carries yet are
  faint. The colour wheel holds the colours a tasting notes, by the kind of
  wine that shows them, each in its own tint. One thin ring at a time, its
  parts fanning out as a level opens; the part pointed at or chosen steps out
  and is named large in the centre, with its grapes or its kind of wine; the
  level's parts are listed beneath as buttons, for touch, keyboard and screen
  reader alike; a round button with a drawn return arrow, in the ring's
  centre, steps back, naming where it leads («Back to Aromas»). A family
  with a single group (Flowers, Spice, Nuts, Sweet) opens straight onto its
  aromas, without a level that repeats its name. A colour leads to your own wines tasted in it
  (`GET …/wines?hue=`, matching the colour's name in any of the eight
  languages a tasting was written in).
  `GET /api/v1/library/aromas` answers each aroma's name and its number of
  grapes, and `GET /api/v1/library/grapes?aroma=` the grapes that carry one.
- **No tannin gauge for a white grape**: its wine has next to no tannin, so
  the card leaves the row out instead of showing an empty one that read as a
  figure missing — unless a source gives a level.
- **Pairings read by hand**: a hand reading can carry the dishes a grape's
  article pairs it with, in the article's own words; eleven more grapes
  have them — Chardonnay, Sangiovese, Albariño among them (34).
- **Austria's vineyards, from Statistik Austria**: 27 Austrian names — the
  states, the wine-growing areas such as Wachau, Kamptal or Neusiedlersee,
  and the regions — show their vineyard area from the 2020 vineyard survey,
  credited as an extract with the year and a link.
- **Germany's vineyards, from Destatis**: the 13 German wine-growing regions
  — Rheinhessen, Pfalz, Baden, Mosel among them — show their planted area
  from the Federal Statistical Office's 2022 survey, credited with the year
  and a link.
- **More grapes for regions beyond the EU, from their whole article**: 72
  more regions — Lodi, Alexander Valley, Walla Walla Valley, Eden Valley,
  Canberra District among them — show the grapes their English article says
  are grown there today, each with its sentence; history, a single estate
  and a climate merely suited to a grape are left out; 13 more from their
  Spanish, French or German article — Chile's Maipo, Itata and Aconcagua,
  Switzerland's La Côte, Chablais and Dézaley (228 regions).

### Tastings by voice

- **Dictation in every note field**: a small microphone beneath each free-text
  note — the tasting's notes at every step, the quick log's comment, the
  taste profile's own words, an event's description. Tap, speak, tap again:
  what was heard is written after what is there, as said, and nothing else
  is read from it. The audio is not kept; it counts against the day's voice
  allowance.

What two real spoken notes of 19 October 2026 lost, now read from the words
that say it, where the model left a field empty:

- **The wine's name** said before its producer («estoy probando Monte Alto,
  que es de la bodega Pinar»).
- **The colour** named where the colour is spoken of («un color medio cobre,
  naranjoso»): the hue as the form names it, and its family.
- **The tears, the warmth and the balance**: viscosity, alcohol felt and
  balance are new spoken fields, each read from the few words around what it
  is said of; the swirled nose («al remover…») fills its own step.
- **«Ni seco ni dulce» is the middle** of the sweetness scale, not sweet.
- **The taster's own sentences fill their fields**, doubts and all: a «tal
  vez» inside them is part of the words, not a reason to leave them out.
- **Aromas named in any language tick the aroma wheel's words** in the nose
  (honey, citrus…), three at most in the quick log, named there from the
  wheel's vocabulary.
- **A note sent for review after saving** carries the form as it was saved,
  not the empty one that follows.

## 0.4.0 — 19 October 2026

### Finding your way

- **Five destinations**: the bar now holds Home, Log, My wines, Discover
  and Me, and each section's pages are tabs at its head — Quick tasting ·
  Identify a bottle · New event; Memory · Cellar · Wishlist · Prices; Library
  · Vicenç; Cellar book · My taste profile · Events · Settings and more. The
  home's shortcuts are grouped the same way, and the bar's icons are larger.
  The source code (AGPL-3.0) is offered on «Settings and more».
- **Always a way back**: every page deeper than a section's tabs opens with
  «← » and the name of the page you came from, and goes back to it in place;
  reached from outside, it leads to the section's first page. The library
  keeps its own trail from card to card.

### The library

- **What Va de Vi is for, in nineteen seconds**: the sign-in screen shows a
  short reel below the sign-in card — a tasting by hand or voice, a label
  read, the library counting up to its own figures, Vicenç citing a source —
  and ends on «Get started», which leads to the sign-in button. Drawn in
  code, so it is light, sharp, offline and in all eight languages; the
  figures are counted from `data/kb` when the app is built
  (`virtual:library-figures`), never written by hand. It loads after the
  card, can be paused, and with reduced motion is its last frame, still.
- **A grape at a glance**: a grape's card now draws its aromas — raspberry,
  white pepper, leather — each over its name in your language, and shows
  acidity, tannin and body as three steps; a value no source gives is marked
  «no figure in the sources» instead of left blank. A small round shows the
  grape's colour. The drawings are Va de Vi's own, in one line style; most
  aromas take their group's drawing (red fruit, citrus, flowers), so a wheel
  of them will not be a crowd.
- **A region's height, and your wines from it**: the climate adds the height
  of the name's point (Copernicus DEM GLO-90, through Open-Meteo; CC BY 4.0),
  and the card lists your own wines from that name in the Space you are in —
  how many, how often tasted, their mean score, each linked to its page.
  Only wines whose region the library knows for certain to be that name
  count. The wine list takes a new filter, `regionRef`.
- **A grape's levels as gauges**: acidity, tannin, body, alcohol and dry or
  sweet are drawn as one continuous gauge each, filled to where the level
  sits (a range for sweetness), with no figure: the sources give three
  levels, and the gauge claims no more.
- **France's vineyards, from the customs**: 342 French PDOs show their area
  in production and the volume produced from the customs' 2024 harvest
  declarations (Licence Ouverte), credited with the year and a link. A PDO's
  sum takes in its alternative names, its complementary geographical names
  and premiers crus, and the wine declared as fit for it — so Champagne, the
  crémants, the Beaujolais crus and Côtes de Bordeaux's Blaye or Castillon
  count — and leaves out wine meant for Cognac or Armagnac.
- **Argentina's vineyards, from the INV**: 66 Argentine indications named
  after a department or a province — Mendoza, Luján de Cuyo, Maipú, San
  Juan, Chilecito, show their vineyard area from the
  wine institute's 2024 report (CC BY 4.0), credited with the year and a link.
- **Spain's vineyards, from the Ministry**: 94 Spanish PDOs show their
  registered vineyard area from the Ministry of Agriculture's 2022/2023
  report, newer than any article's and credited to it.
- **More grapes with alcohol, sweetness and body**: their articles in six
  more languages (`pnpm kb:fetch-grape-articles`) and 51 more values read by
  hand bring alcohol to 61 grapes, sweetness to 88 and body to 78; acidity
  reaches 110 grapes and tannin 49. Aromas can be read by hand too, in the
  article's own words: 20 more grapes have them, Pinot noir among them (172).
- **Grapes for regions beyond the EU**: 143 regions with no register list —
  American AVAs such as Napa Valley or Willamette Valley, Australia and its
  GIs, Chile's valleys, Mendoza, New Zealand — now show the grapes their own
  article, in any of the library's languages, says are grown there, each
  with its sentence (585 links); 122 of them had no grape at all.
- **Dry or sweet, and alcohol**: a grape's card adds two scales — the
  alcohol its wines typically reach, and how dry or sweet they are, as a
  range where its sources give one (Sémillon's «dry and sweet white wines»
  fill the whole bar). 107 values read by hand from the grapes' articles in
  seven languages, each with its sentence and checked against it like every
  other: alcohol for 38 grapes, sweetness for 63, body for 62.
- **Smaller fixes from a first look on a phone**: a region's three figures
  stay on one row (large ones in short: «65 mil ha», «3,2 M hl», the exact
  figure on hover); they are credited as every Wikipedia text is («De
  Wikipedia · CC BY-SA 4.0»); the month-by-month chart and the bars keep a
  phone's width on a wide screen; spice is drawn as a mortar and pestle.
- **A region at a glance**: a registered name's card now opens with how many
  varieties its specification lists, its planted hectares and its yearly
  hectolitres — the last two from its Wikipedia article's infobox, with the
  year and a link; a figure given in acres says it was converted. Then its
  climate: the Köppen–Geiger type in words («Mediterranean, warm summer»),
  the rain of a year, the mean temperature, the heat of the vine's season on
  Winkler's five steps, and twelve months of rain and temperature in one
  small chart. The climate is the one at the name's point on the map,
  1981–2010, from CHELSA V2.1 (CC0), and the card says that for a large area
  it is only a guide. 2613 names have a climate; 652 have area or
  production.
- **One aroma vocabulary**: the library's 123 aroma terms now sit in nine
  families and twenty groups (`packages/i18n/src/ontology/aromas.ts`),
  reusing the tasting ontology's codes where it has the aroma — the base for
  the aroma wheel and the tasting picker to come. The grape API adds
  `aromaTerms`, each aroma's term in the same order as `aromas`.

### Tastings

- **Where a tasting came from**: a note first recorded by voice (voice
  tastings are coming, see `docs/privacy-review-voice-tasting.md`) keeps a
  quiet microphone in the wine's history and on the note itself — where it
  came from, never a judgement of it, and no edit removes it. Every note
  written so far reads as written by hand.

### For operators

- Migration `0043` adds `kb_grapes.alcohol` and `kb_grapes.sweetness` in
  place; the grape API adds `alcohol` and `sweetness` (`{from, to}`). Body,
  alcohol and sweetness read by hand live in `data/kb/grape-readings.json`.
- Migration `0042` adds `kb_regions.climate` and `kb_regions.figures` in
  place (nothing is rebuilt); `pnpm kb:load` fills them. New builds:
  `pnpm kb:fetch-climate` and `pnpm kb:fetch-region-figures`
  (`data/kb/README.md`).
- **Voice tastings can be switched on**: the privacy review
  (`docs/privacy-review-voice-tasting.md`) records the Workers AI terms as
  read on 18 October 2026 — no retention of inputs, no training on them —
  and the reference deployment's decision. To make room in the free Workers
  AI pool, label reads go from 80 to 60 a day; voice allows ten recordings a
  member and fifteen for the deployment, at most two minutes each.
- Migration `0040` rebuilds `kb_regions` without the list of designations
  `gi_type` admitted, so each new register no longer needs a rebuild. Back up
  before deploying it. `pnpm kb:fetch-registers` reads the registers
  transcribed in `data/kb/registers/`.
- Migration `0038` adds `tasting_notes.creation_method`; the export schema is
  now `2026.3` and carries it with each tasting.
- Migration `0039` rebuilds `usage_counters` without the metric `CHECK` (the
  metrics are fixed by the code), for a new daily budget,
  `voice_transcriptions`. Back up before deploying it.
- **Voice tastings, step one (off)**: `POST
/api/v1/spaces/{spaceId}/voice/transcribe` turns a spoken tasting into text
  with Workers AI, keeping nothing. It answers "unavailable" unless the
  deployment sets `STT_PROVIDER=cloudflare` after approving
  `docs/privacy-review-voice-tasting.md`; the public default is `none`, and
  the release scan checks it.
- **Voice tastings, step two (off)**: `POST
/api/v1/spaces/{spaceId}/voice/extract` proposes tasting fields from the
  corrected transcript with the deployment's language model, each with the
  words it came from. A value whose words are not in the transcript is
  dropped; a hedged one ("I think", "diria que") is only offered; the
  taster's sentences stay in their own words and language; a producer read
  out of the wine's name is dropped; the region is placed in the atlas even
  when misheard ("Ries Baixes" → Rías Baixas). It draws on the assistant's
  daily budget and saves nothing.
- **Voice tastings, the quick log (off)**: when a deployment turns voice
  tastings on, the quick log offers to describe the wine aloud — record (up
  to two minutes), read and correct what was heard, then fill the form. Only
  empty fields are filled, a hedged value is offered with its words, a second
  wine is pointed out, and nothing is saved until the reader saves. Offline
  the button is off, with its reason.
- **Voice tastings, the deep tasting and a new wine (off)**: the same in the
  deep tasting, where what was said fills the empty fields of every step
  (the serving temperature and the food in the context, the aromas as the
  nose's note when nothing else was said of it), never the wine or the date;
  and in «Identify a bottle», where what was said of the bottle is looked up
  as a typed hint would be, then fills what the review leaves empty.
- **Voice tastings, from the first real notes**: the nose and the mouth are
  kept in the taster's own sentences when the model gives only aromas and
  levels; the tasting words the form offers are ticked from what was said
  («vainilla», «brioche», «flor blanca»); a name, a region or a bottle size
  that was never said is dropped («local region» for «de aquí de la zona»);
  «no sé…» is a doubt, offered rather than filled; and the day said
  («ayer») becomes the tasting's. A second note into a draft never saved
  replaces what the first one filled and the reader left alone, never what
  they typed; the quick log has «Clear the form»; and a draft begun on
  another day, its date never changed, is taken up today.
- **Voice tastings, levels from the words**: a level said plainly — «alta»,
  «hoher», «corto», «ligero», «muy alta», in the app's eight languages — is
  read from the words, not from the model's sense of the scale (it read
  German "high" as 5); a wine said to be dry or sweet gets its sweetness
  from that sentence when the model left it out. Measured on 20 notes it
  had never seen: 97 % of the fields proposed right, 84 % of those expected
  proposed.
- **The day a tasting was, counted, not guessed**: «ayer», «antes de
  ayer», «el sábado», «hace tres días» and their like in the app's eight
  languages are counted back from the reader's own day by the server; the
  model only finds which words name it (it once put "last Saturday" a day
  off). Words naming two days leave the model's answer.
- **Send a spoken note to improve voice**: beside a voice note's result, a
  button keeps that one note — the transcript as corrected, what the app
  proposed and the form as left, never the audio — for thirty days, so real
  use can correct the extraction. Only when pressed, at most thirty a day,
  removed with the Space or the account. Migration `0041` adds
  `voice_reviews`; the scheduled handler removes what has expired.
- **Voice tastings, read more faithfully (off)**: measured on 35 new
  recordings in seven languages, the fields proposed were right 93 % of the
  time. "Would buy" and "would drink again" said as yes or no are now kept
  (they were dropped); clarity, texture and type said in the note's own
  language are read as the form's; "no bubbles" fills nothing instead of
  the lowest level; a short or long finish is 2 or 4; and a change of
  bottle is heard in every language, but "buy another bottle" is not one.

- **Keeping the registers current**: the routine is in `data/kb/README.md`,
  and `pnpm kb:diff-appellations` shows, country by country, what a refresh
  added, dropped or changed in the atlas before it is committed.

### The atlas

- **The cellar book's map names before it opens**: touching a point shows
  the name and how many of your wines come from it, with «Open its page»;
  that page, and a name opened from the atlas in figures' map, now lead back
  to where you came from instead of to the library.
- **The atlas in figures**: `GET /api/v1/library/atlas/coverage` answers, by
  country, how many registered names there are, how many are described in the
  reader's language and in all eight, how each is placed on the map, and how
  many name their grapes — and a page shows it: Library → Atlas → «The atlas
  in figures», a map shading each country by its names (touch one for its
  figures), and each country's bars growing as the page arrives (still, where
  the system asks for reduced motion).
- **Your cellar on the map**: the cellar book's regions come with a map — a
  point for each registered name your wines are from, larger with more wines,
  hollow where the atlas places it approximately; each opens the name in the
  atlas. The statistics add `wines.regionPlaces` for it (a response cached
  before reads as none).
- **Figures move whenever you reach them**: the cellar book's and the atlas
  in figures' bars grow, and their figures count, each time they come back
  into view and after the page has finished changing — not only the first
  time, and not unseen beneath the cross-fade. The atlas's country bars move
  too.
- **Maps that come closer**: the atlas in figures', a name's and the cellar
  book's maps zoom with the wheel, a pinch or their + and − buttons, and move
  with a drag (one finger still scrolls the page until the map is zoomed).
  On the atlas in figures, touching a country chooses it — the page shows its
  figures alone — and frames it with a point for each of its names; touching
  a point names it, with its kind and a link to its page. The points are
  small solid dots (fainter where a name is placed only approximately), each
  answering a fingertip around it; once a country is chosen, a touch on the
  land around no longer chooses another, and «All countries» brings the whole
  map back. Every map zooms out as far as its whole sheet, from wherever it
  opens.
- **Your taste profile, drawn**: what you score above and below your own
  average is a chart of bars either side of a line, green and red; what you
  drink most is a ring, by type, country or grape, its shares counting up —
  as many as together hold four fifths of your tastings (up to ten), so
  «Others» is never more than a fifth, the legend in two columns;
  and how your drinking moved is a pair of bars, before and the last twelve
  months. Each plays as it comes into view; the wines behind each trait are
  folded underneath.
- **Styles and methods, browsable**: a gallery like the grapes', each card
  with its picture, its kind and a line of what it is; filtered by kind
  (types of wine, in the vineyard and the cellar, how it is made, concepts)
  and ordered by best known or A to Z. Pictures come from Wikimedia Commons
  under free licences, each credited on its page (`pnpm
kb:fetch-topic-images`; 19 of the 41 have one).
- **The memory's map in the app's style**: «Where they're from» is drawn on
  the app's own map, like the atlas and the cellar book, zooming and naming
  the wines of a touched point, and shows (Europe's sheet) even before any
  region is placed; «Where I tasted» keeps street tiles, tinted
  to the app's palette (dark at night), with its points in the app's colour.
- **Credits, quietly**: every note of where a text, a photo or a map's
  points come from is set the same way across the app — smaller and fainter
  than what it credits. The maps no longer credit Natural Earth, which is
  public domain and asks for none.
- **The atlas in figures, a shelf of the library**: it is the fourth tab
  (Grapes · Names · Styles and methods · The atlas in figures), with a way
  back; each country reads in the page's own type with a link to its names;
  and «With grapes» now counts the grapes a name's own register lists, not
  only those a grape's article names (about 60 % of names, not 10 %).

- **The cellar book moves like a dashboard**: its figures count up to their
  value as the page arrives, and its bars — scores, answers, countries,
  regions, grapes, months — grow one row after another as the reader reaches
  them, and slide from old to
  new when a filter changes them. Screen readers read the value itself; with
  reduced motion, nothing moves.
- **Pages change smoothly**: moving between the main sections, or from the
  library's lists to a grape, a registered name or a style, or from Memory,
  sessions and notes to a wine,
  fades the page
  out and lets the next rise in, the title you touched travelling to the
  new page's, while the top bar and the icon bar stay still — where the
  browser can, and never with reduced motion. Disclosures unfold to their
  height and fold away instead of jumping open, and a card's tastings arrive
  the way a page does.
- **126 more names described by the article of their place**: where no
  article describes a registered name, the article of its town, valley,
  commune or wine region often has one sentence on its wine — Martinborough's
  Pinot noir, Stellenbosch's Huguenot vines, the Calchaquí valleys'
  Torrontés, Lake Thun's four winegrowing villages. Each was read by hand,
  copied as written, and kept only if it reads on its own, speaks of wine
  (not table grapes, raisins or pisco) and is about a place in the name's
  own country; homonyms elsewhere — Spain's Salamanca, California's San
  Carlos, France's Jura — were refused. Afrikaans articles count too. All
  are translated into the eight languages. Names beyond the EU without a
  summary go from 506 to 380.
- **Rogue Valley, spelled right**: its regulation misspells it «Rouge
  Valley» once; the atlas now shows the name every other line of it uses,
  keeps the misspelling as an alias, and describes it by its article.
- **Thirty-seven more names described beyond the EU**: Mexico's and
  Uruguay's regions keep the sentence chosen for them; the UK's five take
  the opening of their GOV.UK specifications (Open Government Licence); and
  21 South African, Argentine, Australian, New Zealand, Chilean and Canadian
  names take the sentence their country's English wine article gives them,
  each read by hand (six were refused: they leaned on the sentence before,
  or spoke of another wine). All are translated into the eight languages.
- **Every EU name described**: Samos, the one registered name with neither
  an item nor a summary, takes its German and French articles, translated
  faithfully into the other six languages.
- **Eighteen more grapes in the library**: those the registers beyond the EU
  name — Koshu, Delaware, Concord, Niagara, Campbell Early, Petit Manseng,
  Moscato Giallo, Ruby Cabernet, Grechetto, Pignolo, Refosco dal Peduncolo
  Rosso, Rondo, Siegerrebe, Cabernet Dorsa, Usakhelouri, Ruché and others —
  each with its facts quoted from its article and checked as every other
  grape's, and a picture under a free licence where Commons has one: 209
  grapes, and 372 of the varieties the registers name now link to a card.
  `grapes-include.txt` may name a Wikidata item where a name's search finds
  a city first (Koshu, Delaware).
  Their summaries are in all eight languages: where no Wikipedia has one,
  the English is translated faithfully and marked as a translation (74).
- **Japan's and Brazil's grapes from their own specifications**: Japan's
  five wine indications list the varieties their National Tax Agency
  specifications allow, and Brazil's thirteen the cultivars of their INPI
  cadernos (scanned ones read by text recognition and checked); with
  Georgia's, 504 varieties, 333 linked to their grape cards. Varieties the
  library has no card for (Koshu, Muscat Bailey A, Brazil's Moscato Branco)
  are listed as written.
- **Georgia's grapes from its own documents**: each of the 30 wine
  appellations lists the varieties its Sakpatenti specification allows, as
  written there, 57 of 73 linked to their grape cards (the documents' own
  spellings — Aleksandrouli, Takveri, Kakhuri Mtsvane — matched to the
  library's by hand). Outside the EU the page names the register's own
  document rather than an EU single document.
- **Nineteen more names on the map**: Teliani and Sviri at the coordinates
  their Sakpatenti documents state; Ontario's sub-appellations, which its
  regulation bounds by roads and creeks, at the places it names or the
  village of their name (Niagara Escarpment and West Niagara amid them, and
  St. David's Bench at St. Davids rather than at Niagara-on-the-Lake);
  Sutherland-Karoo, Leipoldtville-Sandveld and Nieuwoudtville at their towns
  (Nieuwoudtville approximately: SAWIS lists it under the Western Cape, the
  map puts the town in the Northern Cape), Karoo-Hoogland with them; and
  Waipara Valley at Waipara. Each place is in `data/kb/appellation-areas.json`
  with its source. Then North Canterbury and Waitaki Valley North Otago
  inside the boundaries IPONZ publishes for them, Darnibole at the Camel
  Valley winery its single document says it adjoins, and Zürichsee at its
  lake, approximately. 8 names remain unplaced, for want of a source that
  places them: Greater Cape, which spans three provinces; four South African
  names the Wine of Origin list gives without places; Patagonia and Valles
  Calchaquíes, whose resolutions name no province; and Valle de Calafia.
- **More of South Africa on the map**: Vredendal, Koekenaap and Still Bay are
  placed at their town (Still Bay was some 140 km off), and with them Olifants
  River and the names inside it, approximately; in Argentina, Chapadmalal and
  Balcarce at their towns. 15 names remain unplaced.
- **Mexico in the atlas**: «Vinos de la Región Vitivinícola de Querétaro»,
  the protected geographical indication the IMPI declared in the Diario
  Oficial de la Federación on 10 March 2025 — the only one for Mexican wine
  so far — with its summary in the eight languages, its point in the state of
  Querétaro, and a link to the declaration. A wine whose region reads
  "Querétaro" is linked to it. Baja California, the Valle de Guadalupe and
  Parras have no declaration yet, so their wines stay unlinked.
- **Brazil in the atlas**: the 13 indications for wine in the INPI's lists
  of recognised geographical indications — ten indications of provenance
  (IP) and three denominations of origin (DO), from Vale dos Vinhedos and
  Pinto Bandeira to the Vale do São Francisco and the Sul de Minas — each
  with its number, its date and a link to its list, and on the map at its
  place or amid the municipalities its delimitation names (approximately;
  the South America sheet now reaches 6° S). None has a summary yet: no
  article on its wine was found. Vale dos Vinhedos is both an IP (2002) and
  a DO (2012), so a wine that names it is linked to neither until it says
  which.
- **Switzerland, Japan and Moldova in the atlas**: Switzerland's 63 AOCs from
  the federal directory — cantonal, regional and local, each within its
  canton's (Dézaley within Vaud); Japan's five geographical indications for
  wine (Yamanashi, Hokkaido, Yamagata, Osaka, Nagano), on a new map sheet;
  Moldova's three geographical indications (Codru, Ștefan Vodă, Valul lui
  Traian) and four appellations of origin, Tigheci within Valul lui Traian.
  Each links to its source. None has a summary yet.
- **Wine regions no register protects**: the atlas can now hold a wine
  region that is not a protected name, marked as such on its page («Not a
  protected name») and left out of the count of registered names. It enters
  only where an article names it as a wine-growing area, and links that
  article. First, Mexico's: the Valle de Guadalupe (with its own summary in
  the eight languages), San Antonio de las Minas, the San Vicente, Santo
  Tomás, Calafia and Tecate valleys, La Laguna and the Parras Valley. Wines
  whose region reads «Valle de Guadalupe» or «Parras» are now linked to them.
- **Summaries from each country's own Wikipedia**: names outside the EU are
  now described also from articles in their country's language, not only
  English ones titled "<name> wine" — the Vale dos Vinhedos from the
  Portuguese and Spanish Wikipedias, Vaud, Valais, Lavaux and Dézaley from
  the French, Zürichsee from the German, Short Hills Bench from the English
  — each translated faithfully into the eight languages and marked so.
  Lavaux takes its point from its article's item.
- **More names described**: 38 more names beyond the EU have a summary
  from an article chosen by hand — fifteen of Chile's denominations, thirteen
  Australian regions, Cuyo and the DOC Luján de Cuyo, the Okanagan Valley, La
  Côte and Calamin, the Breede River Valley, Swan Creek, the Ancient Lakes of
  Columbia Valley and Codru — and six Brazilian indications one from their
  delimitation in the INPI's list; all in the eight languages.
- **Summaries from official texts**: Japan's five wine indications are
  described by the opening of their product specifications, in the National
  Tax Agency's own English translation, as written, and translated into the
  other languages. The page credits such a summary to the name's official
  text, not to Wikipedia.
- **British Columbia and Uruguay in the atlas**: British Columbia's 22
  geographical indications (section 56 of its Wines of Marked Quality
  Regulation), the Okanagan Valley's thirteen subdivisions within it, with
  the province's summary in the eight languages; and Uruguay, which protects
  no wine region by law, through the four departments where most of its
  vineyards are (Canelones, Montevideo, Colonia, San José), marked as not
  protected names.
- **Georgia in the atlas**: the 31 appellations of origin for wine in
  Sakpatenti's state registry — Khvanchkara, Mukuzani, Tsinandali,
  Kindzmarauli, Kakheti and the rest — and its three wine geographical
  indications (Eniseli, Gremi, Vartsikhe), each with its registration number
  and date and a link to its registered document; nested where the document
  places it (Mukuzani in Kakheti, Tsarapi in Kardenakhi); described by its
  own article or by its document's sentence on the kind of wine, in the eight
  languages. The Europe map sheet now reaches all of Kakheti.
- **Ontario in the atlas**: the 17 viticultural areas of its VQA rules
  (Table 1 of O. Reg. 406/00), from the Niagara Peninsula and Prince Edward
  County to the benches of the Niagara Escarpment, each within the areas the
  table says comprise it (St. David's Bench in both the Niagara Escarpment
  and Niagara-on-the-Lake). Eight benches and shores have no point yet.

## 0.3.0 — 12 October 2026

### The atlas beyond the EU

- **Every EU name described**: 1,636 of the 1,637 registered names now have a
  summary — from Wikipedia, from the name's single document in the Official
  Journal (in the EU's own translations), or from its technical file in the
  EU register, translated faithfully and marked as such. Where the Journal
  publishes no Catalan, or leaves out another of the app's languages, a
  faithful translation of its own text fills it, so every described name
  reads in all eight languages.
- **American Viticultural Areas**: all 280, from the Code of Federal
  Regulations (27 CFR part 9), each placed inside its official boundary (UC
  Davis AVA project) on a new map of the Americas and linked to its section
  on eCFR. A wine recorded as "Napa Valley" links to its page.
- **New Zealand**: its 22 wine geographical indications, from IPONZ's
  register, each linked to its page there, on a new map of Oceania. A wine
  recorded as "New Zealand Marlborough" links to Marlborough.
- **South Africa**: the 150 production areas of the Wine of Origin scheme —
  geographical units, regions, districts and wards — each showing the areas
  it lies in and the ones inside it, on a new map of southern Africa.
- **Australia**: all 114 geographical indications of Wine Australia's
  register — the country, its states, zones, regions and subregions — each
  with its date of entry, inside its official boundary, and within the zone
  and state the register lists it under.
- **Chile**: the 118 denominations of origin of its viticultural zoning
  (Decree 464 of 1994) — regions, subregions, zones and areas, Rapa Nui
  included — on a new map of South America.
- **Argentina**: its 121 geographical indications and controlled
  denominations of origin, from the INV's list and its resolutions to 2025,
  each with the resolution that recognised it and where it lies — Agrelo
  in Luján de Cuyo, in Mendoza, in Cuyo.
- **The United Kingdom**: its six registered wine names (English, Welsh,
  Sussex, Darnibole, English Regional, Welsh Regional), from the UK's own
  register.
- **In every language**: the summaries of the names beyond the EU — the
  AVAs, Australia's, New Zealand's, South Africa's, Chile's, Argentina's and
  the UK's — are in all eight of the app's languages, translated faithfully
  from the article and marked as translations.
- **Your wines find their names however the label writes them**: with the
  designation before or after the name ("DO Empordà", "Rioja DOCa", "Napa
  Valley AVA", "Wine of Origin Stellenbosch"), with the country or where it
  lies after a comma ("Margaret River, Western Australia"), or in English for
  a Chilean valley ("Maipo Valley" is Valle del Maipo).
- **Within its country**: a region is read within the wine's own country, so
  a wine from Argentina recorded as "Victoria" is not linked to the
  Australian state — and wines saved before a name entered the atlas are
  linked to it by the scheduled run, once per library build, without
  changing the wine's version.
- **A hyphenated name is one place**: "Sainte-Foy-Bordeaux" was also read as
  "Bordeaux", "Chorey-lès-Beaune" as "Beaune", and a wine recorded as
  Bordeaux matched neither. Only "Jerez-Xérès-Sherry" lists one place in
  several languages. Sainte-Foy-Bordeaux, Chorey-lès-Beaune,
  Savigny-lès-Beaune, Trentino and Oltrepò Pavese metodo classico no longer
  carry another wine's Wikidata item, and the first three are placed at the
  commune their register text names.
- **Each name its own Wikidata item**: every EU link was checked against
  Wikidata. Côtes du Rhône was the whole Rhône valley, Côtes du Rhône
  Villages the Côtes du Rhône, La Clape the Coteaux du Languedoc, Montefalco
  one of its own wines, La Mancha the Manchego cheese; each now has its own
  item, and so do Chorey-lès-Beaune, Savigny-lès-Beaune, Trentino and
  Oltrepò Pavese metodo classico.
- **Within and inside**: a name's page lists the names whose area holds it
  and those it holds — a ward's district and region, an AVA's larger AVAs.
- **Deploying your own**: migration `0033` rebuilds the atlas table so it can
  hold names outside the EU register, `0034` adds where each lies, and `0035`
  and `0036` admit Australia's and Chile's kinds of area; the deploy's library load fills them.
  `0037` records which library build last read each wine's region.

## 0.2.0 — 10 October 2026

### A wine library, from open sources

- **Grapes**: cards for 191 varieties in eight languages, with structure,
  aromas, colour, origin and pairings — every value with the sentence of the
  article it was read from — and photographs from Wikimedia Commons.
- **Atlas**: all 1,637 wine names registered in the EU, from the register
  itself, each on a map, with its categories of product and main grape
  varieties read from its own single document (technical file or Official
  Journal). 895 carry a summary from Wikipedia.
- **Styles and methods** explained in every language.
- **Pairing** from rules, each rule with an open source, without a provider.

### Your own numbers and your taste

- **Cellar book**: what you taste, buy and keep, counted — yours across every
  Space, or a Space's — narrowed by type, country, region or grape; spending in
  each currency apart; the most points for the money; every wine opens.
- **Your taste profile**: what you score above and below your own average, by
  grape, region, country, type, descriptor, structure and price band, with the
  tastings and wines behind each trait; what you reach for, what you rebuy, how
  your taste moved over the last year; bottles in your cellar that match.
- **What you say**: your own words about your taste, kept apart from what is
  deduced; Vicenç reads both and says when they disagree.
- **Vicenç** answers "what is my style?", "how much have I spent?" from the
  same numbers, and can tell your taste in a few sentences, every figure
  checked to be yours.

### Names that hold together

- A wine's grapes and region link to the library where the name is certain,
  and read in the app's language: "Samsó" is Carignan in English and Cariñena
  in Spanish; a registered region reads by its official name.
- A missing country is taken from the region or, failing that, from the
  producer's other wines.
- Regions, producers and grapes written several ways read as one; **Tidy
  names** offers what cannot be linked, to rename once confirmed.
- A wine is corrected from its own page, country included.

### Sharing and privacy

- In a couple's or group's Space, the comparison of a tasting with its sources
  names every taster rather than saying "you".
- A deployment can be private: an allowlist of who may sign in, and Cloudflare
  Access in front of the administrator's screens.
- Account deletion can be read back and canceled; a purged account is
  anonymised and unlinked.

### Offline and reliability

- The app starts offline from a cold launch, and never shows a blank screen.
- Backups cover the photographs as well as the database (`pnpm backup:r2`).
- Every page opens at its top; a wine opened from a list shows the way back.

### For operators

- Migrations `0022`–`0032`. The wine library loads with each deploy and writes
  only what changed, within a daily write budget.
- Export schema `2026.2` (adds what a reader says of their taste).
- Every optional provider defaults to none; the AI cap is per day.

## 0.1.0 — 17 September 2026

The first public release: Wine Memory, quick and deep tastings, tasting
sessions, cellar and wishlist, evidence with sources, Vicenç, eight languages,
offline use, Spaces for one, two or a group.
