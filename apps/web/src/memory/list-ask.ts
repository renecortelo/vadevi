import type { WineSummary } from "@vadevi/contracts";
import type { WineListFilters, WineListSort } from "@vadevi/domain/wine-filters";
import { useEffect, useState } from "react";

/**
 * What My wines asks for, from the filters on screen (Q-02: split out of
 * `WineMemoryPage`, unchanged): the API's parameters, the same ask read by
 * the shared list rules for the device's copy, and the key that spots a
 * possible duplicate.
 */

export function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The MVP filter surface. Server-side filtering keeps pagination stable, and
 * the same predicates run against the offline snapshot so a cached view does
 * not silently ignore the filters the user set.
 */
export type MemoryFilterState = {
  countryCode: string;
  grape: string;
  hasMedia: string;
  maxScore: string;
  minScore: string;
  region: string;
  sentiment: string;
  sort: string;
  vintageFrom: string;
  vintageTo: string;
};

export const emptyFilters: MemoryFilterState = {
  countryCode: "",
  grape: "",
  hasMedia: "",
  maxScore: "",
  minScore: "",
  region: "",
  sentiment: "",
  sort: "recent",
  vintageFrom: "",
  vintageTo: "",
};

export interface MemoryList {
  nextCursor: string | null;
  wines: WineSummary[];
}

/** What the list is asked for. */
export interface MemoryAsk {
  filters: MemoryFilterState;
  query: string;
  wineType: string;
}

export const noWines: WineSummary[] = [];

/** The ask as the API takes it: only what is set. */
export function memoryParameters({ filters, query, wineType }: MemoryAsk) {
  return {
    query,
    ...(wineType.length === 0 ? {} : { wineType }),
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value.length > 0)),
  };
}

/** A typed number, or nothing — as `getWineMemory` would send it. */
export function numberOrNothing(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

/** A typed word, trimmed, or nothing. */
export function textOrNothing(text: string): string | undefined {
  const trimmed = text.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

/**
 * The ask as the shared list rules take it (D-03): what the server is sent,
 * read the way the server reads it, so the device's copy answers alike.
 */
export function listFilters({ filters, query, wineType }: MemoryAsk): WineListFilters {
  return {
    countryCode: textOrNothing(filters.countryCode),
    grape: textOrNothing(filters.grape),
    hasMedia:
      filters.hasMedia === "true" || filters.hasMedia === "false" ? filters.hasMedia : undefined,
    maxScore: numberOrNothing(filters.maxScore),
    minScore: numberOrNothing(filters.minScore),
    query: textOrNothing(query),
    region: textOrNothing(filters.region),
    sentiment: textOrNothing(filters.sentiment),
    vintageFrom: numberOrNothing(filters.vintageFrom),
    vintageTo: numberOrNothing(filters.vintageTo),
    wineType: textOrNothing(wineType),
  };
}

export function listSort(sort: string): WineListSort {
  return sort === "name" || sort === "score" || sort === "tasted" ? sort : "recent";
}

/** `value` once it has held for `ms`; the first one at once. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timeout = globalThis.setTimeout(() => setSettled(value), ms);
    return () => globalThis.clearTimeout(timeout);
  }, [ms, value]);
  return settled;
}

export function duplicateKey(wine: WineSummary): string {
  return [
    normalize(wine.producerName),
    normalize(wine.displayName),
    wine.nonVintage ? "NV" : (wine.vintageYear ?? ""),
  ].join("|");
}
