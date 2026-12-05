import {
  AddSessionWinesRequestSchema,
  CreateTastingSessionRequestSchema,
  DeepTastingRequestSchema,
  ReorderSessionWinesRequestSchema,
  UpdateDeepTastingRequestSchema,
  type BootstrapResponse,
  type DeepTastingRequest,
  type SyncMutation,
  type UpdateDeepTastingRequest,
  type WineSummary,
} from "@vadevi/contracts";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuth } from "../auth/AuthContext";
import { recleanEncodedImage } from "../media/image";
import { createIdempotencyKey, idempotencyKeyForMutation } from "../security/idempotency";
import { createUlid } from "../security/ulid";
import {
  ApiError,
  getWineMemory,
  identifyWine,
  reserveMedia,
  syncSpace,
  uploadMedia,
} from "../services/api";
import { useSession } from "../session/SessionContext";
import {
  clearOfflineDataForUser,
  offlineDatabase,
  partitionId,
  purgeUnavailableSpaces,
  type LocalMedia,
  type QueuedMutation,
  type QuickLogDraft,
} from "./database";
import { OfflineSyncContext, type SyncStatus } from "./OfflineSyncContext";
import { memoryChangedEvent, sessionsChangedEvent } from "./events";
import { inOneTabAtATime } from "./one-tab";
import {
  cacheSessionDetail,
  cacheSessionList,
  storeSyncedDeepNote,
} from "./sessions-and-deep-notes";

/** The most wines a device keeps for offline use, and how often an idle one asks again. */
const offlineWineCeiling = 2_000;
const refreshInterval = 5 * 60_000;

/**
 * When this device's copy of a Space was last refreshed, by whichever tab
 * (P-10): kept with the sync metadata every tab reads, so the few minutes a
 * copy is good for are counted once for all of them.
 */
async function markRefreshed(userId: string, spaceId: string): Promise<void> {
  const id = partitionId(userId, spaceId);
  await offlineDatabase.transaction("rw", offlineDatabase.syncMetadata, async () => {
    const current = await offlineDatabase.syncMetadata.get(id);
    await offlineDatabase.syncMetadata.put({
      ...(current ?? { cursor: null, deviceId: createUlid(), id, spaceId, userId }),
      refreshedAt: Date.now(),
    });
  });
}

function asSyncMutation(mutation: QueuedMutation): SyncMutation {
  return {
    baseVersion: null,
    mutationId: mutation.id,
    occurredAt: mutation.occurredAt,
    operation: "create",
    payload: mutation.payload,
    resourceId: mutation.resourceId,
    resourceType: mutation.resourceType,
  } as SyncMutation;
}

/**
 * The photograph a queued write is carrying, cleaned if it needs it.
 *
 * The queue replays bytes rather than re-encoding them, so anything captured
 * before the metadata strip existed still carries the segment the server
 * refuses and could never have been accepted on any attempt. Cleaning it here
 * is what lets those writes finish by themselves instead of asking someone to
 * find and re-take a photograph they took weeks ago.
 *
 * Cleaning changes the bytes, so the digest and size the reservation was made
 * with no longer describe them. Replaying an idempotency key with a different
 * body is a conflict by design, so the cleaned bytes get a key of their own.
 */
async function healMedia(
  mutation: QueuedMutation & { localMedia: LocalMedia },
): Promise<LocalMedia> {
  const recleaned = await recleanEncodedImage(mutation.localMedia.blob);
  if (recleaned === null) return mutation.localMedia;
  const healed: LocalMedia = {
    ...mutation.localMedia,
    ...recleaned,
    idempotencyKey: createIdempotencyKey(),
  };
  // Kept, so a later failure does not repeat the work or mint a second key.
  await offlineDatabase.mutations.put({ ...mutation, localMedia: healed });
  return healed;
}

function isSyncMutation(mutation: QueuedMutation): boolean {
  return (
    mutation.operation === "create" &&
    (mutation.resourceType === "wine_record" || mutation.resourceType === "tasting_note")
  );
}

/**
 * The form holds the whole note, so an update is the whole note: every
 * clearable field the draft no longer has is sent as null, and the record
 * clears it. Sent as omitted — as it used to be — the server kept the old
 * value, and a score taken back or a paragraph deleted came back on reload.
 */
function deepUpdateRequest(request: DeepTastingRequest, version: number): UpdateDeepTastingRequest {
  const immutable = new Set(["clientId", "mode", "sessionWineId", "state", "wineId"]);
  const whole = new Set(["context", "descriptors", "tastedAt", "version"]);
  const fields = Object.fromEntries(Object.entries(request).filter(([key]) => !immutable.has(key)));
  for (const key of Object.keys(UpdateDeepTastingRequestSchema.shape)) {
    if (!whole.has(key) && !(key in fields)) fields[key] = null;
  }
  return UpdateDeepTastingRequestSchema.parse({ ...fields, version });
}

export function OfflineSyncProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const [status, setStatus] = useState<SyncStatus>(navigator.onLine ? "idle" : "offline");
  const [pendingCount, setPendingCount] = useState(0);
  const flushing = useRef(new Set<string>());
  /** The Spaces this tab has refreshed since it started (see `flush`). */
  const refreshedSinceStart = useRef(new Set<string>());
  const userId = user?.uid ?? "";
  const activeSpaceId = bootstrap.data.user.activeSpaceId;
  const allowedSpaceIds = useMemo(
    () =>
      bootstrap.data.spaces.map((space: BootstrapResponse["data"]["spaces"][number]) => space.id),
    [bootstrap.data.spaces],
  );

  const refreshStatus = useCallback(async () => {
    if (userId.length === 0) return;
    const mutations = await offlineDatabase.mutations.where("userId").equals(userId).toArray();
    setPendingCount(mutations.length);
    if (!navigator.onLine) setStatus("offline");
    else if (mutations.some((mutation) => mutation.state === "needs_attention")) {
      setStatus("needs_attention");
    } else if (mutations.length > 0) setStatus("saved");
    else setStatus("synced");
  }, [userId]);

  const refreshMemory = useCallback(
    async (spaceId: string) => {
      if (user === null) return;
      // Every page before anything is written: a failure half way keeps the
      // copy this device already has, and a Space past the ceiling keeps what
      // it held rather than losing the wines beyond it.
      const wines: WineSummary[] = [];
      let cursor: string | null = null;
      do {
        const response: Awaited<ReturnType<typeof getWineMemory>> = await getWineMemory(
          user,
          spaceId,
          { limit: 100, ...(cursor === null ? {} : { cursor }) },
        );
        wines.push(...response.data);
        cursor = response.page.nextCursor;
      } while (cursor !== null && wines.length < offlineWineCeiling);
      const prefix = partitionId(user.uid, spaceId);
      await offlineDatabase.transaction("rw", offlineDatabase.snapshots, async () => {
        if (cursor === null) {
          const current = new Set(wines.map((wine) => `${prefix}:${wine.id}`));
          const existing = await offlineDatabase.snapshots
            .where("[userId+spaceId]")
            .equals([user.uid, spaceId])
            .primaryKeys();
          await offlineDatabase.snapshots.bulkDelete(
            existing.filter((id) => !current.has(String(id))),
          );
        }
        await offlineDatabase.snapshots.bulkPut(
          wines.map((wine: WineSummary) => ({
            id: `${prefix}:${wine.id}`,
            spaceId,
            updatedAt: new Date().toISOString(),
            userId: user.uid,
            wine,
          })),
        );
      });
      globalThis.dispatchEvent(new CustomEvent(memoryChangedEvent, { detail: { spaceId } }));
    },
    [user],
  );

  const refreshSessions = useCallback(
    async (spaceId: string) => {
      if (user === null) return;
      // Session clients load on demand so their schemas stay out of the
      // initial bundle while offline replay keeps working.
      const { listTastingSessions } = await import("../services/tasting");
      const response = await listTastingSessions(user, spaceId);
      await cacheSessionList(user.uid, spaceId, response.data);
    },
    [user],
  );

  const applyDirectMutation = useCallback(
    async (mutation: QueuedMutation) => {
      if (user === null) return;
      const idempotencyKey = await idempotencyKeyForMutation(mutation.id);
      const {
        addTastingSessionWines,
        createDeepTastingNote,
        createTastingSession,
        reorderTastingSessionWines,
        submitDeepTastingNote,
        updateDeepTastingNote,
      } = await import("../services/tasting");
      if (mutation.resourceType === "tasting_session") {
        await createTastingSession(
          user,
          mutation.spaceId,
          CreateTastingSessionRequestSchema.parse(mutation.payload),
          idempotencyKey,
        );
        return;
      }
      if (mutation.resourceType === "session_wines") {
        const detail = await addTastingSessionWines(
          user,
          mutation.spaceId,
          mutation.resourceId,
          AddSessionWinesRequestSchema.parse(mutation.payload),
          idempotencyKey,
        );
        await cacheSessionDetail(user.uid, mutation.spaceId, detail);
        return;
      }
      if (mutation.resourceType === "session_order") {
        const request = ReorderSessionWinesRequestSchema.parse(mutation.payload);
        const detail = await reorderTastingSessionWines(
          user,
          mutation.spaceId,
          mutation.resourceId,
          request.orderedSessionWineIds,
        );
        await cacheSessionDetail(user.uid, mutation.spaceId, detail);
        return;
      }
      if (mutation.resourceType === "deep_tasting_note") {
        const request = DeepTastingRequestSchema.parse(mutation.payload.request);
        const submit = mutation.payload.submit === true;
        const note =
          mutation.baseVersion === undefined
            ? await createDeepTastingNote(
                user,
                mutation.spaceId,
                { ...request, state: submit ? "submitted" : "draft" },
                idempotencyKey,
              )
            : await updateDeepTastingNote(
                user,
                mutation.spaceId,
                mutation.resourceId,
                deepUpdateRequest(request, mutation.baseVersion),
              );
        const synced =
          submit && note.state === "draft"
            ? await submitDeepTastingNote(user, mutation.spaceId, note.id, note.version)
            : note;
        await storeSyncedDeepNote(user.uid, mutation.spaceId, synced);
      }
    },
    [user],
  );

  const flush = useCallback(
    async (requestedSpaceId?: string) => {
      const spaceId = requestedSpaceId ?? activeSpaceId;
      if (user === null || !navigator.onLine || flushing.current.has(spaceId)) {
        await refreshStatus();
        return;
      }
      flushing.current.add(spaceId);
      // Whether a batch left more behind: the queue drains fifty at a time, and
      // used to stop after the first fifty until the next reconnect or tab
      // switch — a long evening offline was synced by halves.
      let more = false;
      const drain = async () => {
        setStatus("syncing");
        try {
          const mutations = await offlineDatabase.mutations
            .where("[userId+spaceId]")
            .equals([user.uid, spaceId])
            .filter((mutation) => mutation.state === "queued" || mutation.state === "syncing")
            .sortBy("occurredAt");
          if (mutations.length === 0) {
            // Nothing of ours to send: every tab switch lands here, and the copy
            // on this device is good for a few minutes — whichever tab refreshed
            // it, since they share it (P-10): the time is kept with the device's
            // copy, not in this tab's memory. A tab that starts refreshes it
            // anyway: a wine added elsewhere a minute ago must be in the copy
            // the tasting reads its type from, and a reload is how one asks.
            const stored = await offlineDatabase.syncMetadata.get(partitionId(user.uid, spaceId));
            if (
              !refreshedSinceStart.current.has(spaceId) ||
              Date.now() - (stored?.refreshedAt ?? 0) >= refreshInterval
            ) {
              await Promise.all([refreshMemory(spaceId), refreshSessions(spaceId)]);
              await markRefreshed(user.uid, spaceId);
              refreshedSinceStart.current.add(spaceId);
            }
            setStatus("synced");
            return;
          }

          const batch = mutations.slice(0, 50);
          // Mutations this pass must not send. A photograph the server will never
          // accept used to throw straight out of this loop, which reset the whole
          // batch to queued and left it to be retried identically for ever —
          // silently, and taking every later write down with it.
          const held = new Set<string>();
          for (const mutation of batch) {
            if (mutation.resourceType !== "wine_record" || mutation.localMedia === undefined)
              continue;
            try {
              const media = await healMedia({ ...mutation, localMedia: mutation.localMedia });
              const reservation = await reserveMedia(
                user,
                spaceId,
                {
                  byteSize: media.byteSize,
                  height: media.height,
                  kind: "label",
                  mimeType: media.mimeType,
                  sha256: media.sha256,
                  width: media.width,
                },
                media.idempotencyKey,
              );
              const mediaId = await uploadMedia(user, reservation.data.uploadPath, media.blob);
              mutation.payload = { ...mutation.payload, mediaId };
              delete mutation.localMedia;
              await offlineDatabase.mutations.put(mutation);
              void identifyWine(user, spaceId, {
                locale: bootstrap.data.user.preferredLocale,
                mediaId,
              }).catch(() => undefined);
            } catch (error) {
              // A refusal is the client's to fix and will not come good on its
              // own; anything else is the network or the server, and retrying is
              // the right response to that.
              if (!(error instanceof ApiError) || error.status >= 500) throw error;
              // The note belongs to this wine and names it by an id the server
              // has never seen, so it travels with it or not at all.
              const family = [
                mutation,
                ...batch.filter(
                  (candidate) =>
                    candidate.resourceType === "tasting_note" &&
                    candidate.payload.wineId === mutation.resourceId,
                ),
              ];
              for (const member of family) held.add(member.id);
              await offlineDatabase.mutations.bulkPut(
                family.map((member) => ({
                  ...member,
                  lastError: error.code,
                  state: "needs_attention" as const,
                })),
              );
              await offlineDatabase.conflicts.put({
                id: mutation.id,
                localPayload: mutation.payload,
                resourceId: mutation.resourceId,
                resourceType: mutation.resourceType,
                spaceId,
                userId: user.uid,
              });
            }
          }
          const ready = batch.filter((mutation) => !held.has(mutation.id));

          await offlineDatabase.mutations.bulkPut(
            ready.map((mutation) => ({ ...mutation, state: "syncing" as const })),
          );
          const metadataId = partitionId(user.uid, spaceId);
          const metadata = (await offlineDatabase.syncMetadata.get(metadataId)) ?? {
            cursor: null,
            deviceId: createUlid(),
            id: metadataId,
            spaceId,
            userId: user.uid,
          };
          const throughSync = ready.filter(isSyncMutation);
          const response = await syncSpace(user, spaceId, {
            cursor: metadata.cursor,
            deviceId: metadata.deviceId,
            mutations: throughSync.map(asSyncMutation),
          });
          for (const result of response.data.mutationResults) {
            const mutation = throughSync.find((candidate) => candidate.id === result.mutationId);
            if (mutation === undefined) continue;
            if (result.status === "applied" || result.status === "replayed") {
              await offlineDatabase.mutations.delete(mutation.id);
            } else {
              await offlineDatabase.mutations.put({
                ...mutation,
                lastError: result.code ?? "SYNC_REJECTED",
                state: "needs_attention",
              });
              await offlineDatabase.conflicts.put({
                id: mutation.id,
                localPayload: mutation.payload,
                resourceId: mutation.resourceId,
                resourceType: mutation.resourceType,
                serverPayload: result.current,
                spaceId,
                userId: user.uid,
              });
            }
          }
          for (const mutation of ready.filter((candidate) => !isSyncMutation(candidate))) {
            try {
              await applyDirectMutation(mutation);
              await offlineDatabase.mutations.delete(mutation.id);
            } catch (error) {
              if (!(error instanceof ApiError) || error.status >= 500) throw error;
              await offlineDatabase.mutations.put({
                ...mutation,
                lastError: error.code,
                state: "needs_attention",
              });
              await offlineDatabase.conflicts.put({
                id: mutation.id,
                localPayload: mutation.payload,
                resourceId: mutation.resourceId,
                resourceType: mutation.resourceType,
                ...(error.details?.current === undefined
                  ? {}
                  : { serverPayload: error.details.current }),
                spaceId,
                userId: user.uid,
              });
            }
          }
          await offlineDatabase.syncMetadata.put({
            ...metadata,
            cursor: response.data.nextCursor,
          });
          await Promise.all([refreshMemory(spaceId), refreshSessions(spaceId)]);
          await markRefreshed(user.uid, spaceId);
          refreshedSinceStart.current.add(spaceId);
          globalThis.dispatchEvent(new CustomEvent(sessionsChangedEvent, { detail: { spaceId } }));
          more = mutations.length > batch.length;
        } catch {
          const syncing = await offlineDatabase.mutations
            .where("[userId+spaceId]")
            .equals([user.uid, spaceId])
            .filter((mutation) => mutation.state === "syncing")
            .toArray();
          await offlineDatabase.mutations.bulkPut(
            syncing.map((mutation) => ({ ...mutation, state: "queued" as const })),
          );
        }
      };
      try {
        // One tab syncs for all of them; one that finds another at it leaves
        // the work to that one (P-10). Per reader and Space, like the queue.
        await inOneTabAtATime(`vadevi-sync:${user.uid}:${spaceId}`, drain);
      } finally {
        flushing.current.delete(spaceId);
        await refreshStatus();
        // Every batch resolves its fifty one way or another, so this ends.
        if (more && navigator.onLine) void flush(spaceId);
      }
    },
    [
      activeSpaceId,
      applyDirectMutation,
      bootstrap.data.user.preferredLocale,
      refreshMemory,
      refreshSessions,
      refreshStatus,
      user,
    ],
  );

  const queueDraft = useCallback(
    async (draft: QuickLogDraft) => {
      const now = new Date().toISOString();
      const wineMutation: QueuedMutation = {
        id: draft.wineMutationId,
        occurredAt: now,
        operation: "create",
        payload: draft.winePayload,
        resourceId: draft.wineId,
        resourceType: "wine_record",
        spaceId: draft.spaceId,
        state: "queued",
        userId: draft.userId,
        ...(draft.photo === undefined ? {} : { localMedia: draft.photo }),
      };
      const mutations: QueuedMutation[] = [wineMutation];
      if (draft.includeNote) {
        mutations.push({
          id: draft.noteMutationId,
          // The wine is the note's parent resource. Keep their replay order
          // deterministic even when Dexie sorts records with identical clocks.
          occurredAt: new Date(Date.parse(now) + 1).toISOString(),
          operation: "create",
          payload: { ...draft.notePayload, wineId: draft.wineId },
          resourceId: draft.noteId,
          resourceType: "tasting_note",
          spaceId: draft.spaceId,
          state: "queued",
          userId: draft.userId,
        });
      }
      // Logging a wine into an event: the wine's id is chosen on this device, so
      // the link can be queued alongside the wine itself and replayed after it,
      // offline included.
      if (draft.eventSessionId !== undefined) {
        mutations.push({
          id: `${draft.wineMutationId}-event`,
          occurredAt: new Date(Date.parse(now) + 2).toISOString(),
          operation: "create",
          payload: { entries: [{ wineId: draft.wineId }] },
          resourceId: draft.eventSessionId,
          resourceType: "session_wines",
          spaceId: draft.spaceId,
          state: "queued",
          userId: draft.userId,
        });
      }
      await offlineDatabase.transaction(
        "rw",
        offlineDatabase.drafts,
        offlineDatabase.mutations,
        async () => {
          await offlineDatabase.mutations.bulkPut(mutations);
          await offlineDatabase.drafts.delete(draft.id);
        },
      );
      setStatus(navigator.onLine ? "saved" : "offline");
      await refreshStatus();
      if (navigator.onLine) void flush(draft.spaceId);
    },
    [flush, refreshStatus],
  );

  const clearOfflineData = useCallback(async () => {
    if (user === null) return;
    await clearOfflineDataForUser(user.uid);
    await refreshStatus();
  }, [refreshStatus, user]);

  useEffect(() => {
    if (userId.length === 0) return;
    void purgeUnavailableSpaces(userId, allowedSpaceIds).then(refreshStatus);
  }, [allowedSpaceIds, refreshStatus, userId]);

  useEffect(() => {
    const online = () => void flush();
    const offline = () => setStatus("offline");
    const visible = () => {
      if (document.visibilityState === "visible") void flush();
    };
    globalThis.addEventListener("online", online);
    globalThis.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visible);
    if (navigator.onLine) queueMicrotask(() => void flush());
    return () => {
      globalThis.removeEventListener("online", online);
      globalThis.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [flush]);

  const value = useMemo(
    () => ({ clearOfflineData, flush, pendingCount, queueDraft, refreshStatus, status }),
    [clearOfflineData, flush, pendingCount, queueDraft, refreshStatus, status],
  );
  return <OfflineSyncContext.Provider value={value}>{children}</OfflineSyncContext.Provider>;
}
