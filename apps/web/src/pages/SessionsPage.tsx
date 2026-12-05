import "./SessionsPage.css";

import type { TastingSessionResponse } from "@vadevi/contracts";
import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { LoadError } from "../components/LoadError";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { MapLink } from "../components/MapLink";
import { useNextPage, useServerOrCopy, useShowCopy } from "../lib/offline-query";
import { offlineDatabase } from "../offline/database";
import { sessionsChangedEvent } from "../offline/events";
import { cacheSessionList } from "../offline/sessions-and-deep-notes";
import { listTastingSessions } from "../services/tasting";
import { useSession } from "../session/SessionContext";
import { SmoothLink } from "../motion/SmoothLink";

type SessionSummary = TastingSessionResponse["data"];

interface SessionList {
  nextCursor: string | null;
  sessions: SessionSummary[];
}

export function SessionsPage() {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const queryKey = useMemo(() => ["sessions", userId, spaceId], [spaceId, userId]);
  const readCopy = useCallback(async (): Promise<SessionList> => {
    const snapshots = await offlineDatabase.tastingSessions
      .where("[userId+spaceId]")
      .equals([userId, spaceId])
      .toArray();
    return {
      nextCursor: null,
      sessions: snapshots
        .map((snapshot) => snapshot.detail.data.session)
        .sort((left, right) => right.startsAt.localeCompare(left.startsAt)),
    };
  }, [spaceId, userId]);
  const list = useServerOrCopy<SessionList>(
    queryKey,
    {
      ask: async (signal) => {
        const response = await listTastingSessions(user!, spaceId, signal);
        return { nextCursor: response.nextCursor, sessions: response.data };
      },
      copy: readCopy,
      keep: ({ sessions }) => cacheSessionList(userId, spaceId, sessions),
    },
    { enabled: user !== null },
  );
  const sessions = list.data?.value.sessions ?? [];
  const nextCursor = list.data?.value.nextCursor ?? null;
  const usingCache = list.data?.fromCopy ?? false;
  const { loading: loadingMore, nextPage } = useNextPage<SessionList>(queryKey);
  const showCopy = useShowCopy<SessionList>(queryKey);

  // The device's copy changed — a tasting saved here, or the sync: the list
  // is the copy's, as it was before the cache (sessions saved on this device
  // and not yet sent are only there).
  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ spaceId: string }>).detail;
      if (detail.spaceId === spaceId && userId.length > 0) {
        void showCopy(readCopy, !navigator.onLine);
      }
    };
    globalThis.addEventListener(sessionsChangedEvent, changed);
    return () => globalThis.removeEventListener(sessionsChangedEvent, changed);
  }, [readCopy, showCopy, spaceId, userId]);

  function showMore() {
    if (user === null || nextCursor === null) return;
    void nextPage(
      () => listTastingSessions(user, spaceId, undefined, nextCursor),
      (current, page) => ({
        nextCursor: page.nextCursor,
        sessions: [...current.sessions, ...page.data],
      }),
    );
  }

  const dateFormatter = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section className="sessions-page">
      <header className="page-heading sessions-heading">
        <div>
          <p className="eyebrow">{t("sessions.eyebrow")}</p>
          <h1>{t("sessions.title")}</h1>
          <p>{t("sessions.body")}</p>
        </div>
        <Link className="action-link action-link--primary" to="/sessions/new">
          {t("sessions.newAction")}
        </Link>
      </header>
      {list.data?.failed === true ? (
        <LoadError
          message={t("sessions.loadError")}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : usingCache ? (
        <p className="cache-note" role="status">
          {t("sessions.cached")}
        </p>
      ) : null}
      {sessions.length === 0 ? (
        <div className="empty-state">
          <h2>{t("sessions.emptyTitle")}</h2>
          <p>{t("sessions.emptyBody")}</p>
          <Link className="action-link action-link--secondary" to="/sessions/new">
            {t("sessions.newAction")}
          </Link>
        </div>
      ) : (
        <div className="session-card-grid">
          {sessions.map((session) => (
            <article className="session-card" key={session.id}>
              <div className="session-card__meta">
                <span className="status-chip" data-status={session.status}>
                  {t(`sessions.status.${session.status}`)}
                </span>
                <time dateTime={session.startsAt}>
                  {dateFormatter.format(new Date(session.startsAt))}
                </time>
              </div>
              <h2>{session.name}</h2>
              {session.venueText === null ? null : (
                <p>
                  <MapLink
                    className="venue-link"
                    latitude={session.venueLatitude}
                    longitude={session.venueLongitude}
                    name={session.venueText}
                  >
                    {session.venueText}
                  </MapLink>
                </p>
              )}
              <p className="session-card__counts">
                {t("sessions.wineCount", { count: session.wineCount })} ·{" "}
                {t("sessions.submissionCount", { count: session.submittedNoteCount })}
              </p>
              <SmoothLink
                className="action-link action-link--secondary"
                to={`/sessions/${session.id}`}
              >
                {t("sessions.openAction")}
              </SmoothLink>
            </article>
          ))}
        </div>
      )}
      {nextCursor === null ? null : (
        <LoadMoreButton count={sessions.length} loading={loadingMore} onClick={() => showMore()} />
      )}
    </section>
  );
}
