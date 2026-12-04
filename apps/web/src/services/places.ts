import {
  type PlaceCandidatesResponse,
  PlaceCandidatesResponseSchema,
  type SupportedLocale,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

export type Place = PlaceCandidatesResponse["data"]["places"][number];

/**
 * Venue lookup, always through our own Worker.
 *
 * The browser never contacts the geocoder itself — the CSP would not allow it,
 * and routing through the server is what keeps the provider from seeing the
 * reader's IP address on every keystroke.
 */
export async function searchPlaces(
  tokenSource: TokenSource,
  spaceId: string,
  query: string,
  locale: SupportedLocale,
  near?: { latitude: number; longitude: number },
  signal?: AbortSignal,
): Promise<Place[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/places/search`,
    PlaceCandidatesResponseSchema,
    {
      json: { locale, query, ...(near === undefined ? {} : { near }) },
      method: "POST",
      signal,
    },
  );
  return response.data.places;
}

/** The place at a point, for a reader who is standing in it. */
export async function reversePlace(
  tokenSource: TokenSource,
  spaceId: string,
  latitude: number,
  longitude: number,
  locale: SupportedLocale,
  signal?: AbortSignal,
): Promise<Place[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/places/reverse`,
    PlaceCandidatesResponseSchema,
    { json: { latitude, locale, longitude }, method: "POST", signal },
  );
  return response.data.places;
}
