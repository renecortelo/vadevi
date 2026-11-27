import type { LibraryTopic } from "@vadevi/contracts";
import { resolveSupportedLocale } from "@vadevi/i18n/runtime";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { GlassDrawing } from "../components/GlassDrawing";
import { glassLocale, useGlassCatalogue } from "../library/glasses";
import { GlassPassageText } from "../library/GlassPassageText";
import { TrailBackLink } from "../library/TrailBackLink";
import { listLibraryTopics } from "../services/library";

/**
 * A glass from the library: its drawing, what it is, its history where the
 * article tells it, and the kinds of wine a passage says it serves — each
 * linked to that kind's page, which links back here.
 */
export function LibraryGlassPage() {
  const { i18n, t } = useTranslation();
  const locale = glassLocale(i18n.language);
  const appLocale = resolveSupportedLocale(i18n.language);
  const { user } = useAuth();
  const { glassId = "" } = useParams();
  const { catalogue, failed } = useGlassCatalogue();
  const [topics, setTopics] = useState<LibraryTopic[]>([]);

  useEffect(() => {
    if (user === null) return;
    const controller = new AbortController();
    listLibraryTopics(user, appLocale, controller.signal)
      .then(setTopics)
      .catch(() => {
        // Without names the kinds are still listed, by the passage alone.
      });
    return () => controller.abort();
  }, [appLocale, user]);

  const glass = catalogue?.glasses.find((entry) => entry.id === glassId);
  if (catalogue === null || glass === undefined) {
    return (
      <section className="library-page">
        <header className="page-heading">
          <div>
            <p className="eyebrow">{t("library.home.tab.glasses")}</p>
            <h1>{t("library.home.title")}</h1>
            <p role={failed ? "alert" : "status"}>
              {failed
                ? t("library.error")
                : catalogue === null
                  ? t("library.loading")
                  : t("library.glasses.missing")}
            </p>
          </div>
        </header>
      </section>
    );
  }

  const servings = catalogue.servedIn.filter((serving) => serving.glasses.includes(glass.id));
  const topicName = (id: string) => topics.find((topic) => topic.id === id)?.name ?? null;

  return (
    <section className="library-page">
      <p className="section-help library-back">
        <TrailBackLink />
        <Link className="text-link" to="/library?tab=glasses">
          ← {t("library.home.title")}
        </Link>
      </p>
      <header className="page-heading library-glass-heading">
        <div>
          <p className="eyebrow">{t("library.home.tab.glasses")}</p>
          <h1>{glass.names[locale]}</h1>
        </div>
        <figure className="library-glass-figure">
          <GlassDrawing code={glass.tastingCode} />
          <figcaption className="source-note">{t("library.glasses.drawingNote")}</figcaption>
        </figure>
      </header>
      {glass.passages.map((passage, index) => (
        <section className="settings-card library-summary" key={`${passage.kind}-${index}`}>
          <h2>{t(`library.glasses.passage.${passage.kind}`)}</h2>
          <GlassPassageText passage={passage} />
        </section>
      ))}
      {servings.length === 0 ? null : (
        <section className="settings-card library-summary">
          <h2>{t("library.glasses.forKinds")}</h2>
          {servings.map((serving) => (
            <div className="library-glass-serving" key={serving.topic}>
              <p>
                <Link className="text-link" to={`/library/topics/${serving.topic}`}>
                  {topicName(serving.topic) ?? t("library.glasses.kindLink")}
                </Link>
              </p>
              <GlassPassageText passage={serving} />
            </div>
          ))}
        </section>
      )}
    </section>
  );
}
