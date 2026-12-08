import { describe, expect, it } from "vitest";
import { parseTotvsSheet, rowsOf, spDate, totvsDate, totvsItem, totvsNumber, totvsQuantity, totvsRequesterMatches, totvsSanity } from "./totvs-sc";

const HEADER = ["DATA REDUZIDA", "DATA DA EMISSAO", "ANO", "MES", "DIA", "NUMERO", "ITEM", "PRODUTO", "DESCRICAO", "QUANTIDADE", "UNIDADE", "OBSERVACAO", "CENTRO CUSTO", "PEDIDO COMPRA", "ITEM PEDIDO", "SOLICITANTE"];

describe("planilha SC TOTVS", () => {
  it("lê as linhas pelo nome das colunas", () => {
    const p = parseTotvsSheet([
      HEADER,
      ["20230222", "22/02/2023", "2023", "02", "22", "000037", "0013", "AS20624", "PARAFUSO SEXTAVADO RI 1/2 X 1.1/2", "1800", "un", "ESTOQUE ATUAL = 0", "1001999", "021626", "0001", "PEDRO.PIRES"],
      ["20230222", "22/02/2023", "2023", "02", "22", "37", "1", "LV001", "LUVA", "12,4", "PAR", "", "2004999", "", "", "VITORIA BRASILINO"],
    ]);
    expect(p.missing).toEqual([]);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ numero: "000037", item: "0013", issued_on: "2023-02-22", product: "AS20624", quantity: 1800, unit: "UN", notes: "ESTOQUE ATUAL = 0", cc_code: "1001999", order_number: "021626", order_item: "0001", requester_login: "PEDRO.PIRES" });
    expect(p.rows[1]).toMatchObject({ numero: "000037", item: "0001", quantity: 12.4, notes: null, order_number: null, order_item: null });
    expect(rowsOf(p.rows, "000037").map((r) => r.item)).toEqual(["0001", "0013"]);
  });
  it("aceita colunas fora de ordem e sem acento/caixa; avisa coluna obrigatória faltando", () => {
    const p = parseTotvsSheet([["item", "Número", "Descrição", "Quantidade", "Unidade", "Centro Custo", "Pedido Compra"], [2, 448, "X", 3, "PC", "1001999", 31438]]);
    expect(p.rows[0]).toMatchObject({ numero: "000448", item: "0002", order_number: "031438" });
    expect(parseTotvsSheet([["NUMERO", "ITEM", "DESCRICAO"]]).missing).toContain("QUANTIDADE");
    expect(parseTotvsSheet([["A", "B"]]).missing.length).toBeGreaterThan(0);
  });
  it("números, datas e quantidades", () => {
    expect(totvsNumber("37")).toBe("000037");
    expect(totvsNumber("SC 000448")).toBe("000448");
    expect(totvsNumber("")).toBeNull();
    expect(totvsItem("0013")).toBe("0013");
    expect(totvsQuantity("1.800,5")).toBe(1800.5);
    expect(totvsQuantity(7)).toBe(7);
    expect(totvsDate(45000)).toBe("2023-03-15");
    expect(totvsDate("20251205")).toBe("2025-12-05");
    expect(totvsDate("5/12/2025")).toBe("2025-12-05");
    expect(spDate("2026-12-08T02:00:00Z")).toBe("2026-12-07");
  });
  it("proteção contra planilha incompleta", () => {
    expect(totvsSanity(2700, 0)).toMatch(/nenhuma/);
    expect(totvsSanity(2700, 1000)).toMatch(/metade/);
    expect(totvsSanity(2700, 2690)).toBeNull();
    expect(totvsSanity(null, 10)).toBeNull();
  });
  it("solicitante do TOTVS × nome do cadastro", () => {
    expect(totvsRequesterMatches("VITORIA.BRASILINO", "Vitória Brasilino da Silva")).toBe(true);
    expect(totvsRequesterMatches("VITORIA BRASILINO", "Vitória Brasilino")).toBe(true);
    expect(totvsRequesterMatches("HELDER.JOSE", "Vitória Brasilino")).toBe(false);
    expect(totvsRequesterMatches("", "Vitória")).toBeNull();
  });
});
