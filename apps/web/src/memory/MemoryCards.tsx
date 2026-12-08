import type { WineSummary } from "@vadevi/contracts";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { PrivateWineImage } from "../components/PrivateWineImage";
import { TastingHistory } from "../components/TastingHistory";
import type { useLibraryNames } from "../library/names";
import { SmoothLink } from "../motion/SmoothLink";
import { duplicateKey } from "./list-ask";

/** My wines as cards (Q-02: split out of `WineMemoryPage`). */
export function MemoryCards({
  duplicateCounts,
  names,
  onEdit,
  spaceId,
  wines,
}: {
  duplicateCounts: ReadonlyMap<string, number>;
  names: ReturnType<typeof useLibraryNames>;
  onEdit: (wine: WineSummary) => void;
  spaceId: string;
  wines: readonly WineSummary[];
}) {
  const { t } = useTranslation();
  return (
    <div className="wine-card-grid">
      {wines.map((wine) => (
        <article className="wine-card" key={wine.id}>
          {/* The picture opens the wine too, for a finger or a pointer. For a
              keyboard or a screen reader it would be a third stop to the same
              place — the name below and «Evidence» already go there — and it
              was announced as «Evidence» while it showed the wine's name
              (P32, R-02; WCAG 2.5.3), so it is left out of both. */}
          <Link
            aria-hidden="true"
            className="wine-card__image"
            tabIndex={-1}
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
              <span>{wine.score100 === null ? t("memory.notRated") : `${wine.score100}/100`}</span>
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
              <Link className="action-link action-link--secondary" to={`/wines/${wine.id}/taste`}>
                {wine.noteCount === 0 ? t("evidence.firstTasting") : t("evidence.anotherTasting")}
              </Link>
              {/* A wine logged in a hurry is a wine worth correcting. */}
              <button
                className="action-link action-link--secondary"
                onClick={() => onEdit(wine)}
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
              <TastingHistory compact count={wine.noteCount} spaceId={spaceId} wineId={wine.id} />
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
