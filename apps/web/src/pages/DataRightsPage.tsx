import "./DataRightsPage.css";

import type { DeletionJob, UsageReportResponse } from "@vadevi/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../services/api";
import {
  cancelAccountDeletion,
  cancelSpaceDeletion,
  getAccountDeletion,
  getSelectedMediaArchive,
  getSpaceCsvExport,
  getSpaceDeletion,
  getSpaceExport,
  getUsageReport,
  leaveSpace,
  scheduleAccountDeletion,
  scheduleSpaceDeletion,
} from "../services/data-rights";
import { useSession } from "../session/SessionContext";
import { usageRows } from "./usage-rows";

const csvDatasets = ["wines", "tastings", "bottles", "purchases", "prices"] as const;
type CsvDataset = (typeof csvDatasets)[number];

type MediaChoice = { byteSize: number; id: string; kind: string };
type SpaceOption = { id: string; name: string; role: string; type: string };

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Data rights: export, media selection, leaving, and confirmed deletion, plus
 * the private usage report. Every destructive action here is explicit: the user
 * types the confirmation or selects the exact media before anything leaves or
 * is scheduled for removal.
 */
export function DataRightsPage() {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const { bootstrap, refresh } = useSession();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const space = bootstrap.data.spaces.find((entry: SpaceOption) => entry.id === spaceId);
  const isOwner = space?.role === "owner";
  const isPersonal = space?.type === "personal";

  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<MediaChoice[]>([]);
  const [selectedMedia, setSelectedMedia] = useState<string[]>([]);
  const [confirmationText, setConfirmationText] = useState("");
  const [deletionJob, setDeletionJob] = useState<DeletionJob | null>(null);
  const [accountJob, setAccountJob] = useState<DeletionJob | null>(null);
  const [accountConfirm, setAccountConfirm] = useState("");

  const usageQuery = useQuery({
    enabled: user !== null,
    queryFn: ({ signal }) => getUsageReport(user!, spaceId, signal),
    queryKey: ["usage", spaceId],
  });
  const usage: UsageReportResponse["data"] | null = usageQuery.data?.data ?? null;

  // What is already scheduled, read on arrival: a deletion confirmed on
  // another day — or before a reload — is still pending, and still cancelable,
  // and the page used to show neither until the button was pressed again.
  const spaceJobQuery = useQuery({
    enabled: user !== null && isOwner && !isPersonal,
    queryFn: ({ signal }) => getSpaceDeletion(user!, spaceId, signal),
    queryKey: ["space-deletion", spaceId],
  });
  const accountJobQuery = useQuery({
    enabled: user !== null,
    queryFn: ({ signal }) => getAccountDeletion(user!, signal),
    queryKey: ["account-deletion", user?.uid],
  });
  const pendingSpaceJob = deletionJob ?? spaceJobQuery.data?.data ?? null;
  const pendingAccountJob = accountJob ?? accountJobQuery.data?.data ?? null;
  const purgeDate = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, { dateStyle: "long" });

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      setStatus(await action());
    } catch (failure) {
      // The one refusal with something to say: which Space would be left
      // with no owner. Anything else is the generic retry.
      if (failure instanceof ApiError && failure.code === "ARCHIVE_TOO_LARGE") {
        const megabytes = (value: unknown) =>
          typeof value === "number" ? Math.ceil(value / (1024 * 1024)) : "?";
        setError(
          t("dataRights.archiveTooLarge", {
            max: megabytes(failure.details?.maxBytes),
            requested: megabytes(failure.details?.requestedBytes),
          }),
        );
      } else if (failure instanceof ApiError && failure.code === "LAST_OWNER") {
        const names = failure.details?.spaceNames;
        setError(
          t("dataRights.lastOwnerError", {
            names: Array.isArray(names) ? names.join(", ") : (space?.name ?? ""),
          }),
        );
      } else {
        setError(t("dataRights.actionError"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function exportJson() {
    await run(async () => {
      const document_ = await getSpaceExport(user!, spaceId);
      download(
        new Blob([JSON.stringify(document_, null, 2)], { type: "application/json" }),
        "vadevi-export.json",
      );
      setMedia(
        (document_.data.media as MediaChoice[]).map((asset: MediaChoice) => ({
          byteSize: asset.byteSize,
          id: asset.id,
          kind: asset.kind,
        })),
      );
      return t("dataRights.exportReady", { version: document_.data.schemaVersion });
    });
  }

  async function exportCsv(dataset: CsvDataset) {
    await run(async () => {
      const csv = await getSpaceCsvExport(user!, spaceId, dataset);
      download(new Blob([csv], { type: "text/csv" }), `vadevi-${dataset}.csv`);
      return t("dataRights.csvReady", { dataset: t(`dataRights.dataset.${dataset}`) });
    });
  }

  async function exportMedia() {
    await run(async () => {
      const archive = await getSelectedMediaArchive(user!, spaceId, selectedMedia);
      download(archive, "vadevi-media.zip");
      return t("dataRights.mediaReady", { count: selectedMedia.length });
    });
  }

  async function scheduleDeletion() {
    await run(async () => {
      const job = await scheduleSpaceDeletion(user!, spaceId, confirmationText);
      setDeletionJob(job.data);
      setConfirmationText("");
      return t("dataRights.deletionScheduled");
    });
  }

  async function cancelDeletion() {
    await run(async () => {
      const job = await cancelSpaceDeletion(user!, spaceId);
      setDeletionJob(job.data);
      return t("dataRights.deletionCanceled");
    });
  }

  async function leave() {
    await run(async () => {
      await leaveSpace(user!, spaceId);
      await refresh();
      return t("dataRights.leftSpace");
    });
  }

  async function deleteAccount() {
    await run(async () => {
      const job = await scheduleAccountDeletion(user!);
      setAccountJob(job.data);
      setAccountConfirm("");
      return t("dataRights.accountScheduled", { days: job.data.gracePeriodSeconds / 86_400 });
    });
  }

  async function keepAccount() {
    await run(async () => {
      const job = await cancelAccountDeletion(user!);
      setAccountJob(job.data);
      return t("dataRights.accountCanceled");
    });
  }

  return (
    <section className="settings-page">
      <div className="settings-heading">
        <div>
          <p className="eyebrow">{t("dataRights.eyebrow")}</p>
          <h1>{t("dataRights.title")}</h1>
          <p>{t("dataRights.body")}</p>
        </div>
      </div>

      <section aria-labelledby="export-title" className="settings-card">
        <h2 id="export-title">{t("dataRights.exportTitle")}</h2>
        <p>{t("dataRights.exportBody")}</p>
        <div className="hero__actions">
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => void exportJson()}
            type="button"
          >
            {t("dataRights.exportJsonAction")}
          </button>
          {csvDatasets.map((dataset) => (
            <button
              className="action-link action-link--secondary"
              disabled={busy}
              key={dataset}
              onClick={() => void exportCsv(dataset)}
              type="button"
            >
              {t("dataRights.csvAction", { dataset: t(`dataRights.dataset.${dataset}`) })}
            </button>
          ))}
        </div>

        <h3>{t("dataRights.mediaTitle")}</h3>
        <p>{t("dataRights.mediaBody")}</p>
        {media.length === 0 ? (
          <p className="cache-note">{t("dataRights.mediaEmpty")}</p>
        ) : (
          <>
            <ul className="member-list">
              {media.map((asset) => (
                <li key={asset.id}>
                  <label>
                    <input
                      checked={selectedMedia.includes(asset.id)}
                      onChange={(event) =>
                        setSelectedMedia((current) =>
                          event.target.checked
                            ? [...current, asset.id]
                            : current.filter((id) => id !== asset.id),
                        )
                      }
                      type="checkbox"
                    />
                    <span>
                      {t(`dataRights.mediaKind.${asset.kind}`, { defaultValue: asset.kind })}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <button
              className="primary-button"
              disabled={busy || selectedMedia.length === 0}
              onClick={() => void exportMedia()}
              type="button"
            >
              {t("dataRights.mediaAction", { count: selectedMedia.length })}
            </button>
          </>
        )}
      </section>

      <section aria-labelledby="usage-title" className="settings-card">
        <h2 id="usage-title">{t("dataRights.usageTitle")}</h2>
        <p>{t("dataRights.usageBody")}</p>
        {usage === null ? (
          <p className="cache-note">{t("dataRights.usageUnavailable")}</p>
        ) : (
          <>
            <p>
              {t("dataRights.providerModes", {
                ai: usage.providers.aiProvider,
                research: usage.providers.researchProvider,
              })}
            </p>
            {/* One row a capability this deployment has on, with what you and
                everyone used of its daily cap, and its state only when it is
                not simply within budget; the ones that are off in one line
                below. It was a five-column table, two rows a capability, that
                a phone cut at the cap and the state (P32, R-04). */}
            {usageRows(usage.counters).some((row) => row.enabled) ? (
              <table className="usage-table">
                <thead>
                  <tr>
                    <th scope="col">{t("dataRights.usageMetric")}</th>
                    <th scope="col">{t("dataRights.scope.user")}</th>
                    <th scope="col">{t("dataRights.scope.global")}</th>
                  </tr>
                </thead>
                <tbody>
                  {usageRows(usage.counters)
                    .filter((row) => row.enabled)
                    .map((row) => (
                      <tr key={row.metric}>
                        <th scope="row">{t(`dataRights.metric.${row.metric}`)}</th>
                        {[row.user, row.global].map((counter, index) => (
                          <td key={index}>
                            {counter === undefined
                              ? "—"
                              : t("dataRights.usageOf", {
                                  limit: counter.limit,
                                  used: counter.used,
                                })}
                            {counter !== undefined && counter.status !== "ok" ? (
                              <span className="usage-table__status">
                                {t(`dataRights.budgetStatus.${counter.status}`)}
                              </span>
                            ) : null}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : null}
            {usageRows(usage.counters).some((row) => !row.enabled) ? (
              <p className="cache-note">
                {t("dataRights.usageOff", {
                  list: new Intl.ListFormat(i18n.resolvedLanguage, {
                    style: "long",
                    type: "conjunction",
                  }).format(
                    usageRows(usage.counters)
                      .filter((row) => !row.enabled)
                      .map((row) => t(`dataRights.metric.${row.metric}`)),
                  ),
                })}
              </p>
            ) : null}
            <p className="cache-note">
              {/* In the reader's language and clock, not as the API writes it. */}
              {t("dataRights.usageResets", {
                date: new Intl.DateTimeFormat(i18n.resolvedLanguage, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(usage.resetsAt)),
              })}
            </p>
          </>
        )}
      </section>

      {isPersonal ? null : (
        <section aria-labelledby="leave-title" className="settings-card">
          <h2 id="leave-title">{t("dataRights.leaveTitle")}</h2>
          <p>{t("dataRights.leaveBody")}</p>
          <button
            className="action-link action-link--danger"
            disabled={busy}
            onClick={() => void leave()}
            type="button"
          >
            {t("dataRights.leaveAction")}
          </button>
        </section>
      )}

      {isPersonal ? (
        // The personal Space has no delete of its own — it goes with the
        // account — and saying so is the difference between a design and a
        // button that seems to be missing. It was reported as missing.
        <section aria-labelledby="delete-space-title" className="settings-card">
          <h2 id="delete-space-title">{t("dataRights.deleteSpaceTitle")}</h2>
          <p className="section-help">{t("dataRights.personalSpaceNote")}</p>
        </section>
      ) : null}

      {isOwner && !isPersonal ? (
        <section aria-labelledby="delete-space-title" className="settings-card">
          <h2 id="delete-space-title">{t("dataRights.deleteSpaceTitle")}</h2>
          <p>{t("dataRights.deleteSpaceBody", { name: space?.name ?? "" })}</p>
          <div className="confirm-field">
            <label htmlFor="space-confirmation">{t("dataRights.confirmationLabel")}</label>
            <input
              id="space-confirmation"
              onChange={(event) => setConfirmationText(event.target.value)}
              value={confirmationText}
            />
          </div>
          <div className="hero__actions">
            <button
              className="action-link action-link--danger"
              disabled={busy || confirmationText !== space?.name}
              onClick={() => void scheduleDeletion()}
              type="button"
            >
              {t("dataRights.deleteSpaceAction")}
            </button>
            {pendingSpaceJob !== null && pendingSpaceJob.state === "scheduled" ? (
              <button
                className="action-link action-link--secondary"
                disabled={busy}
                onClick={() => void cancelDeletion()}
                type="button"
              >
                {t("dataRights.cancelDeletionAction")}
              </button>
            ) : null}
          </div>
          {pendingSpaceJob !== null && pendingSpaceJob.state === "scheduled" ? (
            <p role="status">
              {t("dataRights.deletionPending", {
                purgeAfter: purgeDate(pendingSpaceJob.purgeAfter),
              })}
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="delete-account-title" className="settings-card">
        <h2 id="delete-account-title">{t("dataRights.deleteAccountTitle")}</h2>
        <p>{t("dataRights.deleteAccountBody")}</p>
        <div className="confirm-field">
          <label htmlFor="account-confirmation">{t("dataRights.deleteAccountLabel")}</label>
          <input
            id="account-confirmation"
            onChange={(event) => setAccountConfirm(event.target.value)}
            value={accountConfirm}
          />
        </div>
        <div className="hero__actions">
          <button
            className="action-link action-link--danger"
            disabled={busy || accountConfirm !== "DELETE"}
            onClick={() => void deleteAccount()}
            type="button"
          >
            {t("dataRights.deleteAccountAction")}
          </button>
          {pendingAccountJob !== null && pendingAccountJob.state === "scheduled" ? (
            <button
              className="action-link action-link--secondary"
              disabled={busy}
              onClick={() => void keepAccount()}
              type="button"
            >
              {t("dataRights.cancelAccountAction")}
            </button>
          ) : null}
        </div>
        {pendingAccountJob !== null && pendingAccountJob.state === "scheduled" ? (
          <p role="status">
            {t("dataRights.accountPending", {
              purgeAfter: purgeDate(pendingAccountJob.purgeAfter),
            })}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="notice-title" className="settings-card">
        <h2 id="notice-title">{t("dataRights.noticeTitle")}</h2>
        <ul>
          <li>{t("dataRights.noticeScope")}</li>
          <li>{t("dataRights.noticeNoAds")}</li>
          <li>{t("dataRights.noticeMedia")}</li>
          <li>{t("dataRights.noticeProviders")}</li>
          <li>{t("dataRights.noticeRetention")}</li>
        </ul>
      </section>

      <section aria-labelledby="retention-title" className="settings-card">
        <h2 id="retention-title">{t("dataRights.retentionTitle")}</h2>
        <p>{t("dataRights.retentionBody")}</p>
      </section>

      {status === null ? null : <p role="status">{status}</p>}
      {error === null ? null : (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
