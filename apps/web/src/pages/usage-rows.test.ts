import { describe, expect, it } from "vitest";

import { usageRows } from "./usage-rows";

const counter = (
  metric: "ai_language_calls" | "price_lookups",
  scope: "global" | "user",
  enabled: boolean,
  used = 0,
) => ({ enabled, limit: scope === "user" ? 40 : 60, metric, scope, status: "ok", used }) as const;

describe("usage and budgets, one row a capability (P32, R-04)", () => {
  it("puts yours and everyone's side by side, and keeps what is off apart", () => {
    const rows = usageRows([
      counter("ai_language_calls", "user", true, 3),
      counter("ai_language_calls", "global", true, 9),
      counter("price_lookups", "user", false),
      counter("price_lookups", "global", false),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ enabled: true, metric: "ai_language_calls" });
    expect(rows[0]?.user?.used).toBe(3);
    expect(rows[0]?.global?.used).toBe(9);
    expect(rows[1]).toMatchObject({ enabled: false, metric: "price_lookups" });
  });
});
