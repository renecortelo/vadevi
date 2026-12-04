import {
  type SupportedLocale,
  type VoiceExtractResponse,
  VoiceExtractResponseSchema,
  type VoiceReviewRequest,
  VoiceReviewRequestSchema,
  VoiceReviewResponseSchema,
  VoiceTranscribeRequestSchema,
  VoiceTranscribeResponseSchema,
} from "@vadevi/contracts";

import { apiJson, apiPath, type TokenSource } from "./api";

/** The recording as the API takes it: base64, in the browser's own format. */
async function base64(audio: Blob): Promise<string> {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/** The formats the API takes, by the browser's own name for them. */
function mimeTypeOf(audio: Blob): "audio/mp4" | "audio/ogg" | "audio/wav" | "audio/webm" {
  const type = audio.type.split(";")[0] ?? "";
  return type === "audio/mp4" || type === "audio/ogg" || type === "audio/wav" ? type : "audio/webm";
}

/** A spoken tasting as text, for the reader to read and correct. Nothing is kept. */
export async function transcribeVoice(
  tokenSource: TokenSource,
  spaceId: string,
  audio: Blob,
  locale: SupportedLocale,
): Promise<string> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/voice/transcribe`,
    VoiceTranscribeResponseSchema,
    {
      json: VoiceTranscribeRequestSchema.parse({
        audio: await base64(audio),
        locale,
        mimeType: mimeTypeOf(audio),
      }),
      method: "POST",
    },
  );
  return response.data.text;
}

/** The form fields a corrected transcript proposes, each with its words. */
export async function extractVoice(
  tokenSource: TokenSource,
  spaceId: string,
  text: string,
  locale: SupportedLocale,
  today: string,
): Promise<VoiceExtractResponse["data"]> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/voice/extract`,
    VoiceExtractResponseSchema,
    { json: { locale, text, today }, method: "POST" },
  );
  return response.data;
}

/**
 * Send a spoken note for review, when the reader chooses to: what was heard
 * (as corrected), what the app proposed and the form as they left it. Kept
 * thirty days; never the audio.
 */
export async function sendVoiceReview(
  tokenSource: TokenSource,
  spaceId: string,
  review: VoiceReviewRequest,
): Promise<{ expiresAt: string; id: string }> {
  const response = await apiJson(
    tokenSource,
    apiPath`/spaces/${spaceId}/voice/reviews`,
    VoiceReviewResponseSchema,
    { json: VoiceReviewRequestSchema.parse(review), method: "POST" },
  );
  return response.data;
}
