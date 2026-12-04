import type { TastingSessionResponse } from "@vadevi/contracts";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { SmoothLink } from "../motion/SmoothLink";

/** The Space's events, from the device's copy (Q-02: split out of `WineMemoryPage`). */
export function MemorySessions({
  sessions,
}: {
  sessions: readonly TastingSessionResponse["data"][];
}) {
  const { i18n, t } = useTranslation();
  return sessions.length === 0 ? (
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
  );
}
