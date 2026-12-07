import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { libraryFigures } from "../apps/web/library-figures";

/**
 * The README says how big the library is; the data says how big it is (D-02).
 *
 * The README said «some 1,900 wineries» long after the producer field had
 * grown to 13,302: the figure was written by hand and nothing read it again.
 * Its figures are now checked here against the same count the sign-in
 * screen shows (`libraryFigures`): grapes, registered names and their
 * countries exactly, wineries to the nearest hundred.
 */
const root = resolve(import.meta.dirname, "..");
const figures = libraryFigures(root);
const readme = readFileSync(resolve(root, "README.md"), "utf8");
const english = (value: number) => value.toLocaleString("en");
const expected = [
  `${english(figures.grapes)} grapes`,
  `${english(figures.names)} registered wine names in ${english(figures.countries)} countries`,
  `some ${english(Math.round(figures.wineries / 100) * 100)} wineries`,
];
const missing = expected.filter((phrase) => !readme.includes(phrase));
if (missing.length > 0) {
  console.error(
    `README.md no longer matches the library's data. It should say:\n${missing
      .map((phrase) => `  «${phrase}»`)
      .join("\n")}`,
  );
  process.exit(1);
}
console.info("README.md's library figures match the data.");
