# Self-hosting Va de Vi

This guide takes a general technical user from a clean clone to a running
private deployment. It assumes no prior Cloudflare or Firebase knowledge, but it
does assume you are comfortable in a terminal.

Va de Vi is designed for a household or a small group of friends. It is **not**
a multi-tenant service, and nothing here is a public wine database.

## What it costs

Nothing, under current provider free allowances, for a group of this size. The
application enforces its own daily caps below the provider limits so it stops
before a bill could start (§16).

Two honest caveats. Cloudflare requires a **payment method on file to enable
R2**, even though the 10 GB free allowance costs €0 — if you would rather not,
skip R2 and lose photo storage only. And free allowances are the providers' to
change; recheck them before you rely on them.

## What you need

- Node.js 24 or newer (`.nvmrc` names it, for `nvm use` and for CI)
- A Cloudflare account
- A Google account, for Firebase
- About 30 minutes

## 1. Install

```bash
git clone <your-fork-or-this-repository>
cd vadevi
npm install -g pnpm@11.16.0
pnpm install
```

Check it works locally before touching any provider:

```bash
pnpm dev
```

Open `http://localhost:5173`. You will see the sign-in screen. Local development
uses the Firebase Auth Emulator against a synthetic `demo-vadevi` project, so
nothing here touches a real account:

```bash
pnpm dev:auth
```

## 2. Firebase

Firebase provides identity only. It stores no wine data.

1. At **https://console.firebase.google.com**, create a project. Turn Google
   Analytics **off** — this application ships no third-party analytics and §15.8
   intends to keep it that way.
2. **Build → Authentication → Get started → Sign-in method → Google.** Enable it
   and set a support email.
3. **Project settings → Your apps → Web.** Register an app and copy the
   `apiKey`, `authDomain`, and `projectId`. These are public browser
   configuration, not secrets, but they are still environment identifiers and
   must not be committed.

## 3. Cloudflare

```bash
pnpm exec wrangler login
pnpm exec wrangler d1 create vadevi
pnpm exec wrangler r2 bucket create vadevi-media   # optional; skip for no photos
```

Copy the `database_id` that `d1 create` prints.

## 4. Configure

Create `wrangler.production.jsonc` from `wrangler.example.jsonc`. It is
git-ignored, so your real identifiers stay out of the repository.

Replace the placeholder `database_id`, set the three Firebase values, and set:

```jsonc
"vars": {
  "APP_ENV": "production",
  "FIREBASE_AUTH_PROXY": "true",
  "AI_PROVIDER": "none",
  "RESEARCH_PROVIDER": "none"
}
```

Three lines matter more than they look:

- **`APP_ENV`** must not be `local`, or the app stays in emulator mode and real
  token verification never runs. `pnpm validate:env` enforces this.
- **`FIREBASE_AUTH_PROXY`** serves Firebase's sign-in handler from your own
  origin. Without it, browsers that partition third-party storage break sign-in
  entirely, because your app and `*.firebaseapp.com` are different origins.
- **`crons`** must be present, or confirmed deletions are scheduled and never
  executed.

If you skipped R2, remove the `r2_buckets` block. Photo upload then reports
itself unavailable rather than failing.

## 5. Deploy

```bash
pnpm exec tsx scripts/deploy.ts --config wrangler.production.jsonc
```

The script does the four steps in the one safe order, stopping at the first
failure: it applies the migrations, loads the wine library, builds the web
bundle and deploys the Worker. Copy the URL it prints.

The wine library (grapes, the atlas of registered wine names, the styles of
wine) is reference data loaded from `data/kb/` into D1. The first load writes
about 49,000 rows; D1's free plan allows 100,000 written rows a day for the
whole database, so do the first deploy on a fresh day (after 00:00 UTC). After
that a deploy reloads the library only when `data/kb/` has changed, and then
writes only the rows that changed. A load that would write more than 25,000
rows (60,000 into an empty library) stops before writing anything and says so;
run `pnpm kb:load --config wrangler.production.jsonc --max-writes <n>` the
next day if that is intended. `data/kb/README.md` says where every fact comes
from and under what licence.

The steps by hand, if you prefer them, in this order:

```bash
pnpm exec wrangler d1 migrations apply vadevi --remote --config wrangler.production.jsonc
pnpm kb:load --config wrangler.production.jsonc
pnpm --filter @vadevi/web build
pnpm exec wrangler deploy --config wrangler.production.jsonc
```

## 6. Authorize your origin — twice

Sign-in fails unless **both** of these are done. They are separate lists in
separate consoles, and the second is the one everyone misses.

**Firebase** → Authentication → **Settings** → Authorized domains → add your
hostname, with no scheme and no trailing slash:

```
your-app.your-subdomain.workers.dev
```

**Google Cloud** → https://console.cloud.google.com/apis/credentials → your
project → **OAuth 2.0 Client IDs** → _Web client (auto created by Google
Service)_ → add:

- Authorized JavaScript origins: `https://your-app.your-subdomain.workers.dev`
- Authorized redirect URIs: `https://your-app.your-subdomain.workers.dev/__/auth/handler`

Google can take a few minutes to propagate. A `redirect_uri_mismatch` after the
account chooser means the second list is missing your origin.

Also set the source link the AGPL requires, before building:

```
VITE_SOURCE_URL=https://your-host/your-fork
```

## 6b. Decide who may sign in

By default the door is open: **anyone with a Google account can sign in** to
your deployment and gets a personal Space on their first visit. That is right
for an instance you run for yourself and a few people you trust with the link,
and wrong the moment the link travels — a stranger then has a cellar of their
own and a share of your daily AI budget.

To keep it to named people, set two variables in your configuration file
(never in the example, which is public):

```jsonc
"ACCESS_MODE": "allowlist",
"ADMIN_EMAILS": "you@example.com",
```

Then redeploy. From then on:

- The administrators in `ADMIN_EMAILS` (comma-separated) can always sign in
  and cannot be locked out by the list.
- Everyone else is refused with "This Va de Vi is private" **before any
  account is created**, on every authenticated route — not only the sign-in.
- An administrator adds and removes e-mails under **About → Allowed
  accounts**. The page shows whether each e-mail has signed in yet. Removing
  one closes the door on their next request; it deletes nothing — the account
  and its data stay until its owner deletes them, or you do.

Accounts created while the door was open stay as they are; they simply cannot
sign in again until listed. `pnpm validate:env` refuses `allowlist` with no
administrator, because a private door with nobody to keep it can never be
opened.

The same rules are applied to the `vars` your configuration file will ship,
by `pnpm validate:env --config wrangler.<name>.jsonc` and by the deploy
script before it touches anything remote. Should a misspelling get past
both, the Worker fails closed rather than open: an `ACCESS_MODE` that is
neither `open` nor `allowlist` refuses everyone with `MISCONFIGURED` (503),
the administrator included, until it is fixed.

### A second door for the administrator (optional)

The list is only as safe as the administrator's Google account. If you want
the admin screen to need something a stolen Google session does not have,
put it behind **Cloudflare Access** — free for up to 50 users — and tell the
Worker to check Access's word as well:

1. Cloudflare dashboard → **Zero Trust** (create the team if asked; the free
   plan is fine; note the team name, `<team>` in `<team>.cloudflareaccess.com`).
2. **Access → Applications → Add an application → Self-hosted.** Name it
   "Va de Vi admin". Under _Application domain_ pick your `workers.dev`
   hostname and add two paths: `settings/access` and `api/v1/admin` (Access
   matches the path and everything under it). Session duration: 24 hours or
   less.
3. **Policy**: Allow · Include · _Emails_ → the administrators' addresses.
   Identity providers: the built-in **One-time PIN** is enough; Google as an
   IdP is fine too, but then Access and the app share one account and you
   have added a login, not a factor — prefer the PIN, or an IdP with 2FA.
4. Save. Open the application's **Overview** and copy the **Application
   Audience (AUD) Tag** (64 hex characters).
5. In your configuration file:

   ```jsonc
   "ACCESS_TEAM_DOMAIN": "<team>",
   "ACCESS_ADMIN_AUD": "<the 64-hex tag>",
   ```

   Redeploy. The deploy summary shows "Admin second factor" as `on`.

From then on the admin screen and its API refuse anything that does not carry
a valid Access JWT **for the same e-mail as the Firebase identity** — checked
in the Worker against your team's published keys, not only at the edge, so
the routes fail closed if the Access application is ever removed. Opening
_About → Allowed accounts_ sends the browser through the Access login once
and back. Nothing else in the application goes through Access, so the
installed app and its offline mode are untouched.

## 7. Verify

```bash
curl -s https://your-app.your-subdomain.workers.dev/health
```

Then open the app, sign in with Google, and complete the first-run profile. You
should reach the home screen with an empty Wine Memory.

## 8. Alerts (recommended)

The Worker writes one JSON line per API request to Workers Logs: the route's
pattern (never the URL), the status, the time taken, what it cost D1, the
refusal's code (`ACCESS_DENIED`, `FORBIDDEN`…) and, for a signed-in request,
a pseudonym of the account — sixteen hex digits of a hash of its Firebase uid,
the same for the same account, naming no one without the account list. The
line's level follows its status: a 5xx is an **error**, a 403 a **warning**,
everything else information.

- **Issues** is on in the example configuration (`observability.issues`): it
  groups the 5xx and error lines into issues in the dashboard (Workers → your
  Worker → Issues). It sends nothing by itself; an automation there can post
  to a webhook or a chat. Deploying with a configuration that leaves `issues`
  out turns it off.
- **Two alerts by e-mail**, in the dashboard: **Alerts → Monitors → Create a
  Monitor → Threshold**, on your Worker's logs, each with your address as
  destination:
  - server errors: lines with `status` ≥ 500, count over 10 minutes, **> 0**;
  - refusals: lines with `status` = 403, count over 10 minutes, **> 20**.

  A 403 now and then is ordinary — a reader removed from a Space, an outsider
  in allowlist mode trying again. Twenty in ten minutes is someone trying
  doors. When one fires, the query builder (Workers → Observability) grouped
  by `principal` and `route` says whether it is one account and where.

Monitors were in beta when this was written (December 2026), and which
datasets they can read depends on the plan; the builder's own field list is
the reference for the names. Without them, Issues and the query builder still
show both rates — you just have to look.

## Optional providers

All are **off** by default and none is required. The application is fully
usable with structured search, manual entry, deterministic comparisons, and all
data rights while they stay off.

Before enabling any of them, read and decide on its privacy review — each
explains exactly what leaves your deployment:

- `docs/privacy-review-open-food-facts.md` — sends a barcode. Wine coverage in a
  food database is thin, so the benefit is modest.
- `docs/privacy-review-label-ocr.md` — sends a **photograph**. Deserves more
  scrutiny, and requires checking Cloudflare's current Workers AI retention
  terms on the day you enable it.
- `docs/privacy-review-sommelierx.md` — sends the **dish text** the reader types
  to get pairing criteria, used only to rank the reader's own bottles. A
  third-party service under its own terms.
- `docs/privacy-review-websearch.md` — sends the **wine's identity** (producer,
  name, region) to a search API (Brave or Tavily) to find wines the open-data
  sources do not hold. Same identity footprint as the Wikidata lookup; results
  are low-confidence, cited proposals the reader confirms. When Workers AI is on,
  those snippets are also translated into the reader's language.

### What works with both off

Worth knowing before you decide, because it is more than people expect:

- The camera **barcode scan** itself, on every browser including Safari. Reading
  the code off the bottle happens on the device — where the browser has no
  `BarcodeDetector`, a WebAssembly decoder served from your own origin does it
  instead. Only looking that code up in an outside database needs a provider.
- **Photographing the barcode** rather than holding a live scan on it. The
  photograph is decoded on the device too; nothing is uploaded.
- **Searching your own Space** by producer or wine name, and everything the
  identification screen proposes from wines you have already saved.
- Manual entry, comparisons, exports, and every data right.

What is off is: looking a barcode up in Open Food Facts, reading a label from a
photograph, and Vicenç's language replies.

### Turning them on

1. **Decide the privacy review.** Each ends with a decision line. It is a real
   decision — you are the one sending someone's photograph to a third party, and
   the reviews exist so that is a choice rather than a default.

2. **Add the Workers AI binding** to your own deployment config. It is not in
   the example config, because the public default is to have no AI at all:

   ```jsonc
   "ai": { "binding": "AI" }
   ```

3. **Set the variables** you have approved, and only those:

   | Variable             | Value                                      | Turns on                          |
   | -------------------- | ------------------------------------------ | --------------------------------- |
   | `AI_PROVIDER`        | `cloudflare`                               | required by both AI features      |
   | `AI_OCR_MODEL`       | one of the three allowlisted vision models | reading a label from a photo      |
   | `AI_MODEL`           | a `@cf/…` text model                       | Vicenç's replies                  |
   | `RESEARCH_PROVIDER`  | `open_data`                                | barcode lookup in Open Food Facts |
   | `PAIRING_PROVIDER`   | `sommelierx`                               | food-and-wine pairing (external)  |
   | `SOMMELIERX_API_KEY` | a `sk_live_…` key (a secret, not a var)    | the same — pairing needs both     |
   | `WEBSEARCH_PROVIDER` | `brave` or `tavily`                        | open-web wine discovery           |
   | `WEBSEARCH_API_KEY`  | the provider's key (a secret, not a var)   | the same — web search needs both  |
   | `PLACES_PROVIDER`    | `openstreetmap`                            | venue lookup for a tasting        |
   | `MAP_TILES_PROVIDER` | `openstreetmap`                            | a real map background in Memory   |

   The OCR allowlist is fixed in code — `apps/api/src/adapters/label-ocr.ts` —
   so a model outside it is refused rather than silently used. Check
   Cloudflare's current model catalogue for the text model; names change.

   Pairing already works without this: the template ships
   `PAIRING_PROVIDER=local`, which answers from rules inside the Worker at no
   cost and sends the dish nowhere. `sommelierx` is the third-party alternative,
   under its own terms and charging for it, and it sends the reader's dish text
   off-device — switch to it only after reading
   `docs/privacy-review-sommelierx.md`, and only with a valid key.

   Web search rides on top of research (`RESEARCH_PROVIDER=open_data`): it finds
   wines the open-data sources do not hold by sending the wine's identity to Brave
   or Tavily, and defaults off without both `WEBSEARCH_PROVIDER` and a valid
   `WEBSEARCH_API_KEY`. Read `docs/privacy-review-websearch.md` first; the app
   never fetches the result pages itself, only the provider's snippets. When
   `AI_PROVIDER=cloudflare`, those snippets are translated into the reader's
   language with the same model as Vicenç.

   Venue lookup resolves the place a tasting happened at to a real place with
   coordinates, through OpenStreetMap's Nominatim. It needs no key — only a valid
   `EXTERNAL_API_USER_AGENT`, which Nominatim's usage policy requires and
   `validate-env` enforces. Read `docs/privacy-review-places.md` first: a venue
   search sends what the reader typed, and the "I'm here" button sends their
   position. With it off, the venue fields are plain text inputs as before.

   `pnpm deploy:preview` runs the deployment in the only safe order — migrations,
   web bundle, Worker — and stops at the first failure. Prefer it to running the
   three commands by hand: a Worker deployed ahead of its migrations names columns
   the database does not have, and every read that touches one fails.

   Setting `AI_PROVIDER=cloudflare` without a valid model, or without the
   binding, leaves the feature off rather than half-on. The adapters return
   nothing and the screens fall back to manual entry.

4. **Semantic note search (optional).** So a note logged in one language is
   found from a question in another, tasting-note text is embedded with Workers
   AI and stored in a Vectorize index. It is off unless both Workers AI and a
   Vectorize binding named `NOTE_INDEX` are present. To enable, create an index
   and bind it — the note text is embedded but never stored in the index, only
   the vector and the ids to fetch the note back from the database:

   ```sh
   wrangler vectorize create vadevi-notes --dimensions=1024 --metric=cosine
   ```

   ```jsonc
   "vectorize": [{ "binding": "NOTE_INDEX", "index_name": "vadevi-notes" }]
   ```

   Indexing is lazy: the scheduled handler embeds a batch of not-yet-embedded
   notes each run, so new notes and the backfill of existing ones drain the same
   way. `1024` matches the `@cf/baai/bge-m3` embedding model.

   Each vector records its note's author, and a search returns only the
   reader's own. An index built before 2026-09-20 holds vectors without an
   author; they match nobody until re-indexed, which one statement on the
   database schedules for the next runs:

   ```sh
   wrangler d1 execute <database_name> --remote --config wrangler.<name>.jsonc \
     --command "UPDATE tasting_notes SET embedded_at = NULL WHERE deleted_at IS NULL"
   ```

5. **Redeploy**, then open **Data and privacy** and check the usage counters
   read what you expect.

### The caps this application enforces

Every provider call is metered and refused past a daily budget, per member and
across the deployment:

| Metric                                               | Per member | Whole deployment |
| ---------------------------------------------------- | ---------- | ---------------- |
| Label reads (OCR)                                    | 20         | 60               |
| Voice tastings (speech to text)                      | 10         | 15               |
| Vicenç, narrative and evidence translation (AI text) | 40         | 60               |
| Open-web search (Brave)                              | 10         | 25               |
| Research lookups (Wikidata, OFF, venues)             | 40         | 300              |
| Barcode lookups                                      | 60         | 500              |
| Price lookups (metric only; not built)               | 60         | 500              |

`pnpm docs:check` fails when this table and `dailyBudgets` in
`apps/api/src/services/usage.ts` disagree; the numbers here are the code's.
Reaching a cap is not an outage: Vicenç says so in its reply, and the counters
on _Data and privacy_ show how much of each day is used.

These are hard caps, not warnings: past them the feature degrades to manual
entry rather than continuing to spend. Warnings appear at 70% and 90%.

### The caps your providers enforce, which are not the same thing

**The budgets above are sized to these allowances, so a default deployment stays
free.** They were not, until a recheck on 17 September 2026 found the AI budget
about nine times the allowance and the published table listing numbers the code
never had. What the providers give:

- **Workers AI: 10,000 Neurons per day**, free, and it is a **single shared
  pool** — OCR, voice and assistant replies draw from the same allowance, so
  the budgets above are sized together rather than each against 10,000. Neurons are
  priced per model, which makes the model choice part of the cost. On
  `@cf/meta/llama-3.3-70b-instruct-fp8-fast` a reply of roughly 1,500 input and
  250 output tokens costs about 91 Neurons; the 11b vision model is about 22 a
  label read, and Whisper about 47 a minute of audio. At the budgets above that
  is roughly 9,600 Neurons on a day that hits every cap, voice included (OCR
  went from 80 to 60 reads to make room for it).

  `ai_language_calls` also pays for translating a wine's evidence the first
  time someone reads it in a language it was not written in — the evidence page
  follows the interface's language. That is once per wine per language, kept
  afterwards, at one call per sixteen strings; a reader switching between two
  languages costs a call for each language, not for each switch.

  **The assistant needs a model that honours a JSON schema, which rules the cheap
  ones out.** A smaller model was tried and reverted: the 8b answers `5025: This
model doesn't support JSON Schema`, and asking it for JSON in the prompt
  instead produced nothing parseable, so every turn silently fell back to the
  deterministic answer. If the budget is too expensive, lower the budget — do not
  reach for a smaller model.

  **Check the model id against `wrangler ai models`, not against this page.**
  The pricing table lists ids that are not all in every account's catalogue —
  there is a `llama-3.1-8b-instruct-fp8-fast` in the price list and only
  `llama-3.1-8b-instruct-fp8` to actually call, and the difference costs you a
  deploy where the assistant answers "the AI could not reply" to everything.

  **Changing `AI_MODEL` changes the arithmetic.**
  `@cf/meta/llama-3.3-70b-instruct-fp8-fast` costs about 91 Neurons a reply —
  six times as much — so about 110 replies is the whole free day. Pick a larger
  model and you must lower `ai_language_calls` to match, or start paying.

- **Brave Search: $5 of credit each month against $5 per 1,000 requests**, so
  about 1,000 requests a month, near enough 33 a day. This is why open-web
  search has a budget of its own rather than sharing `research_lookups` with the
  free providers: a cap tight enough for Brave would throttle venue lookups,
  which readers do far more often. A daily cap bounds the month — 25 a day
  cannot exceed 775 in the longest one.

- **Nominatim, OpenStreetMap tiles, Wikidata, Open Food Facts:** free, with
  usage policies rather than quotas. The application stays under them with its
  own rate limits and caches.

- **Food-and-wine pairing needs no provider at all**, and the template already
  ships `PAIRING_PROVIDER=local`. It costs nothing, for ever: the answer comes from
  a written-down rule set — acidity cuts fat, tannin wants protein, nothing
  louder than the plate, a dessert wine sweeter than the dessert — applied to the
  dish you typed. Each rule cites its source (`docs/pairing-rules.md`). No key, no contact address, no privacy review, because the dish
  never leaves the Worker. It works offline and it can tell you why.

  The alternative, `sommelierx`, is a paid API whose free plan allows 10
  recommendations a _month_, which any real use passes in an evening. It may
  still know things a rule set does not, which is the trade: a rule set is a good
  sommelier's floor, not their ceiling.

  Dish ideas _for_ a wine are a separate path and unaffected by either: they run
  on Workers AI from the wine's own recorded attributes.

What happens past the free allowance depends on your plan. On **Workers Free**,
Workers AI requests simply fail, and the application degrades to manual entry —
annoying, never billed. On **Workers Paid**, you are charged $0.011 per 1,000
Neurons beyond the allowance. Nothing here escalates to a paid model on its own;
§12.5 forbids it. The budgets above are set so that neither happens, but they
count calls rather than Neurons, so treat them as a close bound and not a
guarantee: a deployment that must never be billed belongs on Workers Free, where
the platform enforces what the budget only estimates.

Recheck this table on the day you enable anything: providers change pricing, and
Brave changed to this credit model since the first review of it.

## Updating

```bash
git pull
pnpm install
pnpm exec tsx scripts/deploy.ts --config wrangler.production.jsonc
```

Migrations are immutable and forward-only. Apply them before deploying the
Worker, never after — the script does. It also reloads the wine library when
`data/kb/` has changed, writing only what changed.

### An error you can ignore, once

Applying migrations to a deployed database prints an API failure against
`/d1/database/{id}/query`, and then succeeds. The migrations up to `0014` open
with `PRAGMA foreign_keys = ON;`, and D1 does not accept `PRAGMA` over its HTTP
API: the statement is refused, the rest of the file applies, and the run is
recorded.

The line does nothing on D1 in any case — it enforces foreign keys itself. It
cannot be removed from the fourteen that carry it, because a migration that has
been applied somewhere is immutable. `pnpm migrations:check` keeps it out of the
next one.

To satisfy yourself that a migration really landed rather than reading a
reassuring message:

```bash
pnpm exec wrangler d1 migrations list vadevi --remote --config wrangler.production.jsonc
```

Nothing listed means nothing is pending.

Installed clients pick up a new version through the service worker's update
prompt; they are never force-reloaded mid-edit.

## Backups

**A backup is both halves or it is nothing.** D1 holds the wine, the tastings and
the index of every photograph; R2 holds the photographs themselves. Restore the
database on its own and you get a row for every bottle and a label for none of
them — which looks like a working restore right up to the moment somebody opens a
wine. This guide used to say D1 was the source of truth. A restore drill proved
otherwise.

The database:

```bash
pnpm exec wrangler d1 export vadevi --remote --config wrangler.production.jsonc --output backup.sql
```

The bucket, which takes its list of objects from the database and checks every
one against the hash recorded there:

```bash
pnpm backup:r2 ../vadevi-backups/r2-backup --config wrangler.production.jsonc
```

Keep it outside the working tree — the default, with no directory given, is
`../vadevi-backups/`: a backup holds every photograph in the Space, and the
patterns are ignored and refused by the release scan besides, but a directory
that is not there cannot be committed by mistake. The database export above
is a `backup*.sql` for the same reason.

It needs no credential beyond the `wrangler` login you already have, verifies
each object rather than assuming the download worked, and exits non-zero if a
single one fails — a backup you are told is good and is not is worse than none.
It writes a `manifest.json` next to the objects so a restore does not depend on
the script still existing. One process per object is fine for thousands and slow
for hundreds of thousands; at that size use `rclone` against an R2 remote, which
does need an R2 API token.

Keep the two together and dated the same day. Neither half restores without the
other.

**A backup you have never restored is a hypothesis.** Test it: import the `.sql`
into a scratch D1 and compare row counts against the live one. Note the table is
`wine_records`, not `wines`.

```bash
pnpm exec wrangler d1 create vadevi-restore-test
pnpm exec wrangler d1 execute vadevi-restore-test --remote --file backup.sql
pnpm exec wrangler d1 execute vadevi-restore-test --remote --command "SELECT COUNT(*) FROM wine_records"
```

Members can also export their own data from **Data and privacy** in the app —
versioned JSON, selected CSV, and explicitly chosen photos. That is portability
for them, not a backup for you.

## When someone deletes their account

The application does its half on the schedule: a month after the confirmation
(cancelable until then, from the same screen), the personal Space and its
photographs are purged, the account is detached from every shared Space, and
the account row is anonymised — name, e-mail, avatar and the Firebase uid
are all removed, so a later sign-in with the same Google account starts a new
account rather than finding a row that says it is gone.

The other half is yours. Firebase keeps its own record of the sign-in — the
Google account's e-mail, display name and photo URL — and this application
holds no credential that could remove it. Once the purge has completed (the
job in **Data and privacy** says so, or `SELECT * FROM deletion_jobs WHERE
target_type = 'account' AND state = 'completed'`), open **Firebase console →
Authentication → Users**, find the address, and delete the user. The
application promises this in its privacy notice on your behalf, so do it
within the month.

An account that is the only owner of a shared Space cannot be deleted, nor
leave that Space, until another member is made an owner or the Space is
deleted: a Space with no owner has nobody who can invite, remove, or delete.

## What this is not

Worth being clear before you invest time:

- Not a public wine database, social feed, or rating site
- Not comprehensive wine, price, or availability coverage
- Not a guarantee of offline AI, OCR, research, or price lookup
- Not multi-tenant, and not intended to serve strangers

## If you get stuck

- **Sign-in fails** — the page shows the Firebase error code. `auth/unauthorized-domain`
  is step 6's first list, `redirect_uri_mismatch` is its second.
- **Deep links 404** — `not_found_handling` is missing from the `assets` block.
- **Deletions never execute** — the `crons` trigger is missing.
- **Everything looks stale after deploying** — hard-reload; the service worker
  is serving the previous build until you accept the update.
