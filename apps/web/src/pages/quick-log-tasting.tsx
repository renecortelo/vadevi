import { useTranslation } from "react-i18next";
import type { Dispatch, SetStateAction } from "react";

import { Dictate } from "../components/Dictate";
import type { QuickLogDraft } from "../offline/database";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "../lib/local-date-time";

/**
 * The quick log's note, if the reader adds one: score, impression, words
 * and food (Q-02: split out of `QuickLogPage`, unchanged).
 */
export function QuickLogTasting({
  descriptors,
  draft,
  selectedDescriptors,
  setDraft,
  updateNote,
}: {
  descriptors: { code: string; label: string }[];
  draft: QuickLogDraft;
  selectedDescriptors: string[];
  setDraft: Dispatch<SetStateAction<QuickLogDraft>>;
  updateNote: <Key extends keyof QuickLogDraft["notePayload"]>(
    key: Key,
    value: QuickLogDraft["notePayload"][Key],
  ) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="form-section">
      <legend>{t("quickLog.noteTitle")}</legend>
      <label className="check-row">
        <input
          checked={draft.includeNote}
          onChange={(event) =>
            setDraft((current) => ({ ...current, includeNote: event.target.checked }))
          }
          type="checkbox"
        />
        <span>{t("quickLog.includeNote")}</span>
      </label>
      {draft.includeNote ? (
        <div className="note-fields">
          <div className="form-grid">
            <label>
              <span>{t("quickLog.tastedAt")}</span>
              <input
                onChange={(event) => {
                  // A cleared or half-typed field keeps the date it had.
                  const iso = fromLocalDateTimeInput(event.target.value);
                  if (iso !== null) updateNote("tastedAt", iso);
                }}
                type="datetime-local"
                value={toLocalDateTimeInput(draft.notePayload.tastedAt)}
              />
            </label>
            <label>
              <span>{t("quickLog.score")}</span>
              <input
                max="100"
                min="0"
                onChange={(event) =>
                  updateNote(
                    "score100",
                    event.target.value === "" ? undefined : Number(event.target.value),
                  )
                }
                type="number"
                value={draft.notePayload.score100 ?? ""}
              />
            </label>
          </div>
          <div className="form-grid form-grid--three">
            <label>
              <span>{t("quickLog.sentiment")}</span>
              <select
                onChange={(event) =>
                  updateNote(
                    "sentiment",
                    (event.target.value || undefined) as QuickLogDraft["notePayload"]["sentiment"],
                  )
                }
                value={draft.notePayload.sentiment ?? ""}
              >
                <option value="">—</option>
                <option value="dislike">{t("quickLog.sentimentValue.dislike")}</option>
                <option value="neutral">{t("quickLog.sentimentValue.neutral")}</option>
                <option value="like">{t("quickLog.sentimentValue.like")}</option>
              </select>
            </label>
            <label>
              <span>{t("quickLog.drinkAgain")}</span>
              <select
                onChange={(event) =>
                  updateNote(
                    "wouldDrinkAgain",
                    (event.target.value ||
                      undefined) as QuickLogDraft["notePayload"]["wouldDrinkAgain"],
                  )
                }
                value={draft.notePayload.wouldDrinkAgain ?? ""}
              >
                <option value="">—</option>
                <option value="yes">{t("commonChoice.yes")}</option>
                <option value="no">{t("commonChoice.no")}</option>
                <option value="unsure">{t("commonChoice.unsure")}</option>
              </select>
            </label>
            <label>
              <span>{t("quickLog.buyAgain")}</span>
              <select
                onChange={(event) =>
                  updateNote(
                    "wouldBuy",
                    (event.target.value || undefined) as QuickLogDraft["notePayload"]["wouldBuy"],
                  )
                }
                value={draft.notePayload.wouldBuy ?? ""}
              >
                <option value="">—</option>
                <option value="yes">{t("commonChoice.yes")}</option>
                <option value="no">{t("commonChoice.no")}</option>
                <option value="unsure">{t("commonChoice.unsure")}</option>
              </select>
            </label>
          </div>
          <fieldset className="descriptor-fieldset">
            <legend>{t("quickLog.descriptors")}</legend>
            <p>{t("quickLog.descriptorHelp")}</p>
            <div className="descriptor-grid">
              {descriptors.map((descriptor) => {
                const checked = selectedDescriptors.includes(descriptor.code);
                return (
                  <label className="descriptor-chip" key={descriptor.code}>
                    <input
                      checked={checked}
                      disabled={!checked && selectedDescriptors.length >= 3}
                      onChange={(event) =>
                        updateNote(
                          "descriptorCodes",
                          event.target.checked
                            ? [...selectedDescriptors, descriptor.code]
                            : selectedDescriptors.filter(
                                (entry: string) => entry !== descriptor.code,
                              ),
                        )
                      }
                      type="checkbox"
                    />
                    <span>{descriptor.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label htmlFor="food">{t("quickLog.food")}</label>
          <input
            id="food"
            maxLength={500}
            onChange={(event) => updateNote("foodText", event.target.value || undefined)}
            value={draft.notePayload.foodText ?? ""}
          />
          <label htmlFor="comment">{t("quickLog.comment")}</label>
          <Dictate
            label={t("quickLog.comment")}
            onChange={(text) => updateNote("comment", text || undefined)}
            value={draft.notePayload.comment ?? ""}
          >
            <textarea
              id="comment"
              maxLength={2000}
              onChange={(event) => updateNote("comment", event.target.value || undefined)}
              rows={4}
              value={draft.notePayload.comment ?? ""}
            />
          </Dictate>
        </div>
      ) : (
        <p className="section-help">{t("quickLog.logOnlyHelp")}</p>
      )}
    </fieldset>
  );
}
