import type { TastingHistoryEntry } from "@vadevi/contracts";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { getWineTastings } from "../services/tasting";
import { MapLink } from "./MapLink";
import { VoiceOrigin } from "./VoiceOrigin";
import { LoadError } from "./LoadError";

/**
 * A wine's tastings, with the way in to record another.
 *
 * A wine holds many tastings — the same bottle, or a re-visit years apart — so
 * this is the one place they gather: how many there are, each one openable to
 * read (and from there, to correct), and the button to add another. The button
 * says "record another" once any exist, because a bare "taste this" reads as if
 * the wine had never been opened.
 *
 * Two shapes. On the evidence page it stands open as a section; on a memory card
 * it starts collapsed behind its count, because a hundred cards cannot each
 * carry a list. Both fetch lazily — the card only when expanded — so the list is
 * never loaded for wines nobody looks at.
 */
export function TastingHistory({
  compact = false,
  count = 0,
  spaceId,
  wineId,
}: {
  /** Card mode: collapsed behind the count, expanded on demand. */
  compact?: boolean;
  /** Known up front (the summary carries it), so the toggle reads true before
   *  the list is fetched, and a wine never tasted shows only the way to start. */
  count?: number;
  spaceId: string;
  wineId: string;
}) {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const [tastings, setTastings] = useState<TastingHistoryEntry[] | null>(null);
  // A failed read is said, with a way to try again: it used to read as «no
  // tastings», which a wine that has some never is (Q-01).
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(!compact);

  useEffect(() => {
    if (user === null || !open || tastings !== null || failed) return;
    const controller = new AbortController();
    void getWineTastings(user, spaceId, wineId, controller.signal)
      .then(setTastings)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [failed, open, spaceId, tastings, user, wineId]);

  // The fetched list once it arrives, else the seeded count for the label.
  const shown = tastings ?? [];
  const known = tastings === null ? count : shown.length;

  // On a card a wine never tasted has nothing to list; the card itself carries
  // the way to begin, in its row of actions.
  if (compact && known === 0) return null;

  const list =
    shown.length === 0 ? null : (
      <ul className="tasting-history__list">
        {shown.map((entry) => (
          <li key={entry.id}>
            <div>
              <strong>
                {new Date(entry.tastedAt).toLocaleDateString(i18n.language)}{" "}
                <VoiceOrigin creationMethod={entry.creationMethod} />
              </strong>
              <span>
                {entry.isSelf ? t("evidence.historyYou") : entry.authorName}
                {entry.score100 === null ? "" : ` · ${entry.score100}/100`}
              </span>
              {entry.venueName === null ? null : (
                <span>
                  <MapLink
                    className="venue-link"
                    latitude={entry.venueLatitude}
                    longitude={entry.venueLongitude}
                    name={entry.venueName}
                  >
                    {entry.venueName}
                  </MapLink>
                </span>
              )}
            </div>
            {/* Only your own tasting opens to read and correct; the server
                refuses anybody else's, so the link would be a dead end. */}
            {entry.isSelf ? (
              <Link className="text-link" to={`/wines/${wineId}/tastings/${entry.id}`}>
                {t("evidence.historyRead")}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    );

  return (
    <section className="tasting-history">
      {compact ? (
        // The same shape as the card's other actions, with a chevron that turns.
        <button
          aria-expanded={open}
          className="action-link action-link--secondary tasting-history__toggle"
          onClick={() => setOpen((current) => !current)}
          type="button"
        >
          {t("evidence.historyToggle", { count: known })}
        </button>
      ) : (
        <h2 id="tasting-history">{t("evidence.historyTitle")}</h2>
      )}
      {open ? (
        <div className="tasting-history__panel">
          {tastings !== null ? (
            list
          ) : failed ? (
            <LoadError
              message={t("evidence.historyLoadError")}
              onRetry={() => setFailed(false)}
              retrying={false}
            />
          ) : (
            <p className="section-help">{t("evidence.historyLoading")}</p>
          )}
          {/* On the evidence page the way to add a tasting lives here; on a
              card it is in the card's own row of actions. */}
          {compact ? null : (
            <Link className="action-link action-link--secondary" to={`/wines/${wineId}/taste`}>
              {known === 0 ? t("evidence.firstTasting") : t("evidence.anotherTasting")}
            </Link>
          )}
        </div>
      ) : null}
    </section>
  );
}
