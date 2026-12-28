import { describe, expect, it } from "vitest";
import { alwaysInCash, cashFlow } from "./cash-flow";

describe("Fluxo de caixa: só o que teve andamento no período", () => {
  it("linha sem receita realizada não baixa o resultado e volta em idleCost", () => {
    const r = cashFlow([{ revenue: 1000, cost: 500 }, { revenue: 0, cost: 300 }, { revenue: 0, cost: 50 }], 0.185);
    expect(r.realized).toBe(1000);
    expect(r.cash).toBeCloseTo(315, 6);
    expect(r.pct).toBeCloseTo(31.5, 6);
    expect(r.idleCost).toBe(350);
  });
  it("com andamento e prejuízo continua na conta", () => {
    expect(cashFlow([{ revenue: 100, cost: 400 }], 0.185).cash).toBeCloseTo(-318.5, 6);
  });
  it("custo da empresa entra sempre; serviço de cliente não", () => {
    const patio = { client: null, clients: { name: "PATIO" } };
    for (const n of ["ADM", "COMERCIAL", "INDUSTRIA", "Indústria", "PATIO", "Pátio", "AFASTAMENTOS E TREINAMENTOS"]) expect(alwaysInCash({ client: n }), n).toBe(true);
    for (const n of ["UNILEVER", "SUZANO", "ADIMAX", ""]) expect(alwaysInCash({ client: n }), n).toBe(false);
    expect(alwaysInCash(null)).toBe(false);
    const r = cashFlow([{ revenue: 1000, cost: 500 }, { revenue: 0, cost: 100, always: alwaysInCash(patio) }], 0.185);
    expect(r.cash).toBeCloseTo(215, 6);
    expect(r.idleCost).toBe(0);
  });
  it("nada com andamento: sem percentual e caixa zero", () => {
    expect(cashFlow([{ revenue: 0, cost: 80 }], 0.185)).toEqual({ realized: 0, cash: 0, idleCost: 80, pct: null });
  });
});
