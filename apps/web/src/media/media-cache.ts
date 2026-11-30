import Dexie from "dexie";

import { type CachedMedia, offlineDatabase } from "../offline/database";

/**
 * The photographs a reader has seen, kept on this device (P-03).
 *
 * A photograph never changes under its id — a new one is a new id — so what
 * is kept is never stale: a card shows it at once, online or not, and asks
 * nobody. Kept per reader, and emptied with the rest of the reader's data
 * when they sign out (`clearOfflineDataForUser`). The reader's share is
 * bounded: past `mediaCacheMaxBytes`, the photographs looked at longest ago
 * go first.
 */
export const mediaCacheMaxBytes = 40 * 1024 * 1024;

/** How stale «looked at» may get before it is written again: not every look. */
const touchAfter = 60 * 60_000;

export type MediaSize = CachedMedia["size"];

function cacheId(userId: string, spaceId: string, mediaId: string, size: MediaSize): string {
  return `${userId}:${spaceId}:${mediaId}:${size}`;
}

export async function readCachedMedia(
  userId: string,
  spaceId: string,
  mediaId: string,
  size: MediaSize,
  now = Date.now(),
): Promise<Blob | null> {
  const entry = await offlineDatabase.media.get(cacheId(userId, spaceId, mediaId, size));
  if (entry === undefined) return null;
  if (now - entry.usedAt > touchAfter) {
    void offlineDatabase.media.update(entry.id, { usedAt: now }).catch(() => undefined);
  }
  return entry.blob;
}

/**
 * Which entries go so the rest fit: the most recently looked at are kept
 * until the next would cross the line, and everything older goes with it —
 * so one large photograph never leaves the older small ones it pushed out of
 * order.
 */
export function entriesToEvict(
  entries: readonly Pick<CachedMedia, "byteSize" | "id" | "usedAt">[],
  maxBytes: number,
): string[] {
  const newestFirst = [...entries].sort((a, b) => b.usedAt - a.usedAt);
  let total = 0;
  const evicted: string[] = [];
  for (const entry of newestFirst) {
    if (evicted.length > 0 || total + entry.byteSize > maxBytes) {
      evicted.push(entry.id);
      continue;
    }
    total += entry.byteSize;
  }
  return evicted;
}

export async function cacheMedia(
  userId: string,
  spaceId: string,
  mediaId: string,
  size: MediaSize,
  blob: Blob,
  now = Date.now(),
): Promise<void> {
  await offlineDatabase.media.put({
    blob,
    byteSize: blob.size,
    id: cacheId(userId, spaceId, mediaId, size),
    mediaId,
    size,
    spaceId,
    usedAt: now,
    userId,
  });
  const entries = await offlineDatabase.media
    .where("[userId+usedAt]")
    .between([userId, Dexie.minKey], [userId, Dexie.maxKey])
    .toArray();
  const evicted = entriesToEvict(entries, mediaCacheMaxBytes);
  if (evicted.length > 0) await offlineDatabase.media.bulkDelete(evicted);
}
