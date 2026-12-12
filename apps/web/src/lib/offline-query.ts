import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { defaultStaleTime } from "./query-client";

/**
 * A screen of the Space's that keeps a copy on this device (P-04): the
 * cellar, the wishlist, the tastings, a tasting, the memory.
 *
 * Read through the app's cache, so coming back to the screen shows what it
 * showed at once, loaded pages and all, instead of a blank list asked for
 * again. What the cache holds says where it came from: the server's answer, or
 * the device's copy standing in for it — with no connection, or when the
 * server did not answer. A copy is never kept as if it were the answer: the
 * next look asks the server again.
 */
export interface ServerOrCopy<T> {
  value: T;
  /** Read from the device's copy, not the server. */
  fromCopy: boolean;
  /** The server was asked and did not answer. */
  failed: boolean;
}

export interface ServerOrCopySources<T> {
  /** The server's answer. */
  ask: (signal: AbortSignal) => Promise<T>;
  /** The device's copy, or what the screen shows when there is none. */
  copy: () => Promise<T>;
  /** Keeps the server's answer as the device's copy. */
  keep?: (value: T) => Promise<unknown>;
  /**
   * The server does not have it yet: the write that creates it is still queued
   * on this device. Asking would only earn a 404 the browser logs as an error
   * (P32, R-14), so the copy answers, as it does offline.
   */
  pending?: () => Promise<boolean>;
}

export async function serverOrCopy<T>(
  sources: ServerOrCopySources<T>,
  signal: AbortSignal,
  online = navigator.onLine,
): Promise<ServerOrCopy<T>> {
  if (!online || (await sources.pending?.().catch(() => false)) === true) {
    return { failed: false, fromCopy: true, value: await sources.copy() };
  }
  let value: T;
  try {
    value = await sources.ask(signal);
  } catch (error) {
    // An abort is this read giving way to the next, not the network failing:
    // the copy must not answer for it.
    if (signal.aborted) throw error;
    return { failed: true, fromCopy: true, value: await sources.copy() };
  }
  // The answer stands even when the device cannot keep it.
  await sources.keep?.(value).catch(() => undefined);
  return { failed: false, fromCopy: false, value };
}

/** Fresh for the usual half minute when it is the server's; a copy, never. */
export function serverOrCopyStaleTime(data: ServerOrCopy<unknown> | undefined): number {
  return data?.fromCopy === true ? 0 : defaultStaleTime;
}

export interface ServerOrCopyOptions {
  enabled?: boolean;
  /**
   * While a new key's answer is on its way, the last one stays on screen when
   * this says its key is close enough — the same list under other filters,
   * never another Space's.
   */
  keepPreviousWhile?: (previousKey: QueryKey) => boolean;
}

export function useServerOrCopy<T>(
  queryKey: QueryKey,
  sources: ServerOrCopySources<T>,
  { enabled = true, keepPreviousWhile }: ServerOrCopyOptions = {},
) {
  return useQuery<ServerOrCopy<T>, Error, ServerOrCopy<T>, QueryKey>({
    enabled,
    placeholderData: (previous, previousQuery) =>
      keepPreviousWhile !== undefined &&
      previousQuery !== undefined &&
      keepPreviousWhile(previousQuery.queryKey)
        ? previous
        : undefined,
    queryFn: ({ signal }) => serverOrCopy(sources, signal),
    queryKey,
    staleTime: (query) => serverOrCopyStaleTime(query.state.data),
  });
}

/**
 * The next page of a cached list, appended in the cache — so it is still
 * there when the reader comes back. A list read again while the page was on
 * its way has moved on, and the page is dropped rather than added to a list
 * it no longer follows.
 */
export function useNextPage<T>(queryKey: QueryKey) {
  const client = useQueryClient();
  const [loading, setLoading] = useState(false);
  const nextPage = useCallback(
    async <Page>(fetchPage: () => Promise<Page>, merge: (current: T, page: Page) => T) => {
      if (loading) return;
      const askedOf = client.getQueryState(queryKey)?.dataUpdatedAt;
      setLoading(true);
      try {
        const page = await fetchPage();
        if (client.getQueryState(queryKey)?.dataUpdatedAt !== askedOf) return;
        client.setQueryData<ServerOrCopy<T>>(queryKey, (current) =>
          current === undefined ? current : { ...current, value: merge(current.value, page) },
        );
      } catch {
        // What is on screen stays; the button is there for another try.
      } finally {
        setLoading(false);
      }
    },
    [client, loading, queryKey],
  );
  return { loading, nextPage };
}

/**
 * The device's copy put on screen in place of what the cache holds — after a
 * change saved on this device first, or the copy refreshed by the sync — and
 * kept there for when the reader comes back.
 *
 * Not while the server is being asked, unless the change is the reader's own
 * (`always`): keeping the answer as the copy announces a change too, and the
 * copy would otherwise race the answer it was made from — and win or lose by
 * chance.
 */
export function useShowCopy<T>(queryKey: QueryKey) {
  const client = useQueryClient();
  return useCallback(
    async (readCopy: () => Promise<T | undefined>, fromCopy: boolean, always = false) => {
      // Asked when the change is announced: by the time the copy is read, the
      // answer may already be in.
      if (!always && client.isFetching({ exact: true, queryKey }) > 0) return;
      const value = await readCopy();
      if (value === undefined) return;
      client.setQueryData<ServerOrCopy<T>>(queryKey, { failed: false, fromCopy, value });
    },
    [client, queryKey],
  );
}

/**
 * After a change made on the screen: the list asked for again, and waited
 * for. The write already marked it stale (`afterWrite`); this joins that read
 * rather than starting a second.
 */
export function useRefresh(queryKey: QueryKey) {
  const client = useQueryClient();
  return useCallback(
    () => client.invalidateQueries({ exact: true, queryKey }, { cancelRefetch: false }),
    [client, queryKey],
  );
}
