import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { apiVersion } from "../apps/api/src/version";

/** The API says the version it is (P32, R-15): `/openapi.json` said 0.1.0 at 0.5.0. */
describe("the API's version", () => {
  it("is the one its package and the generated contract give", () => {
    const pkg = JSON.parse(readFileSync(resolve("apps/api/package.json"), "utf8")) as {
      version: string;
    };
    const contract = JSON.parse(
      readFileSync(resolve("packages/contracts/openapi/openapi.json"), "utf8"),
    ) as { info: { version: string } };
    expect(apiVersion).toBe(pkg.version);
    expect(contract.info.version).toBe(pkg.version);
  });
});
