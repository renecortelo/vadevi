import { vi } from "vitest";

import type { DatabaseUsage } from "../../src/middleware/request-metrics";

export type MetricsLine = {
  code?: string;
  d1: DatabaseUsage;
  level: "error" | "info" | "warn";
  message: string;
  method: string;
  ms: number;
  requestId: string;
  principal?: string;
  route: string;
  status: number;
};

/**
 * The metrics lines written while `act` runs, in order, each with the
 * console method that wrote it (its level, for Workers Logs).
 */
export async function linesDuring(
  act: () => Promise<unknown>,
): Promise<(MetricsLine & { writtenWith: "error" | "log" | "warn" })[]> {
  const written: { text: string; writtenWith: "error" | "log" | "warn" }[] = [];
  const spies = (["error", "log", "warn"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation((first?: unknown) => {
      if (typeof first === "string") written.push({ text: first, writtenWith: method });
    }),
  );
  try {
    await act();
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  return written
    .filter(({ text }) => text.startsWith("{"))
    .map(({ text, writtenWith }) => ({ ...(JSON.parse(text) as MetricsLine), writtenWith }))
    .filter((line) => line.message === "request");
}
