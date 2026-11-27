/**
 * The build's browser settings, checked once at start. Plain checks rather
 * than a Zod schema: this module is on the signed-out route, and Zod is not
 * (P-08).
 */
type WebEnvironment = {
  apiBaseUrl: string;
  firebaseApiKey: string;
  firebaseAuthDomain: string;
  firebaseAuthEmulatorHost: string;
  firebaseProjectId: string;
  firebaseUseEmulator: boolean;
  /**
   * AGPL-3.0 §13 obliges an operator to offer the Corresponding Source to users
   * who interact with the application over a network. A deployment points this
   * at its own source so the offer is real rather than decorative.
   */
  sourceUrl: string;
};

function checked(environment: WebEnvironment): WebEnvironment {
  const problems: string[] = [];
  if (!environment.apiBaseUrl.startsWith("/")) problems.push("apiBaseUrl must start with /");
  for (const key of [
    "firebaseApiKey",
    "firebaseAuthDomain",
    "firebaseAuthEmulatorHost",
    "firebaseProjectId",
  ] as const) {
    if (environment[key].length === 0) problems.push(`${key} is empty`);
  }
  try {
    new URL(environment.sourceUrl);
  } catch {
    problems.push("sourceUrl is not a URL");
  }
  if (problems.length > 0) {
    throw new Error(`Invalid web environment: ${problems.join("; ")}.`);
  }
  return environment;
}

export const webEnvironment = checked({
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? "/api/v1",
  firebaseApiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "local-emulator-placeholder",
  firebaseAuthDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "localhost",
  firebaseAuthEmulatorHost: import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
  firebaseProjectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "demo-vadevi",
  firebaseUseEmulator: import.meta.env.VITE_FIREBASE_USE_EMULATOR !== "false",
  sourceUrl: import.meta.env.VITE_SOURCE_URL ?? "https://github.com/renecortelo/vadevi",
});
