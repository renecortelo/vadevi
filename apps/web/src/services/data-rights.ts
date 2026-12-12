import {
  DeleteAccountRequestSchema,
  DeleteSpaceRequestSchema,
  DeletionJobResponseSchema,
  ExportDocumentSchema,
  ExportMediaRequestSchema,
  LatestDeletionJobResponseSchema,
  LeaveSpaceRequestSchema,
  MergeWinesRequestSchema,
  MergeWinesResponseSchema,
  UsageReportResponseSchema,
  type DeletionJobResponse,
  type ExportDocument,
  type MergeWinesRequest,
  type MergeWinesResponse,
  type UsageReportResponse,
} from "@vadevi/contracts";

import { apiJson, apiPath, apiRequest, type TokenSource, unlessMissing } from "./api";

/**
 * Data-rights and confirmed-merge clients.
 *
 * These live outside `api.ts` so their contract schemas load with the lazy
 * routes that use them instead of weighing down the initial bundle.
 */

export async function mergeWines(
  tokenSource: TokenSource,
  spaceId: string,
  targetWineId: string,
  request: MergeWinesRequest,
): Promise<MergeWinesResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${targetWineId}/merge`,
    MergeWinesResponseSchema,
    { json: MergeWinesRequestSchema.parse(request), method: "POST" },
  );
}

export async function getSpaceExport(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<ExportDocument> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/export`, ExportDocumentSchema, { signal });
}

/** One selected CSV dataset, returned as text so the caller decides how to save it. */
export async function getSpaceCsvExport(
  tokenSource: TokenSource,
  spaceId: string,
  dataset: string,
): Promise<string> {
  const response = await apiRequest(tokenSource, apiPath`/spaces/${spaceId}/export`, {
    query: { format: "csv", dataset },
  });
  return response.text();
}

/** Media bytes leave the Space only for an explicit selection. */
export async function getSelectedMediaArchive(
  tokenSource: TokenSource,
  spaceId: string,
  mediaIds: string[],
): Promise<Blob> {
  const response = await apiRequest(tokenSource, apiPath`/spaces/${spaceId}/export/media`, {
    json: ExportMediaRequestSchema.parse({ confirm: true, mediaIds }),
    method: "POST",
  });
  return response.blob();
}

export async function scheduleSpaceDeletion(
  tokenSource: TokenSource,
  spaceId: string,
  confirmationText: string,
): Promise<DeletionJobResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/deletion`, DeletionJobResponseSchema, {
    json: DeleteSpaceRequestSchema.parse({ confirm: true, confirmationText }),
    method: "POST",
  });
}

export async function cancelSpaceDeletion(
  tokenSource: TokenSource,
  spaceId: string,
): Promise<DeletionJobResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/deletion/cancel`,
    DeletionJobResponseSchema,
    { method: "POST" },
  );
}

export async function leaveSpace(tokenSource: TokenSource, spaceId: string): Promise<void> {
  await apiRequest(tokenSource, apiPath`/spaces/${spaceId}/leave`, {
    json: LeaveSpaceRequestSchema.parse({ confirm: true }),
    method: "POST",
  });
}

/**
 * The latest account deletion job, or null when none was ever scheduled —
 * asked of the route that answers null rather than 404, so the page logs no
 * error on every visit (P32, R-13).
 */
export async function getAccountDeletion(
  tokenSource: TokenSource,
  signal?: AbortSignal,
): Promise<DeletionJobResponse | null> {
  const latest = await apiJson(
    tokenSource,
    apiPath`/me/deletion/latest`,
    LatestDeletionJobResponseSchema,
    { signal },
  );
  return latest.data === null ? null : { data: latest.data };
}

export async function cancelAccountDeletion(
  tokenSource: TokenSource,
): Promise<DeletionJobResponse> {
  return apiJson(tokenSource, apiPath`/me/deletion/cancel`, DeletionJobResponseSchema, {
    method: "POST",
  });
}

/** The latest Space deletion job an owner can see, or null when there is none. */
export async function getSpaceDeletion(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<DeletionJobResponse | null> {
  // Null for no deletion is an answer (R-13); a 404 still means a Space this
  // reader does not own or administer, and reads as nothing to show.
  const latest = await unlessMissing(
    apiJson(
      tokenSource,
      apiPath`/spaces/${spaceId}/deletion/latest`,
      LatestDeletionJobResponseSchema,
      { signal },
    ),
  );
  return latest === null || latest.data === null ? null : { data: latest.data };
}

export async function scheduleAccountDeletion(
  tokenSource: TokenSource,
): Promise<DeletionJobResponse> {
  return apiJson(tokenSource, apiPath`/me/deletion`, DeletionJobResponseSchema, {
    json: DeleteAccountRequestSchema.parse({ confirm: true, confirmationText: "DELETE" }),
    method: "POST",
  });
}

export async function getUsageReport(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<UsageReportResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/usage`, UsageReportResponseSchema, {
    signal,
  });
}
