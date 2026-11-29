import { useTranslation } from "react-i18next";

import { useOnlineStatus } from "../lib/online-status";

export function ConnectionStatus() {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  return (
    <span aria-live="polite" className="connection-status" data-online={isOnline}>
      <span aria-hidden="true" className="connection-status__dot" />
      {isOnline ? t("online") : t("offline")}
    </span>
  );
}
