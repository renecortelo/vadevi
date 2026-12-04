import type { RegionPointsResponse, WineSummary } from "@vadevi/contracts";
import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../auth/AuthContext";
import { LoadError } from "../components/LoadError";
import type { MapPoint } from "../components/PointsMap";
import { PointsMap } from "../components/PointsMap";
import { SheetPointsMap } from "../library/SheetPointsMap";
import { getRegionPoints } from "../services/api";

const TileMap = lazy(() =>
  import("../components/TileMap").then((module) => ({ default: module.TileMap })),
);

export type MapKind = "region" | "venue";

/**
 * My wines on a map, by where they were drunk or by their region (Q-02: split
 * out of `WineMemoryPage`). Which of the two is the page's, so it holds when
 * the reader looks at another view and comes back.
 */
export function MemoryMap({
  mapKind,
  mapTiles,
  setMapKind,
  spaceId,
  wines,
}: {
  mapKind: MapKind;
  mapTiles: boolean;
  setMapKind: (kind: MapKind) => void;
  spaceId: string;
  wines: readonly WineSummary[];
}) {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const [regionPoints, setRegionPoints] = useState<RegionPointsResponse["data"]>([]);
  // A failed read is said, with a way to try again: it used to read as «none
  // of your wines has a region» (Q-01).
  const [regionsFailed, setRegionsFailed] = useState(false);
  useEffect(() => {
    if (user === null || mapKind !== "region" || regionsFailed) return;
    const controller = new AbortController();
    void getRegionPoints(user, spaceId, i18n.language, controller.signal)
      .then(setRegionPoints)
      .catch(() => {
        if (!controller.signal.aborted) setRegionsFailed(true);
      });
    return () => controller.abort();
  }, [i18n.language, mapKind, regionsFailed, spaceId, user]);

  return (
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
              {regionsFailed ? (
                <LoadError
                  message={t("memory.mapRegionLoadError")}
                  onRetry={() => setRegionsFailed(false)}
                  retrying={false}
                />
              ) : active.length === 0 ? (
                <p className="section-help">{empty}</p>
              ) : null}
              <SheetPointsMap label={t("memory.mapLabel")} points={active} />
            </>
          );
        }
        // A real map whenever the deployment serves tiles — empty or not, so
        // it draws the world even before any point exists rather than hiding
        // behind the schematic. The schematic is only the no-tiles fallback.
        if (mapTiles) {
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
  );
}
