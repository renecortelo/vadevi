import { useTranslation } from "react-i18next";

import { glassLocale, type GlassPassage } from "./glasses";

/**
 * A passage in the reader's language, with where it comes from: the original
 * as its article has it, or a translation of it, said so and linked.
 */
export function GlassPassageText({ passage }: { passage: Omit<GlassPassage, "kind"> }) {
  const { i18n, t } = useTranslation();
  const locale = glassLocale(i18n.language);
  return (
    <>
      <p lang={locale}>{passage.texts[locale]}</p>
      <p className="source-note">
        <a className="text-link" href={passage.sourceUrl} rel="noreferrer" target="_blank">
          {t("library.summarySource")}
        </a>
        {passage.from === locale ? null : ` · ${t("library.summaryTranslated")}`}
      </p>
    </>
  );
}
