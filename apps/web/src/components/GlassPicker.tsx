import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { type GlassCode, GlassDrawing } from "./GlassDrawing";

/** The glasses a tasting can name, in the order they are offered. */
const glassCodes: readonly GlassCode[] = [
  "iso",
  "bordeaux",
  "burgundy",
  "white_wine",
  "flute",
  "coupe",
  "tulip",
  "copita",
  "small_wine",
  "tumbler",
  "restaurant_generic",
  "other",
];

/**
 * Which glass the wine was tasted in, chosen by its drawing. Radio buttons
 * under the drawings, so the keyboard moves through them as through any
 * choice, and "not set" is a choice too. The library explains each glass.
 */
export function GlassPicker({
  onChange,
  value,
}: {
  onChange: (value: GlassCode | undefined) => void;
  value: GlassCode | undefined;
}) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset className="choice-fieldset glass-picker">
      <legend>{t("tasting.field.glass")}</legend>
      <div className="glass-picker__grid">
        <label className="glass-picker__option glass-picker__option--none">
          <input
            checked={value === undefined}
            className="sr-only"
            name={name}
            onChange={() => onChange(undefined)}
            type="radio"
          />
          <span aria-hidden="true" className="glass-picker__none">
            —
          </span>
          <span>{t("tasting.notSet")}</span>
        </label>
        {glassCodes.map((code) => (
          <label className="glass-picker__option" key={code}>
            <input
              checked={value === code}
              className="sr-only"
              name={name}
              onChange={() => onChange(code)}
              type="radio"
            />
            <GlassDrawing code={code} />
            <span>{t(`tasting.value.${code}`)}</span>
          </label>
        ))}
      </div>
      <p className="section-help">
        <Link className="text-link" to="/library?tab=glasses">
          {t("tasting.glassLibrary")}
        </Link>
      </p>
    </fieldset>
  );
}
