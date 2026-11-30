/**
 * A photograph's small copy, for the cards that show it (P-03).
 *
 * Its own module, without Zod, because the browser works out the same size
 * the server checks, and the app's screens should not load the validators to
 * do it.
 */

/** Its longest side, and the most it may weigh. */
export const mediaThumbnailMaxEdge = 480;
export const mediaThumbnailMaxBytes = 256 * 1024;

/**
 * The size a photograph's small copy must be: the photograph scaled down to
 * `mediaThumbnailMaxEdge` on its longest side, rounded the way the browser
 * rounds it. Null when the photograph is no larger than that — it is its own
 * small copy.
 */
export function mediaThumbnailSize(
  width: number,
  height: number,
): { height: number; width: number } | null {
  const longest = Math.max(width, height);
  if (longest <= mediaThumbnailMaxEdge) return null;
  const scale = mediaThumbnailMaxEdge / longest;
  return {
    height: Math.max(1, Math.round(height * scale)),
    width: Math.max(1, Math.round(width * scale)),
  };
}
