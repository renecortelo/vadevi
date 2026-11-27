import type { RuntimeConfigResponse } from "@vadevi/contracts/session";

/**
 * The runtime configuration, checked by hand (P-08).
 *
 * It is the one response the signed-out route reads, and checking it with its
 * Zod schema put Zod and the session contract — about 58 KiB gzipped — in front
 * of the sign-in page. This accepts exactly what `RuntimeConfigResponseSchema`
 * accepts: every field present and of its type, non-empty strings, no field
 * the contract does not name, at any level. `runtime-config-shape.test.ts`
 * holds the two to the same answers, so a change to the contract that is not
 * made here fails there.
 */

const environments = new Set(["local", "preview", "production"]);
const featureNames = [
  "assistant",
  "externalResearch",
  "priceLookup",
  "venuePlaceSearch",
  "voiceInput",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function filled(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function invalid(): never {
  throw new TypeError("The runtime configuration does not match its contract.");
}

export function readRuntimeConfig(value: unknown): RuntimeConfigResponse {
  if (!isRecord(value) || !onlyKeys(value, ["data"])) invalid();
  const data = value.data;
  if (!isRecord(data) || !onlyKeys(data, ["appEnvironment", "firebase", "features"])) invalid();
  const { appEnvironment, features, firebase } = data;
  if (typeof appEnvironment !== "string" || !environments.has(appEnvironment)) invalid();
  if (
    !isRecord(firebase) ||
    !onlyKeys(firebase, ["apiKey", "authDomain", "emulatorHost", "projectId"]) ||
    !filled(firebase.apiKey) ||
    !filled(firebase.authDomain) ||
    !filled(firebase.projectId) ||
    (firebase.emulatorHost !== undefined && !filled(firebase.emulatorHost))
  ) {
    invalid();
  }
  if (
    !isRecord(features) ||
    !onlyKeys(features, featureNames) ||
    !featureNames.every((name) => typeof features[name] === "boolean")
  ) {
    invalid();
  }
  return {
    data: {
      appEnvironment: appEnvironment as RuntimeConfigResponse["data"]["appEnvironment"],
      features: Object.fromEntries(
        featureNames.map((name) => [name, features[name]]),
      ) as RuntimeConfigResponse["data"]["features"],
      firebase: {
        apiKey: firebase.apiKey,
        authDomain: firebase.authDomain,
        ...(firebase.emulatorHost === undefined
          ? {}
          : { emulatorHost: firebase.emulatorHost as string }),
        projectId: firebase.projectId,
      },
    },
  };
}
