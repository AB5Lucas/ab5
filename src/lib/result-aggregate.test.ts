import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const { aggregateViews, aggFromJSON, aggToJSON, serviceView } = await import("./result-aggregate");
const { TAX_RATE } = await import("./results-engine");

const hd = (normal: number, he60: number, he100: number, people: string[]) => ({ normal, he60, he100, people: new Set(people) });
const calcOf = (o: { order: number; rev: number[]; cost: number[]; billing: number[]; prog: number[]; items: [string, number, number][]; hours: [string, ReturnType<typeof hd>][]; labor: [string, number, number][] }) => {
  const yms = ["2026-10", "2026-11"].slice(0, o.rev.length);
  const rows = yms.map((ym, i) => ({ ym, label: ym, revenue: o.rev[i]!, cost: o.cost.slice(0, i + 1).reduce((a, b) => a + b, 0), monthCost: o.cost[i]!, monthBilling: o.billing[i]!, billing: o.billing.slice(0, i + 1).reduce((a, b) => a + b, 0), progress: o.prog[i]! }));
  return {
    order: o.order, budgetMarginPct: 20, rows, last: rows[rows.length - 1],
    items: o.items.map(([key, budget, real]) => ({ key, label: key, budget, real, used: 0 })),
    monthBars: rows.map((r) => ({ label: r.label, mo: r.monthCost, transporte: 0, materiais: 0, faturamento: r.monthBilling })),
    laborHoursDay: new Map(o.hours), laborRows: o.labor.map(([id, hours, cost]) => ({ id, name: id, hours, cost, days: 1, rate: 10 })),
    tot: { labor: 10, transport: 5, others: 1 }, vtTotal: 1, driverTotal: 2, travelTotal: 0, transportRows: [{ date: "2026-10-01" }], vtRows: [{ date: "2026-10-01", people: 2 }],
    missingRdo: [], billingCount: 1, first: yms[0] + "-01", lastDay: yms[yms.length - 1] + "-10", entries: [],
  } as any;
};

describe("Resultados: soma de todos os serviços", () => {
  it("totais = soma dos serviços; percentuais sobre as somas", () => {
    const a = calcOf({ order: 1000, rev: [100, 300], cost: [50, 60], billing: [80, 120], prog: [10, 30], items: [["mo", 400, 90], ["transporte", 100, 20]], hours: [["2026-10-01", hd(8, 2, 0, ["p1", "p2"])]], labor: [["p1", 10, 100]] });
    const b = calcOf({ order: 3000, rev: [600], cost: [200], billing: [500], prog: [20], items: [["mo", 900, 150]], hours: [["2026-10-01", hd(16, 0, 4, ["p2", "p3"])]], labor: [["p1", 5, 40], ["p3", 8, 70]] });
    const r = aggregateViews([
      { w: { id: "w1", client_id: "c1", clients: { name: "Alfa" } }, view: { calc: a, monthlyInfo: null } },
      { w: { id: "w2", client_id: "c2", clients: { name: "Beta" } }, view: { calc: b, monthlyInfo: null } },
    ]);
    expect(r.services).toBe(2);
    expect(r.clients).toBe(2);
    expect(r.order).toBe(4000);
    expect(r.revenue).toBe(900);
    expect(r.cost).toBe(310);
    expect(r.billed).toBe(700);
    expect(r.margin).toBeCloseTo(900 * (1 - TAX_RATE) - 310, 9);
    expect(r.progress).toBeCloseTo((1000 * 30 + 3000 * 20) / 4000, 9);
    expect(r.items.find((i) => i.key === "mo")).toMatchObject({ budget: 1300, real: 240 });
    // Receita por mês: soma dos avanços de cada serviço (out: 100 + 600; nov: +200)
    expect(r.rows.map((x) => [x.ym, x.revenue, x.monthCost, x.monthBilling])).toEqual([["2026-10", 700, 250, 580], ["2026-11", 900, 60, 120]]);
    const h = r.laborHoursDay.get("2026-10-01")!;
    expect([h.normal, h.he60, h.he100, h.people.size]).toEqual([24, 2, 4, 3]);
    expect(r.laborRows.find((l) => l.id === "p1")).toMatchObject({ hours: 15, cost: 140 });
    expect(r.top[0]!.label).toBe("Beta");
    const back = aggFromJSON(aggToJSON(r))!;
    expect(back.laborHoursDay.get("2026-10-01")!.people.size).toBe(3);
    expect(back.order).toBe(4000);
  });

  it("serviceView sem contrato nem mensal: sem período devolve o cálculo do motor; com período só o orçado acompanha o realizado", () => {
    const a = calcOf({ order: 1000, rev: [100], cost: [50], billing: [80], prog: [10], items: [["mo", 400, 90]], hours: [], labor: [] });
    expect(serviceView({ id: "w1" }, a, false, { hasPeriod: false, fromMonth: "", untilMonth: "", selectedMonths: [] }).calc).toBe(a);
    const v = serviceView({ id: "w1" }, a, false, { hasPeriod: true, fromMonth: "2026-10", untilMonth: "2026-10", selectedMonths: [] });
    expect(v.calc?.items[0]?.budget).toBe(40); // 400 × (100 realizado ÷ 1000 de pedido)
    expect(v.calc?.items[0]?.real).toBe(90);
    expect(v.calc?.last?.revenue).toBe(a.last?.revenue);
    expect(v.monthlyInfo).toBeNull();
  });
});
