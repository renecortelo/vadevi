import {
  AssistantTurnRequestSchema,
  AssistantTurnResponseSchema,
  CreateResearchJobRequestSchema,
  FactResponseSchema,
  RegenerateNarrativeRequestSchema,
  RegenerateNarrativeResponseSchema,
  RejectFactRequestSchema,
  ResearchJobResponseSchema,
  TastingComparisonRequestSchema,
  TastingComparisonResponseSchema,
  WineFactsResponseSchema,
  type AssistantTurnRequest,
  type AssistantTurnResponse,
  type CreateResearchJobRequest,
  type FactResponse,
  type RegenerateNarrativeResponse,
  type RejectFactRequest,
  type ResearchJobResponse,
  type SupportedLocale,
  type TastingComparisonResponse,
  type WineFactsResponse,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

/**
 * Evidence, research, and Vicenç clients. Only lazy routes reach these, so their
 * contract schemas stay out of the initial bundle.
 */

/**
 * The facts as written, or — with `locale` — as a reader in that language should
 * see them: prose evidence comes back translated, so the page changes language
 * with the interface rather than only its labels.
 */
export async function getWineFacts(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  signal?: AbortSignal,
  locale?: SupportedLocale,
): Promise<WineFactsResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/facts`,
    WineFactsResponseSchema,
    { query: { locale }, signal },
  );
}

export async function rejectFact(
  tokenSource: TokenSource,
  spaceId: string,
  factId: string,
  request: RejectFactRequest,
): Promise<FactResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/facts/${factId}/reject`,
    FactResponseSchema,
    {
      json: RejectFactRequestSchema.parse(request),
      method: "POST",
    },
  );
}

export async function regenerateNarrative(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  locale: SupportedLocale,
): Promise<RegenerateNarrativeResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/narrative`,
    RegenerateNarrativeResponseSchema,
    { json: RegenerateNarrativeRequestSchema.parse({ locale }), method: "POST" },
  );
}

/** The paragraph setting the group's tasting against what the sources say. It is
 *  written once and stored as evidence; this asks for a fresh one. */
export async function regenerateTastingComparison(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  locale: SupportedLocale,
): Promise<TastingComparisonResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/tasting-comparison`,
    TastingComparisonResponseSchema,
    { json: TastingComparisonRequestSchema.parse({ locale }), method: "POST" },
  );
}

export async function createResearchJob(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  request: CreateResearchJobRequest,
  idempotencyKey: string,
): Promise<ResearchJobResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/research-jobs`,
    ResearchJobResponseSchema,
    { idempotencyKey, json: CreateResearchJobRequestSchema.parse(request), method: "POST" },
  );
}

export async function getResearchJob(
  tokenSource: TokenSource,
  spaceId: string,
  jobId: string,
  signal?: AbortSignal,
): Promise<ResearchJobResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/research-jobs/${jobId}`,
    ResearchJobResponseSchema,
    { signal },
  );
}

export async function createAssistantTurn(
  tokenSource: TokenSource,
  spaceId: string,
  request: AssistantTurnRequest,
): Promise<AssistantTurnResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/assistant/turns`,
    AssistantTurnResponseSchema,
    { json: AssistantTurnRequestSchema.parse(request), method: "POST" },
  );
}
