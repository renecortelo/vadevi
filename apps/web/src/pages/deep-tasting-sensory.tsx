import type { DeepTastingRequest } from "@vadevi/contracts";
import { useTranslation } from "react-i18next";

import { Dictate } from "../components/Dictate";
import { colorFamiliesFor, hasTannin } from "./deep-tasting-fields";
import { AromaWheel, HueWheel } from "./deep-tasting-wheels";
import {
  DescriptorPicker,
  ScaleField,
  type SensoryStepProps,
  StepTitle,
} from "./deep-tasting-controls";

/**
 * The deep tasting's three steps of the senses (Q-02: split out of
 * `DeepTastingPage`, unchanged).
 */
/** What the eye reads in the glass, then the cues worth keeping. */
export function AppearanceStep({
  draft,
  locale,
  phaseDescriptors,
  update,
  updateDescriptors,
  wineType,
}: SensoryStepProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="form-section tasting-section">
      <StepTitle>{t("tasting.step.appearance")}</StepTitle>
      <p className="section-help">{t("tasting.help.appearance")}</p>
      {/* Two runs, as every step has: what the eye reads in the glass, then
            the cues worth keeping. */}
      <div className="form-group">
        <h3>{t("tasting.group.glass")}</h3>
        <div className="form-grid">
          <label>
            <span>{t("tasting.field.clarity")}</span>
            <select
              onChange={(event) =>
                update(
                  "appearanceClarity",
                  (event.target.value || undefined) as
                    DeepTastingRequest["appearanceClarity"] | undefined,
                )
              }
              value={draft.payload.appearanceClarity ?? ""}
            >
              <option value="">{t("tasting.notSet")}</option>
              <option value="clear">{t("tasting.value.clear")}</option>
              <option value="hazy">{t("tasting.value.hazy")}</option>
            </select>
          </label>
          <label>
            <span>{t("tasting.field.colorFamily")}</span>
            <select
              onChange={(event) =>
                update(
                  "appearanceColorFamily",
                  (event.target.value || undefined) as
                    DeepTastingRequest["appearanceColorFamily"] | undefined,
                )
              }
              value={draft.payload.appearanceColorFamily ?? ""}
            >
              <option value="">{t("tasting.notSet")}</option>
              {colorFamiliesFor(wineType).map((value) => (
                <option key={value} value={value}>
                  {t(`tasting.value.${value}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <HueWheel
          onChange={(label, kind) => {
            update("appearanceHue", label);
            // The colour names its family, where none was chosen yet.
            if (
              kind !== undefined &&
              draft.payload.appearanceColorFamily === undefined &&
              (colorFamiliesFor(wineType) as readonly string[]).includes(kind)
            ) {
              update("appearanceColorFamily", kind);
            }
          }}
          value={draft.payload.appearanceHue}
          wineType={wineType}
        />
        <div className="form-grid form-grid--three">
          <ScaleField
            label={t("tasting.field.intensity")}
            onChange={(value) => update("appearanceIntensity", value)}
            value={draft.payload.appearanceIntensity}
          />
          <ScaleField
            label={t("tasting.field.rimEvolution")}
            onChange={(value) => update("rimEvolution", value)}
            value={draft.payload.rimEvolution}
          />
          <ScaleField
            label={t("tasting.field.viscosity")}
            onChange={(value) => update("viscosity", value)}
            value={draft.payload.viscosity}
          />
        </div>
      </div>
      {/* The picker carries its own title ("memory cues"), so the group has
            only the rule above it. */}
      <div className="form-group">
        <DescriptorPicker
          descriptors={phaseDescriptors("appearance")}
          locale={locale}
          onChange={(value) => updateDescriptors("appearance", value)}
          phase="appearance"
          wineType={wineType}
        />
        <Dictate
          label={t("tasting.field.appearanceText")}
          onChange={(text) => update("appearanceText", text || undefined)}
          value={draft.payload.appearanceText ?? ""}
        >
          <label>
            <span>{t("tasting.field.appearanceText")}</span>
            <textarea
              maxLength={2000}
              onChange={(event) => update("appearanceText", event.target.value || undefined)}
              value={draft.payload.appearanceText ?? ""}
            />
          </label>
        </Dictate>
      </div>
    </fieldset>
  );
}

/** The nose: its condition, intensity and aromas. */
export function NoseStep({
  draft,
  locale,
  phaseDescriptors,
  update,
  updateDescriptors,
  wineType,
}: SensoryStepProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="form-section tasting-section">
      <StepTitle>{t("tasting.step.nose")}</StepTitle>
      <p className="section-help">{t("tasting.help.nose")}</p>
      {/* A nose changes between the pour and the swirl, so it is read twice —
            first as poured, then after swirling — and the cues come last. The
            descriptors are shared; what changes is how it opens up, caught by
            each phase's intensity and note. */}
      <div className="form-group">
        <h3>{t("tasting.nosePhase.still")}</h3>
        <label>
          <span>{t("tasting.field.noseCondition")}</span>
          <select
            onChange={(event) =>
              update(
                "noseCondition",
                (event.target.value || undefined) as
                  DeepTastingRequest["noseCondition"] | undefined,
              )
            }
            value={draft.payload.noseCondition ?? ""}
          >
            <option value="">{t("tasting.notSet")}</option>
            <option value="clean">{t("tasting.value.clean")}</option>
            <option value="possible_fault">{t("tasting.value.possible_fault")}</option>
          </select>
        </label>
        <div className="form-grid form-grid--three">
          <ScaleField
            label={t("tasting.field.intensity")}
            onChange={(value) => update("noseIntensity", value)}
            value={draft.payload.noseIntensity}
          />
          <ScaleField
            label={t("tasting.field.freshness")}
            onChange={(value) => update("noseFreshness", value)}
            value={draft.payload.noseFreshness}
          />
          <ScaleField
            label={t("tasting.field.development")}
            onChange={(value) => update("noseDevelopment", value)}
            value={draft.payload.noseDevelopment}
          />
        </div>
        <Dictate
          label={t("tasting.field.noseText")}
          onChange={(text) => update("noseText", text || undefined)}
          value={draft.payload.noseText ?? ""}
        >
          <label>
            <span>{t("tasting.field.noseText")}</span>
            <textarea
              maxLength={2000}
              onChange={(event) => update("noseText", event.target.value || undefined)}
              value={draft.payload.noseText ?? ""}
            />
          </label>
        </Dictate>
      </div>
      <div className="form-group">
        <h3>{t("tasting.nosePhase.swirled")}</h3>
        <div className="form-grid">
          <ScaleField
            label={t("tasting.field.intensity")}
            onChange={(value) => update("noseSwirledIntensity", value)}
            value={draft.payload.noseSwirledIntensity}
          />
        </div>
        <Dictate
          label={t("tasting.field.noseSwirledText")}
          onChange={(text) => update("noseSwirledText", text || undefined)}
          value={draft.payload.noseSwirledText ?? ""}
        >
          <label>
            <span>{t("tasting.field.noseSwirledText")}</span>
            <textarea
              maxLength={2000}
              onChange={(event) => update("noseSwirledText", event.target.value || undefined)}
              value={draft.payload.noseSwirledText ?? ""}
            />
          </label>
        </Dictate>
      </div>
      {/* The picker carries its own title ("memory cues"), so the group has
            only the rule above it. */}
      <div className="form-group">
        <AromaWheel
          descriptors={phaseDescriptors("nose")}
          onChange={(value) => updateDescriptors("nose", value)}
          phase="nose"
        />
        <DescriptorPicker
          descriptors={phaseDescriptors("nose")}
          locale={locale}
          onChange={(value) => updateDescriptors("nose", value)}
          phase="nose"
          wineType={wineType}
        />
      </div>
    </fieldset>
  );
}

/** The palate: its structure, flavours and finish. */
export function PalateStep({
  draft,
  locale,
  phaseDescriptors,
  update,
  updateDescriptors,
  wineType,
}: SensoryStepProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="form-section tasting-section">
      <StepTitle>{t("tasting.step.palate")}</StepTitle>
      <p className="section-help">{t("tasting.help.palate")}</p>
      {/* The bead is a sparkling wine's own dimension — how lively, how fine —
            so it is asked only there and never clutters a still wine. */}
      {wineType === "sparkling" ? (
        <div className="form-group">
          <h3>{t("tasting.field.effervescence")}</h3>
          <div className="form-grid">
            <ScaleField
              label={t("tasting.field.effervescence")}
              onChange={(value) => update("effervescence", value)}
              value={draft.payload.effervescence}
            />
            <label>
              <span>{t("tasting.field.beadSize")}</span>
              <select
                onChange={(event) =>
                  update(
                    "beadSize",
                    (event.target.value || undefined) as DeepTastingRequest["beadSize"] | undefined,
                  )
                }
                value={draft.payload.beadSize ?? ""}
              >
                <option value="">{t("tasting.notSet")}</option>
                {(["fine", "medium", "coarse"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`tasting.value.bead_${value}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      ) : null}
      {/* Structure first — what the wine is made of on the palate — then how
            it tastes and how it ends, then the cues. */}
      <div className="form-group">
        <h3>{t("tasting.group.structure")}</h3>
        <div className="scale-grid">
          {(
            [
              ["sweetness", "sweetness"],
              ["acidity", "acidity"],
              ["tanninLevel", "tannin"],
              ["alcoholPerception", "alcohol"],
              ["body", "body"],
            ] as const
          )
            .filter(([field]) => field !== "tanninLevel" || hasTannin(wineType))
            .map(([field, label]) => (
              <ScaleField
                key={field}
                label={t(`tasting.field.${label}`)}
                onChange={(value) => update(field, value)}
                value={draft.payload[field]}
              />
            ))}
        </div>
        <div className="form-grid">
          {hasTannin(wineType) ? (
            <label>
              <span>{t("tasting.field.tanninTexture")}</span>
              <select
                onChange={(event) =>
                  update(
                    "tanninTexture",
                    (event.target.value || undefined) as
                      DeepTastingRequest["tanninTexture"] | undefined,
                  )
                }
                value={draft.payload.tanninTexture ?? ""}
              >
                <option value="">{t("tasting.notSet")}</option>
                {(["silky", "fine", "grippy", "coarse"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`tasting.value.${value}`)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            <span>{t("tasting.field.palateTexture")}</span>
            <select
              onChange={(event) =>
                update(
                  "palateTexture",
                  (event.target.value || undefined) as
                    DeepTastingRequest["palateTexture"] | undefined,
                )
              }
              value={draft.payload.palateTexture ?? ""}
            >
              <option value="">{t("tasting.notSet")}</option>
              {(["lean", "round", "creamy", "oily", "other"] as const).map((value) => (
                <option key={value} value={value}>
                  {t(`tasting.value.${value}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="form-group">
        <h3>{t("tasting.group.flavourFinish")}</h3>
        <div className="scale-grid">
          {(
            [
              ["flavorIntensity", "flavorIntensity"],
              ["finishLength", "finish"],
              ["balance", "balance"],
              ["complexity", "complexity"],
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
      </div>
      {/* The picker carries its own title ("memory cues"), so the group has
            only the rule above it. */}
      <div className="form-group">
        <DescriptorPicker
          descriptors={phaseDescriptors("palate")}
          locale={locale}
          onChange={(value) => updateDescriptors("palate", value)}
          phase="palate"
          wineType={wineType}
        />
        <Dictate
          label={t("tasting.field.palateText")}
          onChange={(text) => update("palateText", text || undefined)}
          value={draft.payload.palateText ?? ""}
        >
          <label>
            <span>{t("tasting.field.palateText")}</span>
            <textarea
              maxLength={2000}
              onChange={(event) => update("palateText", event.target.value || undefined)}
              value={draft.payload.palateText ?? ""}
            />
          </label>
        </Dictate>
      </div>
    </fieldset>
  );
}
