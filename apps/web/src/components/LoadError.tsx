import { useTranslation } from "react-i18next";

import { useOnlineStatus } from "../lib/online-status";

/**
 * A read that failed, said as one and with a way to try again (U-06), where
 * the screen used to stay empty as if there were nothing to show.
 */
export function LoadError({
  message,
  onRetry,
  retrying,
}: {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  return (
    <div className="load-error" role="alert">
      <p>{message}</p>
      <button
        className="action-link action-link--secondary"
        disabled={retrying || !online}
        onClick={onRetry}
        type="button"
      >
        {retrying ? t("connection.retrying") : t("connection.retry")}
      </button>
      {online ? null : <span className="needs-connection">{t("connection.needed")}</span>}
    </div>
  );
}
