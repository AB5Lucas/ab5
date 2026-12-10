import { describe, expect, it } from "vitest";
import { rdoByPersonDay, splitShare, resultHours } from "./result-labor";

const row = (work_id: string, entry: string, exit: string, h: number, split_from_id: string | null = null) =>
  ({ work_id, collaborator_id: "p", report_date: "2026-12-10", present: true, entry_time: entry, exit_time: exit, worked_hours: h, split_from_id });

describe("dia dividido entre serviços (RDO)", () => {
  it("soma os trechos, mantém o dia todo e rateia pelas horas", () => {
    const a = row("A", "07:00:00", "12:00:00", 5);
    const b = row("B", "13:00:00", "17:00:00", 4, "rowA");
    // A mesma linha pode vir duas vezes (RDO do serviço + RDOs do cliente).
    const m = rdoByPersonDay([a, b, a]);
    const r = m.get("p|2026-12-10");
    expect(resultHours(r, true)).toBe(9);
    expect(r.entry_time).toBe("07:00:00");
    expect(r.exit_time).toBe("17:00:00");
    expect(splitShare(r, new Set(["A"]))).toBeCloseTo(5 / 9);
    expect(splitShare(r, new Set(["B"]))).toBeCloseTo(4 / 9);
    expect(splitShare(r, new Set(["A", "B"]))).toBe(1);
  });
  it("faixa no meio do dia: o principal mantém entrada e saída, o dia todo vem dele", () => {
    const a = row("A", "07:00:00", "17:00:00", 7);
    const b = row("B", "09:00:00", "11:00:00", 2, "rowA");
    const r = rdoByPersonDay([a, b]).get("p|2026-12-10");
    expect(resultHours(r, true)).toBe(9);
    expect(r.entry_time).toBe("07:00:00");
    expect(r.exit_time).toBe("17:00:00");
    expect(splitShare(r, new Set(["B"]))).toBeCloseTo(2 / 9);
  });
  it("sem divisão continua valendo a última linha", () => {
    const m = rdoByPersonDay([row("A", "07:00:00", "17:00:00", 9), row("B", "07:00:00", "17:00:00", 8)]);
    const r = m.get("p|2026-12-10");
    expect(r.work_id).toBe("B");
    expect(splitShare(r, new Set(["A"]))).toBeNull();
  });
});
