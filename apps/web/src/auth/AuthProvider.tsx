import type { RuntimeConfigResponse } from "@vadevi/contracts/session";
import {
  browserLocalPersistence,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type Auth,
} from "firebase/auth";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { webEnvironment } from "../config/env";
import { readerChanged } from "../lib/query-client";
import { forgetMediaUrls } from "../media/media-urls";
import {
  fetchRuntimeConfig,
  rememberedRuntimeConfig,
  rememberRuntimeConfig,
} from "./runtime-config";
import { AuthContext, type AuthContextValue, type AuthStatus } from "./AuthContext";
import { createFirebaseAuth, type FirebaseUser } from "./firebase";

/**
 * Dexie and the offline database are the signed-in app's; the sign-out
 * cleanup is the one place the signed-out route touched them, and it was
 * enough to put the whole module on the first load. Loaded when needed.
 */
async function clearOfflineDataForUser(userId: string): Promise<void> {
  const { clearOfflineDataForUser: clear } = await import("../offline/database");
  await clear(userId);
}

function localRuntimeConfig(): RuntimeConfigResponse {
  return {
    data: {
      appEnvironment: "local",
      features: {
        assistant: false,
        externalResearch: false,
        priceLookup: false,
        venuePlaceSearch: false,
        voiceInput: false,
      },
      firebase: {
        apiKey: webEnvironment.firebaseApiKey,
        authDomain: webEnvironment.firebaseAuthDomain,
        emulatorHost: webEnvironment.firebaseAuthEmulatorHost,
        projectId: webEnvironment.firebaseProjectId,
      },
    },
  };
}

/**
 * Whether this browser holds no session to restore: no signed-in user kept by
 * Firebase (`firebase:authUser:…` in local storage) and no Google sign-in
 * coming back from a redirect (`firebase:pendingRedirect…` in session
 * storage). Then the sign-in screen can be drawn at once instead of after
 * Google's script loads — the wait that kept the first paint over 2.5 s on a
 * phone (`docs/performance-evidence.md`). Unreadable storage counts as
 * "maybe": the app waits, as before.
 */
function nothingToRestore(): boolean {
  try {
    const stored = (storage: Storage, prefix: string) =>
      Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? "").some((key) =>
        key.startsWith(prefix),
      );
    return (
      !stored(globalThis.localStorage, "firebase:authUser:") &&
      !stored(globalThis.sessionStorage, "firebase:pendingRedirect")
    );
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const authRef = useRef<Auth | null>(null);
  const previousUserIdRef = useRef<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>(() =>
    nothingToRestore() ? "signed-out" : "loading",
  );
  // Sign-in may be asked for before Firebase is ready, now that the screen
  // is drawn without waiting for it: it waits for this.
  const [ready] = useState(() => {
    let resolve: (auth: Auth) => void = () => undefined;
    const promise = new Promise<Auth>((settle) => {
      resolve = settle;
    });
    return { promise, resolve };
  });
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const queryClient = useQueryClient();
  // Whose answers the cache holds. When the account changes or signs out it is
  // emptied, so the next reader on this device never sees the last one's —
  // several keys (a taste profile, statistics) name a Space or nothing, not
  // the reader.
  const cacheOwner = useRef<string | null>(null);
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (readerChanged(cacheOwner.current, uid)) {
      queryClient.clear();
      forgetMediaUrls();
    }
    cacheOwner.current = uid;
  }, [queryClient, user]);
  const [error, setError] = useState<string | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfigResponse | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function initialize() {
      try {
        let config: RuntimeConfigResponse;
        try {
          config = await fetchRuntimeConfig();
          rememberRuntimeConfig(config);
        } catch (runtimeError) {
          // The route is network-only by policy, so with the network down it
          // simply fails — and a cold launch offline used to die right here,
          // before Firebase could restore the session it had persisted. The
          // last configuration this deployment served is public browser
          // configuration (feature flags and the Firebase web app identity, none
          // of it secret), and it is exactly what an offline launch needs.
          const remembered = rememberedRuntimeConfig();
          if (remembered !== null) {
            config = remembered;
          } else if (webEnvironment.firebaseUseEmulator) {
            config = localRuntimeConfig();
          } else {
            throw runtimeError;
          }
        }

        const auth = createFirebaseAuth(config.data.firebase);
        await setPersistence(auth, browserLocalPersistence);
        if (!active) return;

        authRef.current = auth;
        ready.resolve(auth);
        setRuntimeConfig(config);
        unsubscribe = onAuthStateChanged(
          auth,
          (nextUser) => {
            if (!active) return;
            const previousUserId = previousUserIdRef.current;
            if (previousUserId !== null && previousUserId !== nextUser?.uid) {
              void clearOfflineDataForUser(previousUserId);
            }
            previousUserIdRef.current = nextUser?.uid ?? null;
            setUser(nextUser);
            setError(null);
            setStatus(nextUser === null ? "signed-out" : "signed-in");
          },
          () => {
            if (!active) return;
            setError("Authentication state could not be restored.");
            setStatus("error");
          },
        );

        // Offline there is no redirect to complete and this rejects with a
        // network error — after `onAuthStateChanged` has already restored the
        // persisted user. Letting that reach the catch below overwrote a
        // signed-in session with an error screen. There is nothing to
        // recover here; a missing redirect result is not a failed start.
        try {
          await getRedirectResult(auth);
        } catch {
          // Nothing to complete.
        }
      } catch {
        if (!active) return;
        setError("Authentication could not be initialized.");
        setStatus("error");
      }
    }

    void initialize();
    return () => {
      active = false;
      unsubscribe?.();
    };
    // `ready` is made once, with the provider: it never changes.
  }, [ready]);

  const value = useMemo<AuthContextValue>(
    () => ({
      appEnvironment: runtimeConfig?.data.appEnvironment ?? null,
      error,
      isEmulator: runtimeConfig?.data.firebase.emulatorHost !== undefined,
      signIn: async () => {
        const auth = authRef.current ?? (await ready.promise);
        const provider = new GoogleAuthProvider();

        // Redirect sign-in needs the app and the Firebase auth domain to share
        // an origin. When the app is hosted elsewhere — a Workers subdomain, for
        // instance — browsers that partition third-party storage drop the
        // redirect state and sign-in fails. A popup carries its own state, so it
        // is tried first and redirect remains the fallback for environments that
        // block popups, such as an installed PWA.
        try {
          await signInWithPopup(auth, provider);
        } catch (popupError) {
          const code = (popupError as { code?: string } | null)?.code ?? "";
          const popupUnavailable =
            code === "auth/popup-blocked" ||
            code === "auth/popup-closed-by-user" ||
            code === "auth/cancelled-popup-request" ||
            code === "auth/operation-not-supported-in-this-environment";
          if (!popupUnavailable) throw popupError;
          await signInWithRedirect(auth, provider);
        }
      },
      signOut: async () => {
        const auth = authRef.current;
        if (user !== null) await clearOfflineDataForUser(user.uid);
        queryClient.clear();
        forgetMediaUrls();
        if (auth !== null) await firebaseSignOut(auth);
      },
      status,
      user,
    }),
    [error, queryClient, ready, runtimeConfig, status, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
