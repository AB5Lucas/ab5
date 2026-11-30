import { describe, expect, it } from "vitest";
import { shortPersonName } from "./short-name";

describe("shortPersonName", () => {
  it("includes the next name when the second word is de", () => {
    expect(shortPersonName("Neilson De Sousa Silva")).toBe("Neilson De Sousa");
  });
  it.each(["da", "do", "das", "dos", "e"])("keeps %s and the following name", (connector) => {
    expect(shortPersonName(`João ${connector} Silva Santos`)).toBe(`João ${connector} Silva`);
  });
  it("extends consecutive connectors", () => {
    expect(shortPersonName("Ana de la Cruz Santos")).toBe("Ana de la Cruz");
  });
  it("keeps two ordinary names", () => {
    expect(shortPersonName("Lucas Garcia Silva")).toBe("Lucas Garcia");
  });
  it("handles blank or single names", () => {
    expect(shortPersonName(null)).toBe("");
    expect(shortPersonName("  Ana  ")).toBe("Ana");
  });
});