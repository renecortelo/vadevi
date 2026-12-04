import { useTranslation } from "react-i18next";

import type { useOfflineSync } from "../offline/OfflineSyncContext";

/**
 * Where the sync stands, with its retry and the device copy's «clear» (Q-02:
 * split out of `WineMemoryPage`).
 *
 * Synced with nothing waiting is the usual state, and then the status is one
 * quiet line: the retry and the destructive "clear" sit behind it rather than
 * above every search. Anything pending or wrong shows them at once.
 */
export function MemorySyncBar({
  confirmClear,
  onClear,
  onConfirmClear,
  onRetry,
  pendingCount,
  status,
}: {
  confirmClear: boolean;
  onClear: () => void;
  onConfirmClear: (confirming: boolean) => void;
  onRetry: () => void;
  pendingCount: number;
  status: ReturnType<typeof useOfflineSync>["status"];
}) {
  const { t } = useTranslation();
  return (
    <>
      {(() => {
        const summary = (
          <div>
            <strong>{t(`sync.${status}`)}</strong>
            <span>
              {pendingCount > 0
                ? t("memory.pending", { count: pendingCount })
                : t("memory.noPending")}
            </span>
          </div>
        );
        const actions = (
          <div className="hero__actions">
            <button className="action-link action-link--secondary" onClick={onRetry} type="button">
              {t("memory.retrySync")}
            </button>
            <button
              className="action-link action-link--danger"
              onClick={() => onConfirmClear(true)}
              type="button"
            >
              {t("memory.clearOffline")}
            </button>
          </div>
        );
        return status === "synced" && pendingCount === 0 && !confirmClear ? (
          <details
            aria-label={t("memory.syncLabel")}
            className="memory-sync-bar memory-sync-bar--quiet"
            data-state={status}
          >
            <summary>{summary}</summary>
            {actions}
          </details>
        ) : (
          <section
            aria-label={t("memory.syncLabel")}
            className="memory-sync-bar"
            data-state={status}
          >
            {summary}
            {actions}
          </section>
        );
      })()}
      {confirmClear ? (
        <div className="clear-confirm" role="alert">
          <p>{t("memory.clearConfirm")}</p>
          <div className="hero__actions">
            <button className="primary-button" onClick={onClear} type="button">
              {t("memory.clearAction")}
            </button>
            <button
              className="action-link action-link--secondary"
              onClick={() => onConfirmClear(false)}
              type="button"
            >
              {t("spaces.cancelAction")}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
