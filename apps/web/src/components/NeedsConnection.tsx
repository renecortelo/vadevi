import { useTranslation } from "react-i18next";

import { useOnlineStatus } from "../lib/online-status";

/**
 * Beside an action that needs the server, while there is no connection: why
 * it is disabled (U-04). Gone again as soon as the connection is back.
 */
export function NeedsConnection() {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  return online ? null : <span className="needs-connection">{t("connection.needed")}</span>;
}
