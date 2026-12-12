import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { defaultPersonalSpaceName, spaceDisplayName } from "./space-name";

const t = ((key: string) =>
  key === "spaces.type.personal" ? "Espacio personal" : key) as TFunction;

describe("a Space's name as the reader sees it (P32, R-12)", () => {
  it("is the language's name for a personal Space never renamed, and the name otherwise", () => {
    expect(spaceDisplayName({ name: defaultPersonalSpaceName, type: "personal" }, t)).toBe(
      "Espacio personal",
    );
    expect(spaceDisplayName({ name: "La bodega de casa", type: "personal" }, t)).toBe(
      "La bodega de casa",
    );
    expect(spaceDisplayName({ name: defaultPersonalSpaceName, type: "group" }, t)).toBe(
      defaultPersonalSpaceName,
    );
  });
});
