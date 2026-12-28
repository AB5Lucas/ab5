import { describe, expect, it } from "vitest";
import { summarizeStaffing, type StaffingDemand } from "@/lib/staffing-demand";

const W = "w1";
const d = (shift: "dia" | "noite", role: string, order: number, pattern: string, quantity: number): StaffingDemand => ({
  work_id: W, shift, role, role_order: order, position_pattern: pattern, quantity,
});

const PARADA: StaffingDemand[] = [
  d("dia", "Coordenador", 1, "^(coordenador|supervisor|encarregado)", 1),
  d("dia", "Líder", 2, "^l[ií]der", 1),
  d("dia", "TST", 3, "seguran", 2),
  d("dia", "Montador", 4, "^montador", 18),
  d("noite", "Líder", 2, "^l[ií]der", 1),
  d("noite", "TST", 3, "seguran", 2),
  d("noite", "Montador", 4, "^montador", 6),
];

describe("summarizeStaffing", () => {
  it("soma dia + noite por função, na ordem das funções", () => {
    const s = summarizeStaffing(PARADA, []);
    expect(s.map((r) => [r.role, r.day, r.night, r.total, r.missing])).toEqual([
      ["Coordenador", 1, 0, 1, 1],
      ["Líder", 1, 1, 2, 2],
      ["TST", 2, 2, 4, 4],
      ["Montador", 18, 6, 24, 24],
    ]);
  });

  it("conta os escalados pelo nome do cargo, sem diferenciar maiúsculas nem acento do líder", () => {
    const s = summarizeStaffing(PARADA, [
      "Encarregado de Montagem de Andaime N4",
      "Lider de Montagem de Andaime N4",
      "Tecnico de Seguranca do Trabalho N3",
      "Montador de Andaime N2",
      "MONTADOR DE ANDAIME N1",
      "Pintor Industrial N2",
      null,
    ]);
    const by = Object.fromEntries(s.map((r) => [r.role, [r.allocated, r.missing]]));
    expect(by).toEqual({ Coordenador: [1, 0], Líder: [1, 1], TST: [1, 3], Montador: [2, 22] });
  });

  it("não falha com padrão inválido e não conta ninguém nele", () => {
    const s = summarizeStaffing([d("dia", "X", 1, "([", 2)], ["([ qualquer"]);
    expect(s).toEqual([{ role: "X", day: 2, night: 0, total: 2, allocated: 0, missing: 2 }]);
  });
});
