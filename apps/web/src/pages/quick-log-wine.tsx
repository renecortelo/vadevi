import {
  WineTypeSchema,
  type TastingSessionResponse,
  type WineGrape,
  type WineLookupItem,
  type WineType,
} from "@vadevi/contracts";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";

import { DecimalInput } from "../components/DecimalInput";
import { ProducerInput } from "../components/ProducerInput";
import { RegionInput } from "../components/RegionInput";
import { wineOptionLabel } from "../components/wine-label";
import type { useWineSearch } from "../components/use-wine-search";
import type { QuickLogDraft } from "../offline/database";
import { LoadError } from "../components/LoadError";

/**
 * The quick log's wine: from a photograph, a saved wine or by hand, with its
 * grapes and the event it was drunk at (Q-02: split out of `QuickLogPage`,
 * unchanged).
 */
export function QuickLogWine({
  draft,
  eventList,
  events,
  prefillFrom,
  prefillSearch,
  savedWines,
  setDraft,
  updateWine,
  wines,
}: {
  draft: QuickLogDraft;
  eventList: UseQueryResult<TastingSessionResponse["data"][]>;
  events: TastingSessionResponse["data"][];
  prefillFrom: (wineId: string) => Promise<void>;
  prefillSearch: ReturnType<typeof useWineSearch>;
  savedWines: UseQueryResult<WineLookupItem[]>;
  setDraft: Dispatch<SetStateAction<QuickLogDraft>>;
  updateWine: <Key extends keyof QuickLogDraft["winePayload"]>(
    key: Key,
    value: QuickLogDraft["winePayload"][Key],
  ) => void;
  wines: WineLookupItem[];
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="form-section">
      <legend>{t("quickLog.identityTitle")}</legend>
      <p className="section-help">{t("quickLog.identityHelp")}</p>
      {/* §5.1 lists photo-assisted entry as an entry method for this flow,
              so the way in belongs here, beside the manual fields it replaces. */}
      <Link className="action-link action-link--secondary" to="/log/identify">
        {t("quickLog.identifyAction")}
      </Link>
      {/* Failed, the list is said to have failed, not shown as no wines. */}
      {savedWines.isError && wines.length === 0 ? (
        <LoadError
          message={t("quickLog.winesError")}
          onRetry={() => void savedWines.refetch()}
          retrying={savedWines.isFetching}
        />
      ) : null}
      {wines.length === 0 ? null : (
        <label className="quick-log-prefill" htmlFor="prefill-from">
          <span>{t("quickLog.prefillLabel")}</span>
          <input
            aria-label={t("winePicker.filterLabel")}
            className="wine-picker-field__filter"
            onChange={(event) => prefillSearch.setFilter(event.target.value)}
            placeholder={t("winePicker.filterPlaceholder")}
            type="search"
            value={prefillSearch.filter}
          />
          <select
            id="prefill-from"
            onChange={(event) => {
              if (event.target.value.length > 0) void prefillFrom(event.target.value);
              event.target.selectedIndex = 0;
            }}
            value=""
          >
            <option value="">{t("quickLog.prefillPlaceholder")}</option>
            {prefillSearch.shown.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {wineOptionLabel(candidate)}
              </option>
            ))}
          </select>
          <span className="section-help">{t("quickLog.prefillHelp")}</span>
        </label>
      )}
      <label htmlFor="producer-name">{t("quickLog.producer")}</label>
      <ProducerInput
        country={draft.winePayload.countryCode ?? null}
        id="producer-name"
        maxLength={160}
        onChange={(value) => updateWine("producerName", value)}
        onCountry={(countryCode) => updateWine("countryCode", countryCode)}
        required
        value={draft.winePayload.producerName}
      />
      <label htmlFor="wine-name">{t("quickLog.wineName")}</label>
      <input
        id="wine-name"
        maxLength={160}
        onChange={(event) => updateWine("displayName", event.target.value)}
        required
        value={draft.winePayload.displayName}
      />
      <details className="form-subsection">
        <summary>{t("quickLog.moreDetails")}</summary>
        <div className="form-grid">
          <label>
            <span>{t("quickLog.vintage")}</span>
            <input
              disabled={draft.winePayload.nonVintage}
              inputMode="numeric"
              max="2100"
              min="1000"
              onChange={(event) =>
                updateWine(
                  "vintageYear",
                  event.target.value === "" ? null : Number(event.target.value),
                )
              }
              type="number"
              value={draft.winePayload.vintageYear ?? ""}
            />
          </label>
          <label>
            <span>{t("quickLog.type")}</span>
            <select
              onChange={(event) =>
                updateWine("wineType", (event.target.value || undefined) as WineType | undefined)
              }
              value={draft.winePayload.wineType ?? ""}
            >
              <option value="">{t("quickLog.typeUnknown")}</option>
              {WineTypeSchema.options.map((type: WineType) => (
                <option key={type} value={type}>
                  {t(`quickLog.wineType.${type}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="check-row">
          <input
            checked={draft.winePayload.nonVintage}
            onChange={(event) => {
              updateWine("nonVintage", event.target.checked);
              if (event.target.checked) updateWine("vintageYear", null);
            }}
            type="checkbox"
          />
          <span>{t("quickLog.nonVintage")}</span>
        </label>
        {/* Logging into an event — a weekend trip, a dinner — is optional and
                blank by default; most wines belong to none. */}
        {eventList.isError && events.length === 0 ? (
          <LoadError
            message={t("quickLog.eventsError")}
            onRetry={() => void eventList.refetch()}
            retrying={eventList.isFetching}
          />
        ) : null}
        {events.length === 0 ? null : (
          <>
            <label htmlFor="quicklog-event">{t("quickLog.eventLabel")}</label>
            <select
              id="quicklog-event"
              onChange={(event) =>
                setDraft((current) => {
                  const chosen = event.target.value;
                  const next = { ...current, updatedAt: new Date().toISOString() };
                  // "No event" clears it rather than storing an empty id.
                  if (chosen === "") delete next.eventSessionId;
                  else next.eventSessionId = chosen;
                  return next;
                })
              }
              value={draft.eventSessionId ?? ""}
            >
              <option value="">{t("quickLog.eventNone")}</option>
              {events.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </>
        )}
        <label htmlFor="region">{t("quickLog.region")}</label>
        <RegionInput
          country={draft.winePayload.countryCode ?? null}
          id="region"
          maxLength={160}
          onChange={(region) => updateWine("region", region || undefined)}
          onCountry={(countryCode) => updateWine("countryCode", countryCode)}
          value={draft.winePayload.region ?? ""}
        />
        <label htmlFor="quicklog-alcohol">{t("wineDetails.alcohol")}</label>
        <DecimalInput
          id="quicklog-alcohol"
          onChange={(value) => updateWine("alcoholAbv", value)}
          placeholder={t("wineDetails.alcoholPlaceholder")}
          value={draft.winePayload.alcoholAbv ?? null}
        />
        <fieldset className="grape-editor">
          <legend>{t("wineDetails.grapes")}</legend>
          {(draft.winePayload.grapes ?? []).length === 0 ? (
            <p className="cache-note">{t("wineDetails.grapesEmpty")}</p>
          ) : (
            (draft.winePayload.grapes ?? []).map((grape: WineGrape, index: number) => (
              <div className="grape-editor__row" key={index}>
                <input
                  aria-label={t("wineDetails.grapeName")}
                  maxLength={120}
                  onChange={(event) =>
                    updateWine(
                      "grapes",
                      (draft.winePayload.grapes ?? []).map((entry: WineGrape, i: number) =>
                        i === index ? { ...entry, name: event.target.value } : entry,
                      ),
                    )
                  }
                  placeholder={t("wineDetails.grapeName")}
                  value={grape.name}
                />
                <DecimalInput
                  aria-label={t("wineDetails.grapePercentage")}
                  className="grape-editor__percentage"
                  onChange={(value) =>
                    updateWine(
                      "grapes",
                      (draft.winePayload.grapes ?? []).map((entry: WineGrape, i: number) =>
                        i === index ? { ...entry, percentage: value } : entry,
                      ),
                    )
                  }
                  placeholder="%"
                  value={grape.percentage ?? null}
                />
                <button
                  aria-label={t("wineDetails.grapeRemove")}
                  className="text-button text-button--danger"
                  onClick={() =>
                    updateWine(
                      "grapes",
                      (draft.winePayload.grapes ?? []).filter(
                        (_: WineGrape, i: number) => i !== index,
                      ),
                    )
                  }
                  type="button"
                >
                  ×
                </button>
              </div>
            ))
          )}
          <button
            className="action-link action-link--secondary"
            onClick={() =>
              updateWine("grapes", [...(draft.winePayload.grapes ?? []), { name: "" }])
            }
            type="button"
          >
            {t("wineDetails.grapeAdd")}
          </button>
        </fieldset>
      </details>
    </fieldset>
  );
}
