import { describe, expect, it } from "vitest";
import { DEFAULT_EXCLUSION_RULES, clientPurchaseExclusionReason, detectPurchaseAsset, effectivePurchaseCc, exclusionReason, filterPurchaseEntries, installmentPlan, purchaseItemKeys, purchaseDecisionRequired, matchPurchaseDecisions, adjustDecisionAmount } from "./purchase-policy";

describe("exclusões em todos os clientes", () => {
  it("SA00038 sempre é excluído na MARS porque já está na MO", () => expect(clientPurchaseExclusionReason("SA00038", "MARS MM")).toBe("Gestão de contrato já inclusa na MO"));
  it("SA00038 continua gerando custo fora da MARS", () => expect(clientPurchaseExclusionReason("SA00038", "Suzano")).toBeNull());
  it("outros itens da MARS não são excluídos por gestão de contrato", () => expect(clientPurchaseExclusionReason("SA00039", "MARS MM")).toBeNull());
  it.each(["VC00001", "VC00214", "SP00064", "SP00010", "RH00062"])("%s já está no km", (code) => expect(exclusionReason(code, DEFAULT_EXCLUSION_RULES)).toBe("Incluso no km rodado"));
  it.each(["SA00036", "SA00028"])("%s já está na alíquota de impostos", (code) => expect(exclusionReason(code, DEFAULT_EXCLUSION_RULES)).toMatch(/alíquota/));
  it("RH00035 (farmácia) é descontado dos funcionários", () => expect(exclusionReason("RH00035", DEFAULT_EXCLUSION_RULES)).toBe("Descontado dos funcionários na folha"));
  it("RH00043 já está no VT", () => expect(exclusionReason("RH00043", DEFAULT_EXCLUSION_RULES)).toBe("Incluso no VT"));
  it("RH00076 gera custo normalmente, sem exclusão", () => expect(exclusionReason("RH00076", DEFAULT_EXCLUSION_RULES)).toBeNull());
  it.each(["RH00026", "RH00024", "RH00013", "RH00060", "RH00029", "RH00064"])("%s é benefício e gera custo, sem exclusão", (code) => expect(exclusionReason(code, DEFAULT_EXCLUSION_RULES)).toBeNull());
  it("permite desativar a regra", () => expect(exclusionReason("VC00214", DEFAULT_EXCLUSION_RULES.map((r) => ({ ...r, active: false })))).toBeNull());
});
describe("aquisições", () => {
  const item = (code: string, desc: string, amount = 20000) => ({ code, desc, amount, qty: 1 });
  it("Tyvek 20286 aguarda decisão sem virar ativo", () => { const tyvek = item("EP00474", "MACACÃO TYVEK", 20286); expect(purchaseDecisionRequired(tyvek)).toBe(true); expect(detectPurchaseAsset(tyvek)).toBeNull(); });
  it("limite de decisão é 20000 inclusive", () => { expect(purchaseDecisionRequired(item("EP001", "EPI", 20000))).toBe(true); expect(purchaseDecisionRequired(item("EP001", "EPI", 19999.99))).toBe(false); });
  it.each(["LOCAÇÃO PLATAFORMA ELEVATÓRIA", "SOMBRITE", "COMPRESSOR", "ENERGIA ELETRICA", "SERVIÇOS DE SOLDA"])("%s acima de 20 mil é automático sem decisão", (desc) => expect(purchaseDecisionRequired(item("XX001", desc, 55000))).toBe(false));
  it("EPI pela descrição fica pendente mesmo sem código EP", () => expect(purchaseDecisionRequired(item("XX001", "Equipamento de proteção individual", 20286))).toBe(true));
  it("ativo identificado não fica retido automaticamente", () => expect(purchaseDecisionRequired(item("VC00805", "VOLKSWAGEN KOMBI 2011/2012", 55000))).toBe(false));
  it("pendência manual de item não EPI permanece", () => expect(purchaseDecisionRequired(item("MF001", "COMPRESSOR", 25000), { item_key: "k", is_asset: true, mode: "pending", months: 12, monthly_amount: null, category: "materiais", decided_amount: 25000 })).toBe(true));
  it("Kombi mantém decisão em parcelas sem nova pendência", () => expect(purchaseDecisionRequired(item("VC00805", "VOLKSWAGEN KOMBI 2011/2012", 55000), { item_key: "k", is_asset: true, mode: "installments", months: 12, monthly_amount: 4583.33, category: "transporte", decided_amount: 55000 })).toBe(false));
  it("valor diferente não volta a pendente se já decidido", () => expect(purchaseDecisionRequired(item("MF001", "COMPRESSOR", 26000), { item_key: "k", is_asset: true, mode: "integral", months: 1, monthly_amount: null, category: "materiais", decided_amount: 25000 })).toBe(false));
  it("decisão integral de consumo permanece válida", () => expect(purchaseDecisionRequired(item("EP00474", "MACACÃO TYVEK", 20286), { item_key: "k", is_asset: false, mode: "integral", months: 1, monthly_amount: null, category: "materiais", decided_amount: 20286 })).toBe(false));
  it("Kombi 55000 é ativo antes da exclusão VC", () => expect(detectPurchaseAsset(item("VC00805", "VOLKSWAGEN KOMBI 2011/2012", 55000))).toBe("vehicle"));
  it("limite é inclusivo em 20000", () => { expect(detectPurchaseAsset(item("MF001", "COMPRESSOR", 20000))).toBe("equipment"); expect(detectPurchaseAsset(item("MF001", "COMPRESSOR", 19999.99))).toBeNull(); });
  it.each(["LOCAÇÃO PLATAFORMA ELEVATÓRIA", "SERVIÇOS DE SOLDA", "SERVIÇOS DE FRETES", "GAS GLP GRANEL", "SOMBRITE", "REMOVEDOR MXC-776", "MACACÃO TYVEK", "ENERGIA ELETRICA", "TINTA", "PEÇAS MOTOR"])("%s não é ativo", (desc) => expect(detectPurchaseAsset(item("XX001", desc, 55000))).toBeNull());
  it("Kombi: decisão em 12 parcelas de 4583,33 desde outubro, última 4583,37", () => { const p = installmentPlan(55000, "2026-10", 12, 4583.33); expect(p).toHaveLength(12); expect(p[0]).toEqual({ month: "2026-10", amount: 4583.33 }); expect(p.slice(0, 11).every((part) => part.amount === 4583.33)).toBe(true); expect(p[11]).toEqual({ month: "2027-09", amount: 4583.37 }); expect(p.reduce((s, x) => s + Math.round(x.amount * 100), 0)).toBe(5500000); });
  it("permite meses e valor editados", () => expect(installmentPlan(55000, "2026-10", 3, 20000).map((p) => p.amount)).toEqual([20000, 20000, 15000]));
  it("rejeita parcelas que ultrapassam o total", () => expect(() => installmentPlan(55000, "2026-10", 12, 5000)).toThrow());
  it("decisão continua identificada após mudar valor e reordenar", () => { const a = item("VC00805", "KOMBI", 55000); const b = item("MF001", "MOTOR", 22000); expect(purchaseItemKeys([a, b])[0]).toBe(purchaseItemKeys([b, { ...a, amount: 56000 }])[1]); });
});
describe("redirecionamentos de Americana", () => {
  const rules = ["2000002", "2000003"].map((source_cc) => ({ source_cc, target_cc: "2030999", active: true }));
  it.each(["2000002", "2000003"])("%s usa Suzano", (cc) => expect(effectivePurchaseCc(cc, rules, false)).toBe("2030999"));
  it("mantém direcionamento manual", () => expect(effectivePurchaseCc("2000002", rules, true)).toBe("2000002"));
});
describe("filtros de lançamentos", () => {
  const entries = [{ entry_date: "2026-10-01", category: "materiais", description: "Aquisição elétrica" }, { entry_date: "2026-10-31", category: "terceiros", description: "TRANSPORTE" }, { entry_date: "2026-09-30", category: "materiais", description: "aquisição" }];
  it("período inclusivo", () => expect(filterPurchaseEntries(entries, { from: "2026-10-01", to: "2026-10-31", category: "", description: "" })).toHaveLength(2));
  it("tipo Transporte inclui terceiros", () => expect(filterPurchaseEntries(entries, { from: "", to: "", category: "transporte", description: "" })).toEqual([entries[1]]));
  it("descrição ignora acentos e maiúsculas", () => expect(filterPurchaseEntries(entries, { from: "2026-10-01", to: "", category: "materiais", description: "AQUISICAO ELETRICA" })).toEqual([entries[0]]));
});
describe("decisões entre sincronizações do mesmo mês", () => {
  const dec = (item_key: string, extra: Partial<Parameters<typeof adjustDecisionAmount>[0]> = {}) => ({ item_key, is_asset: false, mode: "integral" as const, months: 1, monthly_amount: null, category: "materiais", decided_amount: 20286, ...extra });
  it("qtd/valor crescendo mantém a decisão", () => {
    const before = [{ code: "EP00474", desc: "MACACÃO TYVEK", qty: 10, amount: 20286 }];
    const after = [{ code: "EP00474", desc: "MACACÃO TYVEK", qty: 15, amount: 30429 }];
    const d = dec(purchaseItemKeys(before)[0] ?? "");
    const m = matchPurchaseDecisions(after, [d]);
    expect(m[0]).toBe(d);
    expect(purchaseDecisionRequired(after[0]!, adjustDecisionAmount(d, 30429))).toBe(false);
  });
  it("parcelas: mantém meses e recalcula a mensal", () => {
    const d = adjustDecisionAmount(dec("k", { mode: "installments", months: 12, monthly_amount: 4583.33, decided_amount: 55000 }), 60000);
    expect(d.months).toBe(12); expect(d.monthly_amount).toBe(5000); expect(d.decided_amount).toBe(60000);
    expect(installmentPlan(60000, "2026-11", d.months, d.monthly_amount).reduce((a, p) => a + p.amount, 0)).toBeCloseTo(60000, 2);
  });
  it("chave antiga casa pela identidade estável e não pega outro item", () => {
    const old = dec(`${JSON.stringify(["EP00474", "MACACAO TYVEK", 3, null])}#0`);
    const items = [{ code: "XX1", desc: "OUTRO", qty: 3, amount: 10 }, { code: "EP00474", desc: "Macacão Tyvek", qty: 7, amount: 50 }];
    const m = matchPurchaseDecisions(items, [old]);
    expect(m[0]).toBeUndefined(); expect(m[1]).toBe(old);
  });
});

import { splitInstallmentsDue as _split, installmentPlan as _plan, currentMonthSP as _cur } from "./purchase-policy";
describe("parcelas agendadas", () => {
  it("lança só até o mês atual e agenda o resto", () => {
    const plan = _plan(1200, "2026-10", 12);
    const r = _split(plan, "2026-12");
    expect(r.due.map((p) => p.n)).toEqual([1, 2, 3]);
    expect(r.scheduled).toBe(900);
    expect(r.next).toBe("2027-01");
  });
  it("mês em Brasília", () => { expect(_cur(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12"); });
});

import { segmentPlan } from "./purchase-policy";
describe("segmentPlan (Kombi, 0362)", () => {
  it("dez–mar R$ 5 mil na PG, depois o saldo em parcelas no rateio", () => {
    const p = segmentPlan(55000, [{ start: "2026-12", months: 4, monthly: 5000, target_work_id: "pg" }, { start: "2027-04", monthly: 4583.33 }]);
    expect(p.slice(0, 4).map((x) => [x.month, x.amount, x.target_work_id])).toEqual([["2026-12", 5000, "pg"], ["2027-01", 5000, "pg"], ["2027-02", 5000, "pg"], ["2027-03", 5000, "pg"]]);
    expect(p[4]).toMatchObject({ month: "2027-04", amount: 4583.33, target_work_id: null });
    expect(Math.round(p.reduce((a, x) => a + x.amount, 0) * 100) / 100).toBe(55000);
    expect(p.at(-1)?.month).toBe("2027-11");
  });
});

import { hoursSplitBenefit, sideLineCost } from "./purchase-policy";
describe("custos à parte do Fechamento", () => {
  it("ASO, treinamento e SST em qualquer CC vão para a linha à parte; benefícios seguem rateados", () => {
    expect(sideLineCost("RH00013", "2026-10", "2026-10")).toBe("ASOs e exames");
    expect(sideLineCost("SA00030", "2026-09", "2026-10")).toBeNull();
    expect(sideLineCost("RH00026", "2026-10", "2026-10")).toBeNull();
    expect(hoursSplitBenefit("RH00013", "2000999", "2026-10", "2026-10")).toBeNull();
    expect(hoursSplitBenefit("RH00026", "2000", "2026-10", "2026-10")).toBe("Assistência médica");
  });
});
