import { describe, expect, it } from "vitest";
import { dominantCity, entitledTo, weekBounds } from "@/lib/municipal-folga";

describe("weekBounds", () => {
  it("vai de segunda a domingo", () => {
    expect(weekBounds("2027-03-19")).toEqual({ from: "2027-03-15", to: "2027-03-21" }); // sexta
    expect(weekBounds("2027-03-15")).toEqual({ from: "2027-03-15", to: "2027-03-21" }); // segunda
    expect(weekBounds("2027-03-21")).toEqual({ from: "2027-03-15", to: "2027-03-21" }); // domingo
  });
});

describe("dominantCity", () => {
  it("pega a cidade com mais dias, sem diferenciar acento", () => {
    expect(dominantCity(["Mogi Guaçu", "Mogi Mirim", "mogi mirim", null])).toBe("Mogi Mirim");
    expect(dominantCity([])).toBeNull();
  });
});

describe("entitledTo", () => {
  const mm = { city: "Mogi Mirim", is_hq: false };
  const mg = { city: "Mogi Guaçu", is_hq: true };
  it("feriado de Mogi Mirim: só quem atuou lá na semana", () => {
    expect(entitledTo(mm, "Mogi Mirim", ["Mogi Mirim"])).toBe(true);
    expect(entitledTo(mm, "Limeira", ["Mogi Mirim"])).toBe(false);
    expect(entitledTo(mm, null, ["Mogi Mirim"])).toBe(false);
  });
  it("feriado da sede: todos que não estão em Mogi Mirim, inclusive sem escala", () => {
    expect(entitledTo(mg, "Limeira", ["Mogi Mirim"])).toBe(true);
    expect(entitledTo(mg, "Americana", ["Mogi Mirim"])).toBe(true);
    expect(entitledTo(mg, null, ["Mogi Mirim"])).toBe(true);
    expect(entitledTo(mg, "MOGI MIRIM", ["Mogi Mirim"])).toBe(false);
  });
});
