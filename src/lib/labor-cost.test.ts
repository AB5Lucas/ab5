import { describe, it, expect } from "vitest";
import { nightHours, laborCost } from "./labor-cost";
describe("adicional noturno", () => {
  it("21:30-05:30 com 1h de intervalo = 6h noturnas", () => expect(nightHours("21:30", "05:30", 60)).toBe(6));
  it("turno diurno não tem horas noturnas", () => expect(nightHours("07:00", "17:00", 60)).toBe(0));
  it("noturno paga +50% nas horas 22h-05h", () => expect(laborCost(7, 10, true, "2026-10-20", new Set(), 6)).toBe(100));
});

describe("jornada normal: 9 h de segunda a quinta, 8 h na sexta", () => {
  it("terça das 07h às 17h (9 h) sem hora extra", () => expect(laborCost(9, 10, true, "2026-11-03", new Set())).toBe(90));
  it("terça com 10 h: 1 h extra × 1,6", () => expect(laborCost(10, 10, true, "2026-11-03", new Set())).toBe(106));
  it("sábado até 15/12/2026: × 1,6", () => expect(laborCost(8, 10, true, "2026-12-12", new Set())).toBe(128));
  it("sábado a partir de 16/12/2026: × 2", () => expect(laborCost(8, 10, true, "2026-12-19", new Set())).toBe(160));
  it("sexta com 8,5 h: 0,5 h extra × 1,6", () => expect(laborCost(8.5, 10, true, "2026-11-06", new Set())).toBe(88));
});

describe("exceção sem adicional", () => {
  it("domingo pago como hora normal", () => expect(laborCost(8, 10, true, "2026-10-18", new Set(), 0, true)).toBe(80));
  it("feriado pago como hora normal", () => expect(laborCost(8, 10, true, "2026-10-20", new Set(["2026-10-20"]), 0, true)).toBe(80));
});
