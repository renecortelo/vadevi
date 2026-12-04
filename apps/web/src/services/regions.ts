import {
  type GrapeProposal,
  GrapeProposalsResponseSchema,
  type ProducerProposal,
  ProducerProposalsResponseSchema,
  type RegionProposal,
  RegionProposalsResponseSchema,
  RenameRegionsResponseSchema,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

/** What could be tidied among a Space's regions. */
export async function getRegionProposals(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<RegionProposal[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/regions/tidy`,
    RegionProposalsResponseSchema,
    { signal },
  );
  return response.data;
}

/** Rename every wine in the Space written one of these ways. */
export async function renameRegions(
  tokenSource: TokenSource,
  spaceId: string,
  from: string[],
  to: string,
): Promise<number> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/regions/tidy`,
    RenameRegionsResponseSchema,
    { json: { from, to }, method: "POST" },
  );
  return response.data.renamed;
}

/** What could be tidied among a Space's producers. */
export async function getProducerProposals(
  tokenSource: TokenSource,
  spaceId: string,
  signal?: AbortSignal,
): Promise<ProducerProposal[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/producers/tidy`,
    ProducerProposalsResponseSchema,
    { signal },
  );
  return response.data;
}

/** Rename every wine in the Space by one of these producer spellings. */
export async function renameProducers(
  tokenSource: TokenSource,
  spaceId: string,
  from: string[],
  to: string,
): Promise<number> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/producers/tidy`,
    RenameRegionsResponseSchema,
    { json: { from, to }, method: "POST" },
  );
  return response.data.renamed;
}

/** What could be tidied among a Space's grapes, named in the reader's language. */
export async function getGrapeProposals(
  tokenSource: TokenSource,
  spaceId: string,
  locale: string,
  signal?: AbortSignal,
): Promise<GrapeProposal[]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/grapes/tidy`,
    GrapeProposalsResponseSchema,
    { query: { locale }, signal },
  );
  return response.data;
}

/** Rename a grape on every wine in the Space that lists it one of these ways. */
export async function renameGrapes(
  tokenSource: TokenSource,
  spaceId: string,
  from: string[],
  to: string,
): Promise<number> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/grapes/tidy`,
    RenameRegionsResponseSchema,
    { json: { from, to }, method: "POST" },
  );
  return response.data.renamed;
}
