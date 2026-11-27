import { RuntimeConfigResponseSchema } from "@vadevi/contracts/session";
import { describe, expect, it } from "vitest";

import { readRuntimeConfig } from "./runtime-config-shape";

/**
 * The hand check and the contract's schema give the same answer: the same
 * values accepted, unchanged, and the same refused. Each case below is a valid
 * configuration with one thing changed.
 */
const valid = {
  data: {
    appEnvironment: "production",
    features: {
      assistant: true,
      externalResearch: false,
      priceLookup: false,
      venuePlaceSearch: true,
      voiceInput: false,
    },
    firebase: { apiKey: "key", authDomain: "example.invalid", projectId: "project" },
  },
};

type Change = (config: typeof valid & Record<string, unknown>) => void;
const data = (config: Record<string, unknown>) => config.data as Record<string, unknown>;
const section = (config: Record<string, unknown>, name: string) =>
  data(config)[name] as Record<string, unknown>;

const cases: Record<string, Change> = {
  "as served": () => undefined,
  "with an emulator host": (config) => {
    section(config, "firebase").emulatorHost = "127.0.0.1:9099";
  },
  local: (config) => {
    data(config).appEnvironment = "local";
  },
  preview: (config) => {
    data(config).appEnvironment = "preview";
  },
  "an unknown environment": (config) => {
    data(config).appEnvironment = "staging";
  },
  "no environment": (config) => {
    delete data(config).appEnvironment;
  },
  "an empty emulator host": (config) => {
    section(config, "firebase").emulatorHost = "";
  },
  "an empty API key": (config) => {
    section(config, "firebase").apiKey = "";
  },
  "no project": (config) => {
    delete section(config, "firebase").projectId;
  },
  "a number for the domain": (config) => {
    section(config, "firebase").authDomain = 7;
  },
  "an extra Firebase field": (config) => {
    section(config, "firebase").appId = "x";
  },
  "a missing feature": (config) => {
    delete section(config, "features").voiceInput;
  },
  "a feature as a string": (config) => {
    section(config, "features").assistant = "true";
  },
  "an unknown feature": (config) => {
    section(config, "features").maps = true;
  },
  "an extra field in data": (config) => {
    data(config).version = "1";
  },
  "an extra top-level field": (config) => {
    config.meta = {};
  },
  "features as an array": (config) => {
    data(config).features = [];
  },
  "no data": (config) => {
    delete (config as Record<string, unknown>).data;
  },
};

describe("the runtime configuration, checked by hand", () => {
  for (const [name, change] of Object.entries(cases)) {
    it(`answers as the contract does: ${name}`, () => {
      const config = structuredClone(valid) as typeof valid & Record<string, unknown>;
      change(config);
      const contract = RuntimeConfigResponseSchema.safeParse(config);
      let ours: unknown;
      let refused = false;
      try {
        ours = readRuntimeConfig(config);
      } catch {
        refused = true;
      }
      expect(refused).toBe(!contract.success);
      if (contract.success) expect(ours).toEqual(contract.data);
    });
  }

  it("refuses what is not an object at all", () => {
    for (const value of [null, "config", 3, [], undefined]) {
      expect(() => readRuntimeConfig(value)).toThrow();
      expect(RuntimeConfigResponseSchema.safeParse(value).success).toBe(false);
    }
  });
});
