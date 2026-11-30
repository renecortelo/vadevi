/**
 * The photographs already drawn in this tab, as object URLs (P-03), so a card
 * the reader comes back to shows its photograph on the first frame instead of
 * the wine's name while the device's copy is read again.
 *
 * Keyed by reader, and forgotten — every URL revoked — when the reader
 * changes or signs out (`AuthProvider`), with the app's other caches. Bounded:
 * past `limit`, the first drawn are let go; an image already on screen keeps
 * what it decoded.
 */
const limit = 300;
const urls = new Map<string, string>();

export function mediaUrlKey(
  userId: string,
  spaceId: string,
  mediaId: string,
  size: "original" | "thumbnail",
): string {
  return `${userId}:${spaceId}:${mediaId}:${size}`;
}

export function rememberedMediaUrl(key: string): string | null {
  return urls.get(key) ?? null;
}

export function rememberMediaUrl(key: string, blob: Blob): string {
  const known = urls.get(key);
  if (known !== undefined) return known;
  const url = URL.createObjectURL(blob);
  urls.set(key, url);
  while (urls.size > limit) {
    const [oldest, oldestUrl] = urls.entries().next().value as [string, string];
    urls.delete(oldest);
    URL.revokeObjectURL(oldestUrl);
  }
  return url;
}

export function forgetMediaUrls(): void {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
}
