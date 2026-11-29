import { useSyncExternalStore } from "react";

/**
 * Whether the browser says it has a connection, as a value that follows it
 * (Q-01). Read in the render, `navigator.onLine` was a snapshot: a button
 * disabled offline stayed disabled once the connection was back, until
 * something else happened to draw the screen again.
 */
function subscribe(changed: () => void): () => void {
  globalThis.addEventListener("online", changed);
  globalThis.addEventListener("offline", changed);
  return () => {
    globalThis.removeEventListener("online", changed);
    globalThis.removeEventListener("offline", changed);
  };
}

const current = () => navigator.onLine;
// Nothing is drawn on a server, but the hook needs an answer for it.
const assumed = () => true;

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, current, assumed);
}
