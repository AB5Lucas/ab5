import { describe, expect, it } from "vitest";
import { buildBase, trainingDaysOf } from "./results-engine";
import { SIDE_WORK_ID } from "./purchase-policy";

const ap = (id: string, date: string, type = "treinamento", x: any = {}) => ({ type, collaborator_id: id, scheduled_date: date, status: "realizado", collaborators: { hire_date: "2026-01-01" }, ...x });
describe("MO dos dias de ASO e treinamento no serviço fixo do ADM", () => {
  it("escolhe só os dias que valem", () => {
    const days = trainingDaysOf([
      ap("a", "2026-12-07"), ap("a", "2026-12-07", "aso"), ap("b", "2026-12-07", "aso", { status: "cancelado" }), ap("c", "2026-12-07"),
      ap("d", "2026-12-07"), ap("d", "2026-12-07", "integracao"), ap("e", "2026-12-07", "aso", { collaborators: { hire_date: "2026-12-10" } }),
      ap("f", "2026-11-25"), ap("g", "2026-12-30", "aso", { status: "agendado" }),
    ], new Set(["c|2026-12-07"]), "2026-12-28");
    expect(days).toEqual([{ id: "a", date: "2026-12-07", kind: "treinamento" }]);
  });
  const raw = { allocs: [], sibAllocs: [], sibRdo: [], rdoWf: [], entries: [], progress: [], vs: [], client: {}, workVt: [], workTravelRows: [], noVtRows: [], leaves: [], vtRules: [], dbRules: [], tbRules: [], cityDist: [], integAppts: [], integBoxes: [], integChoices: [], driverVs: [], passengers: [],
    people: [{ id: "a", full_name: "Ana", salary: 10 }, { id: "b", full_name: "Beto", salary: 10 }], vacations: [{ collaborator_id: "b", start_date: "2026-12-01", end_date: "2026-12-20" }],
    trainingDays: [{ id: "a", date: "2026-12-07" }, { id: "a", date: "2026-12-11" }, { id: "b", date: "2026-12-07" }] };
  const run = (id: string, r: any = raw, ym = "2026-12") => { const w = { id, orders: [] }; return buildBase(w, r, ym, ym, { isAll: false, workIds: [id], holidays: [], allWorks: [w] }); };
  it("cobra a jornada do dia por colaborador, sem quem estava de férias", () => {
    const b = run(SIDE_WORK_ID);
    expect(b?.laborRows.map((l: any) => [l.name, l.days, l.hours])).toEqual([["Ana", 2, 17]]);
    expect(b?.tot.labor).toBeCloseTo(b!.laborRows[0]!.cost, 6);
    expect(b?.tot.labor).toBeGreaterThan(0);
    expect(b?.rows.find((x: any) => x.ym === "2026-12")?.laborClt).toBeCloseTo(b!.tot.labor, 6);
  });
  it("usa as horas do espelho quando existem e não entra em outro serviço nem em outro mês", () => {
    expect(run(SIDE_WORK_ID, { ...raw, mirrorDays: [{ collaborator_id: "a", work_date: "2026-12-07", minutes: 300 }] })?.laborRows[0]?.hours).toBe(13);
    expect(run("outro")?.tot.labor ?? 0).toBe(0);
    expect(run(SIDE_WORK_ID, raw, "2026-11")?.tot.labor ?? 0).toBe(0);
  });
});
