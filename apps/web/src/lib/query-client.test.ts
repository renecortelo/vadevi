import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiPath, apiRequest } from "../services/api";
import { afterWrite, createQueryClient, queryClient, readerChanged } from "./query-client";

/**
 * The cache's two rules (P-04): a write marks stale what a write can change,
 * and a different reader starts from an empty cache.
 */
afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

function seed(client = queryClient) {
  for (const key of [
    ["bootstrap", "uid-1"],
    ["library", "list", "topics:es:uid-1"],
    ["stats", "space-1", "all", {}, "es"],
    ["taste-profile", "es"],
    ["winery-list"],
  ]) {
    client.setQueryData(key, { seeded: true });
  }
}

const stale = (key: unknown[], client = queryClient) =>
  client.getQueryState(key)?.isInvalidated ?? false;

describe("the cache after a write", () => {
  it("marks stale what a write can change, and nothing else", () => {
    const client = createQueryClient();
    seed(client);
    afterWrite(client);
    expect(stale(["stats", "space-1", "all", {}, "es"], client)).toBe(true);
    expect(stale(["taste-profile", "es"], client)).toBe(true);
    expect(stale(["bootstrap", "uid-1"], client)).toBe(false);
    expect(stale(["library", "list", "topics:es:uid-1"], client)).toBe(false);
    expect(stale(["winery-list"], client)).toBe(false);
  });

  it("follows every write the API client makes, and no read or refusal", async () => {
    const reader = { getIdToken: async () => "token" };
    const answer = (status: number) => vi.fn(async () => new Response("{}", { status }));

    seed();
    const wines = apiPath`/spaces/s/wines`;
    vi.stubGlobal("fetch", answer(200));
    await apiRequest(reader, wines);
    expect(stale(["taste-profile", "es"])).toBe(false);

    vi.stubGlobal("fetch", answer(422));
    await expect(apiRequest(reader, wines, { method: "POST" })).rejects.toBeInstanceOf(ApiError);
    expect(stale(["taste-profile", "es"])).toBe(false);

    vi.stubGlobal("fetch", answer(201));
    await apiRequest(reader, wines, { method: "POST" });
    expect(stale(["taste-profile", "es"])).toBe(true);
    expect(stale(["library", "list", "topics:es:uid-1"])).toBe(false);
  });
});

describe("the cache when the reader changes", () => {
  it("is emptied when someone else, or nobody, is signed in", () => {
    expect(readerChanged("uid-1", "uid-2")).toBe(true);
    expect(readerChanged("uid-1", null)).toBe(true);
  });

  it("is kept on a first sign-in and while the same reader stays", () => {
    expect(readerChanged(null, "uid-1")).toBe(false);
    expect(readerChanged(null, null)).toBe(false);
    expect(readerChanged("uid-1", "uid-1")).toBe(false);
  });
});
