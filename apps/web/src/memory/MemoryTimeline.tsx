import type { WineSummary } from "@vadevi/contracts";
import { useTranslation } from "react-i18next";

import { SmoothLink } from "../motion/SmoothLink";

/** My wines by the day they were last tasted, or logged (Q-02: split out of `WineMemoryPage`). */
export function MemoryTimeline({ wines }: { wines: readonly WineSummary[] }) {
  const { i18n, t } = useTranslation();
  return (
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
  );
}
