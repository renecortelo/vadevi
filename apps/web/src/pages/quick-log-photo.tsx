import { useTranslation } from "react-i18next";
import type { Dispatch, SetStateAction } from "react";

import type { QuickLogDraft } from "../offline/database";

/**
 * The quick log's photograph of the label, kept with the draft (Q-02: split
 * out of `QuickLogPage`, unchanged).
 */
export function QuickLogPhoto({
  choosePhoto,
  photoError,
  photoOpen,
  previewUrl,
  processingPhoto,
  quotaWarning,
  setDraft,
  setPhotoOpen,
}: {
  choosePhoto: (file: File | undefined) => Promise<void>;
  photoError: string | null;
  photoOpen: boolean;
  previewUrl: string | null;
  processingPhoto: boolean;
  quotaWarning: boolean;
  setDraft: Dispatch<SetStateAction<QuickLogDraft>>;
  setPhotoOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <details
      className="form-section form-section--collapsible"
      onToggle={(event) => setPhotoOpen(event.currentTarget.open)}
      open={photoOpen}
    >
      <summary>{t("quickLog.photoTitle")}</summary>
      <p className="section-help">{t("quickLog.photoHelp")}</p>
      <label className="photo-picker">
        <span>{processingPhoto ? t("quickLog.photoProcessing") : t("quickLog.photoAction")}</span>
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
  );
}
