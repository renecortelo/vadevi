import { describe, expect, it } from "vitest";

import { entriesToEvict } from "./media-cache";

/**
 * The reader's share of the device for photographs (P-03): the most recently
 * looked at stay, the rest go, oldest first.
 */
const entry = (id: string, byteSize: number, usedAt: number) => ({ byteSize, id, usedAt });

describe("which photographs leave the device", () => {
  it("keeps everything that fits", () => {
    expect(entriesToEvict([entry("a", 10, 1), entry("b", 10, 2)], 20)).toEqual([]);
  });

  it("lets the ones looked at longest ago go first", () => {
    expect(
      entriesToEvict([entry("old", 10, 1), entry("new", 10, 3), entry("middle", 10, 2)], 20),
    ).toEqual(["old"]);
  });

  it("lets everything older go once one does not fit, not only the large one", () => {
    // «middle» would fit on its own after «big» is skipped, but keeping it
    // would keep an older photograph over a newer one.
    expect(
      entriesToEvict([entry("new", 10, 4), entry("big", 30, 3), entry("middle", 5, 2)], 20),
    ).toEqual(["big", "middle"]);
  });
});
