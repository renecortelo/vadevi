import {
  type LibraryAromaCountsResponse,
  LibraryAromaCountsResponseSchema,
  type LibraryPairingsResponse,
  LibraryPairingsResponseSchema,
  type LibraryRegionSearchResponse,
  type LibraryAtlasCoverageResponse,
  LibraryAtlasCoverageResponseSchema,
  type LibraryGrape,
  LibraryGrapeResponseSchema,
  type LibraryRegion,
  LibraryRegionNamesResponseSchema,
  LibraryRegionResponseSchema,
  LibraryRegionSearchResponseSchema,
  type LibrarySearchResponse,
  LibrarySearchResponseSchema,
  type LibraryTopic,
  LibraryTopicResponseSchema,
  LibraryTopicsResponseSchema,
  type SupportedLocale,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource, unlessMissing } from "./api";

/** The wine library: reference cards, the same for every reader. */
export async function getLibraryGrape(
  tokenSource: TokenSource,
  grapeId: string,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryGrape | null> {
  const response = await unlessMissing(
    apiJson(tokenSource, apiPath`/library/grapes/${grapeId}`, LibraryGrapeResponseSchema, {
      query: { locale },
      signal,
    }),
  );
  return response?.data ?? null;
}

/** The library's grapes going by this name, best known first. */
export async function searchLibraryGrapes(
  tokenSource: TokenSource,
  query: string,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<{ id: string; name: string }[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/grapes`,
    LibrarySearchResponseSchema,
    {
      query: { query, locale },
      signal,
    },
  );
  return response.data;
}

/** A registered wine name's atlas entry. */
export async function getLibraryRegion(
  tokenSource: TokenSource,
  regionId: string,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryRegion | null> {
  const response = await unlessMissing(
    apiJson(tokenSource, apiPath`/library/regions/${regionId}`, LibraryRegionResponseSchema, {
      query: { locale },
      signal,
    }),
  );
  return response?.data ?? null;
}

/** Registered wine names going by this name, optionally in one country. */
export async function searchLibraryRegions(
  tokenSource: TokenSource,
  query: string,
  country: string | null,
  signal?: AbortSignal,
): Promise<{ countryCode: string; id: string; name: string }[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/regions`,
    LibraryRegionSearchResponseSchema,
    { query: { query, country: country?.toUpperCase() }, signal },
  );
  return response.data;
}

/** Every grape in the library, named in the reader's language. */
export async function listLibraryGrapes(
  tokenSource: TokenSource,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibrarySearchResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/grapes`,
    LibrarySearchResponseSchema,
    {
      query: { locale },
      signal,
    },
  );
  return response.data;
}

/** Every aroma of the library's vocabulary, named, with how many grapes carry it. */
export async function getLibraryAromaCounts(
  tokenSource: TokenSource,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryAromaCountsResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/aromas`,
    LibraryAromaCountsResponseSchema,
    { query: { locale }, signal },
  );
  return response.data;
}

/** Each family of dishes with the grapes that go with it: the pairing wheel. */
export async function getLibraryPairings(
  tokenSource: TokenSource,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryPairingsResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/pairings`,
    LibraryPairingsResponseSchema,
    { query: { locale }, signal },
  );
  return response.data;
}

/** The grapes whose sources name an aroma. */
export async function listGrapesWithAroma(
  tokenSource: TokenSource,
  term: string,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibrarySearchResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/grapes`,
    LibrarySearchResponseSchema,
    {
      query: { aroma: term, locale },
      signal,
    },
  );
  return response.data;
}

/** Every registered wine name of one country. */
export async function listLibraryRegions(
  tokenSource: TokenSource,
  country: string,
  signal?: AbortSignal,
): Promise<LibraryRegionSearchResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/regions`,
    LibraryRegionSearchResponseSchema,
    { query: { country: country.toUpperCase() }, signal },
  );
  return response.data;
}

/** The atlas in figures: what the library knows of each country's names. */
export async function getLibraryAtlasCoverage(
  tokenSource: TokenSource,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryAtlasCoverageResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/atlas/coverage`,
    LibraryAtlasCoverageResponseSchema,
    { query: { locale }, signal },
  );
  return response.data;
}

/** Every style and method, explained in the reader's language. */
export async function listLibraryTopics(
  tokenSource: TokenSource,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryTopic[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/topics`,
    LibraryTopicsResponseSchema,
    {
      query: { locale },
      signal,
    },
  );
  return response.data;
}

/** One style or method. */
export async function getLibraryTopic(
  tokenSource: TokenSource,
  topicId: string,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<LibraryTopic | null> {
  const response = await unlessMissing(
    apiJson(tokenSource, apiPath`/library/topics/${topicId}`, LibraryTopicResponseSchema, {
      query: { locale },
      signal,
    }),
  );
  return response?.data ?? null;
}

/** Registered names by id, as the register writes them. */
export async function getLibraryRegionNames(
  tokenSource: TokenSource,
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<{ id: string; name: string }[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/library/region-names`,
    LibraryRegionNamesResponseSchema,
    { query: { ids: ids.join(",") }, signal },
  );
  return response.data;
}

/**
 * Every winery the producer field may suggest, as `[name, country]` pairs
 * (Wikidata and OpenStreetMap; `pnpm kb:build-wineries`): one static file,
 * fetched the first time the field is used and searched in the browser.
 */
export async function loadWineryList(signal?: AbortSignal): Promise<[string, string][]> {
  const response = await fetch("/library/wineries.json", signal === undefined ? {} : { signal });
  if (!response.ok) throw new Error(`Winery list: ${response.status}`);
  return ((await response.json()) as { wineries: [string, string][] }).wineries;
}
