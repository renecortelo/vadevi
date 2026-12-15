import { describe, expect, it } from "vitest";

import { acidityFigure, euSweetness, sugarFigure } from "./grape-validation";

/** The residual sugar a technical sheet gives, as the sheets write it. */
describe("sugarFigure", () => {
  it("reads a figure followed by its unit", () => {
    expect(sugarFigure("AZÚCAR RESIDUAL 2,0 gr/l")).toBe(2);
    expect(sugarFigure("Residual Sugar: < 0,9 g/dm³")).toBe(0.9);
    expect(sugarFigure("Sugars: 0.3gr/L")).toBe(0.3);
  });

  it("reads a unit in brackets, after the figure or before it", () => {
    expect(sugarFigure("Açúcares Totais: 0.6 (g/L)")).toBe(0.6);
    expect(sugarFigure("Azúcar residual (g/l): 4,1")).toBe(4.1);
  });

  it("reads a unit written out, with what is measured between", () => {
    expect(sugarFigure("menos de 1,5 gramas de açúcar residual por litro")).toBe(1.5);
    expect(sugarFigure("2 gramos por litro")).toBe(2);
    expect(sugarFigure("12 gramas de álcool. 3 por litro")).toBeNull();
  });

  it("finds nothing where no figure has a unit", () => {
    expect(sugarFigure("Açúcar Residual: 2,5")).toBeNull();
    expect(sugarFigure("SO2 Total (mg/l): 110")).toBeNull();
  });
});

describe("euSweetness", () => {
  it("counts a wine between 4 and 9 g/l dry only with acidity enough", () => {
    expect(euSweetness(4.1, false, acidityFigure("Acidez Total (g/l): 5,81"))).toBe("dry");
    expect(euSweetness(8, false, 6)).toBe("dry");
    expect(euSweetness(8, false, 5.9)).toBeNull();
  });

  it("counts a wine above 9 g/l off-dry, whatever its acidity", () => {
    expect(euSweetness(9.1, false, acidityFigure("Acidez Total: 7,3 g/L ac. tartárico"))).toBe(
      "medium",
    );
  });
});
