import "./LibraryGlasses.css";

import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { GlassDrawing } from "../components/GlassDrawing";
import { glassLocale, useGlassCatalogue } from "./glasses";
import { GlassPassageText } from "./GlassPassageText";

/**
 * The library's glasses shelf: what a wine glass is and where it came from,
 * what is and is not known about shape and taste, and each glass as a card.
 */
export function LibraryGlasses() {
  const { i18n, t } = useTranslation();
  const locale = glassLocale(i18n.language);
  const { catalogue, failed } = useGlassCatalogue();
  if (catalogue === null) {
    return (
      <p role={failed ? "alert" : "status"}>{failed ? t("library.error") : t("library.loading")}</p>
    );
  }
  return (
    <div className="library-glasses">
      <ul className="library-gallery library-gallery--glasses">
        {catalogue.glasses.map((glass) => (
          <li key={glass.id}>
            <Link className="library-glass-card" to={`/library/glasses/${glass.id}`}>
              <GlassDrawing code={glass.tastingCode} />
              <strong>{glass.names[locale]}</strong>
            </Link>
          </li>
        ))}
      </ul>
      {catalogue.about.passages.map((passage) => (
        <section className="settings-card library-summary" key={`${passage.kind}`}>
          <h2>{t(`library.glasses.passage.${passage.kind}`)}</h2>
          <GlassPassageText passage={passage} />
        </section>
      ))}
    </div>
  );
}
