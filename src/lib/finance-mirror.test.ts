/**
 * Resultados (um serviço, um mês inteiro) tem de mostrar os mesmos números da linha do serviço no Financeiro:
 * realizado, mão de obra, transporte, materiais e margem. Um caso por tipo de serviço.
 */
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { buildBase, monthEnd } from "./results-engine";
import { buildFinanceGroups } from "./finance-data";
import { serviceView, periodSummary, aggregateViews } from "./result-aggregate";

beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-30T15:00:00Z")); });
afterAll(() => { vi.useRealTimers(); });
const empty = { allocs: [], sibAllocs: [], sibRdo: [], rdoWf: [], entries: [], progress: [], people: [], vs: [], client: {}, workVt: [], workTravelRows: [], noVtRows: [], leaves: [], vtRules: [], dbRules: [], tbRules: [], cityDist: [], integAppts: [], integBoxes: [], monthlyIds: [], nightIds: [], siblingCount: 1 };
const alloc = (id: string, date: string) => ({ collaborator_id: id, work_id: "a", schedule_id: date, daily_schedules: { schedule_date: date }, vt_override: true, travel_bonus_override: true });
const people = [{ id: "p", full_name: "P", salary: 10 }, { id: "q", full_name: "Q", salary: 12 }];
const days = ["2026-10-13", "2026-10-14", "2026-11-10", "2026-11-11", "2026-11-28", "2026-12-06", "2026-12-08", "2026-12-29"];
const allocs = days.flatMap((d) => [alloc("p", d), alloc("q", d)]);
const rdo = (id: string, date: string, h = 9) => ({ work_id: "a", collaborator_id: id, report_date: date, present: true, worked_hours: h, position_id: "f" });
const cost = (date: string, category: string, amount: number) => ({ work_id: "a", category, amount, entry_date: date });
const entries = [
  cost("2026-10-15", "materiais", 300), cost("2026-11-12", "materiais", 200), cost("2026-11-20", "mao_obra", 150), cost("2026-12-03", "ferramentas", 120),
  cost("2026-12-09", "terceiros", 80), cost("2026-12-10", "andaimes", 60),
  cost("2026-10-20", "faturamento", 4000), cost("2026-11-18", "faturamento", 5000), cost("2026-12-15", "faturamento", 3000),
];
const base = { ...empty, allocs, sibAllocs: allocs, people, entries, vtRules: [{ amount: 5, applies_to_collaborators: true }], tbRules: [{ bonus_amount: 25, minimum_distance: 0, maximum_distance: null }] };

const cases: [string, any, any][] = [
  ["mensal por pedidos (com pedido futuro e mês só com nota)", { id: "a", monthly_enabled: true, iss_rate: 0.02, orders: [{ date: "2026-10-05", value: 6000 }, { date: "2026-12-06", value: 7000 }, { date: "2026-12-31", value: 7000 }] }, base],
  ["comum por andamento", { id: "a", order_value: 30000, orders: [{ value: 30000 }] }, { ...base, progress: [{ work_id: "a", month: "2026-10-31", percent: 20 }, { work_id: "a", month: "2026-11-30", percent: 55 }, { work_id: "a", month: "2026-12-20", percent: 80 }] }],
  ["comum sem andamento (receita pelo faturado)", { id: "a", order_value: 30000, orders: [{ value: 30000 }] }, base],
  ["contrato", { id: "a", contract_enabled: true, contract_months: 12, order_value: 48000 }, base],
  ["HH", { id: "a", hh_enabled: true, hh_rates: { f: 50 }, order_value: 20000, orders: [] }, { ...base, rdoWf: [rdo("p", "2026-10-13"), rdo("q", "2026-10-13"), rdo("p", "2026-11-10", 10), rdo("p", "2026-12-08")] }],
  ["HH + mensal", { id: "a", hh_enabled: true, monthly_enabled: true, hh_rates: { f: 50 }, order_value: 20000, orders: [{ value: 20000 }], budget_items: { bdi: 1 } }, { ...base, rdoWf: [rdo("p", "2026-10-13"), rdo("q", "2026-10-13"), rdo("p", "2026-11-10", 10), rdo("p", "2026-12-08")] }],
];

describe("Resultados espelha o Financeiro", () => {
  const yms = ["2026-10", "2026-11", "2026-12"];
  for (const [name, w, raw] of cases) for (const [from, to] of [...yms.map((y) => [y, y]), ["2026-10", "2026-12"], ["2026-11", "2026-12"]] as [string, string][]) {
    it(`${name} · ${from} a ${to}`, () => {
      const fin = buildFinanceGroups([w], new Map([["a", raw]]), yms.filter((y) => y >= from && y <= to), "2026", [], [w])[0]?.lines[0];
      const o = { hasPeriod: true, fromMonth: from, untilMonth: to, selectedMonths: [] as string[], fromDate: `${from}-01`, toDate: monthEnd(to) };
      const calc = buildBase(w, raw, from, to, { isAll: false, workIds: ["a"], holidays: [], allWorks: [w], selectedMonths: [], fromDate: o.fromDate, toDate: o.toDate });
      const res = periodSummary(serviceView(w, calc, false, o).calc, w);
      const pick = (x: any) => x ? [x.realized, x.mo, x.transport, x.materials, x.margin].map((v: number) => Math.round(v * 100) / 100) : [0, 0, 0, 0, 0];
      expect(pick(res)).toEqual(pick(fin));
    });
  }
  it("cliente com dois serviços: equipe grande num só serviço e um dia dividido no mês", () => {
    const ws = [{ id: "a", monthly_enabled: true, orders: [{ date: "2026-12-06", value: 70000 }] }, { id: "b", monthly_enabled: true, orders: [{ date: "2026-12-01", value: 9000 }] }];
    const ppl = Array.from({ length: 28 }, (_, i) => ({ id: `p${i}`, full_name: `P${i}`, salary: 10 }));
    const day = (date: string, work: string, n: number, f = 0) => Array.from({ length: n }, (_, i) => ({ ...alloc(`p${f + i}`, date), work_id: work }));
    const sib = [...day("2026-10-25", "a", 14), ...day("2026-10-25", "b", 14, 14), ...day("2026-12-06", "a", 15), ...day("2026-12-29", "a", 1), ...day("2026-12-29", "b", 1, 1)];
    for (const w of ws) {
      const raw = { ...empty, siblingCount: 2, allocs: sib.filter((x) => x.work_id === w.id), sibAllocs: sib, people: ppl };
      const fin = buildFinanceGroups([w], new Map([[w.id, raw]]), ["2026-12"], "2026", [], ws)[0]?.lines[0];
      const o = { hasPeriod: true, fromMonth: "2026-12", untilMonth: "2026-12", selectedMonths: [] as string[], fromDate: "2026-12-01", toDate: "2026-12-31" };
      const res = periodSummary(serviceView(w, buildBase(w, raw, "2026-12", "2026-12", { isAll: false, workIds: [w.id], holidays: [], allWorks: ws, selectedMonths: [], fromDate: o.fromDate, toDate: o.toDate }), false, o).calc, w);
      expect([res.realized, res.mo, res.margin].map(Math.round)).toEqual([fin!.realized, fin!.mo, fin!.margin].map(Math.round));
      expect(res.mo).toBeGreaterThan(0);
    }
  });
  for (const mixed of [false, true]) it(`"Geral" do cliente = soma das linhas dos serviços dele (${mixed ? "mensal + andamento" : "dois mensais"})`, () => {
    const ws: any[] = [{ id: "a", client_id: "c", monthly_enabled: true, orders: [{ date: "2026-12-06", value: 70000 }, { date: "2026-12-31", value: 70000 }] },
      mixed ? { id: "b", client_id: "c", order_value: 20000, orders: [{ value: 20000 }] } : { id: "b", client_id: "c", monthly_enabled: true, orders: [{ date: "2026-12-01", value: 9000 }] }];
    const ppl = Array.from({ length: 28 }, (_, i) => ({ id: `p${i}`, full_name: `P${i}`, salary: 10 }));
    const day = (date: string, work: string, n: number, f = 0) => Array.from({ length: n }, (_, i) => ({ ...alloc(`p${f + i}`, date), work_id: work }));
    const sib = [...day("2026-10-25", "a", 14), ...day("2026-10-25", "b", 14, 14), ...day("2026-12-06", "a", 15), ...day("2026-12-08", "b", 3), ...day("2026-12-29", "a", 1), ...day("2026-12-29", "b", 1, 1)];
    const ent = [{ work_id: "a", category: "materiais", amount: 500, entry_date: "2026-12-07" }, { work_id: "b", category: "materiais", amount: 200, entry_date: "2026-12-09" }, { work_id: "b", category: "faturamento", amount: 4000, entry_date: "2026-12-10" }];
    const prog = mixed ? [{ work_id: "b", month: "2026-11-30", percent: 30 }, { work_id: "b", month: "2026-12-20", percent: 60 }] : [];
    const all = { ...empty, siblingCount: 2, allocs: sib, sibAllocs: sib, people: ppl, entries: ent, progress: prog };
    const rawOf = (id: string) => ({ ...all, allocs: sib.filter((x) => x.work_id === id), entries: ent.filter((e) => e.work_id === id), progress: prog.filter((x) => x.work_id === id) });
    const lines = buildFinanceGroups(ws, new Map(ws.map((w) => [w.id, rawOf(w.id)])), ["2026-12"], "2026", [], ws).flatMap((g) => g.lines);
    const sum = (k: "realized" | "mo" | "materials" | "margin") => Math.round(lines.reduce((a, l) => a + l[k], 0));
    const o = { hasPeriod: true, fromMonth: "2026-12", untilMonth: "2026-12", selectedMonths: [] as string[], fromDate: "2026-12-01", toDate: "2026-12-31" };
    // A tela soma os serviços do cliente (aggregateViews), cada um com o seu recorte dos dados.
    const agg = aggregateViews(ws.map((w) => ({ w, view: serviceView(w, buildBase(w, rawOf(w.id), "2026-12", "2026-12", { isAll: false, workIds: [w.id], holidays: [], allWorks: ws, selectedMonths: [], fromDate: o.fromDate, toDate: o.toDate }), false, o) })));
    const res = periodSummary({ last: { revenue: agg.revenue, cost: agg.cost }, items: agg.items }, ws[0], agg.taxRate);
    expect([res.realized, res.mo, res.materials, res.margin].map(Math.round)).toEqual([sum("realized"), sum("mo"), sum("materials"), sum("margin")]);
  });
});

describe("observações do relatório", () => {
  const w = { id: "a", name: "Limpeza", monthly_enabled: true, orders: [{ date: "2026-12-06", number: "111", value: 7000 }, { date: "2026-12-20", number: "222", value: 7000 }, { date: "2026-12-31", number: "333", value: 7000 }] };
  const raw = { ...base, entries: [{ work_id: "a", category: "faturamento", amount: 7000, entry_date: "2026-12-07", description: "NFSe 1 · Pedido 111" }] };
  it("explica margem alta, dia sem RDO, pedido futuro e pedido sem nota; linha comum sem nada fora do normal fica sem observação", () => {
    const line = buildFinanceGroups([w], new Map([["a", raw]]), ["2026-12"], "2026", [], [w])[0]!.lines[0]!;
    const t = (line.notes ?? []).join("\n");
    expect(t).toMatch(/Margem de .*acima de 50%/);
    expect(t).toMatch(/3 de 3 dia\(s\) com equipe sem RDO/);
    expect(t).toMatch(/1 pedido\(s\) com data depois de hoje \(31\/12/);
    expect(t).toMatch(/sem nota lançada: 222 \(20\/12\)/);
    expect(t).not.toMatch(/111 \(/);
    const quiet = { id: "a", name: "Obra", order_value: 3000, orders: [{ value: 3000 }] };
    const days3 = ["2026-12-08"].flatMap((d) => [alloc("p", d), alloc("q", d)]);
    const rq = { ...empty, people, allocs: days3, sibAllocs: days3, rdoWf: [rdo("p", "2026-12-08"), rdo("q", "2026-12-08")], progress: [{ work_id: "a", month: "2026-12-20", percent: 40 }], entries: [cost("2026-12-09", "materiais", 250), cost("2026-12-15", "faturamento", 1200)] };
    const lq = buildFinanceGroups([quiet], new Map([["a", rq]]), ["2026-12"], "2026", [], [quiet])[0]!.lines[0]!;
    expect(lq.notes).toEqual([]);
  });
});

describe("Pessoal fora de serviço: detalhe do popup", () => {
  it("as parcelas de cada linha somam o valor da linha", () => {
    const payroll: any[] = [
      { ym: "2026-11", totals: { v: 2, workCost: 9000, afastamentos: 1000 }, split: { atestado: 300, afastamento: 100, licenca: 200, medico: 50, folga: 999 } },
      { ym: "2026-12", totals: {}, est: true, split: { est_atestado: 400, est_afastamento: 150, licenca: 70 } },
    ];
    const lines = buildFinanceGroups([], new Map(), ["2026-11", "2026-12"], "2026", [], [], undefined, payroll).flatMap((g) => g.lines);
    expect(lines.length).toBe(2);
    for (const l of lines) {
      expect(l.detail?.length).toBeGreaterThan(0);
      expect(l.detail!.reduce((a, r) => a + r.value, 0)).toBeCloseTo(l.mo, 6);
    }
  });
});

describe("orçado no período", () => {
  it("acompanha o realizado do período: pedido de 30 mil com 25% de avanço no mês usa 25% do orçado", () => {
    const w = { id: "a", order_value: 30000, orders: [{ value: 30000 }], budget_cost: 12000, budget_items: { mo: 8000, materiais: 4000 } };
    const raw = { ...base, progress: [{ work_id: "a", month: "2026-11-30", percent: 55 }, { work_id: "a", month: "2026-12-20", percent: 80 }] };
    const o = { hasPeriod: true, fromMonth: "2026-12", untilMonth: "2026-12", selectedMonths: [] as string[], fromDate: "2026-12-01", toDate: "2026-12-31" };
    const v = serviceView(w, buildBase(w, raw, "2026-12", "2026-12", { isAll: false, workIds: ["a"], holidays: [], allWorks: [w], selectedMonths: [], fromDate: o.fromDate, toDate: o.toDate }), false, o).calc!;
    expect(v.last?.revenue).toBeCloseTo(7500, 6);
    expect(v.items.reduce((a: number, i: any) => a + i.budget, 0)).toBeCloseTo(3000, 6);
    const all = serviceView(w, buildBase(w, raw, "", "", { isAll: false, workIds: ["a"], holidays: [], allWorks: [w] }), false, { hasPeriod: false, fromMonth: "", untilMonth: "", selectedMonths: [] }).calc!;
    expect(all.items.reduce((a: number, i: any) => a + i.budget, 0)).toBeCloseTo(12000, 6);
  });
});
