import { useTranslation } from "react-i18next";

import { offlineDatabase, type SyncConflict } from "../offline/database";
import { useOfflineSync } from "../offline/OfflineSyncContext";
import { createUlid } from "../security/ulid";

/** The changes the sync could not apply, each with its two ways out (Q-02: split out of `WineMemoryPage`). */
export function ConflictPanel({
  conflicts,
  onChanged,
}: {
  conflicts: SyncConflict[];
  onChanged: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const { flush } = useOfflineSync();

  async function keepServer(conflict: SyncConflict) {
    await offlineDatabase.transaction(
      "rw",
      offlineDatabase.conflicts,
      offlineDatabase.mutations,
      async () => {
        await offlineDatabase.conflicts.delete(conflict.id);
        // Discarding a wine has to discard the notes that name it. Left behind
        // they can never be sent — the wine they point at will not exist — and
        // nothing surfaces them, so the queue would show a count that no
        // amount of syncing could clear.
        if (conflict.resourceType === "wine_record") {
          const orphaned = await offlineDatabase.mutations
            .where("[userId+spaceId]")
            .equals([conflict.userId, conflict.spaceId])
            .filter(
              (candidate) =>
                candidate.resourceType === "tasting_note" &&
                candidate.payload.wineId === conflict.resourceId,
            )
            .primaryKeys();
          await offlineDatabase.mutations.bulkDelete(orphaned);
        }
        await offlineDatabase.mutations.delete(conflict.id);
      },
    );
    await onChanged();
  }

  async function saveAsCopy(conflict: SyncConflict) {
    const mutation = await offlineDatabase.mutations.get(conflict.id);
    if (mutation === undefined) return;
    const nextResourceId = createUlid();
    const nextMutationId = createUlid();
    await offlineDatabase.transaction(
      "rw",
      offlineDatabase.conflicts,
      offlineDatabase.mutations,
      async () => {
        if (mutation.resourceType === "wine_record") {
          const related = await offlineDatabase.mutations
            .where("[userId+spaceId]")
            .equals([mutation.userId, mutation.spaceId])
            .filter(
              (candidate) =>
                candidate.resourceType === "tasting_note" &&
                candidate.payload.wineId === mutation.resourceId,
            )
            .toArray();
          await offlineDatabase.mutations.bulkPut(
            related.map((candidate) => {
              // A note whose wine was held back was held back with it, so
              // releasing the wine has to release the note too — otherwise it
              // stays behind, unqueued and with nothing left to surface it.
              const released = { ...candidate };
              delete released.lastError;
              return {
                ...released,
                payload: { ...candidate.payload, wineId: nextResourceId },
                state: "queued" as const,
              };
            }),
          );
        }
        await offlineDatabase.mutations.delete(mutation.id);
        const retryable = { ...mutation };
        delete retryable.lastError;
        await offlineDatabase.mutations.put({
          ...retryable,
          id: nextMutationId,
          resourceId: nextResourceId,
          state: "queued",
        });
        await offlineDatabase.conflicts.delete(conflict.id);
      },
    );
    await onChanged();
    void flush(conflict.spaceId);
  }

  if (conflicts.length === 0) return null;
  return (
    <section aria-labelledby="conflict-title" className="attention-panel">
      <h2 id="conflict-title">{t("memory.conflictTitle")}</h2>
      <p>{t("memory.conflictBody")}</p>
      {conflicts.map((conflict) => (
        <article className="conflict-card" key={conflict.id}>
          <div>
            <h3>{t("memory.localVersion")}</h3>
            <pre>{JSON.stringify(conflict.localPayload, null, 2)}</pre>
          </div>
          <div>
            <h3>{t("memory.serverVersion")}</h3>
            <pre>
              {JSON.stringify(conflict.serverPayload ?? t("memory.serverUnavailable"), null, 2)}
            </pre>
          </div>
          <div className="hero__actions">
            <button
              className="primary-button"
              onClick={() => void saveAsCopy(conflict)}
              type="button"
            >
              {t("memory.saveCopy")}
            </button>
            <button
              className="action-link action-link--secondary"
              onClick={() => void keepServer(conflict)}
              type="button"
            >
              {t("memory.keepServer")}
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
