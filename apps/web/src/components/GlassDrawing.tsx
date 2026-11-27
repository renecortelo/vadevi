import type { TastingContextSchema } from "@vadevi/contracts";
import { useId } from "react";
import type { z } from "zod";

/**
 * The glasses a tasting can name, drawn (the application's own line drawings,
 * not any maker's). Each is a bowl, a stem and a foot — or no stem, for the
 * tumbler — with the wine poured to about where it is served: low in the ISO
 * glass, which takes 50 ml, high in a flute.
 *
 * Decorative: the name always stands beside it, so it is hidden from
 * assistive technology.
 */
/** A glass as a tasting names it: the contract's own list, so a new one needs a drawing. */
export type GlassCode = NonNullable<z.infer<typeof TastingContextSchema>["glass"]>;

type Shape = {
  /** The bowl's outline, open at the rim. */
  bowl: string;
  /** Where the bowl ends and the stem begins; null for a glass with no stem. */
  stemFrom: number | null;
  /** The wine's surface, as a height in the drawing. */
  level: number;
  wine: "amber" | "red" | "sparkling" | "white";
};

const foot = 61;

const shapes: Record<GlassCode, Shape> = {
  bordeaux: {
    bowl: "M12 6 C11 14 9 19 9 25 C9 32 14 36 20 36 C26 36 31 32 31 25 C31 19 29 14 28 6",
    level: 26,
    stemFrom: 36,
    wine: "red",
  },
  burgundy: {
    bowl: "M14 9 C10 13 5 19 5 26 C5 33 12 38 20 38 C28 38 35 33 35 26 C35 19 30 13 26 9",
    level: 29,
    stemFrom: 38,
    wine: "red",
  },
  copita: {
    bowl: "M16.5 18 C15.5 24 13 29 13 35 C13 40 17 42 20 42 C23 42 27 40 27 35 C27 29 24.5 24 23.5 18",
    level: 34,
    stemFrom: 42,
    wine: "amber",
  },
  coupe: {
    bowl: "M4 20 C6 27 13 30 20 30 C27 30 34 27 36 20",
    level: 23,
    stemFrom: 30,
    wine: "sparkling",
  },
  flute: {
    bowl: "M15 4 C15 20 16.5 38 20 38 C23.5 38 25 20 25 4",
    level: 14,
    stemFrom: 38,
    wine: "sparkling",
  },
  iso: {
    bowl: "M15 14 C13 19 11 24 11 30 C11 37 15 42 20 42 C25 42 29 37 29 30 C29 24 27 19 25 14",
    level: 35,
    stemFrom: 42,
    wine: "red",
  },
  other: {
    bowl: "M13 10 C11 16 10 21 10 26 C10 32 14 36 20 36 C26 36 30 32 30 26 C30 21 29 16 27 10",
    level: 27,
    stemFrom: 36,
    wine: "red",
  },
  restaurant_generic: {
    bowl: "M13 10 C11 16 10 21 10 26 C10 32 14 36 20 36 C26 36 30 32 30 26 C30 21 29 16 27 10",
    level: 27,
    stemFrom: 36,
    wine: "red",
  },
  small_wine: {
    bowl: "M14 20 C13 27 14 38 20 38 C26 38 27 27 26 20",
    level: 29,
    stemFrom: 38,
    wine: "red",
  },
  tulip: {
    bowl: "M14.5 6 C15.5 9 14.5 12 12.5 16 C10 21 11 32 20 34 C29 32 30 21 27.5 16 C25.5 12 24.5 9 25.5 6",
    level: 22,
    stemFrom: 34,
    wine: "sparkling",
  },
  tumbler: {
    bowl: "M11 24 C9 36 10 60 20 60 C30 60 31 36 29 24",
    level: 46,
    stemFrom: null,
    wine: "red",
  },
  white_wine: {
    bowl: "M13 10 C11.5 18 11 24 11.5 28 C12 33 15.5 35 20 35 C24.5 35 28 33 28.5 28 C29 24 28.5 18 27 10",
    level: 24,
    stemFrom: 35,
    wine: "white",
  },
};

export function GlassDrawing({ className, code }: { className?: string; code: GlassCode }) {
  const clip = useId();
  const shape = shapes[code];
  return (
    <svg
      aria-hidden="true"
      className={["glass-drawing", `glass-drawing--${code}`, className].filter(Boolean).join(" ")}
      focusable="false"
      viewBox="0 0 40 64"
    >
      <defs>
        <clipPath id={clip}>
          <path d={`${shape.bowl} Z`} />
        </clipPath>
      </defs>
      <rect
        className={`glass-drawing__wine glass-drawing__wine--${shape.wine}`}
        clipPath={`url(#${clip})`}
        height={64 - shape.level}
        width="40"
        x="0"
        y={shape.level}
      />
      <path className="glass-drawing__line" d={shape.bowl} />
      {shape.stemFrom === null ? null : (
        <>
          <path className="glass-drawing__line" d={`M20 ${shape.stemFrom} V${foot}`} />
          <path className="glass-drawing__line" d={`M12 ${foot} Q20 ${foot - 2.2} 28 ${foot}`} />
        </>
      )}
    </svg>
  );
}
