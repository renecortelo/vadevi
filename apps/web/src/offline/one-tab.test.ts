import { afterEach, describe, expect, it, vi } from "vitest";

import { inOneTabAtATime } from "./one-tab";

/**
 * One tab syncs for all of them (P-10). A stand-in for the Web Locks API
 * with its `ifAvailable` behaviour: the callback gets null while the name is
 * held elsewhere.
 */
function fakeLocks() {
  const held = new Set<string>();
  return {
    held,
    locks: {
      request: async (
        name: string,
        options: { ifAvailable?: boolean },
        callback: (lock: { name: string } | null) => Promise<boolean>,
      ) => {
        if (held.has(name) && options.ifAvailable === true) return callback(null);
        held.add(name);
        try {
          return await callback({ name });
        } finally {
          held.delete(name);
        }
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("work one tab does for all of them", () => {
  it("runs when no other tab is at it, and leaves it to the one that is", async () => {
    const { locks } = fakeLocks();
    vi.stubGlobal("navigator", { locks });
    let release!: () => void;
    const work = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const first = inOneTabAtATime("vadevi-sync:u:s", work);
    // A second tab, while the first is still syncing.
    expect(await inOneTabAtATime("vadevi-sync:u:s", work)).toBe(false);
    expect(work).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toBe(true);
    // Free again once the first is done; another Space never waited.
    expect(await inOneTabAtATime("vadevi-sync:u:s", async () => undefined)).toBe(true);
    expect(await inOneTabAtATime("vadevi-sync:u:other", async () => undefined)).toBe(true);
  });

  it("lets the lock go when the work fails", async () => {
    const { held, locks } = fakeLocks();
    vi.stubGlobal("navigator", { locks });
    await expect(
      inOneTabAtATime("vadevi-sync:u:s", async () => {
        throw new Error("network");
      }),
    ).rejects.toThrow("network");
    expect(held.size).toBe(0);
  });

  it("runs in every tab where the browser has no locks, as before", async () => {
    vi.stubGlobal("navigator", {});
    const work = vi.fn(async () => undefined);
    expect(await inOneTabAtATime("vadevi-sync:u:s", work)).toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
