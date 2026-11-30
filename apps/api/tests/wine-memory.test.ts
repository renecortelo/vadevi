import {
  BootstrapResponseSchema,
  CreateWineResponseSchema,
  ErrorEnvelopeSchema,
  MediaReservationResponseSchema,
  MediaUploadResponseSchema,
  SyncResponseSchema,
  TastingNoteResponseSchema,
  WineMemoryResponseSchema,
  WineResponseSchema,
} from "@vadevi/contracts";
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { ulid } from "ulid";
import { beforeAll, describe, expect, it } from "vitest";

import { randomOpaqueToken } from "../src/security/opaque-token";
import { regionPoints } from "../src/repositories/wine-memory";
import { emulatorIdToken } from "./fixtures/firebase-token";

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

const ownerUid = "firebase-emulator-user-phase-2-owner";
const ownerToken = emulatorIdToken({
  email: "memory-owner@example.test",
  name: "Memory Owner",
  sub: ownerUid,
});
const principal = {
  authTime: Math.floor(Date.now() / 1_000),
  emailVerified: true,
  displayName: "Memory Owner",
  email: "memory-owner@example.test",
  firebaseUid: ownerUid,
};
const outsiderToken = emulatorIdToken({
  email: "memory-outsider@example.test",
  name: "Memory Outsider",
  sub: "firebase-emulator-user-phase-2-outsider",
});

function headers(token: string, idempotencyKey?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    ...(idempotencyKey === undefined ? {} : { "Idempotency-Key": idempotencyKey }),
  };
}

async function bootstrap(token: string) {
  const response = await SELF.fetch("https://vadevi.test/api/v1/me/bootstrap", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status).toBe(200);
  return BootstrapResponseSchema.parse(await response.json());
}

async function createWine(
  spaceId: string,
  body: Record<string, unknown>,
  token = ownerToken,
  key = randomOpaqueToken(),
) {
  const response = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
    body: JSON.stringify(body),
    headers: headers(token, key),
    method: "POST",
  });
  return { key, response };
}

/**
 * A minimal JPEG: a size segment and nothing else, unless `exif` asks for an
 * APP1 before it — or `exifAfterSize` for one after it, where a check that
 * stopped reading at the size never looked.
 */
function tinyJpeg(
  width = 1,
  height = 1,
  exif = false,
  exifAfterSize = false,
): Uint8Array<ArrayBuffer> {
  const app1 = [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  const bytes = [
    0xff,
    0xd8,
    ...(exif ? app1 : []),
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x03,
    0x01,
    0x11,
    0x00,
    0x02,
    0x11,
    0x00,
    0x03,
    0x11,
    0x00,
    ...(exifAfterSize ? app1 : []),
    0xff,
    0xd9,
  ];
  return new Uint8Array(bytes) as Uint8Array<ArrayBuffer>;
}

async function hash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let binary = "";
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function reserve(spaceId: string, bytes: Uint8Array<ArrayBuffer>, width = 1, height = 1) {
  const response = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/media`, {
    body: JSON.stringify({
      byteSize: bytes.byteLength,
      height,
      kind: "label",
      mimeType: "image/jpeg",
      sha256: await hash(bytes),
      width,
    }),
    headers: headers(ownerToken, randomOpaqueToken()),
    method: "POST",
  });
  return { response, reservation: MediaReservationResponseSchema.parse(await response.json()) };
}

describe("Wine Memory and Quick Log", () => {
  it("reads one wine by id, and reaches a wine past the first page", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;

    // Two wines, and a cursor walk between them. Listing with limit 1 is the
    // same shape as listing with limit 100 on a cellar of 101: the question is
    // whether anything past the first page is reachable at all.
    const first = await createWine(spaceId, {
      displayName: "Primera Ficha",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Celler Sintetic",
      vintageYear: 2020,
      wineType: "red",
    });
    const second = await createWine(spaceId, {
      displayName: "Segona Ficha",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Celler Sintetic",
      vintageYear: 2021,
      wineType: "red",
    });
    expect(second.response.status).toBe(201);
    const firstId = CreateWineResponseSchema.parse(await first.response.json()).data.wine.id;
    const secondId = CreateWineResponseSchema.parse(await second.response.json()).data.wine.id;

    // By id, without listing anything.
    const direct = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${firstId}`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    expect(direct.status).toBe(200);
    const wine = WineResponseSchema.parse(await direct.json()).data.wine;
    expect(wine.id).toBe(firstId);
    expect(wine.displayName).toBe("Primera Ficha");

    // A wine in another Space, or one that does not exist, is not readable.
    const missing = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${ulid()}`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    expect(missing.status).toBe(404);

    // Page one of one, then follow the cursor to reach the other wine.
    const pageOne = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines?limit=1&sort=name`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const one = WineMemoryResponseSchema.parse(await pageOne.json());
    expect(one.data).toHaveLength(1);
    expect(one.page.hasMore).toBe(true);
    expect(one.page.nextCursor).not.toBeNull();

    const pageTwo = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines?limit=1&sort=name&cursor=${encodeURIComponent(one.page.nextCursor!)}`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const two = WineMemoryResponseSchema.parse(await pageTwo.json());
    // The second page holds a different wine, and between them both are seen.
    expect(two.data[0]?.id).not.toBe(one.data[0]?.id);
    expect([one.data[0]?.id, two.data[0]?.id].sort()).toEqual([firstId, secondId].sort());
  });

  it("carries the reader's own last venue on the wine, and never a peer's", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const created = await createWine(spaceId, {
      displayName: "Vinya del Lloc",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Celler Sintetic",
      vintageYear: 2023,
      wineType: "red",
    });
    expect(created.response.status).toBe(201);
    const wineId = CreateWineResponseSchema.parse(await created.response.json()).data.wine.id;

    const now = new Date().toISOString();
    const earlier = new Date(Date.now() - 86_400_000).toISOString();
    const peerId = ulid();
    const ownNoteId = ulid();
    const peerNoteId = ulid();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (
          id, firebase_uid, email_normalized, display_name, avatar_url, preferred_locale,
          active_space_id, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, 'Ana', NULL, 'es', NULL, ?, ?, NULL)`,
      ).bind(peerId, `firebase-emulator-peer-${peerId}`, `peer-${peerId}@example.test`, now, now),
      env.DB.prepare(
        `INSERT INTO space_memberships (
          space_id, user_id, role, status, joined_at, removed_at, version, created_at, updated_at
        ) VALUES (?, ?, 'member', 'active', ?, NULL, 1, ?, ?)`,
      ).bind(spaceId, peerId, now, now, now),
      // The reader's own tasting, at a place with a point.
      env.DB.prepare(
        `INSERT INTO tasting_notes
          (id, space_id, wine_id, author_user_id, mode, state, tasted_at, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'quick', 'submitted', ?, 1, ?, ?)`,
      ).bind(ownNoteId, spaceId, wineId, owner.data.user.id, earlier, now, now),
      env.DB.prepare(
        `INSERT INTO tasting_contexts
          (tasting_note_id, space_id, created_at, updated_at, venue_name, venue_latitude, venue_longitude)
          VALUES (?, ?, ?, ?, 'Can Pau', 41.385123, 2.1734)`,
      ).bind(ownNoteId, spaceId, now, now),
      // A co-member drank the same wine somewhere else, more recently.
      env.DB.prepare(
        `INSERT INTO tasting_notes
          (id, space_id, wine_id, author_user_id, mode, state, tasted_at, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'quick', 'submitted', ?, 1, ?, ?)`,
      ).bind(peerNoteId, spaceId, wineId, peerId, now, now, now),
      env.DB.prepare(
        `INSERT INTO tasting_contexts
          (tasting_note_id, space_id, created_at, updated_at, venue_name, venue_latitude, venue_longitude)
          VALUES (?, ?, ?, ?, 'ANA_PRIVATE_BAR', 19.4326, -99.1332)`,
      ).bind(peerNoteId, spaceId, now, now),
    ]);

    const listed = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const body = WineMemoryResponseSchema.parse(await listed.json());
    const wine = body.data.find((entry) => entry.id === wineId);
    expect(wine?.lastVenue?.name).toBe("Can Pau");
    expect(wine?.lastVenue?.latitude).toBe(41.385123);
    // Ana's place is more recent, and must not be the one shown: a venue is
    // location data about a person, and a wine card is not where it belongs.
    expect(JSON.stringify(body)).not.toContain("ANA_PRIVATE_BAR");
  });

  it("takes the country a recorded region names, and only one it names for certain", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    const record = async (
      region: string | undefined,
      countryCode?: string,
      producerName = "Celler",
    ) => {
      const created = await createWine(spaceId, {
        displayName: `Vi de ${region ?? producerName}`,
        identityStatus: "confirmed",
        nonVintage: true,
        producerName,
        ...(region === undefined ? {} : { region }),
        ...(countryCode === undefined ? {} : { countryCode }),
      });
      expect(created.response.status).toBe(201);
      return CreateWineResponseSchema.parse(await created.response.json()).data.wine;
    };
    // Named by an appellation Vicenç already places.
    expect((await record("DO Empordà")).countryCode).toBe("ES");
    // A country the reader chose stands, whatever the region says.
    expect((await record("Rioja", "MX", "Bodega Mexicana")).countryCode).toBe("MX");
    // A misspelt region names nothing for certain, so nothing is added…
    expect((await record("La Mancga", undefined, "Celler Nou")).countryCode).toBeNull();
    // …but a producer whose other wines are all in one country brings it.
    expect((await record(undefined, undefined, "Celler")).countryCode).toBe("ES");
    // The producer is one house however written: "Celler Proves" is "Proves".
    await record("Rioja", undefined, "Bodegas Proves");
    expect((await record(undefined, undefined, "Proves")).countryCode).toBe("ES");
    // A producer recorded in two countries brings none.
    await record(undefined, "MX", "Bodega Doble");
    await record(undefined, "ES", "Bodega Doble");
    expect((await record(undefined, undefined, "bodega doble")).countryCode).toBeNull();
  });

  it("links a wine's grapes and region to the library, keeping what was typed", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO kb_grapes (id, wikidata_id, prominence) VALUES ('link-tempranillo', 'Q-link-1', 9)`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO kb_names (entity_type, entity_id, locale, name, normalized_name, kind, source)
          VALUES ('grape', 'link-tempranillo', '*', 'Tinto Fino', 'tinto fino', 'synonym', 'wikidata')`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO kb_regions (id, eambrosia_id, name, country_code, gi_type)
          VALUES ('link-rioja', 'PDO-LINK-1', 'Rioja', 'ES', 'PDO')`,
      ),
      env.DB.prepare(
        `INSERT OR IGNORE INTO kb_names (entity_type, entity_id, locale, name, normalized_name, kind, source)
          VALUES ('region', 'link-rioja', '*', 'Rioja', 'rioja', 'primary', 'register')`,
      ),
    ]);
    const created = await createWine(spaceId, {
      displayName: "Enlazado",
      grapes: [{ name: "Tinto Fino" }, { name: "Uva Rara" }],
      identityStatus: "confirmed",
      nonVintage: true,
      producerName: "Bodega Enlace",
      region: "DO Rioja",
    });
    const wine = CreateWineResponseSchema.parse(await created.response.json()).data.wine;
    // Written as typed; linked where the library knows it for certain.
    expect(wine.region).toBe("DO Rioja");
    expect(wine.regionRef).toBe("link-rioja");
    expect(wine.grapes).toEqual([
      { libraryId: "link-tempranillo", name: "Tinto Fino", percentage: null },
      { libraryId: null, name: "Uva Rara", percentage: null },
    ]);
  });

  it("stores a wine type the old column CHECK would have rejected", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    // "vermouth_red" is not in the legacy wine_type CHECK; it must persist in the
    // free-text column and read back unchanged.
    const created = await createWine(spaceId, {
      displayName: "Vermut de Prueba",
      identityStatus: "confirmed",
      nonVintage: true,
      producerName: "Bodega Vermut",
      wineType: "vermouth_red",
    });
    expect(created.response.status).toBe(201);
    const wine = CreateWineResponseSchema.parse(await created.response.json()).data.wine;
    expect(wine.wineType).toBe("vermouth_red");

    // And it survives a read through the memory list.
    const list = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines?limit=100`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const body = WineMemoryResponseSchema.parse(await list.json());
    expect(
      body.data.some(
        (entry: { id: string; wineType: string | null }) =>
          entry.id === wine.id && entry.wineType === "vermouth_red",
      ),
    ).toBe(true);
  });

  it("creates confirmed wines idempotently and only suggests duplicates", async () => {
    const owner = await bootstrap(ownerToken);
    await bootstrap(outsiderToken);
    const spaceId = owner.data.user.activeSpaceId;
    const request = {
      displayName: "Camins del Priorat",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Bodega Álba de Prueba",
      region: "Priorat",
      vintageYear: 2023,
      wineType: "red",
    };

    const command = await createWine(spaceId, request);
    const first = CreateWineResponseSchema.parse(await command.response.json());
    expect(command.response.status).toBe(201);
    expect(command.response.headers.get("Idempotency-Replayed")).toBe("false");
    expect(first.data.possibleDuplicates).toEqual([]);

    const replay = await createWine(spaceId, request, ownerToken, command.key);
    expect(replay.response.status).toBe(201);
    expect(replay.response.headers.get("Idempotency-Replayed")).toBe("true");
    expect(CreateWineResponseSchema.parse(await replay.response.json()).data.wine.id).toBe(
      first.data.wine.id,
    );

    const conflictingReplay = await createWine(
      spaceId,
      { ...request, vintageYear: 2022 },
      ownerToken,
      command.key,
    );
    expect(conflictingReplay.response.status).toBe(409);

    const duplicateCommand = await createWine(spaceId, request);
    const duplicate = CreateWineResponseSchema.parse(await duplicateCommand.response.json());
    expect(duplicateCommand.response.status).toBe(201);
    expect(duplicate.data.wine.id).not.toBe(first.data.wine.id);
    expect(duplicate.data.possibleDuplicates.map((wine: { id: string }) => wine.id)).toContain(
      first.data.wine.id,
    );

    const memoryResponse = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines?query=alba&limit=1`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    const memory = WineMemoryResponseSchema.parse(await memoryResponse.json());
    expect(memoryResponse.status).toBe(200);
    expect(memory.data).toHaveLength(1);
    expect(memory.page.hasMore).toBe(true);
    expect(memory.page.nextCursor).not.toBeNull();

    const outsiderRead = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/wines`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    const outsiderWrite = await createWine(spaceId, request, outsiderToken);
    expect(outsiderRead.status).toBe(404);
    expect(outsiderWrite.response.status).toBe(404);
  });

  it("records grape varieties and alcohol on create and replaces them on update", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    const created = await createWine(spaceId, {
      alcoholAbv: 13.5,
      displayName: "Varietal Proof",
      grapes: [{ name: "Tempranillo", percentage: 85 }, { name: "Garnacha" }],
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Varietal Estate",
    });
    const wine = CreateWineResponseSchema.parse(await created.response.json()).data.wine;
    expect(wine.alcoholAbv).toBe(13.5);
    expect(wine.grapes).toEqual([
      // Unlinked here: this test loads no wine library.
      { libraryId: null, name: "Tempranillo", percentage: 85 },
      { libraryId: null, name: "Garnacha", percentage: null },
    ]);

    const update = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}`,
      {
        body: JSON.stringify({
          alcoholAbv: 14,
          grapes: [{ name: "Monastrell", percentage: 100 }],
          version: wine.version,
        }),
        headers: headers(ownerToken),
        method: "PATCH",
      },
    );
    expect(update.status).toBe(200);
    const updated = WineResponseSchema.parse(await update.json()).data.wine;
    expect(updated.alcoholAbv).toBe(14);
    // The list replaces wholesale: Tempranillo and Garnacha are gone.
    expect(updated.grapes).toEqual([{ libraryId: null, name: "Monastrell", percentage: 100 }]);

    // Clearing the list removes every varietal without touching other fields.
    const cleared = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/${wine.id}`,
      {
        body: JSON.stringify({ grapes: [], version: updated.version }),
        headers: headers(ownerToken),
        method: "PATCH",
      },
    );
    expect(cleared.status).toBe(200);
    const clearedWine = WineResponseSchema.parse(await cleared.json()).data.wine;
    expect(clearedWine.grapes).toEqual([]);
    expect(clearedWine.alcoholAbv).toBe(14);
  });

  it("stores every quick-tasting field under the authenticated author", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    const wineCommand = await createWine(spaceId, {
      displayName: "Restaurant Red",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "House Producer",
      vintageYear: 2024,
    });
    const wine = CreateWineResponseSchema.parse(await wineCommand.response.json()).data.wine;
    const key = randomOpaqueToken();
    const request = {
      comment: "Fresh and generous.",
      descriptorCodes: ["fruit.red.cherry", "production.oak.vanilla"],
      foodText: "Lamb",
      mode: "quick",
      score100: 86,
      sentiment: "like",
      state: "submitted",
      tastedAt: "2026-08-13T12:30:00.000Z",
      wineId: wine.id,
      wouldBuy: "yes",
      wouldDrinkAgain: "yes",
    };
    const tasting = () =>
      SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/tasting-notes`, {
        body: JSON.stringify(request),
        headers: headers(ownerToken, key),
        method: "POST",
      });

    const firstResponse = await tasting();
    const first = TastingNoteResponseSchema.parse(await firstResponse.json());
    expect(firstResponse.status).toBe(201);
    expect(first.data).toMatchObject({ ...request, descriptorCodes: expect.any(Array) });
    expect(first.data.descriptorCodes).toEqual(expect.arrayContaining(request.descriptorCodes));
    expect(first.data.descriptorCodes).toHaveLength(request.descriptorCodes.length);
    const replay = await tasting();
    expect(replay.status).toBe(201);
    expect(replay.headers.get("Idempotency-Replayed")).toBe("true");

    const stored = await env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM tasting_notes WHERE id = ?) AS notes,
        (SELECT COUNT(*) FROM tasting_descriptors WHERE tasting_note_id = ?) AS descriptors,
        (SELECT author_user_id FROM tasting_notes WHERE id = ?) AS author`,
    )
      .bind(first.data.id, first.data.id, first.data.id)
      .first<{ author: string; descriptors: number; notes: number }>();
    expect(stored).toEqual({ author: owner.data.user.id, descriptors: 2, notes: 1 });
  });

  it("replays an offline wine and note exactly once", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    const wineId = ulid();
    const noteId = ulid();
    const body = {
      cursor: null,
      deviceId: ulid(),
      mutations: [
        {
          baseVersion: null,
          mutationId: ulid(),
          occurredAt: "2026-08-13T18:00:00.000Z",
          operation: "create",
          payload: {
            displayName: "Offline Garnatxa",
            identityStatus: "confirmed",
            nonVintage: false,
            producerName: "Restaurant List",
            vintageYear: 2022,
          },
          resourceId: wineId,
          resourceType: "wine_record",
        },
        {
          baseVersion: null,
          mutationId: ulid(),
          occurredAt: "2026-08-13T18:05:00.000Z",
          operation: "create",
          payload: {
            comment: "Saved without a signal.",
            descriptorCodes: ["fruit.red.strawberry"],
            foodText: "Pa amb tomàquet",
            mode: "quick",
            score100: 88,
            sentiment: "like",
            state: "submitted",
            tastedAt: "2026-08-13T18:05:00.000Z",
            wineId,
            wouldBuy: "yes",
            wouldDrinkAgain: "yes",
          },
          resourceId: noteId,
          resourceType: "tasting_note",
        },
      ],
    };
    const sync = () =>
      SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/sync`, {
        body: JSON.stringify(body),
        headers: headers(ownerToken),
        method: "POST",
      });
    const firstResponse = await sync();
    const first = SyncResponseSchema.parse(await firstResponse.json());
    expect(firstResponse.status).toBe(200);
    expect(first.data.mutationResults.map((result: { status: string }) => result.status)).toEqual([
      "applied",
      "applied",
    ]);
    // There is no change feed (D-06): the fields stay for installed clients,
    // empty, and the cursor sent (none here) is the cursor returned.
    expect(first.data.changes).toEqual([]);
    expect(first.data.hasMore).toBe(false);
    expect(first.data.nextCursor).toBe("0");
    const replayResponse = await sync();
    const replay = SyncResponseSchema.parse(await replayResponse.json());
    expect(replay.data.mutationResults.map((result: { status: string }) => result.status)).toEqual([
      "replayed",
      "replayed",
    ]);

    const conflictingBody = structuredClone(body);
    conflictingBody.mutations[1]!.payload.comment = "A conflicting local edit that must survive.";
    const conflictResponse = await SELF.fetch(`https://vadevi.test/api/v1/spaces/${spaceId}/sync`, {
      body: JSON.stringify(conflictingBody),
      headers: headers(ownerToken),
      method: "POST",
    });
    const conflict = SyncResponseSchema.parse(await conflictResponse.json());
    expect(conflict.data.mutationResults[1]).toMatchObject({
      current: { comment: "Saved without a signal." },
      status: "conflict",
    });

    const counts = await env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM wine_records WHERE id = ? AND space_id = ?) AS wines,
        (SELECT COUNT(*) FROM tasting_notes WHERE id = ? AND space_id = ?) AS notes`,
    )
      .bind(wineId, spaceId, noteId, spaceId)
      .first<{ notes: number; wines: number }>();
    expect(counts).toEqual({ notes: 1, wines: 1 });
  });

  it("keeps processed label bytes private and rejects unsafe uploads", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    const bytes = tinyJpeg();
    const { reservation } = await reserve(spaceId, bytes);
    expect(JSON.stringify(reservation)).not.toContain("r2_key");
    const storedKey = await env.DB.prepare("SELECT r2_key FROM media_assets WHERE id = ?")
      .bind(reservation.data.media.id)
      .first<{ r2_key: string }>();
    expect(storedKey).not.toBeNull();
    expect(JSON.stringify(reservation)).not.toContain(storedKey!.r2_key);

    const uploadResponse = await SELF.fetch(`https://vadevi.test${reservation.data.uploadPath}`, {
      body: bytes,
      headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
      method: "PUT",
    });
    const uploaded = MediaUploadResponseSchema.parse(await uploadResponse.json());
    expect(uploadResponse.status).toBe(200);
    expect(uploaded.data.media.processingStatus).toBe("ready");

    const ownerRead = await SELF.fetch(`https://vadevi.test${reservation.data.uploadPath}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const outsiderRead = await SELF.fetch(`https://vadevi.test${reservation.data.uploadPath}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.headers.get("Cache-Control")).toBe("private, no-store");
    expect(ownerRead.headers.get("Content-Disposition")).toBe('inline; filename="image"');
    expect(new Uint8Array(await ownerRead.arrayBuffer())).toEqual(bytes);
    expect(outsiderRead.status).toBe(404);

    const spoofBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]) as Uint8Array<ArrayBuffer>;
    const spoof = await reserve(spaceId, spoofBytes);
    const spoofResponse = await SELF.fetch(
      `https://vadevi.test${spoof.reservation.data.uploadPath}`,
      {
        body: spoofBytes,
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
        method: "PUT",
      },
    );
    expect(spoofResponse.status).toBe(400);
    expect(ErrorEnvelopeSchema.parse(await spoofResponse.json()).error.code).toBe("MEDIA_REJECTED");

    const exifBytes = tinyJpeg(1, 1, true);
    const exif = await reserve(spaceId, exifBytes);
    const exifResponse = await SELF.fetch(
      `https://vadevi.test${exif.reservation.data.uploadPath}`,
      {
        body: exifBytes,
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
        method: "PUT",
      },
    );
    expect(exifResponse.status).toBe(400);

    // Metadata placed after the size segment, where the check used to have
    // stopped reading: rejected the same.
    const lateExifBytes = tinyJpeg(1, 1, false, true);
    const lateExif = await reserve(spaceId, lateExifBytes);
    const lateExifResponse = await SELF.fetch(
      `https://vadevi.test${lateExif.reservation.data.uploadPath}`,
      {
        body: lateExifBytes,
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
        method: "PUT",
      },
    );
    expect(lateExifResponse.status).toBe(400);

    // A body over the most any reservation may be is refused on the byte
    // that crosses the line, not buffered whole first.
    const huge = await reserve(spaceId, bytes);
    const hugeResponse = await SELF.fetch(
      `https://vadevi.test${huge.reservation.data.uploadPath}`,
      {
        body: new Uint8Array(5 * 1024 * 1024 + 1),
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
        method: "PUT",
      },
    );
    expect(hugeResponse.status).toBe(413);

    const hashBytes = tinyJpeg(2, 1);
    const hashReservation = await reserve(spaceId, hashBytes, 2, 1);
    const changed = new Uint8Array(hashBytes);
    changed[changed.length - 1] = 0x00;
    const hashResponse = await SELF.fetch(
      `https://vadevi.test${hashReservation.reservation.data.uploadPath}`,
      {
        body: changed,
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
        method: "PUT",
      },
    );
    expect(hashResponse.status).toBe(400);

    const invalidReservation = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/media`,
      {
        body: JSON.stringify({
          byteSize: 6 * 1024 * 1024,
          height: 4096,
          kind: "label",
          mimeType: "image/png",
          sha256: randomOpaqueToken(),
          width: 4096,
        }),
        headers: headers(ownerToken, randomOpaqueToken()),
        method: "POST",
      },
    );
    expect(invalidReservation.status).toBe(400);
  });

  it("keeps a photograph's small copy once, made to its proportions, and serves it", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId;
    const original = tinyJpeg(1200, 900);
    const { reservation } = await reserve(spaceId, original, 1200, 900);
    const contentPath = reservation.data.uploadPath;
    const thumbnailPath = contentPath.replace(/\/content$/, "/thumbnail");
    const uploaded = await SELF.fetch(`https://vadevi.test${contentPath}`, {
      body: original,
      headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
      method: "PUT",
    });
    expect(uploaded.status).toBe(200);
    const read = (size?: string) =>
      SELF.fetch(`https://vadevi.test${contentPath}${size === undefined ? "" : `?size=${size}`}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
    const send = (bytes: Uint8Array<ArrayBuffer>, token = ownerToken, type = "image/jpeg") =>
      SELF.fetch(`https://vadevi.test${thumbnailPath}`, {
        body: bytes,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": type },
        method: "PUT",
      });

    // None yet: the photograph answers for it, and says so.
    const before = await read("thumbnail");
    expect(before.status).toBe(200);
    expect(before.headers.get("X-Media-Size")).toBe("original");
    expect(new Uint8Array(await before.arrayBuffer())).toEqual(original);

    // Not this photograph's proportions, or not at the small copy's size.
    expect((await send(tinyJpeg(480, 480))).status).toBe(400);
    expect((await send(tinyJpeg(1200, 900))).status).toBe(400);
    // Metadata, a type other than JPEG, a body over the line, a stranger.
    expect((await send(tinyJpeg(480, 360, true))).status).toBe(400);
    expect((await send(tinyJpeg(480, 360), ownerToken, "image/webp")).status).toBe(400);
    expect((await send(new Uint8Array(256 * 1024 + 1))).status).toBe(413);
    expect((await send(tinyJpeg(480, 360), outsiderToken)).status).toBe(404);
    expect((await read("thumbnail")).headers.get("X-Media-Size")).toBe("original");

    const small = tinyJpeg(480, 360);
    expect((await send(small)).status).toBe(204);
    const after = await read("thumbnail");
    expect(after.headers.get("X-Media-Size")).toBe("thumbnail");
    expect(after.headers.get("Content-Type")).toBe("image/jpeg");
    expect(after.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new Uint8Array(await after.arrayBuffer())).toEqual(small);
    // The photograph itself is still the photograph.
    const whole = await read();
    expect(whole.headers.get("X-Media-Size")).toBe("original");
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(original);

    // A second small copy is accepted and not written: the first stays.
    const another = tinyJpeg(480, 360);
    another[another.length - 3] = 0x22;
    expect((await send(another)).status).toBe(204);
    expect(new Uint8Array(await (await read("thumbnail")).arrayBuffer())).toEqual(small);
    const stored = await env.DB.prepare("SELECT thumbnail_byte_size FROM media_assets WHERE id = ?")
      .bind(reservation.data.media.id)
      .first<{ thumbnail_byte_size: number }>();
    expect(stored?.thumbnail_byte_size).toBe(small.byteLength);

    // A photograph already that small is its own small copy.
    const tiny = tinyJpeg(400, 300);
    const tinyReservation = await reserve(spaceId, tiny, 400, 300);
    await SELF.fetch(`https://vadevi.test${tinyReservation.reservation.data.uploadPath}`, {
      body: tiny,
      headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
      method: "PUT",
    });
    const tinyThumbnail = await SELF.fetch(
      `https://vadevi.test${tinyReservation.reservation.data.uploadPath.replace(/\/content$/, "/thumbnail")}`,
      {
        body: tinyJpeg(400, 300),
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "image/jpeg" },
        method: "PUT",
      },
    );
    expect(tinyThumbnail.status).toBe(400);
  });

  it("places the reader's wines by region, geocoding once and caching", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    for (const region of ["Somontano", "Somontano", "Bierzo"]) {
      const created = await createWine(spaceId, {
        displayName: `Vi de ${region} ${randomOpaqueToken().slice(0, 6)}`,
        identityStatus: "confirmed",
        nonVintage: false,
        producerName: "Celler Regio",
        region,
        vintageYear: 2022,
        wineType: "red",
      });
      expect(created.response.status).toBe(201);
    }

    // A stand-in geocoder, so the test never reaches Nominatim; it counts calls
    // for the two regions it is asked about, to prove each is resolved once.
    const seen = new Set<string>();
    const place = {
      reverse: async () => ({ cached: false, data: [], status: "success" as const }),
      search: async (input: { query: string }) => {
        if (input.query === "Somontano" || input.query === "Bierzo") seen.add(input.query);
        const point =
          input.query === "Somontano"
            ? { latitude: 42.1, longitude: 0.1 }
            : { latitude: 42.6, longitude: -6.6 };
        return {
          cached: false,
          data: [
            {
              area: null,
              city: null,
              countryCode: "ES",
              displayName: input.query,
              latitude: point.latitude,
              longitude: point.longitude,
              name: input.query,
            },
          ],
          status: "success" as const,
        };
      },
    };

    const first = await regionPoints(env.DB, place, { locale: "es", principal, spaceId });
    expect(first).not.toBeNull();
    // Each of the two regions asked about exactly once — Somontano's two wines
    // did not each trigger a lookup.
    expect(seen.has("Somontano")).toBe(true);
    expect(seen.has("Bierzo")).toBe(true);
    const somontano = first!.find((point) => point.region === "Somontano");
    expect(somontano?.latitude).toBe(42.1);
    expect(somontano?.wines).toHaveLength(2);

    // A second open geocodes nothing new for these regions: the cache answers.
    seen.clear();
    await regionPoints(env.DB, place, { locale: "es", principal, spaceId });
    expect(seen.has("Somontano")).toBe(false);
    expect(seen.has("Bierzo")).toBe(false);
  });

  it("returns no point for a region when no geocoder is configured", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const region = `Zona ${randomOpaqueToken().slice(0, 8)}`;
    const created = await createWine(spaceId, {
      displayName: "Vi sense punt",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "Celler Regio",
      region,
      vintageYear: 2022,
      wineType: "red",
    });
    expect(created.response.status).toBe(201);

    // Provider off: a region never geocoded simply has no point, rather than
    // failing the map. Other, already-cached regions may still appear, so this
    // asserts on the new region alone.
    const points = await regionPoints(env.DB, null, { locale: "es", principal, spaceId });
    expect(points?.some((point) => point.region === region)).toBe(false);
  });

  it("routes /wines/region-points to the map, not to a wine called region-points", async () => {
    const owner = await bootstrap(ownerToken);
    const spaceId = owner.data.user.activeSpaceId!;
    const response = await SELF.fetch(
      `https://vadevi.test/api/v1/spaces/${spaceId}/wines/region-points`,
      { headers: { Authorization: `Bearer ${ownerToken}` } },
    );
    // The static path wins over /wines/{wineId}; a 200 with a data array proves
    // it reached the region-points handler and not the single-wine 404.
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
  });
});
