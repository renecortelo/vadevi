import type { UsageReportResponse } from "@vadevi/contracts";

import { createLabelOcrPort } from "../adapters/label-ocr";
import { externalResearchEnabled, webSearchEnabled } from "../adapters/research-factory";
import { voiceInputEnabled } from "../adapters/voice-extraction";
import type { WorkerBindings } from "../types";

/** Mirrors `UsageMetricSchema`; declared locally so budget lookups stay exhaustive. */
export type UsageMetric =
  | "ai_language_calls"
  | "barcode_lookups"
  | "ocr_reads"
  | "price_lookups"
  | "research_lookups"
  | "voice_transcriptions"
  | "websearch_calls";

/**
 * Application budgets sized to the providers' free allowances, so the
 * application stops before a bill starts. Reaching a cap degrades the feature;
 * it never upgrades a plan, retries indefinitely, or switches to a paid model.
 *
 * This comment used to claim these sat below the free allowances. A recheck
 * against the providers' live pricing on 2026-09-17 found they did not, which is
 * why the numbers below are not the ones this file shipped with.
 *
 * **Workers AI is one shared pool of 10,000 Neurons a day**, drawn on by both
 * `ai_language_calls` and `ocr_reads`, and Neurons are priced per model. These
 * two are therefore sized together, against the deployment's configured models,
 * because a long conversation costs more Neurons than a short one and this
 * counts calls, not Neurons. Take the model id from `wrangler ai models` and not
 * from the pricing page: they do not list the same set, and a model that does
 * not exist in the account fails every call rather than failing to deploy.
 *
 * - `ai_language_calls` at 60/day: ~91 Neurons a reply on
 *   `@cf/meta/llama-3.3-70b-instruct-fp8-fast` → ~5,500. The per-member share
 *   is 40 of those: with evidence translation drawing on the same metric, a
 *   member reading a few wines in two languages spent 20 before lunch and
 *   found Vicenç answering "the AI could not reply" for the rest of the day.
 *   The deployment cap is what bounds the cost; the member cap only shares it.
 * - `ocr_reads` at 60/day: ~45 Neurons a read on the 11b vision model → ~2,700.
 *   It was 80 until voice tastings were switched on (18 October 2026) and
 *   needed the room; sixty labels a day is still far more than a household reads.
 *
 * - `voice_transcriptions` at 15/day: ~47 Neurons a minute of audio on
 *   `@cf/openai/whisper-large-v3-turbo` (about $0.0005 a minute), and a
 *   recording is at most two minutes → up to ~1,400. A member may record ten
 *   a day, so a few attempts at one note do not end the day; the deployment
 *   cap of fifteen is what bounds the cost. The extraction step that follows
 *   each is an `ai_language_calls` call, inside that budget.
 *
 * That is ~9,600 of 10,000 with voice. Tighter than it looks, because the per-call figures
 * are already rounded up from measured token counts.
 *
 * `ai_language_calls` is drawn on by more than the assistant: rewriting the
 * narrative, the tasting comparison, and — since the evidence page reads in the
 * interface's language — translating a wine's evidence the first time anyone
 * reads it in a language it was not written in. That last one is one call per
 * sixteen strings, once per wine per language, and then kept; a reader who
 * flips between languages costs a call per new language, not per flip.
 *
 * **The model is not a free choice.** A cheaper one was tried and reverted: the
 * 8b returns `5025: This model doesn't support JSON Schema`, and the adapter's
 * prompt-only fallback did not produce parseable JSON from it either, so every
 * turn fell back to the deterministic answer. The assistant needs a model that
 * honours a JSON schema, and the cheap ones do not. Lower this budget rather
 * than reaching for a smaller model.
 *
 * **`websearch_calls` is separate from `research_lookups` on purpose.** Brave is
 * the only provider in the research flow that bills — $5 of monthly credit
 * against $5 per 1,000 requests, so about 1,000 a month — while Wikidata, Open
 * Food Facts and Nominatim are free. A shared cap tight enough for Brave would
 * throttle venue lookups, which are the most frequent thing a reader does. A
 * daily cap bounds the month: 25 a day cannot exceed 775 in the longest one.
 *
 * `price_lookups` has no consumer. Price lookup is unbuilt — `priceLookup` is
 * hardcoded false in the bootstrap — but the metric is part of the published
 * usage contract and its label is translated in every catalogue, so it stays
 * rather than churning contracts and eight locales for a dead number.
 */
type Budget = { global: number; user: number };

export const dailyBudgets = {
  ai_language_calls: { global: 60, user: 40 },
  barcode_lookups: { global: 500, user: 60 },
  ocr_reads: { global: 60, user: 20 },
  price_lookups: { global: 500, user: 60 },
  research_lookups: { global: 300, user: 40 },
  voice_transcriptions: { global: 15, user: 10 },
  websearch_calls: { global: 25, user: 10 },
} as const satisfies Record<UsageMetric, Budget>;

export const warningThreshold = 0.7;
export const criticalThreshold = 0.9;

export function usageDate(nowIso: string): string {
  return nowIso.slice(0, 10);
}

export function budgetStatus(
  used: number,
  limit: number,
): "capped" | "critical" | "ok" | "warning" {
  if (used >= limit) return "capped";
  if (used >= limit * criticalThreshold) return "critical";
  if (used >= limit * warningThreshold) return "warning";
  return "ok";
}

type Scope = { id: string; scope: "global" | "space" | "user" };

async function readUsed(
  database: D1Database,
  date: string,
  metric: UsageMetric,
  target: Scope,
): Promise<number> {
  const row = await database
    .prepare(
      `SELECT used FROM usage_counters
      WHERE usage_date = ? AND scope = ? AND scope_id = ? AND metric = ?`,
    )
    .bind(date, target.scope, target.id, metric)
    .first<{ used: number }>();
  return row?.used ?? 0;
}

/**
 * Reserve one unit of an optional-provider budget.
 *
 * Returns `false` when either the per-user or the global daily cap is already
 * reached, which callers must translate into a deterministic degraded result
 * rather than an error or a paid fallback.
 *
 * The reservation is the increment: each counter is raised by one conditional
 * statement that only succeeds while it is under its cap, and whether it did
 * is read from the row count. Reading the counters and then incrementing
 * them let two requests that arrived together both see one unit left and
 * both take it; a cap is a promise about spend, and a race is the one way it
 * was not kept. The user's unit is taken first, and given back when the
 * global one cannot be, so the two never disagree.
 */
export async function reserveBudget(
  database: D1Database,
  options: { metric: UsageMetric; nowIso: string; spaceId: string; userId: string },
): Promise<{ allowed: boolean; globalUsed: number; userUsed: number }> {
  const date = usageDate(options.nowIso);
  const budget: Budget = dailyBudgets[options.metric];

  const take = (scope: "global" | "space" | "user", scopeId: string, cap: number | null) =>
    database
      .prepare(
        `INSERT INTO usage_counters (usage_date, scope, scope_id, metric, used, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(usage_date, scope, scope_id, metric) DO UPDATE SET
          used = usage_counters.used + 1, updated_at = excluded.updated_at
        WHERE ? IS NULL OR usage_counters.used < ?`,
      )
      .bind(date, scope, scopeId, options.metric, options.nowIso, options.nowIso, cap, cap);
  const giveBack = (scope: "global" | "user", scopeId: string) =>
    database
      .prepare(
        `UPDATE usage_counters SET used = used - 1, updated_at = ?
        WHERE usage_date = ? AND scope = ? AND scope_id = ? AND metric = ? AND used > 0`,
      )
      .bind(options.nowIso, date, scope, scopeId, options.metric);
  const counts = async () => {
    const [userUsed, globalUsed] = await Promise.all([
      readUsed(database, date, options.metric, { id: options.userId, scope: "user" }),
      readUsed(database, date, options.metric, { id: "global", scope: "global" }),
    ]);
    return { globalUsed, userUsed };
  };

  // A fresh row inserts (one change); an existing row under its cap updates
  // (one change); an existing row at its cap does nothing (no change).
  const user = await take("user", options.userId, budget.user).run();
  if (user.meta.changes !== 1) return { allowed: false, ...(await counts()) };
  const global = await take("global", "global", budget.global).run();
  if (global.meta.changes !== 1) {
    await giveBack("user", options.userId).run();
    return { allowed: false, ...(await counts()) };
  }
  await take("space", options.spaceId, null).run();
  return { allowed: true, ...(await counts()) };
}

/**
 * Reserve one optional-provider unit for the authenticated member of a Space.
 *
 * A caller that receives `false` must fall back to the deterministic or manual
 * path. Failing to resolve the membership also returns `false`, so an
 * unauthorized request can never spend budget.
 */
export async function reserveProviderBudget(
  database: D1Database,
  options: { firebaseUid: string; metric: UsageMetric; nowIso: string; spaceId: string },
): Promise<boolean> {
  const actor = await database
    .prepare(
      `SELECT actor.id FROM users actor
      JOIN space_memberships membership ON membership.user_id = actor.id
      JOIN spaces space ON space.id = membership.space_id
      WHERE actor.firebase_uid = ? AND actor.deleted_at IS NULL
        AND membership.space_id = ? AND membership.status = 'active'
        AND space.deleted_at IS NULL`,
    )
    .bind(options.firebaseUid, options.spaceId)
    .first<{ id: string }>();
  if (actor === null) return false;

  const reservation = await reserveBudget(database, {
    metric: options.metric,
    nowIso: options.nowIso,
    spaceId: options.spaceId,
    userId: actor.id,
  });
  return reservation.allowed;
}

/**
 * Whether this deployment can spend a metric at all, decided by the same
 * switches the routes that spend it use. Price lookup has no provider wired.
 */
export function metricEnabled(metric: UsageMetric, environment: WorkerBindings): boolean {
  switch (metric) {
    case "ai_language_calls":
      return environment.AI_PROVIDER === "cloudflare";
    case "barcode_lookups":
    case "research_lookups":
      return externalResearchEnabled(environment);
    case "ocr_reads":
      return createLabelOcrPort(environment) !== null;
    case "price_lookups":
      return false;
    case "voice_transcriptions":
      return voiceInputEnabled(environment);
    case "websearch_calls":
      return webSearchEnabled(environment);
  }
}

/**
 * The private usage report. It exposes aggregate counters and budget status
 * only: no account secret, wine name, note text, chat text, or provider payload.
 */
export async function buildUsageReport(
  database: D1Database,
  environment: WorkerBindings,
  options: { nowIso: string; spaceId: string; userId: string },
): Promise<UsageReportResponse> {
  const date = usageDate(options.nowIso);
  const metrics = Object.keys(dailyBudgets) as UsageMetric[];
  const counters: UsageReportResponse["data"]["counters"] = [];

  for (const metric of metrics) {
    const budget: Budget = dailyBudgets[metric];
    const enabled = metricEnabled(metric, environment);
    const [userUsed, globalUsed] = await Promise.all([
      readUsed(database, date, metric, { id: options.userId, scope: "user" }),
      readUsed(database, date, metric, { id: "global", scope: "global" }),
    ]);
    counters.push(
      {
        enabled,
        limit: budget.user,
        metric,
        scope: "user",
        status: budgetStatus(userUsed, budget.user),
        used: userUsed,
      },
      {
        enabled,
        limit: budget.global,
        metric,
        scope: "global",
        status: budgetStatus(globalUsed, budget.global),
        used: globalUsed,
      },
    );
  }

  return {
    data: {
      counters,
      providers: {
        aiProvider: environment.AI_PROVIDER ?? "none",
        researchProvider: environment.RESEARCH_PROVIDER ?? "none",
      },
      resetsAt: `${new Date(Date.parse(`${date}T00:00:00.000Z`) + 86_400_000)
        .toISOString()
        .slice(0, 10)}T00:00:00.000Z`,
      thresholds: { critical: criticalThreshold, warning: warningThreshold },
      usageDate: date,
    },
  };
}
