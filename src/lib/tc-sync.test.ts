import { describe, expect, it } from "vitest";
import {
  TC_RATEIO, consolidate, orderNumbers, parseTcSheet, planItem, productOf, rateioEntries, sheetDate, sheetMonth, tcFile, tcYears, workForProduct,
  type TcWork,
} from "./tc-sync";

// Aba "Dezembro" da GM - FATURAMENTO - 2026.xlsx (como o XLSX devolve com raw: true).
const dez: unknown[][] = [
  ["FATURAMENTO TRÊS CORAÇÕES - 2026", "", "", "", "", "", "", "", "", "FATURAMENTO ANUAL"],
  ["GESTÃO DE FATURAMENTO"],
  ["Nº ORÇ.", "Nº PC", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "Nº NF", "DATA CONCLUSÃO", "", 2315862.44],
  ["CONTRATO", 200879851, "Nicole Cristine", "Limpeza", "BATATA - LIMPEZA ÚMIDA ESPECIALIZADA - (CONTRATO) - DOMINGO", 70233.94, 1988, 46348],
  ["CONTRATO", 200880433, "Nicole Cristine", "Limpeza", "BATATA - LIMPEZA ÚMIDA ESPECIALIZADA - (CONTRATO) - DOMINGO", 70233.94, 1989, 46355],
  ["", "", "", "", "", 140467.88],
  [],
  ["GESTÃO DE ORDENS DE SERVIÇOS"],
  ["Nº ORÇ.", "Nº PC", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "STATUS", "PROGRAMAÇÃO"],
  ["CONTRATO", "-", "Nicole Cristine", "Limpeza", "BATATA - LIMPEZA ÚMIDA ESPECIALIZADA - (CONTRATO) - DOMINGO", 70233.94, "Aguardando", 46362],
  ["26/036", 200881111, "Nicole Cristine", "Limpeza", "BATATA - LIMPEZA ÚMIDA ESPECIALIZADA - (CONTRATO) - DOMINGO", 58924.68, "Aguardando", 46379],
  ["26/021", 200882222, "Vivian Silva", "Limpeza", "AMENDOIM - LIMPEZA ÚMIDA ESPECIALIZADA - (SPOT)", 88788, "Aguardando", "A definir"],
  ["", "", "", "", "", "", ","],
];

const works = (): TcWork[] => [
  { id: "bat", name: "Limpeza Setor de Batatas", active: true, orders: [{ number: "200879851", value: 70233.95, date: "2026-11-22" }] },
  { id: "yok", name: "Limpeza Setor de Yokitos", active: true, orders: [] },
];

describe("tc-sync", () => {
  it("nome do arquivo muda com o ano e lê o ano anterior na virada", () => {
    expect(tcFile(2027)).toMatch(/GM - FATURAMENTO - 2027\.xlsx$/);
    expect(tcYears("2026-12-02")).toEqual([2026]);
    expect(tcYears("2027-01-05")).toEqual([2026, 2027]);
  });

  it("aba pelo nome do mês; outras abas ficam de fora", () => {
    expect(sheetMonth("Dezembro", 2026)).toBe("2026-12");
    expect(sheetMonth("Março", 2027)).toBe("2027-03");
    expect(sheetMonth("Relação Manutenção", 2026)).toBeNull();
  });

  it("pedido, data e produto", () => {
    expect(orderNumbers("200857081-200863209")).toEqual(["200857081", "200863209"]);
    expect(orderNumbers("-")).toEqual([]);
    expect(sheetDate(46355)).toBe("2026-11-29");
    expect(sheetDate("A definir")).toBeNull();
    expect(productOf("EXTRUSADOS - LIMPEZA DE PROCESSO ESPECIALIZADA - DOMINGO (SPOT)")).toBe("EXTRUSADOS");
    expect(productOf("ADENDO (DOMINGO) - BATATA - LIMPEZA ÚMIDA ESPECIALIZADA")).toBe("BATATA");
  });

  it("lê as duas tabelas; ordens sem Nº PC ficam de fora; data da programação nas ordens", () => {
    const rows = parseTcSheet(dez, "2026-12");
    expect(rows.map((r) => [r.table, r.orders.join(), r.date])).toEqual([
      ["faturamento", "200879851", "2026-11-22"],
      ["faturamento", "200880433", "2026-11-29"],
      ["ordens", "", "2026-12-06"],
      ["ordens", "200881111", "2026-12-23"],
      ["ordens", "200882222", null],
    ]);
    const { items } = consolidate(rows);
    expect(items.map((i) => [i.number, i.source, i.date])).toEqual([
      ["200879851", "faturamento", "2026-11-22"],
      ["200880433", "faturamento", "2026-11-29"],
      ["200882222", "ordens", "2026-12-01"],
      ["200881111", "ordens", "2026-12-23"],
    ]);
  });

  it("faturamento manda sobre as ordens e abas antes de agosto/2026 não entram", () => {
    const base = { quote: "", description: "BATATA - X", info: "", line: 1 };
    const { items } = consolidate([
      { ...base, table: "ordens", ym: "2026-11", orders: ["1234567"], value: 100, date: "2026-11-10" },
      { ...base, table: "faturamento", ym: "2026-12", orders: ["1234567"], value: 90, date: "2026-11-12" },
      { ...base, table: "faturamento", ym: "2026-07", orders: ["7654321"], value: 50, date: "2026-07-01" },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ number: "1234567", value: 90, source: "faturamento" });
  });

  it("pedido já lançado recebe valor e data da planilha; novo vai ao serviço do produto; sem serviço fica pendente", () => {
    const { items } = consolidate(parseTcSheet(dez, "2026-12"));
    const ws = works();
    const chosen = new Map<string, string>();
    expect(planItem(items[0]!, ws, chosen)).toMatchObject({ kind: "update", workId: "bat", order: { value: 70233.94, date: "2026-11-22" } });
    expect(planItem(items[1]!, ws, chosen)).toMatchObject({ kind: "add", workId: "bat", order: { number: "200880433", value: 70233.94, date: "2026-11-29" } });
    expect(planItem(items[2]!, ws, chosen)).toEqual({ kind: "pending" });
    chosen.set("AMENDOIM", "yok");
    expect(planItem(items[2]!, ws, chosen)).toMatchObject({ kind: "add", workId: "yok" });
    expect(workForProduct("EXTRUSADOS", ws, new Map())?.id).toBe("yok");
  });

  it("rateio das lavadoras: 24 primeiras execuções, sem repetir, em todo pedido", () => {
    const batata = TC_RATEIO.find((c) => c.product === "BATATA")!.items;
    const orders = Array.from({ length: 26 }, (_, i) => ({ number: String(200800000 + i), value: 1, date: `2026-${String(8 + Math.floor(i / 5)).padStart(2, "0")}-${String(1 + (i % 5)).padStart(2, "0")}` }));
    const first = rateioEntries(orders, batata, []);
    expect(first).toHaveLength(24 * 3);
    expect(first.slice(0, 3).map((e) => e.amount)).toEqual([3000, 337.5, 1527.78]);
    expect(first[0]!.description).toBe("Lavadora 10/25 new (4 un) · rateio 1/24 · pedido 200800000");
    // Relido: nada novo.
    expect(rateioEntries(orders, batata, first)).toHaveLength(0);
    // Lavadora lançada à mão no mês não muda nada: todo pedido recebe, com a data do pedido.
    const manual = rateioEntries(orders, batata, [{ description: "4 Lavadoras Frias, 1 Quente e 1 Extreme", entry_date: "2026-08-01" }]);
    expect(manual).toHaveLength(24 * 3);
    expect(manual[0]).toMatchObject({ entry_date: "2026-08-01", description: expect.stringContaining("rateio 1/24") });
    // Com os 5 primeiros já lançados, os próximos continuam a numeração.
    expect(rateioEntries(orders, batata, first.slice(0, 15))[0]!.description).toContain("rateio 6/24");
    const yok = TC_RATEIO.find((c) => c.product === "EXTRUSADOS")!.items;
    expect(rateioEntries(orders.slice(0, 1), yok, []).map((e) => e.amount)).toEqual([1500, 675]);
  });
});
