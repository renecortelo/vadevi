import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiJson, apiPath, apiRequest, serverApiPath, unlessMissing } from "./api";

/**
 * The one way the app calls its API (S-03). Paths were written by hand, ids
 * pasted in as they came: an id with a «/» or a «..» in it would have sent
 * the reader's token to another address on the API.
 */
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Where the browser would really send it. */
const resolved = (path: string) => new URL(path, "https://vadevi.test").pathname;

describe("a path on the API", () => {
  it("puts each value in its own segment, whatever it holds", () => {
    const path = apiPath`/spaces/${"a/b?c#d"}/wines/${"../x"}`;
    expect(path).toBe("/api/v1/spaces/a%2Fb%3Fc%23d/wines/..%2Fx");
    expect(resolved(path)).toBe(path);
    expect(apiPath`/spaces/${"%2e%2e"}/wines`).toBe("/api/v1/spaces/%252e%252e/wines");
    expect(apiPath`/me/bootstrap`).toBe("/api/v1/me/bootstrap");
    expect(apiPath`/admin/allowed-accounts/${"one+two@three"}`).toBe(
      "/api/v1/admin/allowed-accounts/one%2Btwo%40three",
    );
  });

  it("refuses a value the browser would resolve to another address", () => {
    for (const value of ["", ".", ".."]) {
      expect(() => apiPath`/spaces/${value}/wines`).toThrow(/segment/);
    }
    // What it would otherwise have become:
    expect(resolved("/api/v1/spaces/../wines")).toBe("/api/v1/wines");
    expect(resolved("/api/v1/spaces/%2E%2E/wines")).toBe("/api/v1/wines");
  });

  it("starts at the API's root", () => {
    expect(() => apiPath`spaces`).toThrow(/starts with/);
  });

  it("takes from the API only a plain path on the API", () => {
    const upload =
      "/api/v1/spaces/01HZX0000000000000000000AB/media/01HZX0000000000000000000CD/content";
    expect(serverApiPath(upload)).toBe(upload);
    for (const path of [
      "/api/v1/spaces/../admin",
      "/api/v1/spaces/%2e%2e/admin",
      "/api/v1/spaces/x?y=1",
      "//elsewhere.example/api/v1/x",
      "https://elsewhere.example/api/v1/x",
      "/health",
    ]) {
      expect(() => serverApiPath(path)).toThrow(/not on the API/);
    }
  });
});

describe("a call to the API", () => {
  const reader = { getIdToken: async () => "token" };

  function answering(status: number, body: unknown = {}) {
    const fetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
      async () => new Response(status === 204 ? null : JSON.stringify(body), { status }),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("sends the reader's token, the JSON, its key and only the query values given", async () => {
    const fetch = answering(201, { ok: true });
    const answer = await apiJson(
      reader,
      apiPath`/spaces/${"s"}/wines`,
      { parse: (value: unknown) => value as { ok: boolean } },
      {
        idempotencyKey: "key",
        json: { name: "Negre" },
        method: "POST",
        query: { cursor: undefined, limit: 20, locale: "ca", state: null },
      },
    );
    expect(answer).toEqual({ ok: true });
    const [target, init] = fetch.mock.calls[0]!;
    expect(target).toBe("/api/v1/spaces/s/wines?limit=20&locale=ca");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe('{"name":"Negre"}');
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      "Idempotency-Key": "key",
    });
  });

  it("sends bytes with their own type", async () => {
    const fetch = answering(204);
    const photo = new Blob(["jpeg"], { type: "image/jpeg" });
    await apiRequest(reader, apiPath`/spaces/s/media/m/thumbnail`, { body: photo, method: "PUT" });
    const [, init] = fetch.mock.calls[0]!;
    expect(init?.body).toBe(photo);
    expect(init?.headers).toMatchObject({ "Content-Type": "image/jpeg" });
  });

  it("calls a route anyone may call without a token", async () => {
    const fetch = answering(200);
    await apiRequest(null, apiPath`/invitations/${"t"}/preview`);
    const [, init] = fetch.mock.calls[0]!;
    expect(init?.headers).toEqual({ Accept: "application/json" });
  });

  it("throws the API's refusal, with its code", async () => {
    answering(409, {
      error: { code: "VERSION_CONFLICT", message: "Changed meanwhile.", requestId: "r" },
    });
    const refusal = await apiRequest(reader, apiPath`/me/taste-declaration`, {
      method: "PUT",
    }).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(ApiError);
    expect(refusal).toMatchObject({ code: "VERSION_CONFLICT", status: 409 });
  });

  it("reads «there is none» as null, and nothing else", async () => {
    answering(404, { error: { code: "NOT_FOUND", message: "None.", requestId: "r" } });
    expect(await unlessMissing(apiRequest(reader, apiPath`/me/deletion`))).toBeNull();
    answering(500);
    await expect(unlessMissing(apiRequest(reader, apiPath`/me/deletion`))).rejects.toMatchObject({
      status: 500,
    });
  });
});
