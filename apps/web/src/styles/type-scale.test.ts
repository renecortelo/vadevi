import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Every font size in the app's style sheets comes from the type scale
 * (`--text-2xs` … `--text-xl`), so a label is not 0.85rem on one screen and
 * 0.9rem on the next (P32, R-10: 36 such sizes were found and mapped). Allowed
 * besides: a fluid `clamp()` for a display heading, a size relative to its
 * text (`em`, a sort arrow), and the few pixel sizes below — text inside an
 * SVG drawing, which scales with the drawing, and the 16 px floor that keeps
 * iOS from zooming into a field.
 */
const pixelSizesAllowed = new Set([
  "pages/LibraryRegionPage.css: font-size: 9px", // climograph month, SVG
  "pages/WineMemoryPage.css: font-size: 20px", // points map tick, SVG
  "pages/WineMemoryPage.css: font-size: 16px", // points map count, SVG
  "styles/authenticated.css: font-size: 13px", // aroma wheel label, SVG
  "styles/authenticated.css: font-size: 7.5px", // aroma wheel detail, SVG
  "styles/global.css: font-size: max(16px, 1em) !important", // iOS field zoom
]);

function styleSheets(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return styleSheets(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

describe("the type scale", () => {
  it("is where every font size comes from", () => {
    const root = join(import.meta.dirname, "..");
    const loose: string[] = [];
    for (const sheet of styleSheets(root)) {
      const name = relative(root, sheet);
      for (const match of readFileSync(sheet, "utf8").matchAll(/font-size:\s*([^;]+)/g)) {
        const value = match[1]!.trim();
        if (value.startsWith("var(--text-") || value === "inherit") continue;
        if (value.startsWith("clamp(") || /^-?[\d.]+em$/.test(value)) continue;
        if (pixelSizesAllowed.has(`${name}: font-size: ${value}`)) continue;
        loose.push(`${name}: ${value}`);
      }
    }
    expect(loose).toEqual([]);
  });
});
