import { useEffect } from "react";

/**
 * Whatever takes the focus ends above the bars that stay at the bottom of the
 * screen (WCAG 2.2, 2.4.11; P32, R-01).
 *
 * `html` reserves their height as `scroll-padding-block-end` (the phone's
 * navigation, and a deep tasting's bar of actions), but a browser moving the
 * focus by Tab does not always honour it: Chrome left a select on the wishlist
 * with 14 px showing under the navigation. So, once the browser has done its
 * own scrolling, the page is nudged up by exactly what is still hidden. The
 * reserved height is read from the stylesheet, so there is one measure.
 */
export function useKeepFocusVisible() {
  useEffect(() => {
    let frame = 0;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      // A control inside a bar that stays on screen is never behind it.
      if (target.closest(".primary-nav, .tasting-actions") !== null) return;
      globalThis.cancelAnimationFrame(frame);
      frame = globalThis.requestAnimationFrame(() => {
        const reserved = Number.parseFloat(
          getComputedStyle(document.documentElement).scrollPaddingBlockEnd,
        );
        if (!Number.isFinite(reserved) || reserved <= 0) return;
        const box = target.getBoundingClientRect();
        const hidden = box.bottom - (globalThis.innerHeight - reserved);
        // Only when something is hidden, and never so far that its top leaves
        // the screen: a tall field (a text area) shows from its top.
        if (hidden > 1)
          globalThis.scrollBy({ top: Math.min(hidden, box.top), behavior: "instant" });
      });
    };
    document.addEventListener("focusin", onFocusIn);
    return () => {
      globalThis.cancelAnimationFrame(frame);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, []);
}
