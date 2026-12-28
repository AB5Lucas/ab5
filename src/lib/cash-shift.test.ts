import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const { cashShiftOf } = await import("./cash-shift");
const { progressUntil } = await import("./results-engine");

const row = (ym: string, revenue: number, monthCost: number, progress: number) => ({ ym, revenue, monthCost, progress });
const only = (...yms: string[]) => (ym: string) => yms.includes(ym);

describe("Fluxo de caixa: gasto depois dos 100% volta para o último mês com receita", () => {
  const w = { client: "YARA", orders: [{ value: 1000 }] };
  const rows = [row("2026-10", 700, 300, 70), row("2026-11", 1000, 100, 100), row("2026-12", 1000, 40, 100)];
  it("sai do mês, entra no anterior e se anula com os dois meses escolhidos", () => {
    expect(cashShiftOf(w, rows, only("2026-12"))).toBe(-40);
    expect(cashShiftOf(w, rows, only("2026-11"))).toBe(40);
    expect(cashShiftOf(w, rows, only("2026-10"))).toBe(0);
    expect(cashShiftOf(w, rows, only("2026-11", "2026-12"))).toBe(0);
  });
  it("vários meses sem receita vão todos para o último mês com receita", () => {
    expect(cashShiftOf(w, [...rows, row("2027-01", 1000, 5, 100)], only("2026-11"))).toBe(45);
  });
  it("virada do ano: até março volta para dezembro, depois fica no próprio mês", () => {
    const r = [row("2026-12", 1000, 100, 100), row("2027-01", 1000, 30, 100), row("2027-04", 1000, 9, 100)];
    expect(cashShiftOf(w, r, only("2026-12"))).toBe(30);
    expect(cashShiftOf(w, r, only("2027-01"))).toBe(-30);
    expect(cashShiftOf(w, r, only("2027-04"))).toBe(0);
  });
  it("sem chegar a 100% o gasto fica no próprio mês", () => {
    expect(cashShiftOf(w, [row("2026-11", 100, 50, 10), row("2026-12", 100, 40, 10)], only("2026-12"))).toBe(0);
  });
  it("mensal: ajusta o mês sem pedido, não o mês com pedido ainda por vencer", () => {
    const m = { client: "SUZANO", monthly_enabled: true, orders: [{ date: "2026-11-01", value: 500 }] };
    const r = [row("2026-11", 500, 200, 100), row("2026-12", 500, 80, 100)];
    expect(cashShiftOf(m, r, only("2026-12"))).toBe(-80);
    expect(cashShiftOf({ ...m, orders: [...m.orders, { date: "2026-12-31", value: 500 }] }, r, only("2026-12"))).toBe(0);
  });
  it("sem receita nenhuma, custo da empresa e faturamento parcial não ajustam", () => {
    const r = [row("2026-11", 0, 200, 100), row("2026-12", 0, 80, 100)];
    expect(cashShiftOf({ client: "UNILEVER" }, r, only("2026-12"))).toBe(0);
    for (const client of ["ADM", "COMERCIAL", "INDUSTRIA", "PATIO"]) expect(cashShiftOf({ client, monthly_enabled: true }, rows, only("2026-12"))).toBe(0);
    expect(cashShiftOf({ ...w, contract_enabled: true }, rows, only("2026-12"))).toBe(0);
  });
});

describe("Andamento de serviço sem pedido", () => {
  const full = (progress: number) => ({ rows: [{ ym: "2026-12", progress }] }) as any;
  it("aparece em 100%; com pedido vale o lançado", () => {
    expect(progressUntil({ order_value: 0, orders: [] }, full(0), "2026-12")).toBe(100);
    expect(progressUntil({ order_value: 1000, orders: [{ value: 1000 }] }, full(0), "2026-12")).toBe(0);
    expect(progressUntil({ order_value: 1000, orders: [{ value: 1000 }] }, full(30), "2026-12")).toBe(30);
  });
});
