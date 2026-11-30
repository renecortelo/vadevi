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

export async function apiError(response: Response): Promise<ApiError> {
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

export async function authenticatedFetch(
  tokenSource: TokenSource,
  path: string,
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
  const response = await authenticatedFetch(tokenSource, "/api/v1/me/bootstrap", {
    ...(signal === undefined ? {} : { signal }),
  });

  if (!response.ok) throw await apiError(response);
  return BootstrapResponseSchema.parse(await response.json());
}

export async function updateProfile(
  tokenSource: TokenSource,
  update: UpdateProfileRequest,
): Promise<BootstrapResponse> {
  const response = await authenticatedFetch(tokenSource, "/api/v1/me", {
    body: JSON.stringify(UpdateProfileRequestSchema.parse(update)),
    headers: { "Content-Type": "application/json" },
    method: "PATCH",
  });

  if (!response.ok) throw await apiError(response);
  return BootstrapResponseSchema.parse(await response.json());
}

export async function createSpace(
  tokenSource: TokenSource,
  request: CreateSpaceRequest,
  idempotencyKey: string,
): Promise<SpaceDetailResponse> {
  const response = await authenticatedFetch(tokenSource, "/api/v1/spaces", {
    body: JSON.stringify(CreateSpaceRequestSchema.parse(request)),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    method: "POST",
  });

  if (!response.ok) throw await apiError(response);
  return SpaceDetailResponseSchema.parse(await response.json());
}

export async function getSpace(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<SpaceDetailResponse> {
  const response = await authenticatedFetch(tokenSource, `/api/v1/spaces/${spaceId}`, {
    ...(signal === undefined ? {} : { signal }),
  });

  if (!response.ok) throw await apiError(response);
  return SpaceDetailResponseSchema.parse(await response.json());
}

export async function createInvitation(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreateInvitationRequest,
  idempotencyKey: string,
): Promise<CreateInvitationResponse> {
  const response = await authenticatedFetch(tokenSource, `/api/v1/spaces/${spaceId}/invitations`, {
    body: JSON.stringify(CreateInvitationRequestSchema.parse(request)),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    method: "POST",
  });

  if (!response.ok) throw await apiError(response);
  return CreateInvitationResponseSchema.parse(await response.json());
}

export async function getInvitationPreview(
  token: string,
  signal?: AbortSignal,
): Promise<InvitationPreviewResponse> {
  const response = await fetch(`/api/v1/invitations/${token}/preview`, {
    headers: { Accept: "application/json" },
    ...(signal === undefined ? {} : { signal }),
  });

  if (!response.ok) throw await apiError(response);
  return InvitationPreviewResponseSchema.parse(await response.json());
}

export async function acceptInvitation(
  tokenSource: TokenSource,
  token: string,
): Promise<BootstrapResponse> {
  const response = await authenticatedFetch(tokenSource, `/api/v1/invitations/${token}/accept`, {
    method: "POST",
  });

  if (!response.ok) throw await apiError(response);
  return BootstrapResponseSchema.parse(await response.json());
}

export async function removeMember(
  tokenSource: TokenSource,
  spaceId: string,
  memberId: string,
  request: RemoveMemberRequest,
): Promise<SpaceDetailResponse> {
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/members/${memberId}`,
    {
      body: JSON.stringify(RemoveMemberRequestSchema.parse(request)),
      headers: { "Content-Type": "application/json" },
      method: "PATCH",
    },
  );

  if (!response.ok) throw await apiError(response);
  return SpaceDetailResponseSchema.parse(await response.json());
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
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined) continue;
    const text = typeof value === "string" ? value.trim() : String(value);
    if (text.length > 0) parameters.set(key, text);
  }
  const query = parameters.size === 0 ? "" : `?${parameters.toString()}`;
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/wines${query}`,
    signal === undefined ? {} : { signal },
  );
  if (!response.ok) throw await apiError(response);
  return WineMemoryResponseSchema.parse(await response.json());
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
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/wines/lookup${
      search.length === 0 ? "" : `?query=${encodeURIComponent(search)}`
    }`,
    signal === undefined ? {} : { signal },
  );
  if (!response.ok) throw await apiError(response);
  return WineLookupResponseSchema.parse(await response.json()).data;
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
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/wines/${wineId}`,
    signal === undefined ? {} : { signal },
  );
  if (!response.ok) throw await apiError(response);
  return WineResponseSchema.parse(await response.json()).data.wine;
}

/** The reader's wines placed by region, for the map. Geocoded server-side and
 *  cached; empty when no place provider is configured. */
export async function getRegionPoints(
  tokenSource: TokenSource,
  spaceId: string,
  locale: string,
  signal?: AbortSignal,
): Promise<RegionPointsResponse["data"]> {
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/wines/region-points?locale=${encodeURIComponent(locale)}`,
    signal === undefined ? {} : { signal },
  );
  if (!response.ok) throw await apiError(response);
  return RegionPointsResponseSchema.parse(await response.json()).data;
}

export async function reserveMedia(
  tokenSource: TokenSource,
  spaceId: string,
  request: MediaReservationRequest,
  idempotencyKey: string,
): Promise<MediaReservationResponse> {
  const response = await authenticatedFetch(tokenSource, `/api/v1/spaces/${spaceId}/media`, {
    body: JSON.stringify(MediaReservationRequestSchema.parse(request)),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    method: "POST",
  });
  if (!response.ok) throw await apiError(response);
  return MediaReservationResponseSchema.parse(await response.json());
}

export async function uploadMedia(
  tokenSource: TokenSource,
  uploadPath: string,
  blob: Blob,
): Promise<string> {
  const response = await authenticatedFetch(tokenSource, uploadPath, {
    body: blob,
    headers: { "Content-Type": blob.type },
    method: "PUT",
  });
  if (!response.ok) throw await apiError(response);
  return MediaUploadResponseSchema.parse(await response.json()).data.media.id;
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
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/media/${mediaId}/content${size === undefined ? "" : `?size=${size}`}`,
    signal === undefined ? {} : { signal },
  );
  if (!response.ok) throw await apiError(response);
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
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/media/${mediaId}/thumbnail`,
    { body: thumbnail, headers: { "Content-Type": "image/jpeg" }, method: "PUT" },
    { changesWhatScreensShow: false },
  );
  if (!response.ok) throw await apiError(response);
}

export async function confirmIdentification(
  tokenSource: TokenSource,
  spaceId: string,
  identificationId: string,
  request: ConfirmIdentificationRequest,
): Promise<string> {
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/identifications/${identificationId}/confirm`,
    {
      body: JSON.stringify(ConfirmIdentificationRequestSchema.parse(request)),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    },
  );
  if (!response.ok) throw await apiError(response);
  return ConfirmIdentificationResponseSchema.parse(await response.json()).data.wineId;
}

export async function identifyWine(
  tokenSource: TokenSource,
  spaceId: string,
  request: IdentificationRequest,
) {
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/spaces/${spaceId}/identifications`,
    {
      body: JSON.stringify(IdentificationRequestSchema.parse(request)),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    },
  );
  if (!response.ok) throw await apiError(response);
  return IdentificationResponseSchema.parse(await response.json());
}

export async function syncSpace(
  tokenSource: TokenSource,
  spaceId: string,
  request: SyncRequest,
): Promise<SyncResponse> {
  const response = await authenticatedFetch(tokenSource, `/api/v1/spaces/${spaceId}/sync`, {
    body: JSON.stringify(SyncRequestSchema.parse(request)),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  if (!response.ok) throw await apiError(response);
  return SyncResponseSchema.parse(await response.json());
}

/**
 * The administrator's list of who may sign in. Only an administrator may call
 * these; everyone else is answered 403.
 */
export async function getAllowedAccounts(
  tokenSource: TokenSource,
  signal?: AbortSignal,
): Promise<AllowedAccountsResponse> {
  const response = await authenticatedFetch(tokenSource, "/api/v1/admin/allowed-accounts", {
    ...(signal === undefined ? {} : { signal }),
  });
  if (!response.ok) throw await apiError(response);
  return AllowedAccountsResponseSchema.parse(await response.json());
}

export async function addAllowedAccount(
  tokenSource: TokenSource,
  request: AddAllowedAccountRequest,
): Promise<AllowedAccountsResponse> {
  const response = await authenticatedFetch(tokenSource, "/api/v1/admin/allowed-accounts", {
    body: JSON.stringify(AddAllowedAccountRequestSchema.parse(request)),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  if (!response.ok) throw await apiError(response);
  return AllowedAccountsResponseSchema.parse(await response.json());
}

export async function removeAllowedAccount(
  tokenSource: TokenSource,
  email: string,
): Promise<AllowedAccountsResponse> {
  const response = await authenticatedFetch(
    tokenSource,
    `/api/v1/admin/allowed-accounts/${encodeURIComponent(email)}`,
    { method: "DELETE" },
  );
  if (!response.ok) throw await apiError(response);
  return AllowedAccountsResponseSchema.parse(await response.json());
}
