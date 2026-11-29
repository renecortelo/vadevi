import { QueryClient } from "@tanstack/react-query";

/**
 * The app's one cache of what the server said (P-04).
 *
 * A screen opened again within half a minute is drawn from it at once and not
 * asked for again; after that it is shown from the cache while it is asked
 * for anew. Library data — the same for every reader, changed only by a new
 * build of the library — asks for an hour (`libraryStaleTime`).
 *
 * Two rules keep it honest:
 *
 * - Any write the reader makes (`afterWrite`, called by the API client on
 *   every successful request that is not a read) marks everything stale that
 *   a write can change, so the next look asks again. The library, the
 *   deployment's health and the bootstrap are left alone: no write of the
 *   reader's changes the first two, and every write that changes the
 *   bootstrap puts the new one in the cache itself.
 * - A different reader never sees the last one's answers: the cache is
 *   emptied when the signed-in account changes or signs out (`AuthProvider`).
 */
export const libraryStaleTime = 60 * 60_000;
export const defaultStaleTime = 30_000;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: 10 * 60_000,
        // Asked even when the browser says it is offline. The default holds a
        // query until the connection is back, and a screen then said «loading»
        // for as long as the reader stayed offline — where before it said the
        // server could not be reached, or showed the device's copy.
        networkMode: "always",
        refetchOnWindowFocus: false,
        staleTime: defaultStaleTime,
      },
    },
  });
}

export const queryClient = createQueryClient();

/** Keys whose answers no write of the reader's changes. */
const unaffectedByWrites = new Set([
  "bootstrap",
  "invitation-preview",
  "library",
  "library-grape-names",
  "library-region-names",
  "runtime",
  "winery-list",
]);

export function afterWrite(client: QueryClient = queryClient): void {
  void client.invalidateQueries({
    predicate: (query) => !unaffectedByWrites.has(String(query.queryKey[0])),
  });
}

/**
 * Whether the cache must be emptied when the signed-in account goes from
 * `previous` to `next` (uids; null when nobody is): whenever someone was
 * signed in and that is no longer who is. A first sign-in keeps it — there is
 * nobody's to forget.
 */
export function readerChanged(previous: string | null, next: string | null): boolean {
  return previous !== null && previous !== next;
}
