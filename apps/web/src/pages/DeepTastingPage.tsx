import "./DeepTastingPage.css";

import { DeepTastingNoteSchema, type DeepTastingRequest, type WineType } from "@vadevi/contracts";
import {
  type OntologyWineType,
  resolveSupportedLocale,
  type TastingPhase,
} from "@vadevi/i18n/runtime";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { MapLink } from "../components/MapLink";
import { VoiceNote } from "../components/VoiceNote";
import { type DeepTastingDraft, offlineDatabase, type SyncConflict } from "../offline/database";
import { deepTastingChangedEvent } from "../offline/events";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { useStickySize } from "../lib/sticky-size";
import {
  deepDraftId,
  deepNoteToRequest,
  queueDeepTasting,
} from "../offline/sessions-and-deep-notes";
import { createUlid } from "../security/ulid";
import { getDeepTastingNote } from "../services/tasting";
import { useSession } from "../session/SessionContext";
import { applyVoiceToDeepTasting } from "../voice/apply";
import { heardDescriptors } from "../voice/descriptors";
import { ConclusionStep } from "./deep-tasting-conclusion";
import { ContextStep } from "./deep-tasting-context";
import type { Descriptor, TastingContext } from "./deep-tasting-controls";
import { AppearanceStep, NoseStep, PalateStep } from "./deep-tasting-sensory";

type Step = "appearance" | "nose" | "palate" | "context" | "conclusion";

const steps: Step[] = ["appearance", "nose", "palate", "context", "conclusion"];

function newDraft(options: {
  noteId: string;
  sessionId: string | null;
  sessionWineId: string | null;
  spaceId: string;
  userId: string;
  wineId: string;
}): DeepTastingDraft {
  const now = new Date().toISOString();
  return {
    id: deepDraftId(options.userId, options.spaceId, options.wineId, options.sessionWineId),
    note: null,
    noteId: options.noteId,
    payload: {
      clientId: options.noteId,
      descriptors: [],
      mode: "deep",
      sessionWineId: options.sessionWineId,
      state: "draft",
      tastedAt: now,
      wineId: options.wineId,
    },
    sessionId: options.sessionId,
    spaceId: options.spaceId,
    updatedAt: now,
    userId: options.userId,
  };
}

export function DeepTastingPage() {
  const { i18n, t } = useTranslation();
  const { wineId = "" } = useParams();
  const [searchParameters] = useSearchParams();
  const sessionId = searchParameters.get("sessionId");
  const sessionWineId = searchParameters.get("sessionWineId");
  const existingNoteId = searchParameters.get("noteId");
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const { flush, refreshStatus, status } = useOfflineSync();
  const navigate = useNavigate();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const locale = resolveSupportedLocale(i18n.language);
  const [draft, setDraft] = useState<DeepTastingDraft>(() =>
    newDraft({
      noteId: existingNoteId ?? createUlid(),
      sessionId,
      sessionWineId,
      spaceId,
      userId,
      wineId,
    }),
  );
  const [step, setStep] = useState<Step>("appearance");
  // Each step replaces the one before it in the same place, so moving on leaves
  // the scroll wherever the last step's buttons were — near the bottom — and the
  // top of the new section starts off-screen. Bring the step's own heading back
  // into view whenever the step changes, but not on the first render, which is
  // already at the top and should not lurch.
  const stepTopRef = useRef<HTMLElement>(null);
  // The bar of actions stays on screen; a field moved to stops above it (R-01).
  const actionsRef = useRef<HTMLElement>(null);
  useStickySize(actionsRef, "--sticky-actions-size");
  const firstStepRender = useRef(true);
  useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    stepTopRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    // The whole form below changed: the focus goes to the new step's title, so
    // a screen reader says where the reader now is instead of staying on the
    // button that brought them (P32, R-03). The scroll is the line above's.
    stepTopRef.current?.parentElement
      ?.querySelector<HTMLElement>(".tasting-section__title")
      ?.focus({ preventScroll: true });
  }, [step]);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  const [conflict, setConflict] = useState<SyncConflict | null>(null);
  const [wineLabel, setWineLabel] = useState("");
  // What kind of wine this is, so the form asks only what suits it — no tannin on
  // a white, no red hues on a sparkling. Null until known, and then every field
  // shows, since guessing wrong is worse than asking.
  const [wineType, setWineType] = useState<WineType | null>(null);

  const draftId = deepDraftId(userId, spaceId, wineId, sessionWineId);
  const loadLocal = useCallback(async () => {
    const stored = await offlineDatabase.deepDrafts.get(draftId);
    const [conflicts, wineSnapshot] = await Promise.all([
      offlineDatabase.conflicts
        .where("[userId+spaceId]")
        .equals([userId, spaceId])
        .filter(
          (candidate) =>
            candidate.resourceType === "deep_tasting_note" &&
            candidate.resourceId === (existingNoteId ?? stored?.noteId),
        )
        .first(),
      offlineDatabase.snapshots
        .where("[userId+spaceId]")
        .equals([userId, spaceId])
        .filter((snapshot) => snapshot.wine.id === wineId)
        .first(),
    ]);
    if (stored !== undefined) setDraft(stored);
    setConflict(conflicts ?? null);
    if (wineSnapshot !== undefined) {
      setWineLabel(`${wineSnapshot.wine.producerName} · ${wineSnapshot.wine.displayName}`);
      setWineType(wineSnapshot.wine.wineType ?? null);
    }
    setReady(true);
  }, [draftId, existingNoteId, spaceId, userId, wineId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await loadLocal();
      if (!active || user === null || existingNoteId === null || !navigator.onLine) {
        return;
      }
      try {
        const note = await getDeepTastingNote(user, spaceId, existingNoteId);
        if (!active) return;
        const next: DeepTastingDraft = {
          id: draftId,
          note,
          noteId: note.id,
          payload: { ...deepNoteToRequest(note), clientId: note.id },
          sessionId,
          spaceId,
          updatedAt: new Date().toISOString(),
          userId: user.uid,
        };
        await offlineDatabase.deepDrafts.put(next);
        setDraft(next);
      } catch {
        // The device copy remains authoritative until the user can reconnect.
      }
    })();
    return () => {
      active = false;
    };
  }, [draftId, existingNoteId, loadLocal, sessionId, spaceId, user]);

  useEffect(() => {
    if (!ready || saved) return;
    const timeout = globalThis.setTimeout(() => {
      void offlineDatabase.deepDrafts.put({
        ...draft,
        id: draftId,
        updatedAt: new Date().toISOString(),
      });
    }, 350);
    return () => globalThis.clearTimeout(timeout);
  }, [draft, draftId, ready, saved]);

  useEffect(() => {
    const changed = (event: Event) => {
      const eventSpace = (event as CustomEvent<{ spaceId: string }>).detail.spaceId;
      if (eventSpace === spaceId) void loadLocal();
    };
    globalThis.addEventListener(deepTastingChangedEvent, changed);
    return () => globalThis.removeEventListener(deepTastingChangedEvent, changed);
  }, [loadLocal, spaceId]);

  function update<Key extends keyof DeepTastingRequest>(
    key: Key,
    value: DeepTastingRequest[Key] | undefined,
  ) {
    setSaved(false);
    setDraft((current) => {
      const payload = { ...current.payload };
      if (value === undefined) delete payload[key];
      else Object.assign(payload, { [key]: value });
      return { ...current, payload };
    });
  }

  function updateContext<Key extends keyof TastingContext>(
    key: Key,
    value: TastingContext[Key] | undefined,
  ) {
    updateContextFields({ [key]: value } as Partial<TastingContext>);
  }

  /**
   * Several context fields in one go.
   *
   * Calling `updateContext` twice in one handler does NOT set two fields: each
   * call builds the next context from the draft as it was when this render ran,
   * so the second overwrites the first. Picking a venue sets six fields at once,
   * which made the typed name vanish behind the coordinate written after it —
   * the field looked read-only. Anything setting more than one field goes
   * through here, where the merge happens inside the state updater.
   */
  function updateContextFields(fields: Partial<TastingContext>) {
    setSaved(false);
    setDraft((current) => {
      const context = { ...(current.payload.context ?? {}) };
      for (const [key, value] of Object.entries(fields)) {
        if (value === undefined) delete context[key as keyof TastingContext];
        else Object.assign(context, { [key]: value });
      }
      return { ...current, payload: { ...current.payload, context } };
    });
  }

  // The draft as it is now, for a spoken note that comes back seconds after
  // it was asked for — whatever was typed meanwhile is not lost.
  const latestDraft = useRef(draft);
  useEffect(() => {
    latestDraft.current = draft;
  }, [draft]);

  /** A spoken note fills what is still empty in every step; nothing is saved. */
  function applyVoice(proposal: Parameters<typeof applyVoiceToDeepTasting>[1]) {
    const applied = applyVoiceToDeepTasting(latestDraft.current.payload, proposal, {
      descriptors: heardDescriptors(proposal, locale, wineType as OntologyWineType | null),
    });
    setSaved(false);
    setDraft((current) => ({ ...current, payload: applied.payload }));
    return {
      filled: applied.filled,
      suggestions: applied.suggestions.map(([, field]) => `"${field.quote}"`),
    };
  }

  function phaseDescriptors(phase: TastingPhase) {
    return draft.payload.descriptors.filter((descriptor: Descriptor) => descriptor.phase === phase);
  }

  function updateDescriptors(phase: TastingPhase, descriptors: Descriptor[]) {
    update("descriptors", [
      ...draft.payload.descriptors.filter((descriptor: Descriptor) => descriptor.phase !== phase),
      ...descriptors,
    ]);
  }

  async function save(submit: boolean) {
    setError(false);
    try {
      const next = {
        ...draft,
        payload: {
          ...draft.payload,
          state: submit ? "submitted" : "draft",
        },
      } satisfies DeepTastingDraft;
      setDraft(next);
      await queueDeepTasting(next, submit);
      setSaved(true);
      await refreshStatus();
      if (navigator.onLine) void flush(spaceId);
      // Submitting finishes the tasting, so leave the form rather than sitting on
      // it: back to the session it belongs to, or to the memory list, which says
      // it saved on arrival. Saving a draft stays put — the reader is still
      // working.
      if (submit) {
        navigate(sessionId === null ? "/memory" : `/sessions/${sessionId}`, {
          state: { tastingSaved: true },
        });
      }
    } catch {
      setError(true);
    }
  }

  async function chooseServerVersion() {
    if (conflict === null) return;
    const parsed = DeepTastingNoteSchema.safeParse(conflict.serverPayload);
    if (!parsed.success) {
      setError(true);
      return;
    }
    const note = parsed.data;
    const next: DeepTastingDraft = {
      ...draft,
      note,
      noteId: note.id,
      payload: { ...deepNoteToRequest(note), clientId: note.id },
      updatedAt: new Date().toISOString(),
    };
    await offlineDatabase.transaction(
      "rw",
      offlineDatabase.conflicts,
      offlineDatabase.deepDrafts,
      offlineDatabase.mutations,
      async () => {
        await offlineDatabase.conflicts.delete(conflict.id);
        await offlineDatabase.mutations.delete(conflict.id);
        await offlineDatabase.deepDrafts.put(next);
      },
    );
    setDraft(next);
    setConflict(null);
    await refreshStatus();
  }

  async function chooseLocalVersion() {
    if (conflict === null) return;
    const parsed = DeepTastingNoteSchema.safeParse(conflict.serverPayload);
    if (!parsed.success) {
      setError(true);
      return;
    }
    const server = parsed.data;
    const mutation = await offlineDatabase.mutations.get(conflict.id);
    if (mutation === undefined) return;
    await offlineDatabase.transaction(
      "rw",
      offlineDatabase.conflicts,
      offlineDatabase.deepDrafts,
      offlineDatabase.mutations,
      async () => {
        await offlineDatabase.conflicts.delete(conflict.id);
        await offlineDatabase.mutations.put({
          ...mutation,
          baseVersion: server.version,
          state: "queued",
        });
        await offlineDatabase.deepDrafts.put({ ...draft, note: server });
      },
    );
    setDraft((current) => ({ ...current, note: server }));
    setConflict(null);
    await refreshStatus();
    if (navigator.onLine) void flush(spaceId);
  }

  const section: Record<Step, ReactNode> = {
    appearance: (
      <AppearanceStep
        draft={draft}
        locale={locale}
        phaseDescriptors={phaseDescriptors}
        update={update}
        updateDescriptors={updateDescriptors}
        wineType={wineType}
      />
    ),
    nose: (
      <NoseStep
        draft={draft}
        locale={locale}
        phaseDescriptors={phaseDescriptors}
        update={update}
        updateDescriptors={updateDescriptors}
        wineType={wineType}
      />
    ),
    palate: (
      <PalateStep
        draft={draft}
        locale={locale}
        phaseDescriptors={phaseDescriptors}
        update={update}
        updateDescriptors={updateDescriptors}
        wineType={wineType}
      />
    ),
    context: (
      <ContextStep
        draft={draft}
        update={update}
        updateContext={updateContext}
        updateContextFields={updateContextFields}
      />
    ),
    conclusion: <ConclusionStep draft={draft} update={update} />,
  };

  const stepIndex = steps.indexOf(step);
  const backPath = sessionId === null ? "/memory" : `/sessions/${sessionId}`;
  const parsedServerConflict = DeepTastingNoteSchema.safeParse(conflict?.serverPayload);
  const serverConflictConclusion = parsedServerConflict.success
    ? parsedServerConflict.data.conclusionText
    : undefined;
  return (
    <section className="tasting-page">
      <header className="page-heading tasting-heading">
        <div>
          <p className="eyebrow">{t("tasting.eyebrow")}</p>
          <h1>{t("tasting.title")}</h1>
          <p>{wineLabel || t("tasting.wineFallback")}</p>
          {/* The place, up here rather than only down in its own section: on a
              tasting you are reopening, "where was this?" is the thing you came
              back for, and it should not need a scroll through the whole form. */}
          {(draft.payload.context?.venueName ?? "").length === 0 ? null : (
            <p className="tasting-heading__venue">
              <MapLink
                className="venue-link"
                latitude={draft.payload.context?.venueLatitude}
                longitude={draft.payload.context?.venueLongitude}
                name={draft.payload.context?.venueName}
              >
                {draft.payload.context?.venueName}
              </MapLink>
            </p>
          )}
        </div>
        <Link className="text-link" to={backPath}>
          {t("tasting.backAction")}
        </Link>
      </header>

      {bootstrap.data.features.voiceInput && ready ? (
        <VoiceNote
          hint="voice.hintDeep"
          kind="deep"
          onProposal={applyVoice}
          online={status !== "offline"}
          snapshot={() => ({ ...latestDraft.current.payload, wine: wineLabel })}
          spaceId={spaceId}
        />
      ) : null}

      <nav aria-label={t("tasting.progressLabel")} className="tasting-progress" ref={stepTopRef}>
        {steps.map((item, index) => (
          <button
            aria-current={item === step ? "step" : undefined}
            className={item === step ? "tasting-progress__active" : ""}
            key={item}
            onClick={() => setStep(item)}
            type="button"
          >
            <span>{index + 1}</span>
            {t(`tasting.step.${item}`)}
          </button>
        ))}
      </nav>

      {conflict === null ? null : (
        <section className="attention-panel" role="alert">
          <h2>{t("tasting.conflictTitle")}</h2>
          <p>{t("tasting.conflictBody")}</p>
          <div className="conflict-text-grid">
            <div>
              <h3>{t("memory.localVersion")}</h3>
              <p>{draft.payload.conclusionText || t("tasting.noConclusion")}</p>
            </div>
            <div>
              <h3>{t("memory.serverVersion")}</h3>
              <p>{serverConflictConclusion || t("tasting.noConclusion")}</p>
            </div>
          </div>
          <div className="hero__actions">
            <button
              className="primary-button"
              onClick={() => void chooseLocalVersion()}
              type="button"
            >
              {t("tasting.keepLocal")}
            </button>
            <button
              className="action-link action-link--secondary"
              onClick={() => void chooseServerVersion()}
              type="button"
            >
              {t("memory.keepServer")}
            </button>
          </div>
        </section>
      )}

      {section[step]}

      <footer className="tasting-actions" ref={actionsRef}>
        <p className="local-save-state" role="status">
          {saved ? t(`sync.${status}`) : t("tasting.autosave")}
        </p>
        {error ? (
          <p className="form-error" role="alert">
            {t("tasting.saveError")}
          </p>
        ) : null}
        <div className="hero__actions tasting-actions__buttons">
          <button
            className="action-link action-link--secondary"
            disabled={stepIndex === 0}
            onClick={() => setStep(steps[stepIndex - 1] ?? "appearance")}
            type="button"
          >
            {t("tasting.previousAction")}
          </button>
          <button
            className="action-link action-link--quiet"
            onClick={() => void save(false)}
            type="button"
          >
            {t("tasting.saveDraftAction")}
          </button>
          {stepIndex === steps.length - 1 ? (
            <button className="primary-button" onClick={() => void save(true)} type="button">
              {t("tasting.submitAction")}
            </button>
          ) : (
            <button
              className="primary-button"
              onClick={() => setStep(steps[stepIndex + 1] ?? "conclusion")}
              type="button"
            >
              {t("tasting.nextAction")}
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}
