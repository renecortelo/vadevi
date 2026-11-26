import { BootstrapResponseSchema } from "@vadevi/contracts";
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";

import { largeProfile } from "../../../scripts/large-profile";
import { emulatorIdToken } from "./fixtures/firebase-token";
import { linesDuring, type MetricsLine } from "./fixtures/metrics-lines";

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

const token = emulatorIdToken({
  email: "large-profile@example.test",
  sub: "firebase-emulator-user-large-profile",
});

/**
 * What each route reads from the largest Space the application is built for
 * (Q-03.2): 2,000 wines, 5,417 tastings, 1,500 bottles, 3,000 prices,
 * 80 events (`scripts/large-profile.ts`).
 *
 * The baseline is D1's own count of the rows each request read, as the metrics
 * line reports it in production (Q-04). Unlike time, it does not depend on the
 * machine: the same data and the same plans read the same rows. So it can be
 * a gate: a change that makes a route read more than a tenth over its
 * baseline fails here, before it ships, and the line says by how much. A
 * change that reads less passes; lower the baseline with it, so the gain is
 * kept.
 *
 * Times are printed, not checked: they are a local Worker on a local D1, a
 * floor that `docs/performance-evidence.md` records as such.
 */
const baseline: Record<string, { queries: number; rowsRead: number }> = {
  bootstrap: { queries: 7, rowsRead: 18 },
  "wines recent": { queries: 3, rowsRead: 127 },
  "wines name": { queries: 3, rowsRead: 136 },
  "wines score": { queries: 3, rowsRead: 133 },
  "wines tasted": { queries: 3, rowsRead: 130 },
  // a substring search reads the Space's wines, as it must
  "wines search": { queries: 3, rowsRead: 2007 },
  "wines filtered": { queries: 3, rowsRead: 160 },
  "wines lookup": { queries: 2, rowsRead: 107 },
  "wines lookup search": { queries: 2, rowsRead: 446 },
  // the map: every wine with a region
  "wines region points": { queries: 4, rowsRead: 4177 },
  wine: { queries: 2, rowsRead: 7 },
  "wine tastings": { queries: 2, rowsRead: 64 },
  "wine prices": { queries: 2, rowsRead: 254 },
  // the whole cellar, not paged
  bottles: { queries: 3, rowsRead: 2005 },
  wishlist: { queries: 2, rowsRead: 303 },
  // every event with its wines counted
  sessions: { queries: 2, rowsRead: 2158 },
  session: { queries: 2, rowsRead: 81 },
  // Every wine in scope read once and counted in the Worker (471,027 before).
  "space stats": { queries: 17, rowsRead: 81038 },
  // The same, across the reader's Spaces (406,362 before).
  "personal stats": { queries: 17, rowsRead: 61333 },
};

const tolerance = 1.1;

describe("the large profile", () => {
  it("reads no more rows per route than its baseline", async () => {
    const headers = { Authorization: `Bearer ${token}` };
    const me = BootstrapResponseSchema.parse(
      await (await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", { headers })).json(),
    );
    const spaceId = me.data.user.activeSpaceId;
    const profile = largeProfile({ spaceId, tag: 1, userId: me.data.user.id });
    const statements = profile.statements.map((sql) => env.DB.prepare(sql));
    for (let start = 0; start < statements.length; start += 50) {
      await env.DB.batch(statements.slice(start, start + 50));
    }

    // The figures the profile writes on each wine are the ones the application
    // would have derived from its notes (`wine-figures.ts`).
    const drift = await env.DB.prepare(
      `SELECT COUNT(*) AS wrong FROM wine_records wine
       WHERE wine.space_id = ?1 AND (
         wine.note_count IS NOT (SELECT COUNT(*) FROM tasting_notes note
           WHERE note.wine_id = wine.id AND note.deleted_at IS NULL)
         OR wine.last_tasted_at IS NOT (SELECT MAX(note.tasted_at) FROM tasting_notes note
           WHERE note.wine_id = wine.id AND note.deleted_at IS NULL)
         OR wine.score_100 IS NOT (SELECT CAST(ROUND(AVG(note.score_100)) AS INTEGER)
           FROM tasting_notes note WHERE note.wine_id = wine.id AND note.deleted_at IS NULL
             AND note.state = 'submitted' AND note.score_100 IS NOT NULL))`,
    )
      .bind(spaceId)
      .first<{ wrong: number }>();
    expect(drift?.wrong).toBe(0);

    const base = `/api/v1/spaces/${spaceId}`;
    const { busiestWineId, pricedWineId, sessionId } = profile.landmarks;
    const routes: [string, string][] = [
      ["bootstrap", "/api/v1/me/bootstrap"],
      ["wines recent", `${base}/wines?sort=recent`],
      ["wines name", `${base}/wines?sort=name`],
      ["wines score", `${base}/wines?sort=score`],
      ["wines tasted", `${base}/wines?sort=tasted`],
      ["wines search", `${base}/wines?query=mostra%201234`],
      ["wines filtered", `${base}/wines?wineType=red&minScore=90&sort=score`],
      ["wines lookup", `${base}/wines/lookup`],
      ["wines lookup search", `${base}/wines/lookup?query=sintetic`],
      ["wines region points", `${base}/wines/region-points`],
      ["wine", `${base}/wines/${busiestWineId}`],
      ["wine tastings", `${base}/wines/${busiestWineId}/tasting-notes`],
      ["wine prices", `${base}/wines/${pricedWineId}/prices`],
      ["bottles", `${base}/bottles`],
      ["wishlist", `${base}/wishlist`],
      ["sessions", `${base}/sessions`],
      ["session", `${base}/sessions/${sessionId}`],
      ["space stats", `${base}/stats`],
      ["personal stats", "/api/v1/me/stats"],
    ];

    const measured = new Map<string, MetricsLine>();
    for (const [name, path] of routes) {
      const lines = await linesDuring(async () => {
        const response = await SELF.fetch(`https://vadevi.test${path}`, { headers });
        expect(response.status, `${name}: ${await response.text()}`).toBe(200);
      });
      expect(lines, name).toHaveLength(1);
      measured.set(name, lines[0]!);
    }

    const table = [...measured].map(
      ([name, line]) =>
        `${name.padEnd(22)} ${String(line.d1.queries).padStart(3)} queries ` +
        `${String(line.d1.rowsRead).padStart(7)} rows read ${String(line.ms).padStart(5)} ms`,
    );
    console.info(
      `\n=== Large profile (${JSON.stringify(profile.counts)}) ===\n${table.join("\n")}\n` +
        `Baseline as measured:\n${JSON.stringify(
          Object.fromEntries(
            [...measured].map(([name, line]) => [
              name,
              { queries: line.d1.queries, rowsRead: line.d1.rowsRead },
            ]),
          ),
        )}\n`,
    );

    const over = [...measured].flatMap(([name, line]) => {
      const expected = baseline[name];
      if (expected === undefined) return [`${name}: no baseline (read ${line.d1.rowsRead} rows)`];
      return line.d1.rowsRead > expected.rowsRead * tolerance
        ? [`${name}: read ${line.d1.rowsRead} rows, baseline ${expected.rowsRead}`]
        : [];
    });
    expect(over, over.join("\n")).toEqual([]);
  });
});
