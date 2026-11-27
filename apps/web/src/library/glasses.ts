import { useEffect, useState } from "react";

import type { GlassCode } from "../components/GlassDrawing";

/**
 * The library's glasses (`data/kb/glasses.json`): what each is, its history
 * and what it is for, every passage quoted from the article it cites and, in
 * the other languages, translated faithfully and marked as such. Loaded on
 * demand, as its own file, by the pages that show a glass.
 */
export type GlassLocale = "ca" | "de" | "en" | "es" | "fr" | "it" | "nl" | "pt";
type Texts = Record<GlassLocale, string>;

export type GlassPassage = {
  from: GlassLocale;
  kind: "caveat" | "custom" | "history" | "what";
  sourceUrl: string;
  texts: Texts;
};

export type LibraryGlass = {
  id: string;
  names: Texts;
  passages: GlassPassage[];
  tastingCode: GlassCode;
};

export type GlassServing = Omit<GlassPassage, "kind"> & { glasses: string[]; topic: string };

export type GlassCatalogue = {
  about: { names: Texts; passages: GlassPassage[] };
  glasses: LibraryGlass[];
  servedIn: GlassServing[];
};

/** The catalogue's language for the app's: Portuguese is kept as `pt`. */
export function glassLocale(locale: string): GlassLocale {
  const base = locale.split("-")[0] ?? "en";
  return (["ca", "de", "en", "es", "fr", "it", "nl", "pt"] as const).includes(base as GlassLocale)
    ? (base as GlassLocale)
    : "en";
}

let loaded: Promise<GlassCatalogue> | null = null;

export function loadGlassCatalogue(): Promise<GlassCatalogue> {
  loaded ??= import("../../../../data/kb/glasses.json").then(
    (module) => module.default as unknown as GlassCatalogue,
  );
  return loaded;
}

/** The catalogue, once loaded; null until then, or if it could not be. */
export function useGlassCatalogue(): { catalogue: GlassCatalogue | null; failed: boolean } {
  const [state, setState] = useState<{ catalogue: GlassCatalogue | null; failed: boolean }>({
    catalogue: null,
    failed: false,
  });
  useEffect(() => {
    let live = true;
    loadGlassCatalogue()
      .then((catalogue) => {
        if (live) setState({ catalogue, failed: false });
      })
      .catch(() => {
        if (live) setState({ catalogue: null, failed: true });
      });
    return () => {
      live = false;
    };
  }, []);
  return state;
}
