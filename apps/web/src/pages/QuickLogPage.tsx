import { useQuery } from "@tanstack/react-query";
import { WineTypeSchema } from "@vadevi/contracts";
import type {
  TastingSessionResponse,
  WineGrape,
  WineLookupItem,
  WineSummary,
  WineType,
} from "@vadevi/contracts";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  descriptorsForWineType,
  descriptorText,
  type OntologyWineType,
} from "@vadevi/i18n/runtime";
import { resolveSupportedLocale } from "@vadevi/i18n/runtime";
import { useTranslation } from "react-i18next";

import { DecimalInput } from "../components/DecimalInput";
import { Dictate } from "../components/Dictate";
import { ModalDialog } from "../components/ModalDialog";
import { VoiceNote } from "../components/VoiceNote";
import { ProducerInput } from "../components/ProducerInput";
import { RegionInput } from "../components/RegionInput";
import { wineOptionLabel } from "../components/wine-label";
import { Link } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { useWineSearch } from "../components/use-wine-search";
import { getWine, lookupWines } from "../services/api";
import { preprocessImage } from "../media/image";
import { offlineDatabase, partitionId, type QuickLogDraft } from "../offline/database";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { createIdempotencyKey } from "../security/idempotency";
import { createUlid } from "../security/ulid";
import { listTastingSessions } from "../services/tasting";
import { LoadError } from "../components/LoadError";
import { useOnlineStatus } from "../lib/online-status";
import { useSession } from "../session/SessionContext";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "../lib/local-date-time";
import { applyVoiceProposal } from "../voice/apply";
import { heardDescriptors } from "../voice/descriptors";

type SessionSummary = TastingSessionResponse["data"];

function newDraft(userId: string, spaceId: string): QuickLogDraft {
  const now = new Date().toISOString();
  return {
    id: partitionId(userId, spaceId),
    // A quick log is a bottle worth remembering; the tasting note is opt-in, so
    // the shortest path — producer, name, save — is not a scroll past a note
    // nobody asked to write.
    includeNote: false,
    noteId: createUlid(),
    noteMutationId: createUlid(),
    notePayload: {
      descriptorCodes: [],
      mode: "quick",
      state: "submitted",
      tastedAt: now,
    },
    spaceId,
    updatedAt: now,
    userId,
    wineId: createUlid(),
    wineMutationId: createUlid(),
    winePayload: {
      displayName: "",
      identityStatus: "confirmed",
      nonVintage: false,
      producerName: "",
      vintageYear: null,
    },
  };
}

const noWines: WineLookupItem[] = [];
const noEvents: SessionSummary[] = [];

export function QuickLogPage() {
  const { i18n, t } = useTranslation();
  const locale = resolveSupportedLocale(i18n.language);
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const { queueDraft, status } = useOfflineSync();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const [draft, setDraft] = useState<QuickLogDraft>(() => newDraft(userId, spaceId));
  const [ready, setReady] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  // Asking before the unsaved draft is emptied.
  const [clearing, setClearing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  // The photo and the finer wine details are folded away so the shortest path —
  // producer, name, save — is not a scroll past everything optional. The photo
  // opens itself once one is attached, so a resumed draft shows what it holds.
  const [photoOpen, setPhotoOpen] = useState(false);
  // Wines already saved, offered as a prefill source for a new vintage of a
  // bottle already known. Best-effort: empty (and the control hidden) offline.
  // Only the label lives here; the whole wine is read when one is chosen.
  const online = useOnlineStatus();
  const savedWines = useQuery({
    enabled: user !== null && online,
    queryFn: ({ signal }) => lookupWines(user!, spaceId, "", signal),
    queryKey: ["wine-labels", user?.uid ?? "", spaceId],
    retry: 1,
  });
  const [searched, setSearched] = useState<WineLookupItem[] | null>(null);
  const wines = searched ?? savedWines.data ?? noWines;
  const prefillRequest = useRef(0);

  useEffect(() => {
    let active = true;
    const id = partitionId(userId, spaceId);
    void offlineDatabase.drafts.get(id).then((stored) => {
      if (!active) return;
      // A draft left on another day, its date never changed from the day it
      // was written on, is taken up today: the wine being described is the
      // one in the glass now. A past date the reader chose stays.
      const day = (iso: string) => new Date(iso).toDateString();
      const stale =
        stored !== undefined &&
        day(stored.updatedAt) !== day(new Date().toISOString()) &&
        day(stored.notePayload.tastedAt) === day(stored.updatedAt);
      setDraft(
        stored === undefined
          ? newDraft(userId, spaceId)
          : stale
            ? {
                ...stored,
                notePayload: { ...stored.notePayload, tastedAt: new Date().toISOString() },
              }
            : stored,
      );
      setReviewing(false);
      setSaved(false);
      setPhotoOpen(stored?.photo !== undefined);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [spaceId, userId]);

  useEffect(() => {
    if (!ready || saved) return;
    const timeout = globalThis.setTimeout(() => {
      void offlineDatabase.drafts.put({ ...draft, updatedAt: new Date().toISOString() });
    }, 350);
    return () => globalThis.clearTimeout(timeout);
  }, [draft, ready, saved]);

  // The draft as it is now, for a spoken note that comes back seconds after
  // it was asked for — whatever was typed meanwhile is not lost.
  const latestDraft = useRef(draft);
  const savedDraft = useRef<typeof draft | null>(null);
  useEffect(() => {
    latestDraft.current = draft;
  }, [draft]);

  const previewUrl = useMemo(
    () => (draft.photo === undefined ? null : URL.createObjectURL(draft.photo.blob)),
    [draft.photo],
  );
  useEffect(
    () => () => {
      if (previewUrl !== null) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function updateWine<Key extends keyof QuickLogDraft["winePayload"]>(
    key: Key,
    value: QuickLogDraft["winePayload"][Key],
  ) {
    setSaved(false);
    setDraft((current) => ({ ...current, winePayload: { ...current.winePayload, [key]: value } }));
  }

  // Copy a saved wine's details into this NEW draft — a fresh record, not a link
  // to the old bottle — so logging next year's vintage of the same wine is only a
  // change of year. The reader can still edit anything afterwards.
  async function prefillFrom(wineId: string) {
    if (user === null) return;
    // The picker holds labels only, so the details are read now. A second
    // choice made before the first answer arrives is the one that counts.
    const request = ++prefillRequest.current;
    let source: WineSummary;
    try {
      source = await getWine(user, spaceId, wineId);
    } catch {
      return;
    }
    if (request !== prefillRequest.current) return;
    setSaved(false);
    setDraft((current) => ({
      ...current,
      winePayload: {
        ...current.winePayload,
        alcoholAbv: source.alcoholAbv ?? undefined,
        appellation: source.appellation ?? undefined,
        countryCode: source.countryCode ?? undefined,
        displayName: source.displayName,
        grapes: source.grapes.map((grape: WineSummary["grapes"][number]) => ({
          name: grape.name,
          percentage: grape.percentage,
        })),
        producerName: source.producerName,
        region: source.region ?? undefined,
        vintageYear: source.vintageYear,
        wineType: source.wineType ?? undefined,
      },
    }));
  }

  function updateNote<Key extends keyof QuickLogDraft["notePayload"]>(
    key: Key,
    value: QuickLogDraft["notePayload"][Key],
  ) {
    setSaved(false);
    setDraft((current) => ({ ...current, notePayload: { ...current.notePayload, [key]: value } }));
  }

  /** A spoken note fills what is still empty; a filled note field opens the note. */
  function applyVoice(proposal: Parameters<typeof applyVoiceProposal>[1]) {
    const applied = applyVoiceProposal(latestDraft.current, proposal, {
      descriptors: heardDescriptors(proposal, locale, null).any,
    });
    const noteFields = [
      "comment",
      "descriptors",
      "foodText",
      "score100",
      "sentiment",
      "wouldBuy",
      "wouldDrinkAgain",
    ];
    setSaved(false);
    setDraft({
      ...applied.draft,
      includeNote:
        applied.draft.includeNote || applied.filled.some((name) => noteFields.includes(name)),
    });
    return {
      filled: applied.filled,
      suggestions: applied.suggestions.map(([, field]) => `"${field.quote}"`),
    };
  }

  async function choosePhoto(file: File | undefined) {
    if (file === undefined) return;
    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const estimate = await navigator.storage?.estimate();
      if (estimate?.quota !== undefined && estimate.usage !== undefined) {
        setQuotaWarning(estimate.usage / estimate.quota > 0.8);
      }
      const photo = await preprocessImage(file);
      setDraft((current) => ({
        ...current,
        photo: { ...photo, idempotencyKey: createIdempotencyKey() },
      }));
      setPhotoOpen(true);
    } catch {
      setPhotoError(t("quickLog.photoError"));
    } finally {
      setProcessingPhoto(false);
    }
  }

  function beginReview(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (
      draft.winePayload.producerName.trim().length === 0 ||
      draft.winePayload.displayName.trim().length === 0
    ) {
      setError(t("quickLog.requiredError"));
      return;
    }
    setReviewing(true);
  }

  async function confirm() {
    setError(null);
    try {
      await queueDraft({
        ...draft,
        notePayload: {
          ...draft.notePayload,
          comment: draft.notePayload.comment?.trim() || undefined,
          foodText: draft.notePayload.foodText?.trim() || undefined,
        },
        winePayload: {
          ...draft.winePayload,
          displayName: draft.winePayload.displayName.trim(),
          // Empty varietal rows the reader added but never filled are dropped
          // before the record is written.
          grapes: (draft.winePayload.grapes ?? [])
            .map((grape: WineGrape) => ({ ...grape, name: grape.name.trim() }))
            .filter((grape: WineGrape) => grape.name.length > 0),
          producerName: draft.winePayload.producerName.trim(),
        },
      });
      setSaved(true);
      setReviewing(false);
      // A spoken note sent for review after saving carries the form as it
      // was saved, not the empty one that follows (a real note of 19 October
      // 2026 arrived empty).
      savedDraft.current = draft;
      setDraft(newDraft(userId, spaceId));
    } catch {
      setError(t("quickLog.saveError"));
    }
  }

  // The events this Space has, so a wine can be logged into the weekend trip it
  // belongs to. Optional — most wines belong to no event at all.
  // Asked when the connection is there, and again when it comes back.
  const eventList = useQuery({
    enabled: user !== null && online,
    queryFn: async ({ signal }): Promise<SessionSummary[]> =>
      (await listTastingSessions(user!, spaceId, signal)).data,
    queryKey: ["event-names", user?.uid ?? "", spaceId],
    retry: 1,
  });
  const events = eventList.data ?? noEvents;

  const selectedDescriptors = draft.notePayload.descriptorCodes;
  // The words offered follow the wine being logged: choose "sparkling" and the
  // list becomes brioche and green apple, not oak and forest floor. Appearance
  // is left out of the quick log, as before.
  const loggedType = (draft.winePayload.wineType ?? null) as OntologyWineType | null;
  const offeredDescriptors = [
    ...descriptorsForWineType("nose", loggedType),
    ...descriptorsForWineType("palate", loggedType),
  ];
  // Anything already ticked stays listed even if the type changed since.
  // An aroma heard from the wheel's vocabulary is named from it.
  const descriptors = [
    ...offeredDescriptors.map((descriptor) => ({
      code: descriptor.code,
      label: descriptor.text[locale].label,
    })),
    ...selectedDescriptors
      .filter((code: string) => !offeredDescriptors.some((one) => one.code === code))
      .flatMap((code: string) => {
        const text = descriptorText(code, locale);
        return text === undefined ? [] : [{ code, label: text.label }];
      }),
  ];
  /** Refresh the prefill candidates from the server as the reader types, so a
   *  wine past the first page can be reached at all. */
  async function searchWines(query: string) {
    if (user === null || !online) return;
    try {
      setSearched(await lookupWines(user, spaceId, query));
    } catch {
      // Keep whatever is already offered; prefilling is a convenience.
    }
  }

  const prefillSearch = useWineSearch(wines, searchWines);

  return (
    <section className="quick-log-page">
      <header className="page-heading">
        <p className="eyebrow">{t("quickLog.eyebrow")}</p>
        <h1>{t("quickLog.title")}</h1>
        <p>{t("quickLog.body")}</p>
      </header>

      {saved ? (
        <div className="notice-card" role="status">
          <strong>{t("quickLog.savedTitle")}</strong>
          <p>{t(`quickLog.savedBody.${status}`)}</p>
        </div>
      ) : null}

      {bootstrap.data.features.voiceInput && ready ? (
        <VoiceNote
          kind="quick"
          onProposal={applyVoice}
          online={status !== "offline"}
          snapshot={() => {
            const shown = latestDraft.current;
            const empty =
              shown.winePayload.displayName.trim() === "" &&
              shown.winePayload.producerName.trim() === "";
            const form = empty && savedDraft.current !== null ? savedDraft.current : shown;
            return {
              ...form.winePayload,
              note: form.includeNote ? form.notePayload : null,
            };
          }}
          spaceId={spaceId}
        />
      ) : null}

      <form className="quick-log-form" onSubmit={beginReview}>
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
                    updateWine(
                      "wineType",
                      (event.target.value || undefined) as WineType | undefined,
                    )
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

        <details
          className="form-section form-section--collapsible"
          onToggle={(event) => setPhotoOpen(event.currentTarget.open)}
          open={photoOpen}
        >
          <summary>{t("quickLog.photoTitle")}</summary>
          <p className="section-help">{t("quickLog.photoHelp")}</p>
          <label className="photo-picker">
            <span>
              {processingPhoto ? t("quickLog.photoProcessing") : t("quickLog.photoAction")}
            </span>
            <input
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              disabled={processingPhoto}
              onChange={(event) => void choosePhoto(event.target.files?.[0])}
              type="file"
            />
          </label>
          {previewUrl === null ? null : (
            <div className="photo-preview">
              <img alt={t("quickLog.photoPreviewAlt")} src={previewUrl} />
              <button
                className="text-button text-button--danger"
                onClick={() =>
                  setDraft((current) => {
                    const withoutPhoto = { ...current };
                    delete withoutPhoto.photo;
                    return withoutPhoto;
                  })
                }
                type="button"
              >
                {t("quickLog.photoRemove")}
              </button>
            </div>
          )}
          {quotaWarning ? <p className="form-warning">{t("quickLog.quotaWarning")}</p> : null}
          {photoError ? (
            <p className="form-error" role="alert">
              {photoError}
            </p>
          ) : null}
        </details>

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
                        (event.target.value ||
                          undefined) as QuickLogDraft["notePayload"]["sentiment"],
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
                        (event.target.value ||
                          undefined) as QuickLogDraft["notePayload"]["wouldBuy"],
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

        <p className="local-save-state" role="status">
          {t("quickLog.autosave")}
        </p>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="hero__actions">
          <button className="primary-button" type="submit">
            {t("quickLog.reviewAction")}
          </button>
          <button
            className="action-link action-link--quiet"
            onClick={() => setClearing(true)}
            type="button"
          >
            {t("quickLog.clearAction")}
          </button>
        </div>
      </form>

      <ModalDialog
        labelledBy="clear-draft-title"
        onDismiss={() => setClearing(false)}
        open={clearing}
      >
        <h2 id="clear-draft-title">{t("quickLog.clearTitle")}</h2>
        <p>{t("quickLog.clearBody")}</p>
        <div className="hero__actions">
          <button
            className="primary-button"
            onClick={() => {
              const fresh = newDraft(userId, spaceId);
              setDraft(fresh);
              setSaved(false);
              setPhotoOpen(false);
              setClearing(false);
              void offlineDatabase.drafts.put(fresh);
            }}
            type="button"
          >
            {t("quickLog.clearConfirm")}
          </button>
          <button
            className="action-link action-link--secondary"
            onClick={() => setClearing(false)}
            type="button"
          >
            {t("quickLog.editAction")}
          </button>
        </div>
      </ModalDialog>

      <ModalDialog
        labelledBy="confirm-wine-title"
        onDismiss={() => setReviewing(false)}
        open={reviewing}
      >
        <p className="eyebrow">{t("quickLog.confirmEyebrow")}</p>
        <h2 id="confirm-wine-title">{t("quickLog.confirmTitle")}</h2>
        <dl className="review-list">
          <div>
            <dt>{t("quickLog.producer")}</dt>
            <dd>{draft.winePayload.producerName}</dd>
          </div>
          <div>
            <dt>{t("quickLog.wineName")}</dt>
            <dd>{draft.winePayload.displayName}</dd>
          </div>
          <div>
            <dt>{t("quickLog.vintage")}</dt>
            <dd>
              {draft.winePayload.nonVintage
                ? t("quickLog.nonVintageShort")
                : (draft.winePayload.vintageYear ?? "—")}
            </dd>
          </div>
          <div>
            <dt>{t("quickLog.photoTitle")}</dt>
            <dd>
              {draft.photo === undefined ? t("quickLog.noPhoto") : t("quickLog.privatePhoto")}
            </dd>
          </div>
        </dl>
        <p>{t("quickLog.confirmHelp")}</p>
        <div className="hero__actions">
          <button className="primary-button" onClick={() => void confirm()} type="button">
            {t("quickLog.confirmAction")}
          </button>
          <button
            className="action-link action-link--secondary"
            onClick={() => setReviewing(false)}
            type="button"
          >
            {t("quickLog.editAction")}
          </button>
        </div>
      </ModalDialog>
    </section>
  );
}
