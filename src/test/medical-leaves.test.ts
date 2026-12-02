import { describe, expect, it } from "vitest";
import { atestadoFileName, atestadoFolder, cidDescription, matchCollaborator, syncMonths, uniqueName } from "@/lib/medical-leaves";

describe("atestados", () => {
  it("pasta do mês", () => expect(atestadoFolder("2026-12")).toBe("RH/01 DEPARTAMENTO PESSOAL/01  RELOGIO PONTO/01 ATESTADO MEDICO/2026/122026/LANÇADOS NO PONTO"));
  it("mês anterior até dia 5", () => {
    expect(syncMonths(new Date(2027, 0, 5))).toEqual(["2027-01", "2026-12"]);
    expect(syncMonths(new Date(2027, 0, 6))).toEqual(["2027-01"]);
  });
  it("nome do arquivo", () => {
    expect(atestadoFileName("1375", "MAICON DA SILVA GOMES", "2026-11-16", false, "PDF")).toBe("1375 Maicon Gomes 16.11.pdf");
    expect(atestadoFileName("2115", "Henrique Souza", "2026-11-23", true, "jpeg")).toBe("2115 Henrique Souza 23.11 (Dec. de horas).jpeg");
  });
  it("nome repetido ganha (2)", () => expect(uniqueName("a 1.pdf", new Set(["a 1.pdf"]))).toBe("a 1 (2).pdf"));
  it("CID completo e 3 caracteres", () => {
    const t = new Map([["M545", "Dor lombar baixa"], ["J06", "Infecção aguda"]]);
    expect(cidDescription("m54.5", t)).toBe("Dor lombar baixa");
    expect(cidDescription("J06.9", t)).toBe("Infecção aguda");
  });
  it("casamento por matrícula, nome e ambiguidade", () => {
    const l = [
      { id: "1", full_name: "Maicon da Silva Gomes", social_name: null, registration_number: "1375", status: "active" },
      { id: "2", full_name: "José Souza", social_name: null, registration_number: "10", status: "active" },
      { id: "3", full_name: "José Pereira Souza", social_name: null, registration_number: "11", status: "active" },
    ];
    expect(matchCollaborator("x", l, "1375").match?.id).toBe("1");
    expect(matchCollaborator("MAICON GOMES", l).match?.id).toBe("1");
    expect(matchCollaborator("Jose Souza", l).match?.id).toBe("2");
    expect(matchCollaborator("Jose", l).match).toBeNull();
  });
});
