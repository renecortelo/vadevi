# Performance evidence

The §18.4 budgets, measured. Reproduce with:

```bash
pnpm perf
```

It is deliberately outside `pnpm e2e`: the numbers depend on the machine, so a
shared runner would turn them into noise rather than evidence on any one push.
Night after night on the same kind of runner they are a series, though, and
that is how it runs in CI: `.github/workflows/performance.yml`, every night on
the public repository (and on demand), fails only if a figure is over its
budget and keeps each night's figures as `performance.json` for 90 days, with a
table in the run's summary. A change that makes something slower shows up as a
step in that series. Rows read per route, which do not depend on the machine,
are checked on every push (`apps/api/tests/large-profile.test.ts`, below).

## What was measured

Re-measured 28 November 2026, after Zod left the sign-in page (P-08): the
initial route's JavaScript is 164.3 KiB gzip of its 250 KiB budget (222.0 KiB
before). Nothing regressed; the sign-in LCP's p95 fell from 1960 to 1664 ms.

| Measure                              | Median | p95     | Budget  | Verdict |
| ------------------------------------ | ------ | ------- | ------- | ------- |
| LCP — sign-in, Slow 4G, 4× CPU       | 296 ms | 1664 ms | 2500 ms | within  |
| API read `GET /me/bootstrap`         | 14 ms  | 25 ms   | 500 ms  | within  |
| API read `GET /spaces/{id}/wines`    | 10 ms  | 17 ms   | 500 ms  | within  |
| API read `GET /spaces/{id}/sessions` | 11 ms  | 16 ms   | 500 ms  | within  |
| API read `GET /library/grapes`       | 15 ms  | 35 ms   | 500 ms  | within  |
| Interaction — Memory view switch     | 81 ms  | 93 ms   | 200 ms  | within  |
| Quick-log save, online               | 62 ms  | 65 ms   | 800 ms  | within  |

On 24 October, with Zod still on the sign-in page: LCP 276/1960 ms, the reads
10–15 ms medians, the view switch 85/99 ms, the save 64/80 ms.

**The quick-log save was measured short before.** The test stopped its clock
at the first `role="status"` on the page, and the draft's autosave line is one
that shows from the start, so it timed little more than the click (25/35 ms on
23 October). It now waits for the saved notice itself.

On 23 October 2026 the sign-in LCP was 324/2044 ms; on 18 October, 428/2124 ms,
with 12–15 ms medians for the API reads.

### The deployed sign-in page, on a phone's profile

The table above is served from the machine itself. On 18 October 2026 the
deployed sign-in page was measured too — the real network and the real
Firebase, a Pixel 5's viewport, 4× CPU, 1.6 Mbps down with 150 ms latency, a
cold cache on each of eight loads:

| Measure (deployed, cold)     | Median  | p95     | Budget  | Verdict   |
| ---------------------------- | ------- | ------- | ------- | --------- |
| LCP, before the change below | 2712 ms | 3144 ms | 2500 ms | over      |
| LCP, after                   | 2568 ms | 2652 ms | 2500 ms | just over |
| CLS                          | 0.000   | 0.000   | 0.1     | within    |
| Time to first byte           | 99 ms   | 213 ms  | —       | —         |

The largest paint is the sign-in paragraph, and it waits on a chain: the
bundle, then `/runtime-config`, then Google's sign-in script and its iframe,
which Firebase loads before it reports "no one is signed in" on phones and
Safari. The page now asks for `/runtime-config` with itself (a preload the app
reuses — one request, not two) and opens its connection to Google early,
which took about 150 ms off the median and 500 ms off the p95. What remains is
Google's script: removing it from start-up would mean opening the sign-in
popup only after loading it, which Safari may block. The next step, if wanted,
is to draw the sign-in screen at once when this device has never signed in. Done on 20 October 2026: with no Firebase session in local storage and
no Google redirect pending, the sign-in screen is drawn before
`/runtime-config` and Google's script arrive (`e2e/instant-sign-in.spec.ts`
holds the configuration back four seconds and finds the sign-in button
within two). The deployed LCP is to be measured again on the phone profile.

Every figure is within a few milliseconds of the previous run except one. The
`sessions` p95 moved from 10 ms to 105 ms while its median did not move at all,
which is the shape of a single slow sample rather than a slower endpoint — one
request behind a cold connection on a laptop that is also running the server.
It is recorded rather than smoothed away: if it is still there on the next run,
with the median still flat, it is worth opening.

The Memory view switch is the interaction the map view was added to, and it
moved by five milliseconds against a 200 ms budget. The map itself is lazily
loaded and Leaflet does not enter the initial route, which the bundle budget
independently confirms.

The API rows are read out of resource timing, from the requests the application
itself makes. The first version of this file issued its own requests instead, at
paths that do not exist and without the bearer token the application holds — so
it timed three 404s and reported them as reads. The figures were an order of
magnitude too good and measured nothing. Corrected here, and the measurement now
fails if the screen made no API request at all.

Run on a development machine, against the production build served by Wrangler at
one origin — the same way the browser tests run.

## What these numbers are not

Worth stating plainly, because the budgets are written in field terms and this is
a lab:

- **LCP** is measured on a quarter-speed CPU over Slow 4G, which approximates a
  mid-range phone. The budget is p75 across real devices. A lab figure under
  budget is good evidence and not the same claim.
- **INP cannot be measured in a lab at all.** It is a p75 over a real session's
  interactions. The row above is interaction latency — click to next paint — for
  an interaction the main flow actually performs. It is the closest honest proxy
  and is reported as one, not as INP.
- **The API percentiles are of a local Worker against a local D1**, on the same
  machine, with no network in between. They are a floor. What they establish is
  that the application's own work is not the bottleneck; what a deployment adds
  on top has to be watched on the deployment.

## What would close the gap

Neither of the remaining gaps can be closed from a development machine:

- Field LCP and INP need real sessions. The honest route is the `web-vitals`
  library reporting to an endpoint the deployment owns — which is itself a
  privacy decision, since it means collecting timing data about members.
- Deployed API percentiles need the authenticated flow against the real Firebase
  and the real D1, which cannot be automated: the sign-in is a Google popup.
  They no longer need it to be automated, though: every request now writes its
  own figures (below), so real use measures itself.

Until then, what is established is a floor and a lab profile, and this file says
so rather than ticking a field budget it did not measure.

## The large profile

The numbers above come from a Space with a handful of wines. What a route
costs grows with the Space, so a large one is kept too: 2,000 wines (the most
the offline copy keeps), 5,417 tastings, 1,500 bottles, 150 wishlist items,
3,000 prices and 80 events, all invented and the same on every run
(`scripts/large-profile.ts`). `pnpm seed:demo --large` writes it into the
local database, in the demonstration Space or, with `--email <address>`, in
that local user's active Space, to browse it signed in.

`apps/api/tests/large-profile.test.ts` writes it into the test database and
requests each route a reader uses most, reading back the metrics line every
request writes. Rows read are the baseline: the same data and the same plans
read the same rows on any machine, so the test runs in `pnpm check` and fails
when a route reads more than a tenth over its baseline. Without the score
index, the memory sorted by score reads 6,378 rows instead of 133, and the test
says so. The times are a local Worker on a local D1: a floor, printed and not
checked.

Measured 26 November 2026:

| Route                    | Queries | Rows read | Time  |
| ------------------------ | ------- | --------- | ----- |
| Bootstrap                | 7       | 18        | 2 ms  |
| Memory, each of 4 orders | 3       | 127–136   | 2 ms  |
| Memory, filtered         | 3       | 160       | 1 ms  |
| Memory, text search      | 3       | 2,007     | 2 ms  |
| Picker lookup            | 2       | 107       | 1 ms  |
| Picker lookup, search    | 2       | 446       | 1 ms  |
| Map points               | 4       | 4,177     | 50 ms |
| A wine                   | 2       | 7         | 1 ms  |
| A wine's tastings        | 2       | 64        | 1 ms  |
| A wine's prices (600)    | 2       | 254       | 3 ms  |
| Cellar                   | 3       | 2,005     | 3 ms  |
| Wishlist                 | 2       | 303       | 2 ms  |
| Events                   | 2       | 2,158     | 2 ms  |
| An event                 | 2       | 81        | 1 ms  |
| Statistics of the Space  | 17      | 81,038    | 50 ms |
| Personal statistics      | 17      | 61,333    | 47 ms |

What it shows:

- **The memory, a wine and the pickers read a page**, not the Space: the
  indexes of 0053 and 0055 at work.
- **A text search, the map, the cellar and the events read the whole
  Space** once: a substring cannot use an index, the map shows every wine, and
  the cellar and the events are not paged. Linear, and modest at this size.
- **The statistics read 81,038 rows a view** (61,333 personal). They read
  471,027 and 406,362 when first measured: nine of their statements each
  worked out again which wines were in scope, and two read every grape row
  against every wine. The wines in scope are now read once and counted by
  type, country, region and grape in the Worker, the grapes are read once,
  and the score bands are summed with the totals. What is left is one pass
  over the tastings per figure and the wines in scope, once.

## What the deployment measures by itself

Every API request writes one line (`apps/api/src/middleware/request-metrics.ts`):

```json
{
  "level": "info",
  "message": "request",
  "requestId": "01K…",
  "method": "GET",
  "route": "/api/v1/spaces/:spaceId/wines",
  "status": 200,
  "ms": 41,
  "d1": { "queries": 3, "rowsRead": 58, "rowsWritten": 0, "ms": 1.2 }
}
```

- `route` is the pattern the request matched, never its URL: no id, no
  invitation token. A URL that matches no route is `(none)`.
- `ms` is the Worker's clock across the whole request, doors included
  (authentication, the allowlist). The Worker's clock moves on I/O, which is
  what a request mostly waits on.
- `d1` sums what D1 reports for each statement the request ran, a batch
  counting each of its statements: `rowsRead` is what D1 bills and what an
  index saves, `ms` is time inside the database. Work handed to `waitUntil`
  ends after the line is written and is not counted.
- Nothing else: no user, no Space, no wine name. The request id is the one the
  response carries in `X-Request-Id`, so a slow request a member reports can be
  found.

Workers Logs keeps the lines (`observability` in the Wrangler config; priced
by volume since 1 December 2026, on the Free plan 0.5 GB a day kept seven
days). To read them:
Cloudflare dashboard → Workers → the Worker → Observability → Query builder,
filter `message = request`, group by `route`, and take the average or P99 of
`ms`, `d1.rowsRead` and `d1.rowsWritten`, or the count by `status`. Live,
without the dashboard:

```bash
pnpm exec wrangler tail --config wrangler.preview.jsonc --format json
```

This replaces estimating cost from query plans with measuring it in use;
`apps/api/tests/query-plans.test.ts` stays as the gate that keeps a plan from
regressing before it ships.
