import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { countryOptionsFor } from "../components/country-options";
import { NeedsConnection } from "../components/NeedsConnection";
import { emptyFilters, type MemoryFilterState } from "./list-ask";

/**
 * My wines' search and filters (Q-02: split out of `WineMemoryPage`).
 *
 * Only the free-text search stays open. The eleven refinements below it
 * pushed the wines themselves off the first screen, which inverted the point
 * of the page: this is a place to look at what you drank, not a place to fill
 * in a form. They collapse by default, and the summary reports how many are
 * active so a narrowed list is never silently narrowed.
 */
export function MemoryFilters({
  activeFilterCount,
  filters,
  online,
  query,
  setFilters,
  setQuery,
  setWineType,
  wineType,
}: {
  activeFilterCount: number;
  filters: MemoryFilterState;
  online: boolean;
  query: string;
  setFilters: Dispatch<SetStateAction<MemoryFilterState>>;
  setQuery: (query: string) => void;
  setWineType: (wineType: string) => void;
  wineType: string;
}) {
  const { i18n, t } = useTranslation();
  return (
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
              {(["red", "white", "rose", "sparkling", "fortified", "orange", "other"] as const).map(
                (type) => (
                  <option key={type} value={type}>
                    {t(`quickLog.wineType.${type}`)}
                  </option>
                ),
              )}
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
  );
}
