import { type WineStats, WineStatsResponseSchema } from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

export type StatsPeriod = Readonly<{
  country?: string;
  from?: string;
  grape?: string;
  locale?: string;
  region?: string;
  to?: string;
  type?: string;
}>;

/**
 * The reader's numbers: their own across every Space (`spaceId` null), or
 * everyone's in one Space.
 */
export async function getStats(
  tokenSource: TokenSource,
  spaceId: string | null,
  period: StatsPeriod,
  signal?: AbortSignal,
): Promise<WineStats> {
  // The period, and any narrowing to a type, country, region or grape.
  const response = await apiJson(
    tokenSource,
    spaceId === null ? apiPath`/me/stats` : apiPath`/spaces/${spaceId}/stats`,
    WineStatsResponseSchema,
    { query: period, signal },
  );
  return response.data;
}
