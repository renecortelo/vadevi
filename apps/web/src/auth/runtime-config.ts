// The session contract's type alone: checking the response with its Zod schema
// put Zod and the contract in front of the sign-in page, so the shape is checked
// by hand (`runtime-config-shape.ts`), held to the schema by a test.
import type { RuntimeConfigResponse } from "@vadevi/contracts/session";

import { readRuntimeConfig } from "./runtime-config-shape";

const runtimeConfigKey = "vadevi.runtimeConfig";

/**
 * The deployment's public browser configuration: feature flags and the
 * Firebase web app identity. Fetched before anything else, so it lives here
 * rather than in the API client, which carries every contract with it.
 */
export async function fetchRuntimeConfig(signal?: AbortSignal): Promise<RuntimeConfigResponse> {
  const response = await fetch("/runtime-config", {
    headers: { Accept: "application/json" },
    ...(signal === undefined ? {} : { signal }),
  });
  if (!response.ok)
    throw new Error(`The runtime configuration request failed (${response.status}).`);
  return readRuntimeConfig(await response.json());
}

/**
 * The last runtime configuration this deployment served, kept for a launch
 * with no network. Validated on the way back out, so a stale or hand-edited
 * value is discarded rather than trusted.
 */
export function rememberedRuntimeConfig(): RuntimeConfigResponse | null {
  try {
    const stored = globalThis.localStorage?.getItem(runtimeConfigKey);
    if (stored === null || stored === undefined) return null;
    return readRuntimeConfig(JSON.parse(stored));
  } catch {
    return null;
  }
}

export function rememberRuntimeConfig(config: RuntimeConfigResponse): void {
  try {
    globalThis.localStorage?.setItem(runtimeConfigKey, JSON.stringify(config));
  } catch {
    // Storage refused: the next offline launch will have nothing, as before.
  }
}
