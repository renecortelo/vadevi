import { BootstrapResponseSchema, CreateWineResponseSchema } from "@vadevi/contracts";
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { OpenAPIHono } from "@hono/zod-openapi";

import { requestContext } from "../src/middleware/request-context";
import {
  type DatabaseUsage,
  meteredDatabase,
  principalPseudonym,
  requestMetrics,
} from "../src/middleware/request-metrics";
import type { ApiEnvironment } from "../src/types";
import { randomOpaqueToken } from "../src/security/opaque-token";
import { emulatorIdToken } from "./fixtures/firebase-token";
import { linesDuring } from "./fixtures/metrics-lines";

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const token = emulatorIdToken({
  email: "metrics-owner@example.test",
  sub: "firebase-emulator-user-metrics-owner",
});

describe("one line of metrics per request", () => {
  it("names the route's pattern and what the request cost D1", async () => {
    let spaceId = "";
    let wineId = "";
    const writes = await linesDuring(async () => {
      const response = await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
        headers: { Authorization: `Bearer ${token}` },
      });
      spaceId = BootstrapResponseSchema.parse(await response.json()).data.user.activeSpaceId;
      const created = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
        body: JSON.stringify({
          displayName: "Metrics Negre",
          identityStatus: "confirmed",
          nonVintage: false,
          producerName: "Celler Mesura",
          vintageYear: 2020,
          wineType: "red",
        }),
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": randomOpaqueToken(),
        },
        method: "POST",
      });
      expect(created.status).toBe(201);
      wineId = CreateWineResponseSchema.parse(await created.json()).data.wine.id;
    });
    const create = writes.find((line) => line.method === "POST");
    expect(create).toMatchObject({
      route: "/api/v1/spaces/:spaceId/wines",
      status: 201,
    });
    expect(create!.d1.queries).toBeGreaterThan(0);
    expect(create!.d1.rowsWritten).toBeGreaterThan(0);

    let requestId: string | null = null;
    const reads = await linesDuring(async () => {
      const response = await SELF.fetch(
        `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wineId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      expect(response.status).toBe(200);
      requestId = response.headers.get("X-Request-Id");
    });
    expect(reads).toHaveLength(1);
    const read = reads[0]!;
    expect(read).toMatchObject({
      method: "GET",
      requestId,
      route: "/api/v1/spaces/:spaceId/wines/:wineId",
      status: 200,
    });
    expect(read.d1.rowsRead).toBeGreaterThan(0);
    expect(read.d1.rowsWritten).toBe(0);
    expect(read.ms).toBeGreaterThanOrEqual(0);
    // The pattern only: no id is written down.
    expect(JSON.stringify(reads)).not.toContain(wineId);
    expect(JSON.stringify(reads)).not.toContain(spaceId);
  });

  it("counts every statement a batch runs", async () => {
    const usage: DatabaseUsage = { ms: 0, queries: 0, rowsRead: 0, rowsWritten: 0 };
    const database = meteredDatabase(env.DB, usage);
    await database.batch([
      database.prepare("SELECT 1 AS one"),
      database.prepare("SELECT 2 AS two"),
      database.prepare("SELECT ? AS three").bind(3),
    ]);
    expect(usage.queries).toBe(3);
  });

  it("keeps `first` as it was, missing column and empty result included", async () => {
    const usage: DatabaseUsage = { ms: 0, queries: 0, rowsRead: 0, rowsWritten: 0 };
    const database = meteredDatabase(env.DB, usage);
    const statement = database.prepare("SELECT ? AS value").bind(7);
    expect(await statement.first()).toEqual({ value: 7 });
    expect(await statement.first("value")).toBe(7);
    await expect(statement.first("absent")).rejects.toThrow(/D1_COLUMN_NOTFOUND/);
    const none = database.prepare("SELECT 1 AS value WHERE 0");
    expect(await none.first()).toBeNull();
    expect(await none.first("value")).toBeNull();
    // The unmetered database agrees on each.
    await expect(env.DB.prepare("SELECT 7 AS value").first("absent")).rejects.toThrow(
      /D1_COLUMN_NOTFOUND/,
    );
    expect(await env.DB.prepare("SELECT 1 AS value WHERE 0").first("value")).toBeNull();
    expect(usage.queries).toBe(5);
  });

  it("names no route for a URL that matches none", async () => {
    const lines = await linesDuring(() =>
      SELF.fetch("https://vadevi.test/api/v1/no-such-thing/secret-token"),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ route: "(none)", status: 404 });
  });

  it("names the account by a pseudonym, the same each time and another for someone else", async () => {
    const other = emulatorIdToken({
      email: "metrics-other@example.test",
      sub: "firebase-emulator-user-metrics-other",
    });
    const lines = await linesDuring(async () => {
      for (const bearer of [token, token, other]) {
        await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
          headers: { Authorization: `Bearer ${bearer}` },
        });
      }
      await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap");
    });
    const [first, second, third, anonymous] = lines;
    expect(first!.principal).toMatch(/^[0-9a-f]{16}$/);
    expect(second!.principal).toBe(first!.principal);
    expect(third!.principal).toMatch(/^[0-9a-f]{16}$/);
    expect(third!.principal).not.toBe(first!.principal);
    expect(first!.principal).toBe(await principalPseudonym("firebase-emulator-user-metrics-owner"));
    // Nobody signed in: no pseudonym, and the refusal's code.
    expect(anonymous).toMatchObject({ code: "AUTH_REQUIRED", level: "info", status: 401 });
    expect(anonymous!.principal).toBeUndefined();
    // Neither the uid nor the address is written down.
    const written = JSON.stringify(lines);
    expect(written).not.toContain("metrics-owner");
    expect(written).not.toContain("metrics-other");
    expect(first!.level).toBe("info");
    expect(first!.writtenWith).toBe("log");
  });

  it("writes a refusal as a warning, with its code and who was refused", async () => {
    const lines = await linesDuring(() =>
      SELF.fetch("https://vadevi.test/api/v1/admin/allowed-accounts", {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      level: "warn",
      route: "/api/v1/admin/allowed-accounts",
      status: 403,
      writtenWith: "warn",
    });
    expect(lines[0]!.code).toMatch(/^[A-Z_]+$/);
    expect(lines[0]!.principal).toMatch(/^[0-9a-f]{16}$/);
  });

  it("writes a server error as an error, which Workers Issues collects", async () => {
    const app = new OpenAPIHono<ApiEnvironment>();
    app.use("*", requestContext);
    app.use("*", requestMetrics);
    app.get("/api/v1/broken", () => {
      throw new Error("broken on purpose");
    });
    app.onError((_error, context) =>
      context.json({ error: { code: "INTERNAL_ERROR", message: "x", requestId: "r" } }, 500),
    );
    const lines = await linesDuring(async () => app.request("/api/v1/broken"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      code: "INTERNAL_ERROR",
      level: "error",
      route: "/api/v1/broken",
      status: 500,
      writtenWith: "error",
    });
  });
});
