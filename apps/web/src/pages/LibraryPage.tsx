import "./LibraryPage.css";

import { useQuery } from "@tanstack/react-query";
import type { LibrarySearchResponse, LibraryTopic, RegionDesignation } from "@vadevi/contracts";
import { resolveSupportedLocale } from "@vadevi/i18n/runtime";
import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useSearchParams } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { GrapesIcon, WineTypeIcon } from "../brand/NavIcons";
import { designationKey } from "../library/designation";
import { flagOf } from "../library/flag";
import { LibraryTabs } from "../library/LibraryTabs";
import { type LibraryShelf, libraryShelves } from "../library/shelves";
import { useLibraryTrail } from "../library/trail";
import { TrailBackLink } from "../library/TrailBackLink";
import { libraryStaleTime } from "../lib/query-client";
import { useViewTransition } from "../motion/useViewTransition";
import { listLibraryGrapes, listLibraryRegions, listLibraryTopics } from "../services/library";

type Tab = LibraryShelf;

// The wheels and the atlas draw and load more than a list: fetched when
// their tab opens.
const LibraryWheels = lazy(() =>
  import("../library/LibraryWheels").then((module) => ({ default: module.LibraryWheels })),
);
const LibraryAtlas = lazy(() =>
  import("../library/LibraryAtlas").then((module) => ({ default: module.LibraryAtlas })),
);
const LibraryGlasses = lazy(() =>
  import("../library/LibraryGlasses").then((module) => ({ default: module.LibraryGlasses })),
);

/** The countries the atlas has registered names for. */
const atlasCountries = [
  "AR",
  "AT",
  "AU",
  "BE",
  "BG",
  "BR",
  "CA",
  "CH",
  "CL",
  "CY",
  "CZ",
  "DE",
  "DK",
  "ES",
  "FR",
  "GB",
  "GE",
  "GR",
  "HR",
  "HU",
  "IT",
  "JP",
  "LU",
  "MD",
  "MT",
  "MX",
  "NL",
  "NZ",
  "PT",
  "RO",
  "SI",
  "SK",
  "US",
  "UY",
  "ZA",
];

/** The designations a country's register gives: the EU's two, or its own. */
const designationsOf = (country: string): RegionDesignation[] =>
  country === "US"
    ? ["AVA"]
    : country === "NZ" || country === "AU" || country === "JP"
      ? ["GI"]
      : country === "ZA"
        ? ["WO"]
        : country === "CL"
          ? ["DO"]
          : country === "AR"
            ? ["IG", "DOC"]
            : country === "CA"
              ? ["VQA", "GI"]
              : country === "CH"
                ? ["AOC"]
                : country === "BR"
                  ? ["IP", "DO"]
                  : country === "UY"
                    ? ["WR"]
                    : country === "MX"
                      ? ["PGI", "WR"]
                      : ["PDO", "PGI"];

/** Where a reader of each language most likely starts looking. */
const homeCountry: Record<string, string> = {
  ca: "ES",
  de: "DE",
  en: "ES",
  es: "ES",
  fr: "FR",
  it: "IT",
  nl: "NL",
  "pt-PT": "PT",
};

const topicCategories: LibraryTopic["category"][] = ["kind", "farming", "method", "concept"];

/** Accents and case set aside, so "garnaxa" finds "Garnatxa" and "rose" "Rosé". */
function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase();
}

/**
 * The wine library, browsed: the grapes as a gallery, the EU's registered
 * wine names country by country, and the styles and methods explained — all
 * read from the library itself, with no model involved. The tab and the
 * filters live in the address, so going back to the list keeps one's place.
 */
export function LibraryPage() {
  const { i18n, t } = useTranslation();
  const locale = resolveSupportedLocale(i18n.language);
  const [search, setSearch] = useSearchParams();
  const tab: Tab = libraryShelves.includes(search.get("tab") as Tab)
    ? (search.get("tab") as Tab)
    : "grapes";
  const query = search.get("q") ?? "";
  // The way back to where the reader came in from (a grape's card, a wine),
  // kept while they switch shelves and filters.
  const { state } = useLocation();
  const cameFrom = useLibraryTrail();

  const update = (changes: Record<string, string | null>) =>
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, state },
    );

  return (
    <section className="library-page">
      {cameFrom === null ? null : (
        <p className="section-help library-back">
          <TrailBackLink />
        </p>
      )}
      <header className="page-heading">
        <div>
          <h1>{t("library.home.title")}</h1>
          <p>{t("library.home.intro")}</p>
        </div>
      </header>

      <LibraryTabs current={tab} onSelect={(option) => update({ q: null, tab: option })} />

      {tab === "wheels" || tab === "atlas" || tab === "glasses" ? (
        <Suspense fallback={<p role="status">{t("library.loading")}</p>}>
          {tab === "wheels" ? (
            <LibraryWheels />
          ) : tab === "glasses" ? (
            <LibraryGlasses />
          ) : (
            <LibraryAtlas />
          )}
        </Suspense>
      ) : (
        <LibraryShelf locale={locale} query={query} search={search} tab={tab} update={update} />
      )}
    </section>
  );
}

/** A shelf that is a list: searched, filtered, and its items each a link. */
function LibraryShelf({
  locale,
  query,
  search,
  tab,
  update,
}: FilterProps & { query: string; tab: Exclude<Tab, "atlas" | "glasses" | "wheels"> }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="library-filters">
        <label className="library-filters__search">
          <span>{t("library.home.search")}</span>
          <input
            onChange={(event) => update({ q: event.target.value })}
            placeholder={t(`library.home.searchPlaceholder.${tab}`)}
            type="search"
            value={query}
          />
        </label>
        {tab === "grapes" ? (
          <GrapeFilters locale={locale} search={search} update={update} />
        ) : tab === "regions" ? (
          <RegionFilters locale={locale} search={search} update={update} />
        ) : null}
      </div>

      {tab === "grapes" ? (
        <GrapeGallery locale={locale} query={query} search={search} />
      ) : tab === "regions" ? (
        <RegionList
          country={search.get("country") ?? homeCountry[locale] ?? "ES"}
          query={query}
          search={search}
        />
      ) : (
        <TopicList locale={locale} query={query} />
      )}
    </>
  );
}

type FilterProps = {
  locale: string;
  search: URLSearchParams;
  update: (changes: Record<string, string | null>) => void;
};

function GrapeFilters({ search, update }: FilterProps) {
  const { t } = useTranslation();
  return (
    <label>
      <span>{t("library.home.colorFilter")}</span>
      <select
        onChange={(event) => update({ color: event.target.value })}
        value={search.get("color") ?? ""}
      >
        <option value="">{t("library.home.any")}</option>
        {(["red", "white", "pink"] as const).map((color) => (
          <option key={color} value={color}>
            {t(`library.color.${color}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

function RegionFilters({ locale, search, update }: FilterProps) {
  const { i18n, t } = useTranslation();
  const names = new Intl.DisplayNames([i18n.language], { type: "region" });
  const countries = atlasCountries
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((left, right) => left.name.localeCompare(right.name, i18n.language));
  return (
    <>
      <label>
        <span>{t("library.home.countryFilter")}</span>
        <select
          onChange={(event) => update({ country: event.target.value })}
          value={search.get("country") ?? homeCountry[locale] ?? "ES"}
        >
          {countries.map((country) => (
            <option key={country.code} value={country.code}>
              {flagOf(country.code)} {country.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t("library.home.typeFilter")}</span>
        <select
          onChange={(event) => update({ type: event.target.value })}
          value={search.get("type") ?? ""}
        >
          <option value="">{t("library.home.any")}</option>
          {designationsOf(search.get("country") ?? homeCountry[locale] ?? "ES").map((type) => (
            <option key={type} value={type}>
              {t(designationKey(type))}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

/** Loads a list once per key, and says when it is loading or failed. */
/**
 * A shelf's list, cached for the library's lifetime (P-04): back from a card,
 * the gallery is drawn at once instead of asked for again. The key names the
 * list — shelf, filters, language — and nothing personal.
 */
function useList<T>(key: string, load: (signal: AbortSignal) => Promise<T[]>) {
  const list = useQuery({
    queryFn: ({ signal }) => load(signal),
    queryKey: ["library", "list", key],
    retry: 1,
    staleTime: libraryStaleTime,
  });
  if (list.isPending) return null;
  return list.isError
    ? { items: [] as T[], key, status: "error" as const }
    : { items: list.data, key, status: "ready" as const };
}

function Status({ state }: { state: { status: "error" | "ready" } | null }) {
  const { t } = useTranslation();
  if (state === null) return <p role="status">{t("library.loading")}</p>;
  if (state.status === "error") return <p role="alert">{t("library.error")}</p>;
  return null;
}

function GrapeGallery({
  locale,
  query,
  search,
}: {
  locale: string;
  query: string;
  search: URLSearchParams;
}) {
  const { i18n, t } = useTranslation();
  const transition = useViewTransition();
  const { user } = useAuth();
  const state = useList<LibrarySearchResponse["data"][number]>(
    `grapes:${locale}:${user?.uid ?? ""}`,
    (signal) =>
      user === null
        ? Promise.resolve([])
        : listLibraryGrapes(user, resolveSupportedLocale(locale), signal),
  );
  const color = search.get("color") ?? "";
  const names = new Intl.DisplayNames([i18n.language], { type: "region" });
  const shown = useMemo(
    () =>
      (state?.items ?? []).filter(
        (grape) =>
          (color === "" || grape.color === color) &&
          (query === "" || fold(grape.name).includes(fold(query))),
      ),
    [color, query, state],
  );
  if (state === null || state.status === "error") return <Status state={state} />;
  return (
    <>
      <p className="section-help">{t("library.home.count", { count: shown.length })}</p>
      <ul className="library-gallery">
        {shown.map((grape) => (
          <li key={grape.id}>
            <Link
              onClick={transition(`/library/grapes/${grape.id}`)}
              to={`/library/grapes/${grape.id}`}
            >
              {grape.imagePath === null ? (
                <span aria-hidden="true" className="library-gallery__placeholder">
                  <GrapesIcon />
                </span>
              ) : (
                <img alt="" decoding="async" loading="lazy" src={`/${grape.imagePath}`} />
              )}
              <strong>{grape.name}</strong>
              <span>
                {[
                  grape.originCountryCode === null
                    ? null
                    : `${flagOf(grape.originCountryCode)} ${names.of(grape.originCountryCode) ?? grape.originCountryCode}`,
                  grape.color === null ? null : t(`library.color.${grape.color}`),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 ? <p>{t("library.home.none")}</p> : null}
    </>
  );
}

function RegionList({
  country,
  query,
  search,
}: {
  country: string;
  query: string;
  search: URLSearchParams;
}) {
  const { t } = useTranslation();
  const transition = useViewTransition();
  const { user } = useAuth();
  const state = useList(`regions:${country}:${user?.uid ?? ""}`, (signal) =>
    user === null ? Promise.resolve([]) : listLibraryRegions(user, country, signal),
  );
  const type = search.get("type") ?? "";
  const shown = useMemo(
    () =>
      (state?.items ?? []).filter(
        (region) =>
          (type === "" || region.giType === type) &&
          (query === "" || fold(region.name).includes(fold(query))),
      ),
    [query, state, type],
  );
  if (state === null || state.status === "error") return <Status state={state} />;
  return (
    <>
      <p className="section-help">{t("library.home.count", { count: shown.length })}</p>
      <ul className="library-rows">
        {shown.map((region) => (
          <li key={region.id}>
            <Link
              onClick={transition(`/library/regions/${region.id}`)}
              to={`/library/regions/${region.id}`}
            >
              <span aria-hidden="true">{flagOf(region.countryCode)}</span>
              <strong>{region.name}</strong>
              <span className="library-rows__type">{t(designationKey(region.giType, true))}</span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 ? <p>{t("library.home.none")}</p> : null}
    </>
  );
}

function TopicList({ locale, query }: { locale: string; query: string }) {
  const { t } = useTranslation();
  const [category, setCategory] = useState<LibraryTopic["category"] | null>(null);
  const [order, setOrder] = useState<"known" | "name">("known");
  const transition = useViewTransition();
  const { user } = useAuth();
  const state = useList<LibraryTopic>(`topics:${locale}:${user?.uid ?? ""}`, (signal) =>
    user === null
      ? Promise.resolve([])
      : listLibraryTopics(user, resolveSupportedLocale(locale), signal),
  );
  const shown = useMemo(
    () =>
      (state?.items ?? []).filter(
        (topic) =>
          query === "" ||
          [topic.name, ...topic.otherNames, topic.summary?.text ?? ""].some((text) =>
            fold(text).includes(fold(query)),
          ),
      ),
    [query, state],
  );
  if (state === null || state.status === "error") return <Status state={state} />;
  const listed = shown
    .filter((topic) => category === null || topic.category === category)
    .toSorted((left, right) => (order === "name" ? left.name.localeCompare(right.name) : 0));
  return (
    <>
      <div className="library-topic-filters">
        <div aria-label={t("library.topicFilter")} className="segmented-control" role="group">
          {[null, ...topicCategories].map((option) => (
            <button
              aria-pressed={category === option}
              key={option ?? "all"}
              onClick={() => setCategory(option)}
              type="button"
            >
              {option === null ? t("library.home.any") : t(`library.topicCategory.${option}`)}
            </button>
          ))}
        </div>
        <label>
          <span>{t("library.topicOrder.label")}</span>
          <select
            onChange={(event) => setOrder(event.target.value as "known" | "name")}
            value={order}
          >
            <option value="known">{t("library.topicOrder.known")}</option>
            <option value="name">{t("library.topicOrder.name")}</option>
          </select>
        </label>
      </div>
      <p className="section-help">{t("library.home.count", { count: listed.length })}</p>
      <ul className="library-gallery library-gallery--topics">
        {listed.map((topic) => (
          <li key={topic.id}>
            <Link
              onClick={transition(`/library/topics/${topic.id}`)}
              to={`/library/topics/${topic.id}`}
            >
              {topic.image === null ? (
                <span aria-hidden="true" className="library-gallery__placeholder">
                  <WineTypeIcon />
                </span>
              ) : (
                <img alt="" decoding="async" loading="lazy" src={`/${topic.image.path}`} />
              )}
              <strong>{topic.name}</strong>
              <span>{t(`library.topicCategory.${topic.category}`)}</span>
              {topic.summary === null ? null : (
                <span
                  className="library-gallery__excerpt"
                  lang={topic.summary.locale === "pt-PT" ? "pt" : topic.summary.locale}
                >
                  {topic.summary.text}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {listed.length === 0 ? <p>{t("library.home.none")}</p> : null}
    </>
  );
}
