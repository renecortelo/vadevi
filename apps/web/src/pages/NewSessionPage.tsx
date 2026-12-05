import type { WineLookupItem } from "@vadevi/contracts";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { Dictate } from "../components/Dictate";
import { VenuePicker } from "../components/VenuePicker";
import { offlineDatabase } from "../offline/database";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { queueNewSession } from "../offline/sessions-and-deep-notes";
import { wholeWines } from "../offline/whole-wines";
import { useWineChoice } from "../components/use-wine-choice";
import { useWineSearch } from "../components/use-wine-search";
import { lookupWines } from "../services/api";
import { useSession } from "../session/SessionContext";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "../lib/local-date-time";

export function NewSessionPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const { flush, refreshStatus } = useOfflineSync();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [venue, setVenue] = useState("");
  // The event's point, when the place was resolved rather than typed.
  const [venuePoint, setVenuePoint] = useState<{ latitude: number; longitude: number } | null>(
    null,
  );
  const [startsAt, setStartsAt] = useState(() => toLocalDateTimeInput(new Date().toISOString()));
  const [status, setStatus] = useState<"active" | "draft">("active");
  // Labels only; the whole wines are read for the ones chosen, on saving.
  const [wines, setWines] = useState<WineLookupItem[]>([]);
  const choice = useWineChoice<WineLookupItem>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const loadCached = async () => {
      const snapshots = await offlineDatabase.snapshots
        .where("[userId+spaceId]")
        .equals([userId, spaceId])
        .toArray();
      setWines(snapshots.map((snapshot) => snapshot.wine));
    };
    if (user === null || !navigator.onLine) void loadCached();
    else {
      void lookupWines(user, spaceId, "", controller.signal).then(setWines).catch(loadCached);
    }
    return () => controller.abort();
  }, [spaceId, user, userId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (user === null || name.trim().length === 0) return;
    // The field is required, but a half-typed date passes the browser and
    // used to throw out of this handler; it is simply not a date yet.
    const startsAtIso = fromLocalDateTimeInput(startsAt);
    if (startsAtIso === null) return;
    setError(false);
    try {
      // From the choice itself, not from the visible list: searching replaces
      // what is visible, and a wine ticked before a search would be dropped.
      const selected = await wholeWines(user, user.uid, spaceId, choice.chosen);
      const sessionId = await queueNewSession({
        createdByUserId: bootstrap.data.user.id,
        request: {
          ...(description.trim().length === 0 ? {} : { description: description.trim() }),
          name: name.trim(),
          startsAt: startsAtIso,
          status,
          ...(venue.trim().length === 0 ? {} : { venueText: venue.trim() }),
          ...(venuePoint === null
            ? {}
            : { venueLatitude: venuePoint.latitude, venueLongitude: venuePoint.longitude }),
        },
        selectedWines: selected,
        spaceId,
        userId: user.uid,
      });
      await refreshStatus();
      if (navigator.onLine) void flush(spaceId);
      void navigate(`/sessions/${sessionId}`);
    } catch {
      setError(true);
    }
  }

  /** Refresh the pickable wines from the server as the reader types. */
  async function searchWines(query: string) {
    if (user === null || !navigator.onLine) return;
    try {
      setWines(await lookupWines(user, spaceId, query));
    } catch {
      // Keep whatever is already offered.
    }
  }

  const flightSearch = useWineSearch(wines, searchWines);
  // A wine already ticked stays on screen even when the search no longer returns
  // it, so it can still be unticked rather than becoming invisible and included.
  const flightVisible = [
    ...flightSearch.shown,
    ...choice.chosen.filter((wine) => !flightSearch.shown.some((shown) => shown.id === wine.id)),
  ] as WineLookupItem[];

  return (
    <section className="sessions-page">
      <header className="page-heading">
        <p className="eyebrow">{t("sessions.newEyebrow")}</p>
        <h1>{t("sessions.newTitle")}</h1>
        <p>{t("sessions.newBody")}</p>
      </header>
      <form className="quick-log-form" onSubmit={(event) => void submit(event)}>
        <fieldset className="form-section">
          <legend>{t("sessions.detailsTitle")}</legend>
          <label htmlFor="session-name">{t("sessions.nameLabel")}</label>
          <input
            id="session-name"
            maxLength={160}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
          <div className="form-grid">
            <label>
              <span>{t("sessions.startsAtLabel")}</span>
              <input
                onChange={(event) => setStartsAt(event.target.value)}
                required
                type="datetime-local"
                value={startsAt}
              />
            </label>
            <label>
              <span>{t("sessions.statusLabel")}</span>
              <select
                onChange={(event) => setStatus(event.target.value as "active" | "draft")}
                value={status}
              >
                <option value="draft">{t("sessions.status.draft")}</option>
                <option value="active">{t("sessions.status.active")}</option>
              </select>
            </label>
          </div>
          {bootstrap.data.features.venuePlaceSearch ? (
            <VenuePicker
              label={t("sessions.venueLabel")}
              latitude={venuePoint?.latitude}
              longitude={venuePoint?.longitude}
              onChoose={(place) => {
                setVenue(place.name);
                setVenuePoint(
                  place.latitude === null || place.longitude === null
                    ? null
                    : { latitude: place.latitude, longitude: place.longitude },
                );
              }}
              // Renaming the event's place keeps the point it was given, the same
              // way it does on a tasting.
              onRename={setVenue}
              spaceId={spaceId}
              value={venue}
            />
          ) : (
            <>
              <label htmlFor="session-venue">{t("sessions.venueLabel")}</label>
              <input
                id="session-venue"
                maxLength={300}
                onChange={(event) => setVenue(event.target.value)}
                value={venue}
              />
            </>
          )}
          <label htmlFor="session-description">{t("sessions.descriptionLabel")}</label>
          <Dictate
            label={t("sessions.descriptionLabel")}
            onChange={setDescription}
            value={description}
          >
            <textarea
              id="session-description"
              maxLength={2000}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
              value={description}
            />
          </Dictate>
        </fieldset>
        <fieldset className="form-section">
          <legend>{t("sessions.flightTitle")}</legend>
          <p className="section-help">{t("sessions.flightHelp")}</p>
          {wines.length === 0 ? (
            <p>{t("sessions.noWines")}</p>
          ) : (
            <>
              <input
                aria-label={t("winePicker.filterLabel")}
                className="wine-picker-field__filter"
                onChange={(event) => flightSearch.setFilter(event.target.value)}
                placeholder={t("winePicker.filterPlaceholder")}
                type="search"
                value={flightSearch.filter}
              />
              <div className="wine-picker-grid">
                {flightVisible.map((wine) => (
                  <label className="wine-picker" key={wine.id}>
                    <input
                      checked={choice.isChosen(wine.id)}
                      onChange={(event) => choice.toggle(wine, event.target.checked)}
                      type="checkbox"
                    />
                    <span>
                      <strong>{wine.displayName}</strong>
                      <small>
                        {wine.producerName} · {wine.nonVintage ? "NV" : (wine.vintageYear ?? "—")}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            </>
          )}
        </fieldset>
        <p className="cache-note">{t("sessions.offlineReady")}</p>
        {error ? (
          <p className="form-error" role="alert">
            {t("sessions.saveError")}
          </p>
        ) : null}
        <div className="hero__actions">
          <button className="primary-button" type="submit">
            {t("sessions.createAction")}
          </button>
          <Link className="action-link action-link--secondary" to="/sessions">
            {t("spaces.cancelAction")}
          </Link>
        </div>
      </form>
    </section>
  );
}
