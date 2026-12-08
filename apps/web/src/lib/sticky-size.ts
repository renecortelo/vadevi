import { type RefObject, useEffect } from "react";

/**
 * Keeps an element's height in a custom property on the root while it is on
 * screen, so the page can leave room for it.
 *
 * The deep tasting's bar of actions stays at the bottom of the screen, and a
 * field the reader moves to must stop above it (WCAG 2.2, 2.4.11; P32, R-01).
 * Its height changes with the language, the width and an error line, so it is
 * measured rather than guessed; `html`'s `scroll-padding-block-end` adds it.
 */
export function useStickySize(ref: RefObject<HTMLElement | null>, property: `--${string}`) {
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const root = document.documentElement;
    const write = () =>
      root.style.setProperty(property, `${Math.ceil(element.getBoundingClientRect().height)}px`);
    write();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(write);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(property);
    };
  }, [ref, property]);
}
