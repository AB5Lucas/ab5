import { describe, expect, it } from "vitest";
import { caExpired, catalogRowFromSheet } from "./almoxarifado-catalog";

describe("almoxarifado-catalog", () => {
  it("CA vencido", () => {
    expect(caExpired("2026-12-04", "2026-12-05T08:00:00Z")).toBe(true);
    expect(caExpired(null, "2026-12-05")).toBe(false);
  });
  it("linha da planilha de catálogo", () => {
    const r = catalogRowFromSheet({ "Código": 101, "Descrição": "Luva nitrílica", "Unidade": "par", "CA": "12345", "Validade CA": "31/12/2027", "Troca (dias)": 30 });
    expect(r).toMatchObject({ code: "101", name: "Luva nitrílica", unit: "PAR", is_epi: true, ca_number: "12345", ca_valid_until: "2027-12-31", replace_days: "30" });
    expect(catalogRowFromSheet({ Nome: "Parafuso", EPI: "não" }).is_epi).toBe(false);
    expect(catalogRowFromSheet({ Nome: "Avental", Tipo: "EPI", Unidade: "UNIDADE", CA: "16553,38316" })).toMatchObject({ kind: "epi", unit: "UN", ca_number: "16553, 38316" });
    expect(catalogRowFromSheet({ Nome: "Talabarte", Tipo: "EPI", CA: "-" })).toMatchObject({ kind: "epi", is_epi: true, ca_number: "" });
    expect(catalogRowFromSheet({ Nome: "Calça", Tipo: "UNIFORME", CA: "-" })).toMatchObject({ is_epi: false, category: "Uniforme", ca_number: "" });
  });
});
