import "./SessionDetailPage.css";

import type {
  SessionComparisonResponse,
  TastingSessionDetailResponse,
  WineLookupItem,
} from "@vadevi/contracts";
import { descriptorText, resolveSupportedLocale } from "@vadevi/i18n/runtime";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { offlineDatabase } from "../offline/database";
import { sessionsChangedEvent } from "../offline/events";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { useRefresh, useServerOrCopy, useShowCopy } from "../lib/offline-query";
import {
  cacheSessionDetail,
  queueSessionOrder,
  queueSessionWines,
  sessionSnapshotId,
} from "../offline/sessions-and-deep-notes";
import { useWineChoice } from "../components/use-wine-choice";
import { useWineSearch } from "../components/use-wine-search";
import { lookupWines } from "../services/api";
import { wholeWines } from "../offline/whole-wines";
import { getSessionComparison, getTastingSession } from "../services/tasting";
import { useSession } from "../session/SessionContext";
import { LoadError } from "../components/LoadError";
import { MapLink } from "../components/MapLink";
import { useOnlineStatus } from "../lib/online-status";
import { NewWineInline } from "../components/NewWineInline";

type SessionWine = TastingSessionDetailResponse["data"]["wines"][number];

interface SessionScreen {
  comparison: SessionComparisonResponse | null;
  /** Null when the server cannot be asked and the device has no copy. */
  detail: TastingSessionDetailResponse | null;
}
type ComparisonWine = SessionComparisonResponse["data"]["wines"][number];
type ComparisonParticipant = ComparisonWine["participants"][number];

/** One empty list, so a screen with no wines yet does not make a new one each render. */
const noWines: WineLookupItem[] = [];

export function SessionDetailPage() {
  const { i18n, t } = useTranslation();
  const { sessionId = "" } = useParams();
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const { flush, refreshStatus, status } = useOfflineSync();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const locale = resolveSupportedLocale(i18n.language);
  const choice = useWineChoice<WineLookupItem>();
  const [error, setError] = useState(false);
  const online = useOnlineStatus();

  const queryKey = useMemo(
    () => ["session", userId, spaceId, sessionId],
    [sessionId, spaceId, userId],
  );
  const readCopy = useCallback(async (): Promise<SessionScreen> => {
    const snapshot = await offlineDatabase.tastingSessions.get(
      sessionSnapshotId(userId, spaceId, sessionId),
    );
    return { comparison: snapshot?.comparison ?? null, detail: snapshot?.detail ?? null };
  }, [sessionId, spaceId, userId]);
  const screen = useServerOrCopy<SessionScreen>(
    queryKey,
    {
      ask: async (signal) => {
        const detail = await getTastingSession(user!, spaceId, sessionId, signal);
        const comparison = await getSessionComparison(user!, spaceId, sessionId, signal).catch(
          () => null,
        );
        return { comparison, detail };
      },
      copy: readCopy,
      // An event made on this device and not sent yet is not on the server:
      // its copy is the event (R-14).
      pending: async () =>
        (await offlineDatabase.mutations
          .where("[userId+spaceId]")
          .equals([userId, spaceId])
          .filter(
            (mutation) =>
              mutation.resourceType === "tasting_session" &&
              mutation.operation === "create" &&
              mutation.resourceId === sessionId,
          )
          .count()) > 0,
      keep: ({ comparison, detail }) =>
        detail === null
          ? Promise.resolve()
          : cacheSessionDetail(userId, spaceId, detail, comparison),
    },
    { enabled: user !== null && sessionId.length > 0 },
  );
  const detail = screen.data?.value.detail ?? null;
  const comparison = screen.data?.value.comparison ?? null;
  // A tasting with no copy on this device has nothing to stand in for it.
  const usingCache = (screen.data?.fromCopy ?? false) && detail !== null;
  const showCopy = useShowCopy<SessionScreen>(queryKey);
  // What the device holds, once a change was saved to it first.
  const showSaved = () =>
    showCopy(
      async () => {
        const copy = await readCopy();
        return copy.detail === null ? undefined : copy;
      },
      true,
      true,
    );

  // Labels only; the whole wines are read for the ones chosen, on adding.
  const [searched, setSearched] = useState<WineLookupItem[] | null>(null);
  const lookupKey = useMemo(() => ["wine-lookup", userId, spaceId], [spaceId, userId]);
  const lookup = useServerOrCopy<WineLookupItem[]>(
    lookupKey,
    {
      ask: (signal) => lookupWines(user!, spaceId, undefined, signal),
      copy: async () => {
        const snapshots = await offlineDatabase.snapshots
          .where("[userId+spaceId]")
          .equals([userId, spaceId])
          .toArray();
        return snapshots.map((snapshot) => snapshot.wine);
      },
    },
    { enabled: user !== null },
  );
  const availableWines = searched ?? lookup.data?.value ?? noWines;
  const refreshLookup = useRefresh(lookupKey);
  // Named, so adding a wine from this screen can ask for the list again.
  async function loadAvailableWines() {
    setSearched(null);
    await refreshLookup();
  }

  // The device's copy changed — the sync, or a change saved here: the
  // tasting is the copy's. Online it is the server's, freshly kept, so the
  // notice stays off.
  useEffect(() => {
    const changed = (event: Event) => {
      const eventSpace = (event as CustomEvent<{ spaceId: string }>).detail.spaceId;
      if (eventSpace !== spaceId || userId.length === 0 || sessionId.length === 0) return;
      void showCopy(async () => {
        const copy = await readCopy();
        return copy.detail === null ? undefined : copy;
      }, !navigator.onLine);
    };
    globalThis.addEventListener(sessionsChangedEvent, changed);
    return () => globalThis.removeEventListener(sessionsChangedEvent, changed);
  }, [readCopy, sessionId, showCopy, spaceId, userId]);

  const winesNotInFlight = useMemo(() => {
    const used = new Set(detail?.data.wines.map((entry: SessionWine) => entry.wine.id) ?? []);
    return availableWines.filter((wine) => !used.has(wine.id));
  }, [availableWines, detail]);

  async function move(index: number, direction: -1 | 1) {
    if (detail === null || user === null) return;
    const target = index + direction;
    if (target < 0 || target >= detail.data.wines.length) return;
    const ordered = detail.data.wines.map((entry: SessionWine) => entry.id);
    const currentId = ordered[index];
    const targetId = ordered[target];
    if (currentId === undefined || targetId === undefined) return;
    ordered[index] = targetId;
    ordered[target] = currentId;
    setError(false);
    try {
      await queueSessionOrder({
        orderedSessionWineIds: ordered,
        sessionId,
        spaceId,
        userId: user.uid,
      });
      await refreshStatus();
      await showSaved();
      if (navigator.onLine) void flush(spaceId);
    } catch {
      setError(true);
    }
  }

  async function addSelected() {
    if (user === null) return;
    setError(false);
    try {
      await queueSessionWines({
        sessionId,
        spaceId,
        userId: user.uid,
        // From the choice itself: searching replaces what is visible, and a
        // wine ticked before a search would otherwise be dropped from the flight.
        wines: await wholeWines(user, user.uid, spaceId, choice.chosen),
      });
      choice.clear();
      await refreshStatus();
      await showSaved();
      if (navigator.onLine) void flush(spaceId);
    } catch {
      setError(true);
    }
  }

  /** Refresh the pickable wines from the server as the reader types. */
  async function searchWines(query: string) {
    if (user === null || !navigator.onLine) return;
    try {
      setSearched(await lookupWines(user, spaceId, query));
    } catch {
      // Keep whatever is already offered.
    }
  }

  const addSearch = useWineSearch(winesNotInFlight, searchWines);
  // A wine already ticked stays on screen even when the search stops returning
  // it, so it can be unticked rather than becoming invisible and still added.
  const addVisible = [
    ...addSearch.shown,
    ...choice.chosen.filter((wine) => !addSearch.shown.some((shown) => shown.id === wine.id)),
  ] as WineLookupItem[];

  if (detail === null) {
    // Asked of the server and of the device, and neither had it: said so,
    // rather than «opening» for ever.
    const failed = screen.data?.failed === true || (screen.data?.fromCopy === true && !online);
    return (
      <section className="sessions-page">
        <div className="empty-state">
          <h1>{failed ? t("sessions.title") : t("sessions.loading")}</h1>
          {failed ? (
            <LoadError
              message={t("sessions.detailLoadError")}
              onRetry={() => void screen.refetch()}
              retrying={screen.isFetching}
            />
          ) : (
            <p>{t("sessions.loadingBody")}</p>
          )}
        </div>
      </section>
    );
  }

  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(detail.data.session.startsAt));
  const comparisonByFlight = new Map<string, ComparisonWine>(
    comparison?.data.wines.map((entry: ComparisonWine) => [entry.sessionWineId, entry]) ?? [],
  );

  return (
    <section className="sessions-page">
      <header className="page-heading session-detail-heading">
        <div>
          {/* The way back sits above the title, where the evidence page has it. */}
          <Link className="text-link" to="/sessions">
            {t("sessions.backAction")}
          </Link>
          <p className="eyebrow">{t(`sessions.status.${detail.data.session.status}`)}</p>
          <h1>{detail.data.session.name}</h1>
          <p>
            {date}
            {detail.data.session.venueText === null ? null : (
              <>
                {" · "}
                <MapLink
                  className="venue-link"
                  latitude={detail.data.session.venueLatitude}
                  longitude={detail.data.session.venueLongitude}
                  name={detail.data.session.venueText}
                >
                  {detail.data.session.venueText}
                </MapLink>
              </>
            )}
          </p>
        </div>
      </header>
      {usingCache ? (
        <p className="cache-note" role="status">
          {t("sessions.cached")}
        </p>
      ) : null}
      <p className="local-save-state" role="status">
        {t(`sync.${status}`)}
      </p>
      {error ? (
        <p className="form-error" role="alert">
          {t("sessions.saveError")}
        </p>
      ) : null}

      <section aria-labelledby="flight-heading" className="session-section">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow">{t("sessions.flightEyebrow")}</p>
            <h2 id="flight-heading">{t("sessions.flightTitle")}</h2>
          </div>
          <span>{t("sessions.wineCount", { count: detail.data.wines.length })}</span>
        </div>
        {detail.data.wines.length === 0 ? (
          <p>{t("sessions.emptyFlight")}</p>
        ) : (
          <ol className="flight-list">
            {detail.data.wines.map((entry: SessionWine, index: number) => {
              const compared = comparisonByFlight.get(entry.id);
              return (
                <li className="flight-card" key={entry.id}>
                  <span aria-hidden="true" className="flight-position">
                    {index + 1}
                  </span>
                  <div className="flight-card__wine">
                    <p>{entry.wine.producerName}</p>
                    <h3>{entry.wine.displayName}</h3>
                    <span>
                      {entry.wine.nonVintage ? "NV" : (entry.wine.vintageYear ?? "—")}
                      {entry.servingLabel === null ? "" : ` · ${entry.servingLabel}`}
                    </span>
                  </div>
                  <div className="flight-card__state">
                    <span>
                      {entry.ownNoteState === null
                        ? t("sessions.note.notStarted")
                        : t(`sessions.note.${entry.ownNoteState}`)}
                    </span>
                    <span>
                      {t("sessions.submissionCount", { count: entry.submittedNoteCount })}
                    </span>
                    {compared?.groupScore === null || compared === undefined ? null : (
                      <strong>{t("sessions.groupScore", { score: compared.groupScore })}</strong>
                    )}
                  </div>
                  <div className="flight-card__actions">
                    <button
                      aria-label={t("sessions.moveUpLabel", { wine: entry.wine.displayName })}
                      className="icon-button"
                      disabled={index === 0}
                      onClick={() => void move(index, -1)}
                      type="button"
                    >
                      ↑
                    </button>
                    <button
                      aria-label={t("sessions.moveDownLabel", { wine: entry.wine.displayName })}
                      className="icon-button"
                      disabled={index === detail.data.wines.length - 1}
                      onClick={() => void move(index, 1)}
                      type="button"
                    >
                      ↓
                    </button>
                    <Link
                      className="action-link action-link--primary"
                      to={`/wines/${entry.wine.id}/taste?sessionId=${sessionId}&sessionWineId=${entry.id}${entry.ownNoteId === null ? "" : `&noteId=${entry.ownNoteId}`}`}
                    >
                      {entry.ownNoteId === null
                        ? t("sessions.note.startAction")
                        : t("sessions.note.editAction")}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/*
        Always shown, and always able to create. Hiding this whole section when
        every saved wine was already in the flight meant a session you had sat
        down to taste new bottles at offered you nothing at all.
      */}
      <section aria-labelledby="add-wines-heading" className="session-section">
        <h2 id="add-wines-heading">{t("sessions.addWinesTitle")}</h2>
        {winesNotInFlight.length === 0 ? null : (
          <>
            <input
              aria-label={t("winePicker.filterLabel")}
              className="wine-picker-field__filter"
              onChange={(event) => addSearch.setFilter(event.target.value)}
              placeholder={t("winePicker.filterPlaceholder")}
              type="search"
              value={addSearch.filter}
            />
            <div className="wine-picker-grid">
              {addVisible.map((wine) => (
                <label className="wine-picker" key={wine.id}>
                  <input
                    checked={choice.isChosen(wine.id)}
                    onChange={(event) => choice.toggle(wine, event.target.checked)}
                    type="checkbox"
                  />
                  <span>
                    <strong>{wine.displayName}</strong>
                    <small>{wine.producerName}</small>
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
        {winesNotInFlight.length === 0 ? null : (
          <button
            className="primary-button"
            disabled={choice.ids.length === 0}
            onClick={() => void addSelected()}
            type="button"
          >
            {t("sessions.addWinesAction")}
          </button>
        )}
        <NewWineInline onCreated={() => loadAvailableWines()} />
      </section>

      <section aria-labelledby="comparison-heading" className="session-section">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow">{t("sessions.comparisonEyebrow")}</p>
            <h2 id="comparison-heading">{t("sessions.comparisonTitle")}</h2>
          </div>
        </div>
        {comparison === null ||
        comparison.data.wines.every((wine: ComparisonWine) => wine.noteCount === 0) ? (
          <p>{t("sessions.comparisonEmpty")}</p>
        ) : (
          <div className="comparison-grid">
            {detail.data.wines.map((flight: SessionWine) => {
              const item = comparisonByFlight.get(flight.id);
              if (item === undefined || item.noteCount === 0) return null;
              return (
                <article
                  className="comparison-card"
                  data-divisive={comparison.data.mostDivisiveSessionWineId === flight.id}
                  key={flight.id}
                >
                  <div>
                    <p>{flight.wine.producerName}</p>
                    <h3>{flight.wine.displayName}</h3>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("sessions.sampleSize")}</dt>
                      <dd>{item.noteCount}</dd>
                    </div>
                    <div>
                      <dt>{t("sessions.rank")}</dt>
                      <dd>{item.rank ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>{t("sessions.groupScoreLabel")}</dt>
                      <dd>
                        {item.groupScore === null ? t("sessions.notEnoughScores") : item.groupScore}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("sessions.buyAgain")}</dt>
                      <dd>{item.buyAgainCount}</dd>
                    </div>
                  </dl>
                  {item.descriptorOverlap.length === 0 ? null : (
                    <p>
                      {t("sessions.overlap", {
                        descriptors: item.descriptorOverlap
                          .map((code: string) => descriptorText(code, locale)?.label ?? code)
                          .join(", "),
                      })}
                    </p>
                  )}
                  {comparison.data.mostDivisiveSessionWineId === flight.id ? (
                    <span className="warning-chip">{t("sessions.mostDivisive")}</span>
                  ) : null}
                  <ul className="participant-list">
                    {item.participants.map((participant: ComparisonParticipant) => (
                      <li key={participant.authorUserId}>
                        <span>{participant.displayName}</span>
                        <strong>{participant.score100 ?? "—"}</strong>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
