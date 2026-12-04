import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/** How long a screen may take before anything stands in for it (U-08). */
export const fallbackDelayMs = 200;

/**
 * Nothing, then `children` once `ms` have passed. A screen that arrives
 * sooner — most do, from the cache — never shows what stood in for it, so a
 * quick move between screens no longer flashes a heading and back.
 */
export function Delayed({ children, ms = fallbackDelayMs }: { children: ReactNode; ms?: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timeout = globalThis.setTimeout(() => setShown(true), ms);
    return () => globalThis.clearTimeout(timeout);
  }, [ms]);
  return shown ? children : null;
}

/**
 * The shape of a screen while its code arrives (U-08): where the heading and
 * the first blocks will be, rather than a page-wide «Loading…» in their place.
 * A screen reader hears that it is loading; nothing else announces it.
 */
export function PageSkeleton() {
  const { t } = useTranslation();
  return (
    <Delayed>
      <section aria-busy="true" aria-live="polite" className="page-skeleton">
        <span className="sr-only">{t("auth.loadingTitle")}</span>
        <div aria-hidden="true" className="page-skeleton__heading">
          <span className="page-skeleton__line page-skeleton__line--eyebrow" />
          <span className="page-skeleton__line page-skeleton__line--title" />
          <span className="page-skeleton__line page-skeleton__line--body" />
        </div>
        <div aria-hidden="true" className="page-skeleton__blocks">
          <span className="page-skeleton__block" />
          <span className="page-skeleton__block" />
          <span className="page-skeleton__block" />
        </div>
      </section>
    </Delayed>
  );
}
