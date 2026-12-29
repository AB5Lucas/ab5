import { describe, it, expect } from "vitest";
// Margens com imposto de 12,25% (PIS/COFINS 9,25% + ISS padrão 3%), no lugar dos 18,5% (Lucro Real, 29/12/2026).
import { buildBase, monthlyOrderRevenue, progressUntil, sliceResultRaw, totalMargin, type BaseOpts } from "./results-engine";

const empty = { allocs: [], sibAllocs: [], sibRdo: [], rdoWf: [], entries: [], progress: [], people: [], vs: [], client: null, workVt: [], workTravelRows: [], noVtRows: [], leaves: [], vtRules: [], dbRules: [], tbRules: [], cityDist: [], integAppts: [], integBoxes: [], monthlyIds: [], nightIds: [], siblingCount: 1 };
const w = { id: "m", monthly_enabled: true, order_value: 9999, orders: [{ date: "2026-09-30", value: 1000 }, { date: "2026-10-31", value: 2000 }, { date: "2026-11-30", value: 3000 }] };
const opts: BaseOpts = { isAll: false, workIds: ["m"], holidays: [], allWorks: [w] };
describe("andamento e receita mensal compartilhados", () => {
  it("outubro sempre 100%, receita dos pedidos e custo inalterado", () => {
    const raw = { ...empty, entries: [{ work_id: "m", category: "materiais", entry_date: "2026-10-10", amount: 100 }] };
    const b = buildBase(w, raw, "2026-10", "2026-10", opts);
    expect(b?.last?.progress).toBe(100);
    expect(b?.last?.revenue).toBe(2000);
    expect(b?.last?.cost).toBe(100);
    expect(b?.last?.margin).toBeCloseTo(1655);
    if (!b) throw new Error("Missing base");
    expect(progressUntil(w, b, "2026-10")).toBe(100);
  });
  it("meses só com pedido aparecem mesmo sem movimento", () => {
    const b = buildBase(w, empty, "2026-10", "2026-10", opts);
    expect(b?.rows.map((r) => r.ym)).toEqual(["2026-10"]);
    expect(b?.last?.revenue).toBe(2000);
  });
  it("margem histórica não inclui pedidos futuros", () => {
    const b = buildBase(w, empty, "", "2026-10", opts);
    if (!b) throw new Error("Missing base");
    expect(totalMargin(w, b).margin).toBeCloseTo(2632.5);
  });
  it("mês com nota e sem pedido datado nele: a receita é o faturado do mês; com pedido, só o pedido", () => {
    const nf = (d: string, amount: number) => ({ work_id: "m", category: "faturamento", entry_date: d, amount });
    const raw = { ...empty, entries: [nf("2026-12-10", 500), nf("2026-10-10", 700)] };
    expect(buildBase(w, raw, "2026-12", "2026-12", opts)?.last?.revenue).toBe(500);
    expect(buildBase(w, raw, "2026-10", "2026-10", opts)?.last?.revenue).toBe(2000);
    // ISS do serviço entra no imposto: 9,25% + 5% sobre 2.000
    expect(buildBase({ ...w, iss_rate: 0.05 }, raw, "2026-10", "2026-10", opts)?.last?.margin).toBeCloseTo(2000 * (1 - 0.1425));
  });
  it("mensal sem pedido mantém 100%, sem inventar receita", () => {
    const b = buildBase({ ...w, orders: [] }, { ...empty, entries: [{ work_id: "m", category: "materiais", entry_date: "2026-10-10", amount: 100 }] }, "2026-10", "2026-10", opts);
    expect(b?.last?.progress).toBe(100);
    expect(b?.last?.revenue).toBe(0);
    expect(b?.last?.cost).toBe(100);
  });
  it("pedido mensal com data futura não entra no realizado", () => {
    const b = buildBase(w, empty, "2026-11", "2026-11", { ...opts, today: "2026-11-29" });
    expect(b?.last?.revenue).toBe(0);
    const c = buildBase(w, empty, "2026-11", "2026-11", { ...opts, today: "2026-11-30" });
    expect(c?.last?.revenue).toBe(3000);
  });
  it("receita respeita meses não consecutivos", () => expect(monthlyOrderRevenue(w, "", "", ["2026-09", "2026-11"])).toBe(4000));
  it("resultado geral com todos mensais também é 100% e usa pedidos", () => {
    const b = buildBase(w, empty, "2026-10", "2026-10", { ...opts, isAll: true });
    expect(b?.last?.progress).toBe(100);
    expect(b?.last?.revenue).toBe(2000);
  });
  it("contrato histórico não conta nota futura", () => {
    const cw = { id: "m", contract_enabled: true, contract_months: 12, order_value: 12000 };
    const b = buildBase(cw, { ...empty, entries: [{ work_id: "m", category: "faturamento", entry_date: "2026-10-10", amount: 1000 }, { work_id: "m", category: "faturamento", entry_date: "2026-11-10", amount: 1000 }] }, "", "", opts);
    if (!b) throw new Error("Missing base");
    expect(progressUntil(cw, b, "2026-10")).toBeCloseTo(100 / 12);
  });
});
describe("lotes financeiros preservam contexto e custos por serviço", () => {
  it("Amcor desconta todos os custos anteriores ao pedido sem alterar o mês individual", () => {
    const amcor = { ...w, orders: [{ number: '4601344780', date: '2026-08-30', value: 312359.45 }] };
    const entries = Array.from({ length: 24 }, (_, i) => ({ work_id: 'm', category: 'andaimes', entry_date: new Date(Date.UTC(2024, 11 + i, 1)).toISOString().slice(0, 10), amount: 4515 }));
    const full = buildBase(amcor, { ...empty, entries }, '', '2026-11', opts);
    if (!full) throw new Error('Missing base');
    expect(full.last?.cost).toBe(108360);
    expect(full.items.find((item) => item.key === 'andaimes')?.real).toBe(108360);
    expect(totalMargin(amcor, full).margin).toBeCloseTo(165735.417375);
    const october = buildBase(amcor, { ...empty, entries }, '2026-10', '2026-10', opts);
    expect(october?.last?.revenue).toBe(0);
    expect(october?.last?.margin).toBe(-4515);
  });
  it("mensal sem receita mantém custo e margem percentual indefinida", () => {
    const work = { ...w, orders: [] };
    const full = buildBase(work, { ...empty, entries: [{ work_id: 'm', category: 'materiais', entry_date: '2025-01-01', amount: 100 }] }, '', '2026-10', opts);
    if (!full) throw new Error('Missing base');
    expect(totalMargin(work, full)).toEqual({ margin: -100, pct: null });
  });
  it("mensal inclui locação após último andamento sem mudar a regra de receita", () => {
    const raw = { ...empty, progress: [{ work_id: 'm', month: '2026-09-30', percent: 100 }], entries: [{ work_id: 'm', category: 'andaimes', entry_date: '2026-10-01', amount: 4515 }] };
    const individual = buildBase(w, raw, '2026-10', '2026-10', opts);
    const accumulated = buildBase(w, raw, '', '2026-10', { ...opts, accumulated: true });
    expect(individual?.last?.cost).toBe(4515);
    expect(individual?.last?.revenue).toBe(2000);
    expect(accumulated?.last?.cost).toBe(4515);
    if (!accumulated) throw new Error('Missing base');
    expect(totalMargin(w, accumulated).margin).toBeCloseTo(-1882.5);
  });
  it("Amcor concilia os 24 itens com a tabela mesmo com andamento encerrado em setembro", () => {
    const entries = Array.from({ length: 24 }, (_, i) => ({ work_id: 'm', category: 'andaimes', entry_date: new Date(Date.UTC(2024, 11 + i, 1)).toISOString().slice(0, 10), amount: 4515 }));
    const raw = { ...empty, entries, progress: [{ work_id: 'm', month: '2026-09-30', percent: 100 }] };
    const full = buildBase(w, raw, '', '', opts);
    expect(full?.items.find((item) => item.key === 'andaimes')?.real).toBe(108360);
    expect(full?.entries).toHaveLength(24);
    expect(full?.entries.reduce((sum, entry) => sum + entry.amount, 0)).toBe(108360);
    const october = buildBase(w, raw, '', '2026-10', opts);
    expect(october?.items.find((item) => item.key === 'andaimes')?.real).toBe(103845);
    expect(october?.entries).toHaveLength(23);
    const gaps = buildBase(w, raw, '2026-09', '2026-11', { ...opts, selectedMonths: ['2026-09', '2026-11'] });
    expect(gaps?.items.find((item) => item.key === 'andaimes')?.real).toBe(9030);
    expect(gaps?.entries.map((entry) => entry.entry_date)).toEqual(['2026-09-01', '2026-11-01']);
  });
  it("filtra só dados próprios, preservando irmãos/transporte do cliente", () => {
    const raw = { ...empty, allocs: [{ work_id: "a" }, { work_id: "b" }], rdoWf: [{ work_id: "a" }, { work_id: "b" }], entries: [{ work_id: "a", amount: 100 }, { work_id: "b", amount: 200 }], sibAllocs: [{ work_id: "a" }, { work_id: "b" }], vs: [{ work_id: null }] };
    const a = sliceResultRaw(raw, "a");
    expect(a.entries).toEqual([{ work_id: "a", amount: 100 }]);
    expect(a.allocs).toEqual([{ work_id: "a" }]);
    expect(a.sibAllocs).toBe(raw.sibAllocs);
    expect(a.vs).toBe(raw.vs);
  });
});