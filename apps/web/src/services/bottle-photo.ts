import {
  type BottlePhotoCandidate,
  BottlePhotoCandidatesResponseSchema,
  type ImportBottlePhotoRequest,
  ImportBottlePhotoResponseSchema,
  type SupportedLocale,
} from "@vadevi/contracts";

import { apiJson, apiPath, apiRequest, type TokenSource } from "./api";

/** Candidate professional photos for a wine, thumbnails proxied by the server. */
export async function searchBottlePhotoCandidates(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  locale: SupportedLocale,
  offset = 0,
  signal?: AbortSignal,
): Promise<BottlePhotoCandidate[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/bottle-photo-candidates`,
    BottlePhotoCandidatesResponseSchema,
    { json: { locale, offset }, method: "POST", signal },
  );
  return response.data.candidates;
}

/** A candidate thumbnail, fetched through the server so the browser never
 * contacts the provider CDN directly. */
export async function getBottlePhotoThumbnail(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  thumbnailUrl: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await apiRequest(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/bottle-photo-proxy`,
    { query: { url: thumbnailUrl }, signal },
  );
  return response.blob();
}

/** Adopt a chosen candidate as the wine's main image. */
export async function importBottlePhoto(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  candidate: ImportBottlePhotoRequest,
): Promise<string> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/bottle-photo`,
    ImportBottlePhotoResponseSchema,
    { json: candidate, method: "POST" },
  );
  return response.data.mediaId;
}
