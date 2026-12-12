import type { TFunction } from "i18next";

/**
 * The name the server gives a personal Space before the reader has chosen a
 * language (`repositories/bootstrap.ts`), in English.
 */
export const defaultPersonalSpaceName = "Personal space";

/**
 * A Space's name as the reader sees it, everywhere it is shown: the personal
 * Space keeps the name its language gives it until the reader renames it.
 * The switcher, the stats and the Space's own page each had their own rule,
 * and the page showed «Personal space» under a switcher saying «Personal
 * Space» (P32, R-12).
 */
export function spaceDisplayName(space: { name: string; type: string }, t: TFunction): string {
  return space.type === "personal" && space.name === defaultPersonalSpaceName
    ? t("spaces.type.personal")
    : space.name;
}
