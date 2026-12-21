import { describe, it, expect } from "vitest";
import { buildBase, type BaseOpts } from "./results-engine";

/** Resultados: serviço não mensal faturado sem andamento lançado usa o faturado como receita (04/12). */
const empty = { allocs: [], sibAllocs: [], sibRdo: [], rdoWf: [], entries: [], progress: [], people: [], vs: [], client: null, workVt: [], workTravelRows: [], noVtRows: [], leaves: [], vtRules: [], dbRules: [], tbRules: [], cityDist: [], integAppts: [], integBoxes: [], monthlyIds: [], nightIds: [], siblingCount: 1 };
const w = { id: "a", client_id: "c", order_value: 10000 };
const opts: BaseOpts = { isAll: false, workIds: ["a"], holidays: [], allWorks: [w] };
const bill = (date: string, amount: number) => ({ work_id: "a", category: "faturamento", entry_date: date, amount });
const cost = (date: string, amount: number) => ({ work_id: "a", category: "materiais", entry_date: date, amount });

describe("receita pelo faturado sem andamento", () => {
  it("sem andamento: receita = faturado", () => {
    const b = buildBase(w, { ...empty, entries: [bill("2026-12-01", 8000), cost("2026-12-05", 1000)] }, "2026-12", "2026-12", opts)!;
    expect(b.last?.revenue).toBe(8000);
    expect(b.last?.billedRevenue).toBe(8000);
  });
  it("faturado antes e andamento depois: não duplica", () => {
    const raw = { ...empty, entries: [bill("2026-10-01", 10000)], progress: [{ work_id: "a", month: "2026-11-01", percent: 100 }] };
    const b = buildBase(w, raw, "", "2026-11", opts)!;
    expect(b.rows.find((r) => r.ym === "2026-10")?.revenue).toBe(10000);
    expect(b.rows.find((r) => r.ym === "2026-11")?.revenue).toBe(10000);
    expect(b.last?.billedRevenue).toBe(0);
  });
  it("período com mês inicial: só o que entrou no período", () => {
    const raw = { ...empty, entries: [bill("2026-10-01", 3000), bill("2026-11-01", 2000)] };
    expect(buildBase(w, raw, "2026-11", "2026-11", opts)!.last?.revenue).toBe(2000);
    // Faturou em out sem andamento; andamento 100% em nov: nov recebe só o que falta do pedido.
    const raw2 = { ...empty, entries: [bill("2026-10-01", 4000)], progress: [{ work_id: "a", month: "2026-11-01", percent: 100 }] };
    expect(buildBase(w, raw2, "2026-11", "2026-11", opts)!.last?.revenue).toBe(6000);
  });
  it("com andamento lançado: segue o andamento como antes", () => {
    const raw = { ...empty, entries: [bill("2026-12-01", 8000)], progress: [{ work_id: "a", month: "2026-12-01", percent: 50 }] };
    expect(buildBase(w, raw, "2026-12", "2026-12", opts)!.last?.revenue).toBe(5000);
  });
  it("mensal não muda", () => {
    const m = { id: "m", monthly_enabled: true, orders: [{ date: "2026-12-31", value: 2000 }] };
    const b = buildBase(m, { ...empty, entries: [{ ...bill("2026-12-01", 9000), work_id: "m" }] }, "2026-12", "2026-12", { ...opts, workIds: ["m"], allWorks: [m], today: "2026-12-31" })!;
    expect(b.last?.revenue).toBe(2000);
  });
});
