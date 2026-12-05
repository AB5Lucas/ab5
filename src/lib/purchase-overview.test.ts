import { describe, expect, it } from "vitest";
import { boughtItems, budgetSummary, deadlineSummary, leadTimes, purchasePeriod, purchaseStages, reportMonths, type OvSc } from "@/lib/purchase-overview";

const sc = (p: Partial<OvSc>): OvSc => ({ id: "x", request_date: "2026-12-01", status: "SOLICITAÇÃO ENVIADA", status_at: null, stage: "compras", sent_at: "2026-12-01T10:00:00Z", due_date: null, priority: null, category: null, fa_state: null, ...p });

describe("dashboard de Compras", () => {
  it("períodos", () => {
    const m = purchasePeriod("mes", "2026-12-05");
    expect([m.from, m.to, m.prevFrom, m.prevTo, m.buckets.length]).toEqual(["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30", 31]);
    const w = purchasePeriod("semana", "2026-12-05"); // sábado
    expect([w.from, w.to, w.prevFrom]).toEqual(["2026-11-30", "2026-12-06", "2026-11-23"]);
    expect(purchasePeriod("ano", "2026-12-05").buckets).toHaveLength(12);
  });
  it("etapas da esteira", () => {
    const r = purchasePeriod("mes", "2026-12-05");
    const s = purchaseStages([
      sc({ id: "a", stage: "rascunho", sent_at: null }),
      sc({ id: "b", stage: "aprovacao", sent_at: "2026-12-02T10:00:00Z" }),
      sc({ id: "c" }),
      sc({ id: "d", fa_state: "em_aprovacao", due_date: "2026-12-05" }),
      sc({ id: "e", fa_state: "aprovada", status: "APROVADA" }),
      sc({ id: "f", status: "COMPRA EFETIVADA", status_at: "2026-12-03" }),
      sc({ id: "g", status: "COMPRA EFETIVADA", status_at: "2026-11-20", request_date: "2026-11-18" }),
    ], new Map([["c", 2]]), r, "2026-12-05");
    expect(s).toMatchObject({ created: 6, drafts: 1, validating: 1, oldestVal: 3, quoting: 1, quotes: 2, noQuote: 0, approving: 1, approvingDue: 1, bought: 1, waitingBuy: 1 });
  });
  it("valor comprado: Recomendação, senão a verba; situação da verba", () => {
    const b = boughtItems([
      { id: "1", request_id: "a", status: "COMPRADO", status_at: "2026-12-02", budget: 100 },
      { id: "2", request_id: "a", status: "ALMOXARIFADO", status_at: "2026-12-03", budget: 50 },
      { id: "3", request_id: "a", status: "COMPRADO", status_at: "2026-11-02", budget: 70 },
      { id: "4", request_id: "a", status: "APROVADO", status_at: "2026-12-02", budget: 10 },
    ], new Map([["1", 80]]), "2026-12-01", "2026-12-31");
    expect(b.map((i) => [i.id, i.value, i.quoted])).toEqual([["1", 80, true], ["2", 50, false]]);
    expect(budgetSummary(b)).toMatchObject({ abaixo: 1, sem: 1, budget: 100, spent: 80, pct: 100 });
  });
  it("prazo e tempo até a compra", () => {
    const list = [sc({ due_date: "2026-12-10" }), sc({ due_date: "2026-12-05" }), sc({ due_date: "2026-12-01" }), sc({}), sc({ sent_at: null }),
      sc({ status: "COMPRA EFETIVADA", status_at: "2026-12-04", request_date: "2026-12-02", priority: "0 - EMERGÊNCIA" })];
    expect(deadlineSummary(list, "2026-12-05")).toEqual({ dentro: 1, limite: 1, fora: 1, sem: 1, total: 4 });
    const l = leadTimes(list, purchasePeriod("mes", "2026-12-05"), "2026-12-05");
    expect([l.avg, l.emergency, l.months.at(-1)?.n]).toEqual([2, 2, 1]);
  });
  it("mês do Relatório", () => {
    expect(reportMonths("mes", "2026-12-05", ["2026-10", "2026-11"])).toEqual(["2026-11"]);
    expect(reportMonths("mes", "2026-12-05", ["2026-12", "2026-11"])).toEqual(["2026-12"]);
    expect(reportMonths("ano", "2026-12-05", ["2025-12", "2026-10", "2026-11"])).toEqual(["2026-10", "2026-11"]);
  });
});
