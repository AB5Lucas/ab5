import { describe, expect, it } from "vitest";
import { consumption, isBelowMin, kindFromText, lastMonths, matches, parseNumberBR, stockRowFromSheet, stockValue, warehouseLayout } from "./almoxarifado-stock";
import { catalogRowFromSheet } from "./almoxarifado-catalog";

describe("estoque do almoxarifado", () => {
  it("números no formato brasileiro", () => {
    expect(parseNumberBR("1.234,56")).toBe(1234.56);
    expect(parseNumberBR("R$ 12,00")).toBe(12);
    expect(parseNumberBR("12.5")).toBe(12.5);
    expect(parseNumberBR(7)).toBe(7);
    expect(parseNumberBR("")).toBeNaN();
  });
  it("tipo do item pelo texto", () => {
    expect(kindFromText("Ferramentas")).toBe("ferramenta");
    expect(kindFromText("Equipamento")).toBe("equipamento");
    expect(kindFromText("material de consumo")).toBe("consumo");
    expect(kindFromText("", true)).toBe("epi");
    expect(kindFromText("")).toBe("");
  });
  it("planilha de catálogo traz tipo, mínimo e custo", () => {
    expect(catalogRowFromSheet({ "Descrição": "Furadeira", Tipo: "Ferramenta", "Estoque mínimo": 2, "Custo unitário": "350,90" }))
      .toMatchObject({ name: "Furadeira", kind: "ferramenta", is_epi: false, min_qty: "2", unit_cost: "350.9" });
    expect(catalogRowFromSheet({ Nome: "Luva", CA: "123" }).kind).toBe("epi");
  });
  it("planilha de saldo inicial", () => {
    expect(stockRowFromSheet({ "Código": "F-1", "Quantidade": "1.000", "Custo": "2,5", "Localização": "a-01-2", "Mínimo": "" }))
      .toEqual({ code: "F-1", name: "", qty: 1000, unit_cost: 2.5, min_qty: null, location: "A-01-2" });
  });
  it("mínimo do almoxarifado vence o do item", () => {
    expect(isBelowMin({ qty: 3, min_qty: null }, { min_qty: 5 })).toBe(true);
    expect(isBelowMin({ qty: 3, min_qty: 2 }, { min_qty: 5 })).toBe(false);
    expect(isBelowMin({ qty: 0, min_qty: null }, null)).toBe(false);
  });
  it("valor em estoque pelo custo médio", () => {
    const items = new Map([["a", { avg_cost: 6 }], ["b", { avg_cost: 100 }]]);
    expect(stockValue([{ warehouse_id: "w", item_id: "a", qty: 10, min_qty: null, location_id: null }, { warehouse_id: "w", item_id: "b", qty: 2, min_qty: null, location_id: null }], items)).toBe(260);
  });
  it("consumo por mês e por cliente ignora transferência e caixa", () => {
    const mv = (at: string, kind: string, total: number, client_id: string | null) => ({ at, kind, total, client_id, delta: -1, work_id: null, item_id: "i", warehouse_id: "w" });
    const c = consumption([mv("2026-11-10T10:00:00Z", "saida", 50, "c1"), mv("2026-12-02T10:00:00Z", "saida", 20, "c1"), mv("2026-12-03T10:00:00Z", "perda", 30, null),
      mv("2026-12-03T10:00:00Z", "transf_saida", 999, null), mv("2026-12-03T10:00:00Z", "caixa_saida", 999, "c2")], "2026-12-01");
    expect(c.months.get("2026-11")).toBe(50);
    expect(c.months.get("2026-12")).toBe(50);
    expect(c.byClient).toEqual([["", 30], ["c1", 20]]);
  });
  it("últimos meses", () => {
    expect(lastMonths("2026-02-15", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
  it("busca por palavras sem acento", () => {
    expect(matches("Luva nitrílica PAR", "nitrilica luva")).toBe(true);
    expect(matches("Luva", "bota")).toBe(false);
  });
  it("layout 3D centraliza ruas, estantes e níveis", () => {
    const l = warehouseLayout([
      { id: "1", warehouse_id: "w", aisle: "A", bay: 1, level: 1, code: "A-01-1" },
      { id: "2", warehouse_id: "w", aisle: "B", bay: 2, level: 2, code: "B-02-2" },
    ]);
    expect(l.aisles).toEqual(["A", "B"]);
    expect(l.width).toBe(2);
    expect(l.pos.get("1")).toMatchObject({ x: -0.5, y: 0.25 });
    expect(l.pos.get("2")).toMatchObject({ x: 0.5, y: 0.75 });
    expect(l.pos.get("2")!.z).toBeGreaterThan(l.pos.get("1")!.z);
  });
});
