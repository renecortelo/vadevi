import {
  ActionDraftResponseSchema,
  BottleListResponseSchema,
  CreateWineRequestSchema,
  CreateWineResponseSchema,
  SpaceDetailResponseSchema,
  UpdateSpaceRequestSchema,
  UpdateWineRequestSchema,
  WineResponseSchema,
  BottleResponseSchema,
  CreateActionDraftRequestSchema,
  CreatePriceObservationRequestSchema,
  CreatePurchaseRequestSchema,
  CreateWishlistItemRequestSchema,
  PriceObservationListResponseSchema,
  PriceObservationResponseSchema,
  PurchaseResponseSchema,
  UpdateBottleRequestSchema,
  UpdateWishlistItemRequestSchema,
  WishlistItemResponseSchema,
  WishlistListResponseSchema,
  type ActionDraftResponse,
  type BottleListResponse,
  type CreateWineRequest,
  type CreateWineResponse,
  type SpaceDetailResponse,
  type UpdateSpaceRequest,
  type UpdateWineRequest,
  type WineResponse,
  type BottleResponse,
  type CreateActionDraftRequest,
  type CreatePriceObservationRequest,
  type CreatePurchaseRequest,
  type CreateWishlistItemRequest,
  type PriceObservationListResponse,
  type PriceObservationResponse,
  type PurchaseResponse,
  type UpdateBottleRequest,
  type UpdateWishlistItemRequest,
  type WishlistItemResponse,
  type WishlistListResponse,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

/**
 * Cellar, wishlist, price, and confirmed-action clients. Only lazy routes reach
 * these, so their contract schemas stay out of the initial bundle.
 */

export async function getBottles(
  tokenSource: TokenSource,
  spaceId: string,
  options: { cursor?: string; state?: string; wineId?: string } = {},
  signal?: AbortSignal,
): Promise<BottleListResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/bottles`, BottleListResponseSchema, {
    query: options,
    signal,
  });
}

export async function updateBottle(
  tokenSource: TokenSource,
  spaceId: string,
  bottleId: string,
  request: UpdateBottleRequest,
): Promise<BottleResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/bottles/${bottleId}`,
    BottleResponseSchema,
    { json: UpdateBottleRequestSchema.parse(request), method: "PATCH" },
  );
}

export async function createPurchase(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreatePurchaseRequest,
  idempotencyKey: string,
): Promise<PurchaseResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/purchases`, PurchaseResponseSchema, {
    idempotencyKey,
    json: CreatePurchaseRequestSchema.parse(request),
    method: "POST",
  });
}

export async function getWishlist(
  tokenSource: TokenSource,
  spaceId: string,
  state?: string,
  signal?: AbortSignal,
  cursor?: string,
): Promise<WishlistListResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/wishlist`, WishlistListResponseSchema, {
    query: { state, cursor },
    signal,
  });
}

export async function createWishlistItem(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreateWishlistItemRequest,
  idempotencyKey: string,
): Promise<WishlistItemResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/wishlist`, WishlistItemResponseSchema, {
    idempotencyKey,
    json: CreateWishlistItemRequestSchema.parse(request),
    method: "POST",
  });
}

export async function updateWishlistItem(
  tokenSource: TokenSource,
  spaceId: string,
  itemId: string,
  request: UpdateWishlistItemRequest,
): Promise<WishlistItemResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wishlist/${itemId}`,
    WishlistItemResponseSchema,
    { json: UpdateWishlistItemRequestSchema.parse(request), method: "PATCH" },
  );
}

export async function getPriceObservations(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  options: { currency?: string; cursor?: string; freshnessDays?: number } = {},
  signal?: AbortSignal,
): Promise<PriceObservationListResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/prices`,
    PriceObservationListResponseSchema,
    {
      query: {
        cursor: options.cursor,
        currency: options.currency,
        freshnessDays: options.freshnessDays,
      },
      signal,
    },
  );
}

export async function createPriceObservation(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  request: CreatePriceObservationRequest,
  idempotencyKey: string,
): Promise<PriceObservationResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/wines/${wineId}/prices`,
    PriceObservationResponseSchema,
    { idempotencyKey, json: CreatePriceObservationRequestSchema.parse(request), method: "POST" },
  );
}

export async function createActionDraft(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreateActionDraftRequest,
  idempotencyKey: string,
): Promise<ActionDraftResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/action-drafts`,
    ActionDraftResponseSchema,
    { idempotencyKey, json: CreateActionDraftRequestSchema.parse(request), method: "POST" },
  );
}

export async function confirmActionDraft(
  tokenSource: TokenSource,
  spaceId: string,
  draftId: string,
): Promise<ActionDraftResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/action-drafts/${draftId}/confirm`,
    ActionDraftResponseSchema,
    { method: "POST" },
  );
}

export async function cancelActionDraft(
  tokenSource: TokenSource,
  spaceId: string,
  draftId: string,
): Promise<ActionDraftResponse> {
  return apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/action-drafts/${draftId}/cancel`,
    ActionDraftResponseSchema,
    { method: "POST" },
  );
}

/**
 * Create a wine from a screen that is not Quick Log.
 *
 * The cellar, the wishlist and the price list all needed a wine before they
 * could record anything, and offered only a list of wines already saved — so
 * buying a bottle you had never logged meant leaving, logging it, and coming
 * back. This is the direct call those screens use; they are online-only
 * already, so nothing here belongs in the offline queue.
 *
 * The wine is created as a draft. It becomes canonical the same way every other
 * wine does: when someone confirms it.
 */
export async function createWineDirectly(
  tokenSource: TokenSource,
  spaceId: string,
  request: CreateWineRequest,
  idempotencyKey: string,
): Promise<CreateWineResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/wines`, CreateWineResponseSchema, {
    idempotencyKey,
    json: CreateWineRequestSchema.parse(request),
    method: "POST",
  });
}

/**
 * Correct a wine that already exists.
 *
 * Online only, like the rest of this file: a correction is a considered act at
 * a screen, not something typed in a restaurant with no signal, and putting it
 * through the offline queue would mean reconciling two versions of an edit.
 */
export async function updateWine(
  tokenSource: TokenSource,
  spaceId: string,
  wineId: string,
  request: UpdateWineRequest,
): Promise<WineResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}/wines/${wineId}`, WineResponseSchema, {
    json: UpdateWineRequestSchema.parse(request),
    method: "PATCH",
  });
}

/** Rename a Space, or change the language its content defaults to. Owners only. */
export async function updateSpace(
  tokenSource: TokenSource,
  spaceId: string,
  request: UpdateSpaceRequest,
): Promise<SpaceDetailResponse> {
  return apiJson(tokenSource, apiPath`/spaces/${spaceId}`, SpaceDetailResponseSchema, {
    json: UpdateSpaceRequestSchema.parse(request),
    method: "PATCH",
  });
}
