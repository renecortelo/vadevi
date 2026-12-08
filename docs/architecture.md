# Architecture

Va de Vi is a strict TypeScript monorepo with a React/Vite PWA and Hono API deployed at one Cloudflare origin. Firebase establishes identity; D1 is the application source of truth; R2 stores private media behind authorized routes. Optional providers remain adapters and default to disabled.

Runtime boundaries:

- `apps/web` may depend on contracts, domain value objects, i18n, and UI packages. It cannot import Worker bindings or repositories.
- `apps/api` owns trust-boundary validation, authentication, Space authorization, persistence, provider adapters, audit, and media access.
- `packages/contracts` contains transport schemas only.
- `packages/domain` contains provider-independent policy and value objects.

Phases 0–6 are implemented. Phase 4 adds a provider-neutral evidence boundary:

- contracts expose typed facts/citations and ephemeral assistant turns without provider response shapes
- domain ports define bounded product lookup, knowledge-research, and optional statement-rendering candidates
- API adapters own official-host fetching, attribution, local caching/rate budgets, external-text sanitization, and degraded results
- repositories remain the only path from assistant tools to Space-scoped private data
- the public/default `AI_PROVIDER=none` mode executes deterministic structured reads and normal application flows without making an external AI call

Open Food Facts, Wikidata, Wikipedia, the optional SommelierX pairing provider, and the optional web-search provider (Brave or Tavily) are exposed only through fixed official HTTPS hosts; neither user input nor model output can select a URL. Web search is a discovery provider, not a crawler: it calls one official search API and cites the snippets it returns, and the app never fetches the arbitrary result pages, so the general-web SSRF boundary stays closed. Wikidata is asked only about the wine's grapes: producer and region name lookups attached the wrong entity or the right entity's wrong detail too often, and the open web answers those better. Wikipedia is reached only via the article title stored in a matched Wikidata entity's sitelinks — the same identity footprint as the Wikidata lookup — to add a short, cited summary paragraph. Authorized research jobs persist normalized output as cited proposed facts and never human-verify it. When Workers AI is enabled, gathered web snippets are translated into the reader's language and the research summary is composed by the model from the gathered material — an encyclopedia summary when one exists, otherwise the web notes and highlights — cited to the source it was written from. A separate authorized command rewrites that paragraph from the facts that are still live, so discarding a claim does not require researching again. Dish ideas for one of the reader's own wines are produced the same way, from that wine's own recorded and researched attributes, and are surfaced as inferred suggestions. All of these are faithful transforms that fall back to what they had on failure and add no claim the cited material does not contain. Region country and classification are resolved from an offline curated eAmbrosia gazetteer, and country, appellation, and grape terms from further offline gazetteers, so those facts need no network call at all. An optional Workers AI adapter can render bounded structured statements, but claim-to-statement and sentence-to-source enforcement rejects invented or uncited output. A future non-fixed fetch boundary must add DNS resolution and private-address rechecks before it is allowed.

Phase 5 adds the light-cellar and confirmed-action boundary:

- purchases create immutable purchase evidence and optional individual bottle rows in one idempotent command; inventory is always derived from bottle lifecycle rows
- wishlist items and price observations remain separate Space-scoped relationships instead of becoming overloaded wine status fields
- every price contract requires source type, observation time, currency, and vintage-match quality; optional live lookup remains disabled by default and reports degraded coverage
- deterministic recommendation candidates come only from authorized Wine Memory records and expose qualitative reason codes, not percentages or hidden confidence scores
- Vicenç cannot call a write repository directly; it may create a user-bound review draft that expires after 30 minutes, and only explicit client confirmation invokes the normal idempotent command path
- confirmed, canceled, and expired action drafts discard their payload and user-written summary while retaining a payload hash and small audit/confirmation tombstone; a scheduled cleanup enforces expiry independently of user access

Phase 6 adds the data-rights, budget, and release-hardening boundary:

- export and deletion are contract-first routes whose scope is derived from the server-side role, never from a client claim; author-private draft notes stay author-only in every export scope
- deletion is a scheduled job with a recoverable grace period and a partial unique index that keeps at most one open job per target, so repeated confirmation is safe and the executor is re-runnable
- the media archive is assembled inside the Worker with a small stored-method ZIP writer, so private photo bytes never reach a packaging service
- a confirmed merge is an explicit versioned command that moves references and leaves a tombstone on the losing record; duplicate suggestions still never merge on their own
- optional-provider budgets are reserved before the provider is called, and reaching a cap routes the request to the same deterministic or manual path an unconfigured deployment uses
- service-worker cache policy lives in a plain module so the boundaries in §14.2 are asserted by tests as well as applied by the worker
- the web API client is split into eager and lazy modules so contract schemas for cellar, tasting, assistant, and data-rights routes load with those routes, keeping initial-route JavaScript inside its budget

After Phase 6, the open wine library and voice tastings:

- the library is reference data in D1's `kb_` tables, built offline from open sources by `scripts/kb/` into `data/kb/` (versioned with the code, with each value's quote and source) and loaded by the deploy, which writes only the rows that changed; no model and no network call are involved at request time, and Vicenç reads it like any repository
- a grape value is kept only if its quote stands in the text it cites (`scripts/kb/grape-validation.ts`); a model may propose, never decide, and the atlas of registered names involves no model at all (`data/kb/README.md`)
- the library belongs to no Space and holds nothing about any reader; the reader's own wines link to it by id (a grape, a registered name), so deleting a Space never touches it
- the wheels of aromas, colours and pairings are views over the library's vocabulary and the pairing rules (`docs/pairing-rules.md`), each rule quoting an open source
- a voice tasting sends audio to the configured speech provider only on the reader's action and keeps none of it; the transcript fills the form for the reader to confirm, and a note is kept for review only when the reader sends it, for thirty days (`docs/privacy-review-voice-tasting.md`)

The technical quality round of November and December 2026 (P29) settled a few boundaries more:

- every API path the web app asks for is built by one tagged template, `apiPath` in `apps/web/src/services/api.ts`, which encodes each value and refuses an empty, `.` or `..` segment; a lint rule forbids writing `/api/v1` anywhere else, so no screen can build a path by hand
- each API request writes one log line (`apps/api/src/middleware/request-metrics.ts`) that names its account only by a pseudonym (a hash of the uid) and a refusal by its code; a server error is logged as an error and a forbidden request (403) as a warning, so the platform's alerts catch them (`docs/self-hosting.md`)
- a list's filters are written once, in `packages/domain/src/wine-filters.ts`, and applied the same way by the server and by the offline copy on the phone
- of several open tabs, one at a time refreshes the offline copy (`apps/web/src/offline/one-tab.ts`, through the browser's lock manager), and each tab refreshes once when it starts
- the service worker precaches the interface in the language in use only, and keeps another language's catalogue when the reader switches to it (`apps/web/src/offline/cache-policy.ts`, `keep-catalogue.ts`)
- styles are split three ways: `styles/global.css` for every screen, `styles/authenticated.css` loaded with the signed-in app, and one stylesheet beside each page (ADR-0002, amended)
- a read that fails shows what failed and a way to try again, never an empty screen; and Vicenç's question bank (`docs/assistant-evaluation.md`) runs in `pnpm check`
