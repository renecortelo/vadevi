import {
  AddAllowedAccountRequestSchema,
  AllowedAccountsResponseSchema,
  type AddAllowedAccountRequest,
  type AllowedAccountsResponse,
  BootstrapResponseSchema,
  CreateInvitationRequestSchema,
  CreateInvitationResponseSchema,
  CreateSpaceRequestSchema,
  ErrorEnvelopeSchema,
  HealthResponseSchema,
  InvitationPreviewResponseSchema,
  RemoveMemberRequestSchema,
  SpaceDetailResponseSchema,
  UpdateProfileRequestSchema,
  type BootstrapResponse,
  type CreateInvitationRequest,
  type CreateInvitationResponse,
  type CreateSpaceRequest,
  type HealthResponse,
  type InvitationPreviewResponse,
  type RemoveMemberRequest,
  type SpaceDetailResponse,
  type UpdateProfileRequest,
  ConfirmIdentificationRequestSchema,
  ConfirmIdentificationResponseSchema,
  IdentificationRequestSchema,
  IdentificationResponseSchema,
  type ConfirmIdentificationRequest,
  MediaReservationRequestSchema,
  MediaReservationResponseSchema,
  MediaUploadResponseSchema,
  SyncRequestSchema,
  SyncResponseSchema,
  RegionPointsResponseSchema,
  WineLookupResponseSchema,
  WineMemoryResponseSchema,
  WineResponseSchema,
  type IdentificationRequest,
  type MediaReservationRequest,
  type MediaReservationResponse,
  type SyncRequest,
  type SyncResponse,
  type RegionPointsResponse,
  type WineLookupItem,
  type WineMemoryResponse,
  type WineSummary,
} from "@vadevi/contracts";

import { afterWrite } from "../lib/query-client";

export type TokenSource = {
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function apiError(response: Response): Promise<ApiError> {
  try {
    const envelope = ErrorEnvelopeSchema.parse(await response.clone().json());
    return new ApiError(
      envelope.error.message,
      response.status,
      envelope.error.code,
      envelope.error.details,
    );
  } catch {
    return new ApiError("The API request failed.", response.status, "REQUEST_FAILED");
  }
}

declare const apiPathBrand: unique symbol;

/**
 * A path on this app's API. Only `apiPath` makes one — or `serverApiPath`,
 * for a path the API itself handed out — so no request is sent to a path
 * built by hand.
 */
export type ApiPath = string & { readonly [apiPathBrand]: true };

const apiRoot = "/api/v1";

/** One value as one path segment: encoded, and never a step up or sideways. */
function pathSegment(value: number | string): string {
  const text = String(value);
  // The browser resolves «.» and «..» — encoded as «%2E» or not — before the
  // request leaves, so encoding alone would not keep them in place.
  if (text === "" || text === "." || text === "..") {
    throw new Error("An API path segment cannot be empty, «.» or «..».");
  }
  return encodeURIComponent(text);
}

/**
 * A path on the API (S-03): `/api/v1`, the path as written, and each value
 * placed in it encoded as one segment.
 *
 *     apiPath`/spaces/${spaceId}/wines/${wineId}`
 *
 * An id with a «/», «?» or «#» in it stays inside its own segment; one that
 * is empty, «.» or «..» is refused rather than sent, with the reader's
 * token, to some other address.
 */
export function apiPath(
  literals: TemplateStringsArray,
  ...values: readonly (number | string)[]
): ApiPath {
  if (!literals[0]?.startsWith("/")) throw new Error("An API path starts with «/».");
  let path = apiRoot;
  literals.forEach((literal, index) => {
    path += literal;
    const value = values[index];
    if (value !== undefined) path += pathSegment(value);
  });
  return path as ApiPath;
}

/**
 * A path the API handed out (a photograph's upload address), taken only if
 * it is a plain path on the API: no query, no dot segments, nothing encoded.
 */
export function serverApiPath(path: string): ApiPath {
  if (!/^\/api\/v1(\/[A-Za-z0-9_-]+)+$/.test(path)) {
    throw new Error("The API handed out a path that is not on the API.");
  }
  return path as ApiPath;
}

type QueryValue = boolean | number | string | null | undefined;

/** The path with its query; `undefined` and `null` values are left out. */
function withQuery(path: ApiPath, query: Readonly<Record<string, QueryValue>> = {}): ApiPath {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) parameters.set(key, String(value));
  }
  return (parameters.size === 0 ? path : `${path}?${parameters.toString()}`) as ApiPath;
}

export type ApiRequestOptions = {
  /** A photograph or other bytes, sent with the blob's own type. */
  body?: Blob | undefined;
  /** See `authenticatedFetch`. */
  changesWhatScreensShow?: boolean | undefined;
  idempotencyKey?: string | undefined;
  /** Sent as JSON. */
  json?: unknown;
  method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT" | undefined;
  query?: Readonly<Record<string, QueryValue>> | undefined;
  signal?: AbortSignal | undefined;
};

/**
 * One call to the API: the reader's token (none when `tokenSource` is null,
 * for the routes anyone may call), the body and headers the options ask for,
 * and the API's refusal thrown as an `ApiError`. What comes back answered
 * 2xx.
 */
export async function apiRequest(
  tokenSource: TokenSource | null,
  path: ApiPath,
  options: ApiRequestOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    body = JSON.stringify(options.json);
    headers["Content-Type"] = "application/json";
  } else if (options.body !== undefined) {
    body = options.body;
    headers["Content-Type"] = options.body.type;
  }
  if (options.idempotencyKey !== undefined) headers["Idempotency-Key"] = options.idempotencyKey;
  const init: RequestInit = {
    headers,
    method: options.method ?? "GET",
    ...(body === undefined ? {} : { body }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  };
  const target = withQuery(path, options.query);
  const response =
    tokenSource === null
      ? await fetch(target, { ...init, headers: { Accept: "application/json", ...headers } })
      : await authenticatedFetch(tokenSource, target, init, {
          changesWhatScreensShow: options.changesWhatScreensShow ?? true,
        });
  if (!response.ok) throw await apiError(response);
  return response;
}

/** One call to the API whose answer is JSON, read with `schema`. */
export async function apiJson<T>(
  tokenSource: TokenSource | null,
  path: ApiPath,
  schema: { parse: (value: unknown) => T },
  options: ApiRequestOptions = {},
): Promise<T> {
  const response = await apiRequest(tokenSource, path, options);
  return schema.parse(await response.json());
}

/** What `pending` gives, or null when the API answers there is no such thing (404). */
export async function unlessMissing<T>(pending: Promise<T>): Promise<T | null> {
  try {
    return await pending;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

async function authenticatedFetch(
  tokenSource: TokenSource,
  path: ApiPath,
  init: RequestInit = {},
  /**
   * False for a write that changes nothing a screen shows — a photograph's
   * small copy — so it does not send every screen back to the server.
   */
  { changesWhatScreensShow = true }: { changesWhatScreensShow?: boolean } = {},
): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await tokenSource.getIdToken(attempt === 1);
    const response = await fetch(path, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });

    if (response.status !== 401 || attempt === 1) {
      // A write that went through: what the screens cached may now be old.
      const method = (init.method ?? "GET").toUpperCase();
      if (response.ok && method !== "GET" && method !== "HEAD" && changesWhatScreensShow) {
        afterWrite();
      }
      return response;
    }
  }

  throw new Error("Unreachable authentication retry state.");
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/health", {
    headers: { Accept: "application/json" },
    ...(signal === undefined ? {} : { signal }),
  });

  if (!response.ok) {
    throw new Error("Health endpoint unavailable");
  }

  return HealthResponseSchema.parse(await response.json());
}

export async function getBootstrap(
  tokenSource: TokenSource,
  signal?: AbortSignal,
): Promise<BootstrapResponse> {
  return apiJson(tokenSource, apiPath`/me/bootstrap`, BootstrapResponseSchema, { signal });
}

export async function updateProfile(
  tokenSource: TokenSource,
  update: UpdateProfileRequest,
): Promise<BootstrapResponse> {
  return apiJson(tokenSource, apiPath`/me`, BootstrapResponseSchema, {
    json: UpdateProfileRequestSchema.parse(update),
    method: "PATCH",
  });
}

export async function createSpace(
  tokenSource: TokenSource,
  request: CreateSpaceRequest,
  idempotencyKey: string,
): Promise<SpaceDetailResponse> {
  return apiJson(tokenSource, apiPath`/spaces`, SpaceDetailResponseSchema, {
    idempotencyKey,
    json: CreateSpaceRequestSchema.parse(request),
    method: "POST",
  });
}

export async function getSpace(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<SpaceDetailResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}`, SpaceDetailResponseSchema, { signal });
}

export async function createInvitation(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreateInvitationRequest,
  idempotencyKey: string,
): Promise<CreateInvitationResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/invitations`,
    CreateInvitationResponseSchema,
    { idempotencyKey, json: CreateInvitationRequestSchema.parse(request), method: "POST" },
  );
}

export async function getInvitationPreview(
  token: string,
  signal?: AbortSignal,
): Promise<InvitationPreviewResponse> {
  return apiJson(null, apiPath`/invitations/${token}/preview`, InvitationPreviewResponseSchema, {
    signal,
  });
}

export async function acceptInvitation(
  tokenSource: TokenSource,
  token: string,
): Promise<BootstrapResponse> {
  return apiJson(tokenSource, apiPath`/invitations/${token}/accept`, BootstrapResponseSchema, {
    method: "POST",
  });
}

export async function removeMember(
  tokenSource: TokenSource,
  spaceId: string,
  memberId: string,
  request: RemoveMemberRequest,
): Promise<SpaceDetailResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/members/${memberId}`,
    SpaceDetailResponseSchema,
    { json: RemoveMemberRequestSchema.parse(request), method: "PATCH" },
  );
}

export type WineMemoryFilters = {
  countryCode?: string;
  cursor?: string;
  grape?: string;
  hasMedia?: string;
  limit?: number;
  maxScore?: number;
  minScore?: number;
  query?: string;
  region?: string;
  regionRef?: string;
  /** A colour a tasting saw the wine in (`tasting.hueOption` code). */
  hue?: string;
  sentiment?: string;
  sort?: string;
  tastedFrom?: string;
  tastedTo?: string;
  vintageFrom?: number;
  vintageTo?: number;
  wineType?: string;
};

export async function getWineMemory(
  tokenSource: TokenSource,
  spaceId: string,
  options: WineMemoryFilters = {},
  signal?: AbortSignal,
): Promise<WineMemoryResponse> {
  // A filter left blank is no filter.
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined) continue;
    const text = typeof value === "string" ? value.trim() : String(value);
    if (text.length > 0) query[key] = text;
  }
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/wines`, WineMemoryResponseSchema, {
    query,
    signal,
  });
}

/**
 * Wines to choose from: id, producer, name and vintage, newest first.
 *
 * What the pickers ask for. The Wine Memory list answers with whole summaries —
 * scores, tastings, photos, grapes, venues — which a dropdown never shows.
 * An empty search is no search.
 */
export async function lookupWines(
  tokenSource: TokenSource,
  spaceId: string,
  query = "",
  signal?: AbortSignal,
): Promise<WineLookupItem[]> {
  const search = query.trim();
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/lookup`,
    WineLookupResponseSchema,
    { query: { query: search.length === 0 ? undefined : search }, signal },
  );
  return response.data;
}

/**
 * One wine, by id.
 *
 * The alternative — listing a page of wines and filtering in the browser — is
 * how the evidence screen used to find one, and it stopped working past the
 * hundredth wine. A wine has an address; this uses it.
 */
export async function getWine(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  signal?: AbortSignal,
): Promise<WineSummary> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}`,
    WineResponseSchema,
    { signal },
  );
  return response.data.wine;
}

/** The reader's wines placed by region, for the map. Geocoded server-side and
 *  cached; empty when no place provider is configured. */
export async function getRegionPoints(
  tokenSource: TokenSource,
  spaceId: string,
  locale: string,
  signal?: AbortSignal,
): Promise<RegionPointsResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/region-points`,
    RegionPointsResponseSchema,
    { query: { locale }, signal },
  );
  return response.data;
}

export async function reserveMedia(
  tokenSource: TokenSource,
  spaceId: string,
  request: MediaReservationRequest,
  idempotencyKey: string,
): Promise<MediaReservationResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/media`, MediaReservationResponseSchema, {
    idempotencyKey,
    json: MediaReservationRequestSchema.parse(request),
    method: "POST",
  });
}

/** The photograph, to the upload address its reservation handed out. */
export async function uploadMedia(
  tokenSource: TokenSource,
  uploadPath: string,
  blob: Blob,
): Promise<string> {
  const response = await apiJson(
    tokenSource,
    serverApiPath(uploadPath),
    MediaUploadResponseSchema,
    { body: blob, method: "PUT" },
  );
  return response.data.media.id;
}

/**
 * A photograph, or its small copy (`size: "thumbnail"`). With no small copy
 * yet the photograph answers for it, and `size` says which came.
 */
export async function getPrivateMedia(
  tokenSource: TokenSource,
  spaceId: string,
  mediaId: string,
  signal?: AbortSignal,
  size?: "thumbnail",
): Promise<{ blob: Blob; size: "original" | "thumbnail" }> {
  const response = await apiRequest(
    tokenSource,
    apiPath`/spaces/${spaceId}/media/${mediaId}/content`,
    { query: { size }, signal },
  );
  return {
    blob: await response.blob(),
    size: response.headers.get("X-Media-Size") === "thumbnail" ? "thumbnail" : "original",
  };
}

/** The small copy this device made of a photograph that had none. */
export async function putMediaThumbnail(
  tokenSource: TokenSource,
  spaceId: string,
  mediaId: string,
  thumbnail: Blob,
): Promise<void> {
  await apiRequest(tokenSource, apiPath`/spaces/${spaceId}/media/${mediaId}/thumbnail`, {
    body: thumbnail,
    changesWhatScreensShow: false,
    method: "PUT",
  });
}

export async function confirmIdentification(
  tokenSource: TokenSource,
  spaceId: string,
  identificationId: string,
  request: ConfirmIdentificationRequest,
): Promise<string> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/identifications/${identificationId}/confirm`,
    ConfirmIdentificationResponseSchema,
    { json: ConfirmIdentificationRequestSchema.parse(request), method: "POST" },
  );
  return response.data.wineId;
}

export async function identifyWine(
  tokenSource: TokenSource,
  spaceId: string,
  request: IdentificationRequest,
) {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/identifications`,
    IdentificationResponseSchema,
    { json: IdentificationRequestSchema.parse(request), method: "POST" },
  );
}

export async function syncSpace(
  tokenSource: TokenSource,
  spaceId: string,
  request: SyncRequest,
): Promise<SyncResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/sync`, SyncResponseSchema, {
    json: SyncRequestSchema.parse(request),
    method: "POST",
  });
}

/**
 * The administrator's list of who may sign in. Only an administrator may call
 * these; everyone else is answered 403.
 */
export async function getAllowedAccounts(
  tokenSource: TokenSource,
  signal?: AbortSignal,
): Promise<AllowedAccountsResponse> {
  return apiJson(tokenSource, apiPath`/admin/allowed-accounts`, AllowedAccountsResponseSchema, {
    signal,
  });
}

export async function addAllowedAccount(
  tokenSource: TokenSource,
  request: AddAllowedAccountRequest,
): Promise<AllowedAccountsResponse> {
  return apiJson(tokenSource, apiPath`/admin/allowed-accounts`, AllowedAccountsResponseSchema, {
    json: AddAllowedAccountRequestSchema.parse(request),
    method: "POST",
  });
}

export async function removeAllowedAccount(
  tokenSource: TokenSource,
  email: string,
): Promise<AllowedAccountsResponse> {
  return apiJson(
    tokenSource,
    apiPath`/admin/allowed-accounts/${email}`,
    AllowedAccountsResponseSchema,
    { method: "DELETE" },
  );
}
