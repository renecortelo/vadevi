import "./LibraryTopicPage.css";

import { useQuery } from "@tanstack/react-query";
import { resolveSupportedLocale } from "@vadevi/i18n/runtime";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { GlassDrawing } from "../components/GlassDrawing";
import { glassLocale, useGlassCatalogue } from "../library/glasses";
import { GlassPassageText } from "../library/GlassPassageText";
import { TrailBackLink } from "../library/TrailBackLink";
import { trailFrom, useLibraryTrail } from "../library/trail";
import { libraryStaleTime } from "../lib/query-client";
import { getLibraryTopic } from "../services/library";

/**
 * A style or method from the library — orange wine, malolactic fermentation,
 * qvevri — explained from its Wikipedia article in the reader's language,
 * or in another with a note saying so.
 */
export function LibraryTopicPage() {
  const { i18n, t } = useTranslation();
  const locale = resolveSupportedLocale(i18n.language);
  const { user } = useAuth();
  const { topicId = "" } = useParams();
  const trail = useLibraryTrail();
  const topic = useQuery({
    enabled: user !== null,
    queryFn: ({ signal }) => getLibraryTopic(user!, topicId, locale, signal),
    queryKey: ["library", "topic", topicId, locale],
    retry: 1,
    staleTime: libraryStaleTime,
  });
  const failed = topic.isError;

  const entry = topic.data;
  if (entry === undefined || entry === null) {
    return (
      <section className="library-page">
        <header className="page-heading">
          <div>
            <p className="eyebrow">{t("library.home.tab.topics")}</p>
            <h1>{t("library.home.title")}</h1>
            <p role={failed ? "alert" : "status"}>
              {failed
                ? t("library.error")
                : entry === null
                  ? t("library.topicMissing")
                  : t("library.loading")}
            </p>
          </div>
        </header>
      </section>
    );
  }

  const otherLanguage =
    entry.summary !== null &&
    entry.summary.locale !== locale &&
    entry.summary.locale !== i18n.language.split("-")[0];
  // The pages this card links to lead back here, and on from here.
  const backHere = trailFrom(entry.name, `/library/topics/${topicId}`, trail);

  return (
    <section className="library-page">
      <p className="section-help library-back">
        <TrailBackLink />
        <Link className="text-link" state={backHere} to="/library?tab=topics">
          ← {t("library.home.title")}
        </Link>
      </p>
      <header className="page-heading">
        <div>
          <p className="eyebrow">{t(`library.topicCategory.${entry.category}`)}</p>
          <h1>{entry.name}</h1>
          {entry.otherNames.length === 0 ? null : <p>{entry.otherNames.join(" · ")}</p>}
        </div>
        {entry.image === null ? null : (
          <figure className="library-photo">
            <img alt={t("library.photoAlt", { name: entry.name })} src={`/${entry.image.path}`} />
            <figcaption className="source-note">
              <a
                className="text-link"
                href={entry.image.sourceUrl}
                rel="noreferrer"
                target="_blank"
              >
                {t("library.photoCredit", {
                  author: entry.image.author,
                  license: entry.image.license,
                })}
              </a>
            </figcaption>
          </figure>
        )}
      </header>
      {entry.summary === null ? null : (
        <section className="settings-card library-summary">
          <p lang={entry.summary.locale === "pt-PT" ? "pt" : entry.summary.locale}>
            {entry.summary.text}
          </p>
          <p className="source-note">
            <a
              className="text-link"
              href={entry.summary.sourceUrl}
              rel="noreferrer"
              target="_blank"
            >
              {t("library.summarySource")}
            </a>
            {entry.summary.translated
              ? ` · ${t("library.summaryTranslated")}`
              : otherLanguage
                ? ` · ${t("library.summaryOtherLanguage")}`
                : null}
          </p>
        </section>
      )}
      {entry.category === "kind" ? <ServedIn topicId={topicId} /> : null}
      <p className="section-help">
        <Link className="text-link" to="/vicenc">
          {t("library.askVicenc", { name: entry.name })}
        </Link>
      </p>
    </section>
  );
}

/**
 * The glasses a kind of wine is served in, where a passage of the glass
 * catalogue says so — quoted, with its source. A kind no passage speaks of
 * shows nothing rather than a guess.
 */
function ServedIn({ topicId }: { topicId: string }) {
  const { i18n, t } = useTranslation();
  const locale = glassLocale(i18n.language);
  const { catalogue } = useGlassCatalogue();
  const serving = catalogue?.servedIn.find((entry) => entry.topic === topicId);
  if (catalogue === null || serving === undefined) return null;
  return (
    <section className="settings-card library-summary">
      <h2>{t("library.glasses.servedIn")}</h2>
      <ul className="library-glass-links">
        {serving.glasses.flatMap((id) => {
          const glass = catalogue.glasses.find((entry) => entry.id === id);
          return glass === undefined
            ? []
            : [
                <li key={id}>
                  <Link className="library-glass-card" to={`/library/glasses/${id}`}>
                    <GlassDrawing code={glass.tastingCode} />
                    <strong>{glass.names[locale]}</strong>
                  </Link>
                </li>,
              ];
        })}
      </ul>
      <GlassPassageText passage={serving} />
    </section>
  );
}
