import { describe, expect, it } from "vitest";
import { clientOnDay, epiCostLines, epiPrices, epiReplacedByMovement, epiRunDone, type ValidaDelivery } from "./valida-epi-cost";
import type { ValidaRawMove } from "./valida-epi";

const mv = (o: Partial<ValidaRawMove>): ValidaRawMove => ({ id: "1", data_movimentacao: "2026-11-10 08:00:10", operacao: "2", epi: "LUVA", quantidade: "2.000", motivo: "DISTRIBUIÇÃO", centrodecusto: "INDUSTRIA", departamento: null, usuario: null, nro_documento: null, observacao: null, ...o });
const clients = [{ id: "i", name: "INDUSTRIA", prefix: "1001" }, { id: "m", name: "MARS MM", prefix: "2004" }, { id: "g", name: "MARS GUA", prefix: "2026" }, { id: "s", name: "SUZANO", prefix: "2030" }, { id: "o", name: "MOINHO", prefix: "2069" }, { id: "t", name: "TRÊS CORAÇÕES", prefix: "2117" }, { id: "p", name: "PATIO", prefix: null }];
const run = (moves: ValidaRawMove[], deliveries: ValidaDelivery[] = [], person: string | null = "s") => {
  const r = epiCostLines({ moves, deliveries, clients, codeByName: new Map([["LUVA", "EP00001"], ["CHAVE", "FM00015"], ["BOTA", "EP00002"]]), price: (c) => c === "EP00001" ? 10 : null, ccs: [{ code: "2004236", name: "PARADA 26-27" }], personClient: () => person });
  return { ...r, sum: Object.fromEntries(r.lines.map((l) => [`${l.ym}|${l.cc}`, l.amount])) };
};

describe("custo de EPI pela movimentação", () => {
  it("estoque de obra custa na chegada e não na entrega; inventário, ajuste e devolução não custam", () => {
    const r = run([
      mv({ motivo: "TRANSFERÊNCIA ENTRE ESTOQUE" }), mv({ motivo: "TRANSFERÊNCIA ENTRE ESTOQUE", operacao: "1", centrodecusto: "SUZANO" }),
      mv({ motivo: "COMPRA", operacao: "1", centrodecusto: "MARS", quantidade: "5.000" }), mv({ motivo: "COMPRA", operacao: "1", quantidade: "90.000" }),
      mv({ centrodecusto: "MARS" }), mv({ operacao: "1", centrodecusto: "MARS", quantidade: "400.000", observacao: "Gerado a partir do inventário de estoque #12" }),
      mv({ motivo: "AJUSTE DE ESTOQUE" }), mv({ motivo: "DEVOLUÇÃO / DEMISSÃO", operacao: "1", centrodecusto: "MARS" }),
    ]);
    expect(r.sum).toEqual({ "2026-11|EPI:2030999": 20, "2026-11|EPI:2004999": 50 });
  });
  it("transferência para fora da obra vira crédito; par de determinação é transferência", () => {
    const d = { motivo: "DETERMINAÇÃO PARA OBRA EM ESPECÍFICO" };
    expect(run([mv({ ...d, centrodecusto: "MARS" }), mv({ ...d, operacao: "1", centrodecusto: "SUZANO", quantidade: "2.0" }), mv({ motivo: "TRANSFERÊNCIA ENTRE ESTOQUE", centrodecusto: "SUZANO", quantidade: "1.000" })]).sum)
      .toEqual({ "2026-11|EPI:2004999": -20, "2026-11|EPI:2030999": 10 });
  });
  it("saída do CD vai para a obra da pessoa; sem escala ou sem obra escrita, Indústria", () => {
    const del = [{ data_entrega: "2026-11-10 08:00:59.12", epi: "LUVA", funcionario: "FULANO", funcionario_cpf: "1" }];
    expect(run([mv({})], del).sum).toEqual({ "2026-11|EPI:2030999": 20 });
    const none = run([mv({})], del, null);
    expect(none.sum).toEqual({ "2026-11|EPI:1001999": 20 });
    expect(none.semObra).toEqual(["FULANO"]);
    expect(run([mv({ motivo: "DETERMINAÇÃO PARA OBRA EM ESPECÍFICO", observacao: "moinhos" }), mv({ motivo: "DETERMINAÇÃO PARA OBRA EM ESPECÍFICO" })]).sum).toEqual({ "2026-11|EPI:2069999": 20, "2026-11|EPI:1001999": 20 });
  });
  it("departamento usa o centro de custo dele; só código EP; sem preço vira aviso; antes de outubro fica fora", () => {
    const buy = { motivo: "COMPRA", operacao: "1", centrodecusto: "MARS" };
    const r = run([mv({ ...buy, departamento: "PARADA 26-27" }), mv({ ...buy, epi: "CHAVE" }), mv({ ...buy, epi: "BOTA" }), mv({ ...buy, data_movimentacao: "2026-09-30 10:00:00" }), mv({ ...buy, centrodecusto: "CLIENTE NOVO" }), mv({ ...buy, centrodecusto: "GENERAL MILSS" })]);
    expect(r.sum).toEqual({ "2026-11|EPI:2004236": 20, "2026-11|EPI:2117999": 20 });
    expect(r.semPreco).toEqual([{ ym: "2026-11", codigo: "EP00002", item: "BOTA", qtd: 2 }]);
    expect(r.semCliente).toEqual(["CLIENTE NOVO"]);
  });
  it("preço médio até o mês, ou o da primeira compra seguinte", () => {
    const p = epiPrices([{ ym: "2026-10", code: "A", qty: 3, amount: 30 }, { ym: "2026-11", code: "A", qty: 1, amount: 30 }, { ym: "2026-12", code: "B", qty: 2, amount: 8 }]);
    expect([p("A", "2026-10"), p("A", "2026-12"), p("B", "2026-11"), p("C", "2026-11")]).toEqual([10, 15, 4, null]);
  });
  it("no Pátio vale a próxima obra e depois a última", () => {
    const d = [{ date: "2026-11-01", client: "m" }, { date: "2026-11-10", client: "p" }, { date: "2026-11-20", client: "s" }];
    expect(clientOnDay(d, "2026-11-10", "p")).toBe("s");
    expect(clientOnDay(d.slice(0, 2), "2026-11-10", "p")).toBe("m");
    expect(clientOnDay([{ date: "2026-11-10", client: "p" }], "2026-11-10", "p")).toBe("p");
    expect(clientOnDay(undefined, "2026-11-10", "p")).toBeNull();
  });
  it("compras só perdem o EPI no mês que já tem o custo do Valida", () => {
    const m = new Set(["2026-11"]);
    expect(epiReplacedByMovement("EP00474", "2004999", "2026-11", m)).toBe(true);
    expect(epiReplacedByMovement("EP00474", "2004999", "2026-12", m)).toBe(false);
    expect(epiReplacedByMovement("EP00474", "EPI:2004999", "2026-11", m)).toBe(false);
    expect(epiReplacedByMovement("EPX", "2004999", "2026-11", m)).toBe(false);
  });
  it("rotina cortada no meio continua na próxima chamada; terminada ou com 8 falhas, espera o dia seguinte", () => {
    const no = { ok: false }, ok = { ok: true };
    expect(epiRunDone([])).toBe(false);
    expect(epiRunDone([no])).toBe(false);
    expect(epiRunDone([ok, no])).toBe(true);
    expect(epiRunDone([no, ok])).toBe(false);
    expect(epiRunDone(Array(8).fill(no))).toBe(true);
  });
});
