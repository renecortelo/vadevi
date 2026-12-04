import {
  type TasteBioRequest,
  type TasteBioResponse,
  TasteBioResponseSchema,
  type TasteDeclaration,
  TasteDeclarationResponseSchema,
  type TasteProfile,
  TasteProfileResponseSchema,
  type UpdateTasteDeclarationRequest,
} from "@vadevi/contracts";

import { ApiError, apiJson, apiPath, type TokenSource } from "./api";

/** The reader's taste, read from their own tastings and purchases. */
export async function getTasteProfile(
  tokenSource: TokenSource,
  locale: string,
  signal?: AbortSignal,
): Promise<TasteProfile> {
  const response = await apiJson(
    tokenSource,
    apiPath`/me/taste-profile`,
    TasteProfileResponseSchema,
    { query: { locale }, signal },
  );
  return response.data;
}

/** What the reader says of their own taste. */
export async function getTasteDeclaration(
  tokenSource: TokenSource,
  signal?: AbortSignal,
): Promise<TasteDeclaration> {
  const response = await apiJson(
    tokenSource,
    apiPath`/me/taste-declaration`,
    TasteDeclarationResponseSchema,
    { signal },
  );
  return response.data;
}

/** Saved over the version shown; "conflict" when it changed meanwhile. */
export async function saveTasteDeclaration(
  tokenSource: TokenSource,
  request: UpdateTasteDeclarationRequest,
): Promise<{ declaration: TasteDeclaration; kind: "saved" } | { kind: "conflict" }> {
  try {
    const response = await apiJson(
      tokenSource,
      apiPath`/me/taste-declaration`,
      TasteDeclarationResponseSchema,
      { json: request, method: "PUT" },
    );
    return { declaration: response.data, kind: "saved" };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { kind: "conflict" };
    throw error;
  }
}

/** The reader's taste told by Vicenç, from their own facts only. */
export async function writeTasteBio(
  tokenSource: TokenSource,
  locale: TasteBioRequest["locale"],
  labels: Record<string, string>,
): Promise<TasteBioResponse["data"]> {
  const response = await apiJson(tokenSource, apiPath`/me/taste-bio`, TasteBioResponseSchema, {
    json: { labels, locale },
    method: "POST",
  });
  return response.data;
}
