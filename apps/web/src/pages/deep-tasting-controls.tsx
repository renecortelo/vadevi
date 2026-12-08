import type {
  DeepTastingRequest,
  WineType,
  TastingContextSchema,
  TastingDescriptorInputSchema,
} from "@vadevi/contracts";
import type { resolveSupportedLocale } from "@vadevi/i18n/runtime";
import {
  descriptorsForWineType,
  descriptorText,
  type OntologyWineType,
  type SupportedLocale,
  type TastingPhase,
} from "@vadevi/i18n/runtime";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";

import type { DeepTastingDraft } from "../offline/database";

/**
 * The deep tasting's shared parts (Q-02: split out of `DeepTastingPage`): the
 * types its steps are handed, a scale, and the descriptor picker.
 */
export type TastingContext = z.infer<typeof TastingContextSchema>;
export type Descriptor = z.infer<typeof TastingDescriptorInputSchema>;

/** What every step is handed: the draft, and the way to change one field of it. */
export type DeepTastingStepProps = {
  draft: DeepTastingDraft;
  update: <Key extends keyof DeepTastingRequest>(
    key: Key,
    value: DeepTastingRequest[Key] | undefined,
  ) => void;
};

/** The steps of the senses also choose descriptors, by the wine's type. */
export type SensoryStepProps = DeepTastingStepProps & {
  locale: SupportedLocale;
  phaseDescriptors: (phase: TastingPhase) => Descriptor[];
  updateDescriptors: (phase: TastingPhase, descriptors: Descriptor[]) => void;
  wineType: WineType | null;
};

/** The context step sets one field or several at once (a venue sets six). */
export type ContextStepProps = DeepTastingStepProps & {
  updateContext: <Key extends keyof TastingContext>(
    key: Key,
    value: TastingContext[Key] | undefined,
  ) => void;
  updateContextFields: (fields: Partial<TastingContext>) => void;
};

/**
 * A step's title: its fieldset's legend, and the page's second-level heading
 * (the step's runs are h3 below it). It is where the focus goes when the step
 * changes, so a screen reader says which step this is (P32, R-03 and R-06).
 */
export function StepTitle({ children }: { children: ReactNode }) {
  return (
    <legend>
      <h2 className="tasting-section__title" tabIndex={-1}>
        {children}
      </h2>
    </legend>
  );
}

export function ScaleField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: number | undefined) => void;
  value: number | undefined;
}) {
  const { t } = useTranslation();
  return (
    <label>
      <span>{label}</span>
      <select
        aria-label={label}
        onChange={(event) =>
          onChange(event.target.value === "" ? undefined : Number(event.target.value))
        }
        value={value ?? ""}
      >
        <option value="">{t("tasting.notSet")}</option>
        {[1, 2, 3, 4, 5].map((scale) => (
          <option key={scale} value={scale}>
            {scale} · {t(`tasting.scale.${scale}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DescriptorPicker({
  descriptors,
  locale,
  onChange,
  phase,
  wineType,
}: {
  descriptors: Descriptor[];
  locale: ReturnType<typeof resolveSupportedLocale>;
  onChange: (descriptors: Descriptor[]) => void;
  phase: TastingPhase;
  wineType: OntologyWineType | null;
}) {
  const { t } = useTranslation();
  // Only the words that belong to this wine: no oak on a cava, no brioche on a
  // young red. Anything already ticked stays on screen even if the type changed
  // since — a choice already made is never taken away quietly. So do the
  // aromas chosen on the wheel, named from the library's vocabulary.
  const offered = descriptorsForWineType(phase, wineType).map((descriptor) => ({
    code: descriptor.code,
    text: descriptor.text[locale],
  }));
  const chosenElsewhere = descriptors
    .filter((entry) => entry.phase === phase && !offered.some((one) => one.code === entry.code))
    .flatMap((entry) => {
      const text = descriptorText(entry.code, locale);
      return text === undefined ? [] : [{ code: entry.code, text }];
    });
  const choices = [...offered, ...chosenElsewhere];
  return (
    <fieldset className="descriptor-fieldset">
      <legend>{t("tasting.descriptors")}</legend>
      <p>{t("tasting.descriptorHelp")}</p>
      <div className="descriptor-grid descriptor-grid--detailed">
        {choices.map((descriptor) => {
          const selected = descriptors.find((entry) => entry.code === descriptor.code);
          const text = descriptor.text;
          return (
            <div className="descriptor-choice" key={descriptor.code}>
              <label className="descriptor-chip">
                <input
                  checked={selected !== undefined}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...descriptors, { code: descriptor.code, phase }]
                        : descriptors.filter((entry) => entry.code !== descriptor.code),
                    )
                  }
                  type="checkbox"
                />
                <span>{text.label}</span>
              </label>
              {text.help === "" ? null : <small>{text.help}</small>}
              {selected === undefined ? null : (
                <select
                  aria-label={t("tasting.descriptorIntensity", { descriptor: text.label })}
                  onChange={(event) => {
                    const intensity =
                      event.target.value === "" ? undefined : Number(event.target.value);
                    onChange(
                      descriptors.map((entry) => {
                        if (entry.code !== descriptor.code) return entry;
                        const next = { code: entry.code, phase: entry.phase } as Descriptor;
                        if (intensity !== undefined) Object.assign(next, { intensity });
                        return next;
                      }),
                    );
                  }}
                  value={selected.intensity ?? ""}
                >
                  <option value="">{t("tasting.intensityOptional")}</option>
                  {[1, 2, 3, 4, 5].map((scale) => (
                    <option key={scale} value={scale}>
                      {scale}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
