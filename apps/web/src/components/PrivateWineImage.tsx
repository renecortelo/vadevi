import { useEffect, useState } from "react";

import { useAuth } from "../auth/AuthContext";
import { useOnlineStatus } from "../lib/online-status";
import { cacheMedia, type MediaSize, readCachedMedia } from "../media/media-cache";
import { mediaUrlKey, rememberedMediaUrl, rememberMediaUrl } from "../media/media-urls";
import { makeThumbnail } from "../media/thumbnail";
import { getPrivateMedia, putMediaThumbnail } from "../services/api";

/** Small copies sent from this tab, so two cards of one photograph send one. */
const sentThumbnails = new Set<string>();

/**
 * Whether the element is on screen or about to be. Once it has been, it
 * stays so: a photograph scrolled past is not asked for again.
 */
function useNearViewport(element: Element | null): boolean {
  // Without the observer, there is no telling: everything is near.
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || element === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, near]);
  return near;
}

/**
 * A wine's own photograph, fetched with the reader's credentials.
 *
 * Media is private to the Space, so it is never a plain <img src> the browser
 * could cache or a crawler could follow: the bytes come through the API.
 *
 * A card asks for the small copy (P-03), and only once it is near the screen;
 * the wine's page, where the photograph is large, asks for the photograph.
 * Either is kept on this device for this reader (`media-cache`), so it is
 * fetched once and then shown at once, offline too. A photograph with no
 * small copy yet comes whole; this device makes the small copy from it, keeps
 * that, and sends it back so no reader has to fetch the whole one for a card
 * again. Until the bytes arrive — or offline, with none kept — the wine's
 * name stands in, which is more use than a grey box.
 */
export function PrivateWineImage({
  mediaId,
  name,
  size = "thumbnail",
  spaceId,
}: {
  mediaId: string;
  name: string;
  size?: MediaSize;
  spaceId: string;
}) {
  const { user } = useAuth();
  const online = useOnlineStatus();
  const key = user === null ? null : mediaUrlKey(user.uid, spaceId, mediaId, size);
  // `standIn`: the small copy shown on the wine's page while the photograph
  // cannot be had — asked for again when the connection is back.
  const [drawn, setDrawn] = useState<{ key: string; standIn: boolean; url: string } | null>(null);
  const current = drawn?.key === key ? drawn : null;
  const url = key === null ? null : (current?.url ?? rememberedMediaUrl(key));
  const standIn = current?.standIn === true;
  const [element, setElement] = useState<Element | null>(null);
  const near = useNearViewport(element);

  useEffect(() => {
    if (user === null || key === null || (url !== null && !standIn) || !near) return;
    const controller = new AbortController();
    const show = (blob: Blob) => {
      if (!controller.signal.aborted) {
        setDrawn({ key, standIn: false, url: rememberMediaUrl(key, blob) });
      }
    };
    const keep = (blob: Blob) =>
      cacheMedia(user.uid, spaceId, mediaId, size, blob).catch(() => undefined);
    void (async () => {
      const kept = await readCachedMedia(user.uid, spaceId, mediaId, size).catch(() => null);
      if (kept !== null) return show(kept);
      if (!online) {
        // Offline on the wine's page: the card's small copy is better than
        // the name, if the card was seen.
        if (size === "original" && !standIn) {
          const small = await readCachedMedia(user.uid, spaceId, mediaId, "thumbnail");
          const smallKey = mediaUrlKey(user.uid, spaceId, mediaId, "thumbnail");
          if (small !== null && !controller.signal.aborted) {
            setDrawn({ key, standIn: true, url: rememberMediaUrl(smallKey, small) });
          }
        }
        return;
      }
      const answer = await getPrivateMedia(
        user,
        spaceId,
        mediaId,
        controller.signal,
        size === "thumbnail" ? "thumbnail" : undefined,
      );
      if (size === "original" || answer.size === "thumbnail") {
        show(answer.blob);
        return keep(answer.blob);
      }
      // The photograph came in place of its small copy: make it here.
      const small = await makeThumbnail(answer.blob).catch(() => null);
      show(small ?? answer.blob);
      await keep(small ?? answer.blob);
      if (small !== null && !sentThumbnails.has(mediaId)) {
        sentThumbnails.add(mediaId);
        // Someone else's device may send it first; either way it is there.
        await putMediaThumbnail(user, spaceId, mediaId, small).catch(() =>
          sentThumbnails.delete(mediaId),
        );
      }
    })().catch(() => undefined);
    return () => controller.abort();
  }, [key, mediaId, near, online, size, spaceId, standIn, url, user]);

  return url === null ? (
    <div className="wine-card__placeholder" ref={setElement}>
      {name}
    </div>
  ) : (
    <img alt={name} decoding="async" src={url} />
  );
}
