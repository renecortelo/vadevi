import type { WineSummary } from "@vadevi/contracts";
import { type Dispatch, type SetStateAction, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { useLibraryNames } from "../library/names";
import { SmoothLink } from "../motion/SmoothLink";
import { duplicateKey } from "./list-ask";

/** The table columns a reader can order by; actions is not one. */
export type SortColumn =
  "displayName" | "noteCount" | "producerName" | "region" | "score100" | "vintageYear" | "wineType";

export type TableSort = { column: SortColumn; direction: "asc" | "desc" };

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

/**
 * My wines as a table (Q-02: split out of `WineMemoryPage`). A reader can
 * order by any column, on top of whatever order the list arrived in: it sorts
 * what is loaded rather than asking the server, so it stays instant and works
 * offline; the dropdown still decides the fetch. The order chosen is the
 * page's, so it holds when the reader looks at another view and comes back.
 */
export function MemoryTable({
  duplicateCounts,
  names,
  setTableSort,
  tableSort,
  wines,
}: {
  duplicateCounts: ReadonlyMap<string, number>;
  names: ReturnType<typeof useLibraryNames>;
  setTableSort: Dispatch<SetStateAction<TableSort | null>>;
  tableSort: TableSort | null;
  wines: readonly WineSummary[];
}) {
  const { i18n, t } = useTranslation();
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

  const toggleSort = useCallback(
    (column: SortColumn) => {
      setTableSort((current) =>
        current?.column === column
          ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
          : { column, direction: "asc" },
      );
    },
    [setTableSort],
  );

  return (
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
                    active ? (tableSort.direction === "asc" ? "ascending" : "descending") : "none"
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
              <td>{wine.nonVintage ? t("quickLog.nonVintageShort") : (wine.vintageYear ?? "—")}</td>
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
  );
}
