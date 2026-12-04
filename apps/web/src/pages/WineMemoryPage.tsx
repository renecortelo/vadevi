import type { RegionPointsResponse, TastingSessionResponse, WineSummary } from "@vadevi/contracts";
import {
  compareListedWines,
  type WineListFilters,
  type WineListSort,
  wineListMatcher,
} from "@vadevi/domain/wine-filters";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";

import type { MapPoint } from "../components/PointsMap";
import { PointsMap } from "../components/PointsMap";
import { SheetPointsMap } from "../library/SheetPointsMap";
import { PrivateWineImage } from "../components/PrivateWineImage";
import { TastingHistory } from "../components/TastingHistory";
const TileMap = lazy(() =>
  import("../components/TileMap").then((module) => ({ default: module.TileMap })),
);
import { countryOptionsFor } from "../components/country-options";
import { useAuth } from "../auth/AuthContext";
import { offlineDatabase, type SyncConflict } from "../offline/database";
import { memoryChangedEvent, sessionsChangedEvent } from "../offline/events";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { useNextPage, useServerOrCopy, useShowCopy } from "../lib/offline-query";
import { createUlid } from "../security/ulid";
import { getRegionPoints, getWineMemory } from "../services/api";
import { mergeWines } from "../services/data-rights";
import { EditWineDialog } from "../components/EditWineDialog";
import { LoadError } from "../components/LoadError";
import { NeedsConnection } from "../components/NeedsConnection";
import { useOnlineStatus } from "../lib/online-status";
import { useLibraryNames } from "../library/names";
import { useSession } from "../session/SessionContext";
import { SmoothLink } from "../motion/SmoothLink";

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The MVP filter surface. Server-side filtering keeps pagination stable, and
 * the same predicates run against the offline snapshot so a cached view does
 * not silently ignore the filters the user set.
 */
type MemoryFilterState = {
  countryCode: string;
  grape: string;
  hasMedia: string;
  maxScore: string;
  minScore: string;
  region: string;
  sentiment: string;
  sort: string;
  vintageFrom: string;
  vintageTo: string;
};

const emptyFilters: MemoryFilterState = {
  countryCode: "",
  grape: "",
  hasMedia: "",
  maxScore: "",
  minScore: "",
  region: "",
  sentiment: "",
  sort: "recent",
  vintageFrom: "",
  vintageTo: "",
};

interface MemoryList {
  nextCursor: string | null;
  wines: WineSummary[];
}

/** What the list is asked for. */
interface MemoryAsk {
  filters: MemoryFilterState;
  query: string;
  wineType: string;
}

const noWines: WineSummary[] = [];

/** The ask as the API takes it: only what is set. */
function memoryParameters({ filters, query, wineType }: MemoryAsk) {
  return {
    query,
    ...(wineType.length === 0 ? {} : { wineType }),
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value.length > 0)),
  };
}

/** A typed number, or nothing — as `getWineMemory` would send it. */
function numberOrNothing(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

/** A typed word, trimmed, or nothing. */
function textOrNothing(text: string): string | undefined {
  const trimmed = text.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

/**
 * The ask as the shared list rules take it (D-03): what the server is sent,
 * read the way the server reads it, so the device's copy answers alike.
 */
function listFilters({ filters, query, wineType }: MemoryAsk): WineListFilters {
  return {
    countryCode: textOrNothing(filters.countryCode),
    grape: textOrNothing(filters.grape),
    hasMedia:
      filters.hasMedia === "true" || filters.hasMedia === "false" ? filters.hasMedia : undefined,
    maxScore: numberOrNothing(filters.maxScore),
    minScore: numberOrNothing(filters.minScore),
    query: textOrNothing(query),
    region: textOrNothing(filters.region),
    sentiment: textOrNothing(filters.sentiment),
    vintageFrom: numberOrNothing(filters.vintageFrom),
    vintageTo: numberOrNothing(filters.vintageTo),
    wineType: textOrNothing(wineType),
  };
}

function listSort(sort: string): WineListSort {
  return sort === "name" || sort === "score" || sort === "tasted" ? sort : "recent";
}

/** `value` once it has held for `ms`; the first one at once. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timeout = globalThis.setTimeout(() => setSettled(value), ms);
    return () => globalThis.clearTimeout(timeout);
  }, [ms, value]);
  return settled;
}

function duplicateKey(wine: WineSummary): string {
  return [
    normalize(wine.producerName),
    normalize(wine.displayName),
    wine.nonVintage ? "NV" : (wine.vintageYear ?? ""),
  ].join("|");
}

function ConflictPanel({
  conflicts,
  onChanged,
}: {
  conflicts: SyncConflict[];
  onChanged: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const { flush } = useOfflineSync();

  async function keepServer(conflict: SyncConflict) {
    await offlineDatabase.transaction(
      "rw",
      offlineDatabase.conflicts,
      offlineDatabase.mutations,
      async () => {
        await offlineDatabase.conflicts.delete(conflict.id);
        // Discarding a wine has to discard the notes that name it. Left behind
        // they can never be sent — the wine they point at will not exist — and
        // nothing surfaces them, so the queue would show a count that no
        // amount of syncing could clear.
        if (conflict.resourceType === "wine_record") {
          const orphaned = await offlineDatabase.mutations
            .where("[userId+spaceId]")
            .equals([conflict.userId, conflict.spaceId])
            .filter(
              (candidate) =>
                candidate.resourceType === "tasting_note" &&
                candidate.payload.wineId === conflict.resourceId,
            )
            .primaryKeys();
          await offlineDatabase.mutations.bulkDelete(orphaned);
        }
        await offlineDatabase.mutations.delete(conflict.id);
      },
    );
    await onChanged();
  }

  async function saveAsCopy(conflict: SyncConflict) {
    const mutation = await offlineDatabase.mutations.get(conflict.id);
    if (mutation === undefined) return;
    const nextResourceId = createUlid();
    const nextMutationId = createUlid();
    await offlineDatabase.transaction(
      "rw",
      offlineDatabase.conflicts,
      offlineDatabase.mutations,
      async () => {
        if (mutation.resourceType === "wine_record") {
          const related = await offlineDatabase.mutations
            .where("[userId+spaceId]")
            .equals([mutation.userId, mutation.spaceId])
            .filter(
              (candidate) =>
                candidate.resourceType === "tasting_note" &&
                candidate.payload.wineId === mutation.resourceId,
            )
            .toArray();
          await offlineDatabase.mutations.bulkPut(
            related.map((candidate) => {
              // A note whose wine was held back was held back with it, so
              // releasing the wine has to release the note too — otherwise it
              // stays behind, unqueued and with nothing left to surface it.
              const released = { ...candidate };
              delete released.lastError;
              return {
                ...released,
                payload: { ...candidate.payload, wineId: nextResourceId },
                state: "queued" as const,
              };
            }),
          );
        }
        await offlineDatabase.mutations.delete(mutation.id);
        const retryable = { ...mutation };
        delete retryable.lastError;
        await offlineDatabase.mutations.put({
          ...retryable,
          id: nextMutationId,
          resourceId: nextResourceId,
          state: "queued",
        });
        await offlineDatabase.conflicts.delete(conflict.id);
      },
    );
    await onChanged();
    void flush(conflict.spaceId);
  }

  if (conflicts.length === 0) return null;
  return (
    <section aria-labelledby="conflict-title" className="attention-panel">
      <h2 id="conflict-title">{t("memory.conflictTitle")}</h2>
      <p>{t("memory.conflictBody")}</p>
      {conflicts.map((conflict) => (
        <article className="conflict-card" key={conflict.id}>
          <div>
            <h3>{t("memory.localVersion")}</h3>
            <pre>{JSON.stringify(conflict.localPayload, null, 2)}</pre>
          </div>
          <div>
            <h3>{t("memory.serverVersion")}</h3>
            <pre>
              {JSON.stringify(conflict.serverPayload ?? t("memory.serverUnavailable"), null, 2)}
            </pre>
          </div>
          <div className="hero__actions">
            <button
              className="primary-button"
              onClick={() => void saveAsCopy(conflict)}
              type="button"
            >
              {t("memory.saveCopy")}
            </button>
            <button
              className="action-link action-link--secondary"
              onClick={() => void keepServer(conflict)}
              type="button"
            >
              {t("memory.keepServer")}
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}

/** The table columns a reader can order by; actions is not one. */
type SortColumn =
  "displayName" | "noteCount" | "producerName" | "region" | "score100" | "vintageYear" | "wineType";

type TableSort = { column: SortColumn; direction: "asc" | "desc" };

/**
 * A wine's value for one column, and whether it is empty. Empty cells sort last
 * in both directions — a wine with no score belongs at the bottom whether the
 * column is climbing or falling, not jumping to the top when it flips.
 */
function sortValue(
  wine: WineSummary,
  column: SortColumn,
  typeLabel: (wine: WineSummary) => string,
): { empty: boolean; value: number | string } {
  switch (column) {
    case "producerName":
      return { empty: false, value: wine.producerName };
    case "displayName":
      return { empty: false, value: wine.displayName };
    case "region":
      return { empty: wine.region === null, value: wine.region ?? "" };
    case "wineType":
      return { empty: wine.wineType === null, value: typeLabel(wine) };
    case "vintageYear":
      // A non-vintage wine has a real, orderable answer — it is just not a year.
      // Give it the lowest year so it groups at one end rather than as a gap.
      return wine.nonVintage
        ? { empty: false, value: -1 }
        : { empty: wine.vintageYear === null, value: wine.vintageYear ?? 0 };
    case "score100":
      return { empty: wine.score100 === null, value: wine.score100 ?? 0 };
    case "noteCount":
      return { empty: false, value: wine.noteCount };
  }
}

export function WineMemoryPage() {
  const { i18n, t } = useTranslation();
  // Set by the tasting screen when it sends the reader here after submitting.
  const tastingSaved =
    (useLocation().state as { tastingSaved?: boolean } | null)?.tastingSaved === true;
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const { clearOfflineData, flush, pendingCount, refreshStatus, status } = useOfflineSync();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [mapKind, setMapKind] = useState<"region" | "venue">("venue");
  const [regionPoints, setRegionPoints] = useState<RegionPointsResponse["data"]>([]);
  const [wineType, setWineType] = useState("");
  const [filters, setFilters] = useState<MemoryFilterState>(emptyFilters);
  // What the list is asked for: the search and filters once they have held
  // for a fifth of a second, so typing a name does not ask once a letter.
  const wanted = useMemo(() => ({ filters, query, wineType }), [filters, query, wineType]);
  const asked = useSettled(wanted, 200);
  // Sort order is excluded on purpose: it reorders the list but never hides a
  // wine, so counting it would overstate how narrow the view is.
  const activeFilterCount =
    Object.entries(filters).filter(([key, value]) => key !== "sort" && value.length > 0).length +
    (wineType.length > 0 ? 1 : 0);
  const [mergePlan, setMergePlan] = useState<{ source: WineSummary; target: WineSummary } | null>(
    null,
  );
  const [mergeStatus, setMergeStatus] = useState<"error" | "merged" | null>(null);
  const [view, setView] = useState<"cards" | "map" | "sessions" | "table" | "timeline">("cards");
  const [sessions, setSessions] = useState<TastingSessionResponse["data"][]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [editing, setEditing] = useState<WineSummary | null>(null);

  // The list, read through the app's cache: coming back to the memory shows
  // it as it was, pages loaded and all, rather than asking for it again
  // (B-02). Under its filters in the key, so each filtered list is its own.
  const memoryKey = useMemo(() => ["memory", userId, spaceId, asked], [asked, spaceId, userId]);
  const readLocal = useCallback(async (): Promise<MemoryList> => {
    const snapshots = await offlineDatabase.snapshots
      .where("[userId+spaceId]")
      .equals([userId, spaceId])
      .toArray();
    const { matches } = wineListMatcher(listFilters(asked));
    return {
      nextCursor: null,
      wines: snapshots
        .map((snapshot) => snapshot.wine)
        .filter(matches)
        .sort(compareListedWines(listSort(asked.filters.sort))),
    };
  }, [asked, spaceId, userId]);
  const memory = useServerOrCopy<MemoryList>(
    memoryKey,
    {
      ask: async (signal) => {
        const response = await getWineMemory(
          user!,
          spaceId,
          { limit: 100, ...memoryParameters(asked) },
          signal,
        );
        return { nextCursor: response.page.nextCursor, wines: response.data };
      },
      copy: readLocal,
    },
    {
      enabled: user !== null,
      // Other filters keep the last list on screen while theirs comes; another
      // reader's or Space's never.
      keepPreviousWhile: (previousKey) =>
        previousKey[0] === "memory" && previousKey[1] === userId && previousKey[2] === spaceId,
    },
  );
  const wines = memory.data?.value.wines ?? noWines;
  // The page the server says comes next. The list used to ask for a hundred and
  // ignore the cursor entirely, so a cellar past a hundred bottles simply lost
  // the rest with nothing on screen to say so. Not while the last filters'
  // list stands in: its cursor is not this list's.
  const nextCursor = memory.isPlaceholderData ? null : (memory.data?.value.nextCursor ?? null);
  const usingCache = memory.data?.fromCopy ?? false;
  // What the copy could not decide for the filters asked for (U-09): said
  // beside the list, never let through in silence.
  const unappliedOffline = useMemo(() => wineListMatcher(listFilters(asked)).unapplied, [asked]);
  const online = useOnlineStatus();
  const { loading: loadingMore, nextPage } = useNextPage<MemoryList>(memoryKey);
  const showCopy = useShowCopy<MemoryList>(memoryKey);
  // A linked region reads in the app's language; anything else as typed.
  const names = useLibraryNames(wines.map((wine) => wine.regionRef));

  const loadConflicts = useCallback(async () => {
    if (userId.length === 0) return;
    setConflicts(
      await offlineDatabase.conflicts.where("[userId+spaceId]").equals([userId, spaceId]).toArray(),
    );
  }, [spaceId, userId]);
  useEffect(() => {
    queueMicrotask(() => void loadConflicts());
  }, [loadConflicts]);

  /** Every list of this Space's memory asked again — online from the server,
   *  offline from the device's copy — after a change made here or the sync. */
  const reloadMemory = useCallback(() => {
    void loadConflicts();
    return queryClient.invalidateQueries({ queryKey: ["memory", userId, spaceId] });
  }, [loadConflicts, queryClient, spaceId, userId]);
  // The table lets a reader order by any column, on top of whatever order the
  // list arrived in. It sorts what is loaded rather than asking the server, so
  // it stays instant and works offline; the dropdown still decides the fetch.
  const [tableSort, setTableSort] = useState<TableSort | null>(null);

  const typeLabel = useCallback(
    (wine: WineSummary) => (wine.wineType === null ? "" : t(`quickLog.wineType.${wine.wineType}`)),
    [t],
  );

  const sortedWines = useMemo(() => {
    if (tableSort === null) return wines;
    const collator = new Intl.Collator(i18n.language, { numeric: true, sensitivity: "base" });
    return [...wines].sort((left, right) => {
      const a = sortValue(left, tableSort.column, typeLabel);
      const b = sortValue(right, tableSort.column, typeLabel);
      if (a.empty !== b.empty) return a.empty ? 1 : -1;
      if (a.empty && b.empty) return 0;
      const cmp =
        typeof a.value === "number" && typeof b.value === "number"
          ? a.value - b.value
          : collator.compare(String(a.value), String(b.value));
      return tableSort.direction === "asc" ? cmp : -cmp;
    });
  }, [tableSort, wines, i18n.language, typeLabel]);

  const toggleSort = useCallback((column: SortColumn) => {
    setTableSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );
  }, []);

  const loadSessionCache = useCallback(async () => {
    if (userId.length === 0) return;
    const snapshots = await offlineDatabase.tastingSessions
      .where("[userId+spaceId]")
      .equals([userId, spaceId])
      .toArray();
    setSessions(
      snapshots
        .map((snapshot) => snapshot.detail.data.session)
        .sort((left, right) => right.startsAt.localeCompare(left.startsAt)),
    );
  }, [spaceId, userId]);

  useEffect(() => {
    if (user === null || view !== "map" || mapKind !== "region") return;
    const controller = new AbortController();
    void getRegionPoints(user, spaceId, i18n.language, controller.signal)
      .then(setRegionPoints)
      .catch(() => setRegionPoints([]));
    return () => controller.abort();
  }, [i18n.language, mapKind, spaceId, user, view]);

  /** The next page, appended. Filters and sort are those the first page was
   *  asked with, so only the cursor moves. */
  function loadMore() {
    if (user === null || nextCursor === null) return;
    const cursor = nextCursor;
    void nextPage(
      () => getWineMemory(user, spaceId, { cursor, limit: 100, ...memoryParameters(asked) }),
      // Appended rather than replaced, and de-duplicated by id: a wine added
      // between the two reads can otherwise arrive on both pages.
      (current, response) => {
        const seen = new Set(current.wines.map((wine) => wine.id));
        return {
          nextCursor: response.page.nextCursor,
          wines: [...current.wines, ...response.data.filter((wine) => !seen.has(wine.id))],
        };
      },
    );
  }

  useEffect(() => {
    const memoryChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ spaceId: string }>).detail;
      if (detail.spaceId !== spaceId) return;
      // Online the list is the server's, in the order asked for: the local
      // copy stands in for it only when there is no connection.
      void reloadMemory();
      void loadSessionCache();
    };
    const sessionsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ spaceId: string }>).detail;
      if (detail.spaceId === spaceId) void loadSessionCache();
    };
    globalThis.addEventListener(memoryChangedEvent, memoryChanged);
    globalThis.addEventListener(sessionsChangedEvent, sessionsChanged);
    return () => {
      globalThis.removeEventListener(memoryChangedEvent, memoryChanged);
      globalThis.removeEventListener(sessionsChangedEvent, sessionsChanged);
    };
  }, [loadSessionCache, reloadMemory, spaceId]);

  useEffect(() => {
    queueMicrotask(() => void loadSessionCache());
  }, [loadSessionCache]);

  const duplicateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const wine of wines)
      counts.set(duplicateKey(wine), (counts.get(duplicateKey(wine)) ?? 0) + 1);
    return counts;
  }, [wines]);

  /**
   * Duplicate candidates are surfaced for review, never merged automatically.
   * The record with the most notes is proposed as the survivor so the merge
   * moves the smaller history.
   */
  const duplicateGroups = useMemo(() => {
    const groups = new Map<string, WineSummary[]>();
    for (const wine of wines) {
      const key = duplicateKey(wine);
      groups.set(key, [...(groups.get(key) ?? []), wine]);
    }
    // Named rather than destructured at render: a group always has a first
    // element, but nothing in `WineSummary[]` says so, and re-asserting it in
    // four places at the point of use is how a real "possibly undefined" gets
    // waved through. The invariant is established here, once.
    return [...groups.values()]
      .filter((group) => group.length > 1)
      .flatMap((group) => {
        const [target, ...others] = [...group].sort(
          (left, right) => right.noteCount - left.noteCount,
        );
        return target === undefined ? [] : [{ others, target }];
      });
  }, [wines]);

  async function confirmMerge() {
    if (mergePlan === null || user === null) return;
    setMergeStatus(null);
    try {
      await mergeWines(user, spaceId, mergePlan.target.id, {
        confirm: true,
        sourceVersion: mergePlan.source.version,
        sourceWineId: mergePlan.source.id,
        targetVersion: mergePlan.target.version,
      });
      setMergePlan(null);
      setMergeStatus("merged");
      // Through the cache, so the filters on screen still hold.
      void reloadMemory();
    } catch {
      setMergeStatus("error");
    }
  }

  async function clearData() {
    await clearOfflineData();
    setConflicts([]);
    setConfirmClear(false);
    // Clearing empties the cached copy on this device, not the Space on the
    // server. Re-run the loader rather than blanking the list, so what is still
    // synced comes straight back instead of looking deleted until the next
    // visit. Offline, the loader reads the now-empty cache, which is the honest
    // state until the connection returns.
    void reloadMemory();
  }

  return (
    <section className="memory-page">
      <header className="page-heading memory-heading">
        <div>
          <p className="eyebrow">{t("memory.eyebrow")}</p>
          <h1>{t("memory.title")}</h1>
          <p>{t("memory.body")}</p>
        </div>
        <div aria-label={t("memory.viewLabel")} className="segmented-control" role="group">
          <button aria-pressed={view === "cards"} onClick={() => setView("cards")} type="button">
            {t("memory.cards")}
          </button>
          <button aria-pressed={view === "table"} onClick={() => setView("table")} type="button">
            {t("memory.table")}
          </button>
          <button
            aria-pressed={view === "timeline"}
            onClick={() => setView("timeline")}
            type="button"
          >
            {t("memory.timeline")}
          </button>
          <button aria-pressed={view === "map"} onClick={() => setView("map")} type="button">
            {t("memory.map")}
          </button>
          <button
            aria-pressed={view === "sessions"}
            onClick={() => setView("sessions")}
            type="button"
          >
            {t("memory.sessions")}
          </button>
        </div>
      </header>

      {/* Synced with nothing waiting is the usual state, and then the
          status is one quiet line: the retry and the destructive "clear"
          sit behind it rather than above every search. Anything pending or
          wrong shows them at once. */}
      {(() => {
        const summary = (
          <div>
            <strong>{t(`sync.${status}`)}</strong>
            <span>
              {pendingCount > 0
                ? t("memory.pending", { count: pendingCount })
                : t("memory.noPending")}
            </span>
          </div>
        );
        const actions = (
          <div className="hero__actions">
            <button
              className="action-link action-link--secondary"
              onClick={() => void flush(spaceId)}
              type="button"
            >
              {t("memory.retrySync")}
            </button>
            <button
              className="action-link action-link--danger"
              onClick={() => setConfirmClear(true)}
              type="button"
            >
              {t("memory.clearOffline")}
            </button>
          </div>
        );
        return status === "synced" && pendingCount === 0 && !confirmClear ? (
          <details
            aria-label={t("memory.syncLabel")}
            className="memory-sync-bar memory-sync-bar--quiet"
            data-state={status}
          >
            <summary>{summary}</summary>
            {actions}
          </details>
        ) : (
          <section
            aria-label={t("memory.syncLabel")}
            className="memory-sync-bar"
            data-state={status}
          >
            {summary}
            {actions}
          </section>
        );
      })()}
      {confirmClear ? (
        <div className="clear-confirm" role="alert">
          <p>{t("memory.clearConfirm")}</p>
          <div className="hero__actions">
            <button className="primary-button" onClick={() => void clearData()} type="button">
              {t("memory.clearAction")}
            </button>
            <button
              className="action-link action-link--secondary"
              onClick={() => setConfirmClear(false)}
              type="button"
            >
              {t("spaces.cancelAction")}
            </button>
          </div>
        </div>
      ) : null}

      {editing === null ? null : (
        <EditWineDialog
          onClose={() => setEditing(null)}
          onSaved={() => {
            void reloadMemory();
          }}
          wine={editing}
        />
      )}

      <ConflictPanel
        conflicts={conflicts}
        onChanged={async () => {
          await refreshStatus();
          await loadConflicts();
          await showCopy(readLocal, true, true);
        }}
      />

      {/*
        Only the free-text search stays open. The eleven refinements below it
        pushed the wines themselves off the first screen, which inverted the
        point of the page: this is a place to look at what you drank, not a place
        to fill in a form. They collapse by default, and the summary reports how
        many are active so a narrowed list is never silently narrowed.
      */}
      <div className="memory-filters">
        <label className="memory-filters__search">
          <span>{t("memory.search")}</span>
          <input
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("memory.searchPlaceholder")}
            type="search"
            value={query}
          />
        </label>

        <details className="memory-filters__refine">
          <summary>
            <span>{t("memory.refineAction")}</span>
            {activeFilterCount > 0 ? (
              <span className="filter-count">
                {t("memory.activeFilters", { count: activeFilterCount })}
              </span>
            ) : null}
          </summary>

          <div className="memory-filters__grid">
            <label>
              <span>{t("memory.typeFilter")}</span>
              <select onChange={(event) => setWineType(event.target.value)} value={wineType}>
                <option value="">{t("memory.allTypes")}</option>
                {(
                  ["red", "white", "rose", "sparkling", "fortified", "orange", "other"] as const
                ).map((type) => (
                  <option key={type} value={type}>
                    {t(`quickLog.wineType.${type}`)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("memory.countryFilter")}</span>
              <select
                onChange={(event) => setFilters({ ...filters, countryCode: event.target.value })}
                value={filters.countryCode}
              >
                <option value="">{t("memory.countryAny")}</option>
                {countryOptionsFor(i18n.language, filters.countryCode).map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("memory.regionFilter")}</span>
              <input
                onChange={(event) => setFilters({ ...filters, region: event.target.value })}
                value={filters.region}
              />
            </label>
            <label>
              <span>{t("memory.grapeFilter")}</span>
              <input
                onChange={(event) => setFilters({ ...filters, grape: event.target.value })}
                value={filters.grape}
              />
            </label>
            <label>
              <span>{t("memory.vintageFrom")}</span>
              <input
                inputMode="numeric"
                onChange={(event) => setFilters({ ...filters, vintageFrom: event.target.value })}
                value={filters.vintageFrom}
              />
            </label>
            <label>
              <span>{t("memory.vintageTo")}</span>
              <input
                inputMode="numeric"
                onChange={(event) => setFilters({ ...filters, vintageTo: event.target.value })}
                value={filters.vintageTo}
              />
            </label>
            <label>
              <span>{t("memory.minScore")}</span>
              <input
                inputMode="numeric"
                onChange={(event) => setFilters({ ...filters, minScore: event.target.value })}
                value={filters.minScore}
              />
            </label>
            <label>
              <span>{t("memory.maxScore")}</span>
              <input
                inputMode="numeric"
                onChange={(event) => setFilters({ ...filters, maxScore: event.target.value })}
                value={filters.maxScore}
              />
            </label>
            <label>
              <span>{t("memory.sentimentFilter")}</span>
              {/* Decided by the tastings, which only the server reads (U-09). */}
              <select
                disabled={!online && filters.sentiment.length === 0}
                onChange={(event) => setFilters({ ...filters, sentiment: event.target.value })}
                value={filters.sentiment}
              >
                <option value="">{t("memory.anySentiment")}</option>
                {(["like", "neutral", "dislike"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`memory.sentimentOption.${value}`)}
                  </option>
                ))}
              </select>
              <NeedsConnection />
            </label>
            <label>
              <span>{t("memory.mediaFilter")}</span>
              <select
                onChange={(event) => setFilters({ ...filters, hasMedia: event.target.value })}
                value={filters.hasMedia}
              >
                <option value="">{t("memory.anyMedia")}</option>
                <option value="true">{t("memory.withMedia")}</option>
                <option value="false">{t("memory.withoutMedia")}</option>
              </select>
            </label>
            <label>
              <span>{t("memory.sortLabel")}</span>
              <select
                onChange={(event) => setFilters({ ...filters, sort: event.target.value })}
                value={filters.sort}
              >
                {(["recent", "tasted", "score", "name"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`memory.sort.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="text-button"
              onClick={() => {
                setFilters(emptyFilters);
                setWineType("");
              }}
              type="button"
            >
              {t("memory.clearFilters")}
            </button>
            {/* Where a region or producer written two ways is made one. */}
            <Link className="text-link" to="/regions/tidy">
              {t("regionTidy.link")}
            </Link>
          </div>
        </details>
      </div>

      {duplicateGroups.length > 0 ? (
        <section aria-labelledby="duplicate-title" className="attention-panel">
          <h2 id="duplicate-title">{t("memory.duplicateTitle")}</h2>
          <p>{t("memory.duplicateBody")}</p>
          {duplicateGroups.map(({ others, target }) => (
            <article className="conflict-card" key={target.id}>
              <div>
                <h3>{t("memory.keepRecord")}</h3>
                <p>
                  {target.producerName} — {target.displayName}
                </p>
                <p>{t("memory.noteCount", { count: target.noteCount })}</p>
              </div>
              {others.map((source) => (
                <div key={source.id}>
                  <h3>{t("memory.duplicateRecord")}</h3>
                  <p>
                    {source.producerName} — {source.displayName}
                  </p>
                  <p>{t("memory.noteCount", { count: source.noteCount })}</p>
                  <button
                    className="text-button"
                    onClick={() => setMergePlan({ source, target })}
                    type="button"
                  >
                    {t("memory.mergeAction")}
                  </button>
                </div>
              ))}
            </article>
          ))}
        </section>
      ) : null}

      {mergePlan === null ? null : (
        <div aria-labelledby="merge-confirm-title" className="clear-confirm" role="alertdialog">
          <h2 id="merge-confirm-title">{t("memory.mergeConfirmTitle")}</h2>
          <p>
            {t("memory.mergeConfirmBody", {
              source: `${mergePlan.source.producerName} ${mergePlan.source.displayName}`,
              target: `${mergePlan.target.producerName} ${mergePlan.target.displayName}`,
            })}
          </p>
          <div className="hero__actions">
            <button className="primary-button" onClick={() => void confirmMerge()} type="button">
              {t("memory.mergeConfirmAction")}
            </button>
            <button
              className="action-link action-link--secondary"
              onClick={() => setMergePlan(null)}
              type="button"
            >
              {t("spaces.cancelAction")}
            </button>
          </div>
        </div>
      )}
      {/* Arriving straight from a submitted tasting: say it saved, here, where the
          reader lands — rather than flashing a message on the page they left. */}
      {tastingSaved ? (
        <p className="cache-note" role="status">
          {t("tasting.savedNotice")}
        </p>
      ) : null}
      {mergeStatus === "merged" ? <p role="status">{t("memory.mergeDone")}</p> : null}
      {mergeStatus === "error" ? (
        <p className="form-error" role="alert">
          {t("memory.mergeError")}
        </p>
      ) : null}

      {memory.data?.failed === true ? (
        <LoadError
          message={t("memory.loadError")}
          onRetry={() => void memory.refetch()}
          retrying={memory.isFetching}
        />
      ) : usingCache ? (
        <p className="cache-note" role="status">
          {t("memory.cached")}
          {unappliedOffline.length > 0 ? ` ${t("memory.tastingFiltersOffline")}` : null}
        </p>
      ) : null}
      {view !== "sessions" && view !== "map" && wines.length === 0 ? (
        <div className="empty-state">
          <h2>{t("memory.emptyTitle")}</h2>
          <p>{t("memory.emptyBody")}</p>
          <Link className="action-link action-link--primary" to="/log/new">
            {t("quickLog.title")}
          </Link>
        </div>
      ) : null}

      {view === "cards" && wines.length > 0 ? (
        <div className="wine-card-grid">
          {wines.map((wine) => (
            <article className="wine-card" key={wine.id}>
              <Link
                aria-label={t("evidence.openAction")}
                className="wine-card__image"
                to={`/wines/${wine.id}/evidence`}
              >
                {wine.mediaId === null ? (
                  // No photograph: the wine's own name is more use than a
                  // letter that is identical on every card.
                  <div className="wine-card__placeholder">
                    {wine.producerName} · {wine.displayName}
                  </div>
                ) : (
                  <PrivateWineImage
                    mediaId={wine.mediaId}
                    name={`${wine.producerName} ${wine.displayName}`}
                    spaceId={spaceId}
                  />
                )}
              </Link>
              <div className="wine-card__body">
                {(duplicateCounts.get(duplicateKey(wine)) ?? 0) > 1 ? (
                  <span className="warning-chip">{t("memory.possibleDuplicate")}</span>
                ) : null}
                <p className="wine-card__producer">{wine.producerName}</p>
                {/* The name is the card's obvious click target: it opens the
                    wine's evidence, so reaching it takes no hunting for a link. */}
                <h2>
                  <SmoothLink className="wine-card__title-link" to={`/wines/${wine.id}/evidence`}>
                    {wine.displayName}
                  </SmoothLink>
                </h2>
                {/* Vintage, type and region on one line — what a shelf label says. */}
                <p className="wine-card__meta">
                  {[
                    wine.nonVintage ? t("quickLog.nonVintageShort") : wine.vintageYear,
                    wine.wineType === null ? null : t(`quickLog.wineType.${wine.wineType}`),
                    names.region(wine),
                  ]
                    .filter((part) => part !== null && part !== undefined && part !== "")
                    .join(" · ") || "—"}
                </p>
                <div className="wine-card__facts">
                  <span>
                    {wine.score100 === null ? t("memory.notRated") : `${wine.score100}/100`}
                  </span>
                  <span>{t("memory.noteCount", { count: wine.noteCount })}</span>
                </div>
                {/* Where you drank it last, as plain text. The way out to a map
                    is on each tasting, when the list is opened. */}
                {wine.lastVenue === undefined ? null : (
                  <p className="wine-card__venue">
                    {t("memory.lastVenue", { venue: wine.lastVenue.name })}
                  </p>
                )}
                {/* One row of actions, all in one shape: taste, edit, evidence,
                    and the tastings behind their count. */}
                <div className="wine-card__actions">
                  <Link
                    className="action-link action-link--secondary"
                    to={`/wines/${wine.id}/taste`}
                  >
                    {wine.noteCount === 0
                      ? t("evidence.firstTasting")
                      : t("evidence.anotherTasting")}
                  </Link>
                  {/* A wine logged in a hurry is a wine worth correcting. */}
                  <button
                    className="action-link action-link--secondary"
                    onClick={() => setEditing(wine)}
                    type="button"
                  >
                    {t("memory.editAction")}
                  </button>
                  <Link
                    className="action-link action-link--secondary"
                    to={`/wines/${wine.id}/evidence`}
                  >
                    {t("evidence.openAction")}
                  </Link>
                </div>
                {wine.noteCount === 0 ? null : (
                  <TastingHistory
                    compact
                    count={wine.noteCount}
                    spaceId={spaceId}
                    wineId={wine.id}
                  />
                )}
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {view === "table" && wines.length > 0 ? (
        <div aria-label={t("memory.table")} className="table-scroll" role="region" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {(
                  [
                    ["producerName", "quickLog.producer"],
                    ["displayName", "quickLog.wineName"],
                    ["vintageYear", "quickLog.vintage"],
                    ["wineType", "quickLog.type"],
                    ["region", "quickLog.region"],
                    ["score100", "quickLog.score"],
                    ["noteCount", "memory.notes"],
                  ] as const
                ).map(([column, labelKey]) => {
                  const active = tableSort?.column === column;
                  return (
                    <th
                      aria-sort={
                        active
                          ? tableSort.direction === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      key={column}
                    >
                      <button className="th-sort" onClick={() => toggleSort(column)} type="button">
                        {t(labelKey)}
                        <span aria-hidden="true" className="th-sort__arrow">
                          {active ? (tableSort.direction === "asc" ? "▲" : "▼") : "↕"}
                        </span>
                      </button>
                    </th>
                  );
                })}
                <th>{t("memory.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {sortedWines.map((wine) => (
                <tr key={wine.id}>
                  <td>{wine.producerName}</td>
                  <td>
                    {wine.displayName}
                    {(duplicateCounts.get(duplicateKey(wine)) ?? 0) > 1 ? (
                      <span className="sr-only"> {t("memory.possibleDuplicate")}</span>
                    ) : null}
                  </td>
                  <td>
                    {wine.nonVintage ? t("quickLog.nonVintageShort") : (wine.vintageYear ?? "—")}
                  </td>
                  <td>{wine.wineType === null ? "—" : t(`quickLog.wineType.${wine.wineType}`)}</td>
                  <td>{names.region(wine) ?? "—"}</td>
                  <td>{wine.score100 ?? "—"}</td>
                  <td>{wine.noteCount}</td>
                  <td>
                    <div className="table-actions">
                      <SmoothLink className="text-link" to={`/wines/${wine.id}/evidence`}>
                        {t("evidence.openAction")}
                      </SmoothLink>
                      <SmoothLink className="text-link" to={`/wines/${wine.id}/taste`}>
                        {t("tasting.startAction")}
                      </SmoothLink>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {view === "timeline" && wines.length > 0 ? (
        <ol className="memory-timeline">
          {[...wines]
            .sort((left, right) =>
              (right.lastTastedAt ?? right.createdAt).localeCompare(
                left.lastTastedAt ?? left.createdAt,
              ),
            )
            .map((wine) => {
              const timestamp = wine.lastTastedAt ?? wine.createdAt;
              return (
                <li key={wine.id}>
                  <time dateTime={timestamp}>
                    {new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
                      new Date(timestamp),
                    )}
                  </time>
                  <div>
                    <p>{wine.producerName}</p>
                    <h2>{wine.displayName}</h2>
                    <span>
                      {wine.lastTastedAt === null
                        ? t("memory.loggedOnly")
                        : t("memory.noteCount", { count: wine.noteCount })}
                    </span>
                  </div>
                  <div className="table-actions">
                    <SmoothLink className="text-link" to={`/wines/${wine.id}/evidence`}>
                      {t("evidence.openAction")}
                    </SmoothLink>
                    <SmoothLink className="text-link" to={`/wines/${wine.id}/taste`}>
                      {t("tasting.startAction")}
                    </SmoothLink>
                  </div>
                </li>
              );
            })}
        </ol>
      ) : null}

      {/* How many are shown, and a way to the rest. The list asks the server for
          a page at a time; without this the cellar simply stopped at whatever
          the first page held, with nothing on screen to say more existed. */}
      {view !== "sessions" && view !== "map" && wines.length > 0 ? (
        <div className="memory-paging">
          <p aria-live="polite">{t("memory.shownCount", { count: wines.length })}</p>
          {nextCursor === null ? null : (
            <button
              className="action-link action-link--secondary"
              disabled={loadingMore}
              onClick={() => loadMore()}
              type="button"
            >
              {loadingMore ? t("memory.loadingMore") : t("memory.loadMore")}
            </button>
          )}
        </div>
      ) : null}

      {view === "map" ? (
        <div className="memory-map">
          <div aria-label={t("memory.mapKindLabel")} className="segmented-control" role="group">
            <button
              aria-pressed={mapKind === "venue"}
              onClick={() => setMapKind("venue")}
              type="button"
            >
              {t("memory.mapVenue")}
            </button>
            <button
              aria-pressed={mapKind === "region"}
              onClick={() => setMapKind("region")}
              type="button"
            >
              {t("memory.mapRegion")}
            </button>
          </div>
          {(() => {
            const venuePoints: MapPoint[] = wines.flatMap((wine) =>
              wine.lastVenue === undefined ||
              wine.lastVenue.latitude === null ||
              wine.lastVenue.longitude === null
                ? []
                : [
                    {
                      latitude: wine.lastVenue.latitude,
                      longitude: wine.lastVenue.longitude,
                      subtitle: wine.lastVenue.name,
                      title: `${wine.producerName} · ${wine.displayName}`,
                      wineId: wine.id,
                    },
                  ],
            );
            const regions: MapPoint[] = regionPoints.flatMap((point) =>
              point.wines.map((wine) => ({
                latitude: point.latitude,
                longitude: point.longitude,
                subtitle: point.region,
                title: wine.name,
                wineId: wine.id,
              })),
            );
            const active = mapKind === "venue" ? venuePoints : regions;
            const empty = mapKind === "venue" ? t("memory.mapEmpty") : t("memory.mapRegionEmpty");
            // Regions on the app's own map, as the atlas and the cellar book
            // draw them; venues need streets, which only tiles have.
            if (mapKind === "region") {
              return (
                <>
                  {active.length === 0 ? <p className="section-help">{empty}</p> : null}
                  <SheetPointsMap label={t("memory.mapLabel")} points={active} />
                </>
              );
            }
            // A real map whenever the deployment serves tiles — empty or not, so
            // it draws the world even before any point exists rather than hiding
            // behind the schematic. The schematic is only the no-tiles fallback.
            if (bootstrap.data.features.mapTiles) {
              return (
                <>
                  {active.length === 0 ? <p className="section-help">{empty}</p> : null}
                  <Suspense fallback={<p className="section-help">{t("memory.mapEmpty")}</p>}>
                    <TileMap points={active} />
                  </Suspense>
                </>
              );
            }
            // Tiles are off for this deployment. Say so plainly instead of
            // silently showing the schematic, so a real map that was expected
            // and did not appear is a message, not a mystery.
            return (
              <>
                <p className="section-help">{t("memory.mapSchematicNotice")}</p>
                <PointsMap emptyLabel={empty} points={active} />
              </>
            );
          })()}
        </div>
      ) : null}

      {view === "sessions" ? (
        sessions.length === 0 ? (
          <div className="empty-state">
            <h2>{t("memory.noSessionsTitle")}</h2>
            <p>{t("memory.noSessionsBody")}</p>
            <Link className="action-link action-link--primary" to="/sessions/new">
              {t("sessions.newAction")}
            </Link>
          </div>
        ) : (
          <div className="session-card-grid">
            {sessions.map((session) => (
              <article className="session-card" key={session.id}>
                <time dateTime={session.startsAt}>
                  {new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
                    new Date(session.startsAt),
                  )}
                </time>
                <h2>{session.name}</h2>
                <p>{t("sessions.wineCount", { count: session.wineCount })}</p>
                <SmoothLink className="text-link" to={`/sessions/${session.id}`}>
                  {t("sessions.openAction")}
                </SmoothLink>
              </article>
            ))}
          </div>
        )
      ) : null}
    </section>
  );
}
