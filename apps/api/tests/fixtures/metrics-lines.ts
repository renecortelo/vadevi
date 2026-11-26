import { vi } from "vitest";

import type { DatabaseUsage } from "../../src/middleware/request-metrics";

export type MetricsLine = {
  d1: DatabaseUsage;
  message: string;
  method: string;
  ms: number;
  requestId: string;
  route: string;
  status: number;
};

/** The metrics lines written while `act` runs. */
export async function linesDuring(act: () => Promise<unknown>): Promise<MetricsLine[]> {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await act();
  const lines = log.mock.calls
    .map(([first]) => (typeof first === "string" ? first : ""))
    .filter((text) => text.startsWith("{"))
    .map((text) => JSON.parse(text) as MetricsLine)
    .filter((line) => line.message === "request");
  log.mockRestore();
  return lines;
}
