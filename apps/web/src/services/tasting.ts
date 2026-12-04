import {
  AddSessionWinesRequestSchema,
  CreateTastingSessionRequestSchema,
  DeepTastingRequestSchema,
  DeepTastingResponseSchema,
  ReorderSessionWinesRequestSchema,
  SessionComparisonResponseSchema,
  SubmitTastingRequestSchema,
  TastingHistoryResponseSchema,
  TastingSessionDetailResponseSchema,
  TastingSessionListResponseSchema,
  TastingSessionResponseSchema,
  UpdateDeepTastingRequestSchema,
  type AddSessionWinesRequest,
  type TastingHistoryEntry,
  type CreateTastingSessionRequest,
  type DeepTastingNote,
  type DeepTastingRequest,
  type SessionComparisonResponse,
  type TastingSessionDetailResponse,
  type TastingSessionResponse,
  type UpdateDeepTastingRequest,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

/**
 * Session and deep-tasting clients. Lazy routes import these directly, and the
 * offline queue imports them on demand when it replays a session or deep-note
 * mutation, so their contract schemas stay out of the initial bundle.
 */

export async function listTastingSessions(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
  cursor?: string,
) {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/sessions`,
    TastingSessionListResponseSchema,
    { query: { cursor }, signal },
  );
}

export async function createTastingSession(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreateTastingSessionRequest,
  idempotencyKey: string,
): Promise<TastingSessionResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/sessions`, TastingSessionResponseSchema, {
    idempotencyKey,
    json: CreateTastingSessionRequestSchema.parse(request),
    method: "POST",
  });
}

export async function getTastingSession(
  tokenSource: TokenSource,
  spaceId: string,
  sessionId: string,
  signal?: AbortSignal,
): Promise<TastingSessionDetailResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/sessions/${sessionId}`,
    TastingSessionDetailResponseSchema,
    { signal },
  );
}

export async function addTastingSessionWines(
  tokenSource: TokenSource,
  spaceId: string,
  sessionId: string,
  request: AddSessionWinesRequest,
  idempotencyKey: string,
): Promise<TastingSessionDetailResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/sessions/${sessionId}/wines`,
    TastingSessionDetailResponseSchema,
    { idempotencyKey, json: AddSessionWinesRequestSchema.parse(request), method: "POST" },
  );
}

export async function reorderTastingSessionWines(
  tokenSource: TokenSource,
  spaceId: string,
  sessionId: string,
  orderedSessionWineIds: string[],
): Promise<TastingSessionDetailResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/sessions/${sessionId}/wines/order`,
    TastingSessionDetailResponseSchema,
    { json: ReorderSessionWinesRequestSchema.parse({ orderedSessionWineIds }), method: "PUT" },
  );
}

export async function getSessionComparison(
  tokenSource: TokenSource,
  spaceId: string,
  sessionId: string,
  signal?: AbortSignal,
): Promise<SessionComparisonResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/sessions/${sessionId}/comparison`,
    SessionComparisonResponseSchema,
    { signal },
  );
}

/** A wine's tastings, newest first. */
export async function getWineTastings(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  signal?: AbortSignal,
): Promise<TastingHistoryEntry[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/tasting-notes`,
    TastingHistoryResponseSchema,
    { signal },
  );
  return response.data;
}

export async function getDeepTastingNote(
  tokenSource: TokenSource,
  spaceId: string,
  noteId: string,
  signal?: AbortSignal,
): Promise<DeepTastingNote> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/tasting-notes/${noteId}`,
    DeepTastingResponseSchema,
    { signal },
  );
  return response.data;
}

export async function createDeepTastingNote(
  tokenSource: TokenSource,
  spaceId: string,
  request: DeepTastingRequest,
  idempotencyKey: string,
): Promise<DeepTastingNote> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/tasting-notes`,
    DeepTastingResponseSchema,
    { idempotencyKey, json: DeepTastingRequestSchema.parse(request), method: "POST" },
  );
  return response.data;
}

export async function updateDeepTastingNote(
  tokenSource: TokenSource,
  spaceId: string,
  noteId: string,
  request: UpdateDeepTastingRequest,
): Promise<DeepTastingNote> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/tasting-notes/${noteId}`,
    DeepTastingResponseSchema,
    { json: UpdateDeepTastingRequestSchema.parse(request), method: "PATCH" },
  );
  return response.data;
}

export async function submitDeepTastingNote(
  tokenSource: TokenSource,
  spaceId: string,
  noteId: string,
  version: number,
): Promise<DeepTastingNote> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/tasting-notes/${noteId}/submit`,
    DeepTastingResponseSchema,
    { json: SubmitTastingRequestSchema.parse({ version }), method: "POST" },
  );
  return response.data;
}
