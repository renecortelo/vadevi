import type { WineSummary } from "@vadevi/contracts";
import { useTranslation } from "react-i18next";

export type DuplicateGroup = { others: WineSummary[]; target: WineSummary };
export type MergePlan = { source: WineSummary; target: WineSummary };

/**
 * Wines that look like one another, for the reader to merge or not (Q-02:
 * split out of `WineMemoryPage`). Never merged automatically.
 */
export function DuplicateReview({
  groups,
  onMerge,
}: {
  groups: readonly DuplicateGroup[];
  onMerge: (plan: MergePlan) => void;
}) {
  const { t } = useTranslation();
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="duplicate-title" className="attention-panel">
      <h2 id="duplicate-title">{t("memory.duplicateTitle")}</h2>
      <p>{t("memory.duplicateBody")}</p>
      {groups.map(({ others, target }) => (
        <article className="conflict-card" key={target.id}>
          <div>
            <h3>{t("memory.keepRecord")}</h3>
            <p>
              {target.producerName} — {target.displayName}
            </p>
            <p>{t("memory.noteCount", { count: target.noteCount })}</p>
          </div>
          {others.map((source) => (
            <div key={source.id}>
              <h3>{t("memory.duplicateRecord")}</h3>
              <p>
                {source.producerName} — {source.displayName}
              </p>
              <p>{t("memory.noteCount", { count: source.noteCount })}</p>
              <button
                className="text-button"
                onClick={() => onMerge({ source, target })}
                type="button"
              >
                {t("memory.mergeAction")}
              </button>
            </div>
          ))}
        </article>
      ))}
    </section>
  );
}
