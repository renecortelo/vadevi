import type { DeepTastingRequest } from "@vadevi/contracts";
import { useTranslation } from "react-i18next";

import { Dictate } from "../components/Dictate";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "../lib/local-date-time";
import { type DeepTastingStepProps, ScaleField, StepTitle } from "./deep-tasting-controls";

/**
 * The deep tasting's conclusion: quality, readiness, the score and the
 * words (Q-02: split out of `DeepTastingPage`, unchanged).
 */
export function ConclusionStep({ draft, update }: DeepTastingStepProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="form-section tasting-section">
      <StepTitle>{t("tasting.step.conclusion")}</StepTitle>
      <p className="section-help">{t("tasting.help.conclusion")}</p>
      {/* The verdict, then what it was worth against what was expected, then
            the reader's own words. */}
      <div className="form-group">
        <h3>{t("tasting.group.verdict")}</h3>
        <div className="form-grid">
          <label>
            <span>{t("quickLog.tastedAt")}</span>
            <input
              onChange={(event) => {
                // A cleared or half-typed field keeps the date it had.
                const iso = fromLocalDateTimeInput(event.target.value);
                if (iso !== null) update("tastedAt", iso);
              }}
              type="datetime-local"
              value={toLocalDateTimeInput(draft.payload.tastedAt)}
            />
          </label>
          <label>
            <span>{t("quickLog.score")}</span>
            <input
              max={100}
              min={0}
              onChange={(event) =>
                update(
                  "score100",
                  event.target.value === "" ? undefined : Number(event.target.value),
                )
              }
              type="number"
              value={draft.payload.score100 ?? ""}
            />
          </label>
        </div>
        <div className="form-grid form-grid--three">
          <label>
            <span>{t("quickLog.sentiment")}</span>
            <select
              onChange={(event) =>
                update(
                  "sentiment",
                  (event.target.value || undefined) as DeepTastingRequest["sentiment"],
                )
              }
              value={draft.payload.sentiment ?? ""}
            >
              <option value="">{t("tasting.notSet")}</option>
              {(["dislike", "neutral", "like"] as const).map((value) => (
                <option key={value} value={value}>
                  {t(`quickLog.sentimentValue.${value}`)}
                </option>
              ))}
            </select>
          </label>
          {(["wouldDrinkAgain", "wouldBuy"] as const).map((field) => (
            <label key={field}>
              <span>{t(field === "wouldBuy" ? "quickLog.buyAgain" : "quickLog.drinkAgain")}</span>
              <select
                onChange={(event) =>
                  update(
                    field,
                    (event.target.value || undefined) as DeepTastingRequest[typeof field],
                  )
                }
                value={draft.payload[field] ?? ""}
              >
                <option value="">{t("tasting.notSet")}</option>
                {(["yes", "no", "unsure"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`commonChoice.${value}`)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div className="form-group">
        <h3>{t("tasting.group.valueExpectation")}</h3>
        <div className="scale-grid">
          {(
            [
              ["perceivedValue", "perceivedValue"],
              ["pairingSuccess", "pairingSuccess"],
              ["tastingConfidence", "confidence"],
            ] as const
          ).map(([field, label]) => (
            <ScaleField
              key={field}
              label={t(`tasting.field.${label}`)}
              onChange={(value) => update(field, value)}
              value={draft.payload[field]}
            />
          ))}
        </div>
        <label>
          <span>{t("tasting.field.expectation")}</span>
          <select
            onChange={(event) =>
              update(
                "expectationResult",
                (event.target.value || undefined) as DeepTastingRequest["expectationResult"],
              )
            }
            value={draft.payload.expectationResult ?? ""}
          >
            <option value="">{t("tasting.notSet")}</option>
            {(["below", "met", "above", "unknown"] as const).map((value) => (
              <option key={value} value={value}>
                {t(`tasting.value.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="check-row">
          <input
            checked={draft.payload.memorable ?? false}
            onChange={(event) => update("memorable", event.target.checked)}
            type="checkbox"
          />
          <span>{t("tasting.field.memorable")}</span>
        </label>
      </div>
      <div className="form-group">
        <h3>{t("tasting.group.yourConclusion")}</h3>
        <Dictate
          label={t("tasting.field.conclusionText")}
          onChange={(text) => update("conclusionText", text || undefined)}
          value={draft.payload.conclusionText ?? ""}
        >
          <label>
            <span>{t("tasting.field.conclusionText")}</span>
            <textarea
              maxLength={2000}
              onChange={(event) => update("conclusionText", event.target.value || undefined)}
              value={draft.payload.conclusionText ?? ""}
            />
          </label>
        </Dictate>
      </div>
    </fieldset>
  );
}
