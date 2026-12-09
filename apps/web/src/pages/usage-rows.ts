import type { UsageReportResponse } from "@vadevi/contracts";

type UsageCounter = UsageReportResponse["data"]["counters"][number];

/** The report's counters, one row a capability: yours and everyone's, side by side. */
export function usageRows(counters: readonly UsageCounter[]): {
  enabled: boolean;
  global: UsageCounter | undefined;
  metric: UsageCounter["metric"];
  user: UsageCounter | undefined;
}[] {
  const metrics = [...new Set(counters.map((counter) => counter.metric))];
  return metrics.map((metric) => {
    const of = counters.filter((counter) => counter.metric === metric);
    return {
      enabled: of.some((counter) => counter.enabled),
      global: of.find((counter) => counter.scope === "global"),
      metric,
      user: of.find((counter) => counter.scope === "user"),
    };
  });
}
