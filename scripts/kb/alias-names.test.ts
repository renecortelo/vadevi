import { describe, expect, it } from "vitest";

import { aliasNames } from "./grape-validation";

describe("aliasNames", () => {
  it("keeps an alias with no comma whole", () => {
    expect(aliasNames("Uva di Troia")).toEqual(["Uva di Troia"]);
    expect(aliasNames("Rossese e Dolceacqua")).toEqual(["Rossese e Dolceacqua"]);
  });

  it("splits a pasted list on its commas", () => {
    expect(aliasNames("Teixadura Blanca,  Tragadura,  Trajadura, Trinca Dente")).toEqual([
      "Teixadura Blanca",
      "Tragadura",
      "Trajadura",
      "Trinca Dente",
    ]);
  });

  it("splits on the last «and» and drops the wiki's italics", () => {
    expect(aliasNames("''Martorella, Montonec, Perelada'' e ''Perellada''")).toEqual([
      "Martorella",
      "Montonec",
      "Perelada",
      "Perellada",
    ]);
  });
});
