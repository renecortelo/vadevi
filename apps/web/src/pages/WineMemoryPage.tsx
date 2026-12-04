import "./WineMemoryPage.css";

import type { TastingSessionResponse, WineSummary } from "@vadevi/contracts";
import { compareListedWines, wineListMatcher } from "@vadevi/domain/wine-filters";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { EditWineDialog } from "../components/EditWineDialog";
import { LoadError } from "../components/LoadError";
import { useLibraryNames } from "../library/names";
import { useNextPage, useServerOrCopy, useShowCopy } from "../lib/offline-query";
import { useOnlineStatus } from "../lib/online-status";
import { ConflictPanel } from "../memory/ConflictPanel";
import { DuplicateReview, type MergePlan } from "../memory/DuplicateReview";
import {
  duplicateKey,
  emptyFilters,
  listFilters,
  listSort,
  type MemoryFilterState,
  type MemoryList,
  memoryParameters,
  noWines,
  useSettled,
} from "../memory/list-ask";
import { MemoryCards } from "../memory/MemoryCards";
import { MemoryFilters } from "../memory/MemoryFilters";
import { type MapKind, MemoryMap } from "../memory/MemoryMap";
import { MemorySessions } from "../memory/MemorySessions";
import { MemorySyncBar } from "../memory/MemorySyncBar";
import { MemoryTable, type TableSort } from "../memory/MemoryTable";
import { MemoryTimeline } from "../memory/MemoryTimeline";
import { offlineDatabase, type SyncConflict } from "../offline/database";
import { memoryChangedEvent, sessionsChangedEvent } from "../offline/events";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { getWineMemory } from "../services/api";
import { mergeWines } from "../services/data-rights";
import { useSession } from "../session/SessionContext";

/**
 * My wines (Q-02): the list's state and data — what is asked for, from the
 * server or the device's copy, the sync, the merges — with each view and
 * panel drawn by its own component in `../memory/`.
 */
export function WineMemoryPage() {
  const { t } = useTranslation();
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
  const [mapKind, setMapKind] = useState<MapKind>("venue");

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
  const [mergePlan, setMergePlan] = useState<MergePlan | null>(null);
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

      <MemorySyncBar
        confirmClear={confirmClear}
        onClear={() => void clearData()}
        onConfirmClear={setConfirmClear}
        onRetry={() => void flush(spaceId)}
        pendingCount={pendingCount}
        status={status}
      />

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

      <MemoryFilters
        activeFilterCount={activeFilterCount}
        filters={filters}
        online={online}
        query={query}
        setFilters={setFilters}
        setQuery={setQuery}
        setWineType={setWineType}
        wineType={wineType}
      />

      <DuplicateReview groups={duplicateGroups} onMerge={setMergePlan} />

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
        <MemoryCards
          duplicateCounts={duplicateCounts}
          names={names}
          onEdit={setEditing}
          spaceId={spaceId}
          wines={wines}
        />
      ) : null}

      {view === "table" && wines.length > 0 ? (
        <MemoryTable
          duplicateCounts={duplicateCounts}
          names={names}
          setTableSort={setTableSort}
          tableSort={tableSort}
          wines={wines}
        />
      ) : null}

      {view === "timeline" && wines.length > 0 ? <MemoryTimeline wines={wines} /> : null}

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
        <MemoryMap
          mapKind={mapKind}
          mapTiles={bootstrap.data.features.mapTiles}
          setMapKind={setMapKind}
          spaceId={spaceId}
          wines={wines}
        />
      ) : null}

      {view === "sessions" ? <MemorySessions sessions={sessions} /> : null}
    </section>
  );
}
