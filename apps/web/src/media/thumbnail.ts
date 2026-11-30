import { mediaThumbnailSize } from "@vadevi/contracts/media-size";

import { canvasBlob, stripJpegSegments } from "./image";

/**
 * A photograph's small copy, for a card (P-03): the photograph drawn at
 * `mediaThumbnailMaxEdge` on its longest side and encoded as a JPEG with no
 * metadata — the size the server expects, to the pixel, because both work it
 * out with `mediaThumbnailSize`.
 *
 * Null when the photograph is already that small: it is its own small copy.
 */
export async function makeThumbnail(photograph: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(photograph);
  try {
    const size = mediaThumbnailSize(bitmap.width, bitmap.height);
    if (size === null) return null;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d", { alpha: false });
    if (context === null) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const encoded = await canvasBlob(canvas, 0.82);
    // WebKit writes an APP1 segment whatever it is asked; the server refuses
    // any (see `stripJpegSegments`).
    const cleaned = stripJpegSegments(new Uint8Array(await encoded.arrayBuffer()));
    return new Blob([cleaned], { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}
