import { describe, expect, it } from "vitest";
import { resultHours, resultAbsenceCheck, marginPercent, supportDailyWeights, supportShare, meanMarginPercent } from "./result-labor";
import { plannedHours } from "./labor-cost";
import { buildBase, sliceResultRaw } from "./results-engine";

const empty = { allocs: [], sibAllocs: [], sibRdo: [], rdoWf: [], entries: [], progress: [], people: [], vs: [], client: {}, workVt: [], workTravelRows: [], noVtRows: [], leaves: [], vtRules: [], dbRules: [], tbRules: [], cityDist: [], integAppts: [], integBoxes: [], monthlyIds: [], nightIds: [], siblingCount: 2 };
const alloc = (id: string, work_id: string, date = "2026-10-27") => ({ collaborator_id: id, work_id, schedule_id: date, daily_schedules: { schedule_date: date }, vt_override: true, travel_bonus_override: true });
const works = [{ id: "a", monthly_enabled: true, orders: [{ date: "2026-10-01", value: 10000 }] }, { id: "b", monthly_enabled: true, orders: [{ date: "2026-10-01", value: 10000 }] }];
const calc = (raw: any, id = "a") => buildBase(works.find((w) => w.id === id), sliceResultRaw(raw, id), "2026-10", "2026-10", { isAll: false, workIds: [id], holidays: [], allWorks: works });
describe("escala sem linha no RDO existente", () => {
  it("Marcelo em 27–30/10: remove 35h (9+9+9+8) e respectivos custos/VT/prêmio", () => {
    const allocs = [27, 28, 29, 30].map((d) => alloc("marcelo", "a", `2026-10-${d}`));
    const raw = { ...empty, allocs, sibAllocs: allocs, people: [{ id: "marcelo", full_name: "Marcelo", salary: 10 }], clientRdos: allocs.map((a) => ({ work_id: "a", report_date: a.daily_schedules.schedule_date })), vtRules: [{ amount: 5, applies_to_collaborators: true }], tbRules: [{ bonus_amount: 25, minimum_distance: 0, maximum_distance: null }] };
    const b = calc(raw);
    expect(b?.tot.labor).toBe(0);
    expect(b?.vtTotal).toBe(0);
    expect(b?.travelTotal).toBe(0);
    expect(b?.missingRdo.reduce((s, r) => s + r.removedHours, 0)).toBe(35);
    expect(b?.missingRdo.reduce((s, r) => s + r.removedCost, 0)).toBe(910);
  });
  it("serviço sem RDO mantém as horas padrão (9 h na terça), MO, VT e prêmio mesmo com RDO de serviço irmão", () => {
    const a = alloc("p", "a");
    const b = calc({ ...empty, allocs: [a], sibAllocs: [a], clientRdos: [{ work_id: "b", report_date: "2026-10-27" }], people: [{ id: "p", salary: 10 }], vtRules: [{ amount: 5, applies_to_collaborators: true }], tbRules: [{ bonus_amount: 25, minimum_distance: 0, maximum_distance: null }] });
    expect(b?.laborRows[0]?.hours).toBe(9); expect(b?.tot.labor).toBe(198); expect(b?.vtTotal).toBe(5); expect(b?.travelTotal).toBe(25); expect(b?.missingRdo).toHaveLength(0);
  });
  it("RDO de outro cliente zera MO/VT/prêmio aqui sem alerta de ausência no próprio serviço", () => {
    const a = alloc("p", "a");
    const b = calc({ ...empty, allocs: [a], sibAllocs: [a], otherClientRdos: [{ work_id: "outro", collaborator_id: "p", report_date: "2026-10-27" }], people: [{ id: "p", salary: 10 }], vtRules: [{ amount: 5, applies_to_collaborators: true }], tbRules: [{ bonus_amount: 25, minimum_distance: 0, maximum_distance: null }] });
    expect(b?.tot.labor).toBe(0); expect(b?.vtTotal).toBe(0); expect(b?.travelTotal).toBe(0); expect(b?.missingRdo).toHaveLength(0);
  });
  it("linha presente em RDO de serviço irmão prevalece", () => {
    const a = alloc("p", "a");
    expect(calc({ ...empty, allocs: [a], sibAllocs: [a], people: [{ id: "p", salary: 10 }], otherClientRdos: [{ work_id: "outro", collaborator_id: "p", report_date: "2026-10-27" }], sibRdo: [{ work_id: "b", collaborator_id: "p", report_date: "2026-10-27", present: true, worked_hours: 6 }] })?.tot.labor).toBe(132);
  });
});
describe("margem sem receita", () => {
  it("custo de 100 sem receita mantém −100 e percentual indefinido", () => {
    const w = { id: "a", monthly_enabled: true, orders: [] };
    const b = buildBase(w, { ...empty, entries: [{ work_id: "a", category: "materiais", amount: 100, entry_date: "2026-10-27" }] }, "2026-10", "2026-10", { isAll: false, workIds: ["a"], holidays: [], allWorks: [w] });
    expect(b?.last?.margin).toBe(-100); expect(b?.last?.marginPct).toBeNull();
  });
  it("margem negativa nunca fica positiva nem vira zero na média", () => { expect(marginPercent(-100, 1000)).toBe(-10); expect(meanMarginPercent([50, -10], -100)).toBeNull(); expect(marginPercent(0, 1000)).toBe(0); });
});
describe("ausências cadastradas não são trabalho nem pendência de RDO", () => {
  const base = () => {
    const a = alloc("cristiano", "a");
    return { ...empty, allocs: [a], sibAllocs: [a], people: [{ id: "cristiano", salary: 10 }], vtRules: [{ amount: 5, applies_to_collaborators: true }], tbRules: [{ bonus_amount: 25, minimum_distance: 0, maximum_distance: null }] };
  };
  it.each([
    ["folga de um dia", { daysOff: [{ collaborator_id: "cristiano", date: "2026-10-27", end_date: null }] }],
    ["férias no último dia", { vacations: [{ collaborator_id: "cristiano", start_date: "2026-10-01", end_date: "2026-10-27" }] }],
    ["afastamento no primeiro dia", { leaves: [{ collaborator_id: "cristiano", start_date: "2026-10-27", end_date: "2026-10-31" }] }],
    ["quadro de folga", { noVtRows: [{ collaborator_id: "cristiano", schedule_id: "2026-10-27", daily_schedules: { schedule_date: "2026-10-27" } }] }],
  ])("%s zera horas, dias, MO, VT e viagem sem alerta", (_name, absence) => {
    const b = calc({ ...base(), ...absence });
    expect(b?.laborRows).toHaveLength(0);
    expect(b?.days).toBe(0);
    expect(b?.tot.labor).toBe(0);
    expect(b?.vtTotal).toBe(0);
    expect(b?.travelTotal).toBe(0);
    expect(b?.missingRdo).toHaveLength(0);
  });
  it("folga suprime alerta mesmo com RDO do próprio serviço e não cobra RDO conflitante", () => {
    const raw = { ...base(), daysOff: [{ collaborator_id: "cristiano", date: "2026-10-27", end_date: null }], clientRdos: [{ work_id: "a", report_date: "2026-10-27" }] };
    expect(calc(raw)?.missingRdo).toHaveLength(0);
    expect(calc({ ...raw, rdoWf: [{ work_id: "a", collaborator_id: "cristiano", report_date: "2026-10-27", present: true, worked_hours: 8 }] })?.tot.labor).toBe(0);
  });
  it("fora do intervalo mantém as horas padrão e custo, sem vazar para outro colaborador", () => {
    const absence = { daysOff: [{ collaborator_id: "cristiano", date: "2026-10-26", end_date: null }] };
    expect(calc({ ...base(), ...absence })?.tot.labor).toBe(198);
    const absent = resultAbsenceCheck(absence);
    expect(absent("outro", "2026-10-26")).toBe(false);
  });
  it("pessoa de folga não participa dos pesos nem recebe apoio no seu serviço", () => {
    const allocations = [alloc("support", "a"), alloc("cristiano", "a"), alloc("p2", "b")];
    const raw = { ...base(), allocs: allocations, sibAllocs: allocations, supportIds: ["support"], people: [{ id: "support", salary: 10 }, { id: "cristiano", salary: 10 }, { id: "p2", salary: 0 }], daysOff: [{ collaborator_id: "cristiano", date: "2026-10-27", end_date: null }] };
    expect(calc(raw, "a")?.tot.labor).toBe(0);
    expect(calc(raw, "b")?.tot.labor).toBe(198);
  });
  it("folga também bloqueia custos de integração agendada e prêmio motorista", () => {
    const raw = { ...base(), daysOff: [{ collaborator_id: "cristiano", date: "2026-10-27", end_date: null }], integAppts: [{ collaborator_id: "cristiano", scheduled_date: "2026-10-27" }], vs: [{ driver_id: "cristiano", driver_bonus: true, work_id: "a", schedule_date: "2026-10-27", km: 0 }], dbRules: [{ amount: 25, minimum_distance: 0, maximum_distance: null }] };
    expect(calc(raw)?.tot.labor).toBe(0);
    expect(calc(raw)?.driverTotal).toBe(0);
    expect(calc(raw)?.travelTotal).toBe(0);
  });
});
describe("apoio diário incluindo mensais", () => {
  it("distribui MO, VT e viagem 75/25 pelas horas dos demais e preserva total", () => {
    const allocs = [alloc("support", "a"), alloc("p1", "a"), alloc("p2", "b")];
    const rdos = [{ collaborator_id: "support", work_id: "a", report_date: "2026-10-27", present: true, worked_hours: 8 }, { collaborator_id: "p1", work_id: "a", report_date: "2026-10-27", present: true, worked_hours: 6 }, { collaborator_id: "p2", work_id: "b", report_date: "2026-10-27", present: true, worked_hours: 2 }];
    const raw = { ...empty, allocs, sibAllocs: allocs, rdoWf: rdos, sibRdo: rdos, supportIds: ["support"], people: [{ id: "support", salary: 10 }, { id: "p1", salary: 0 }, { id: "p2", salary: 0 }], vtRules: [{ amount: 4, applies_to_collaborators: true }], tbRules: [{ bonus_amount: 20, minimum_distance: 0, maximum_distance: null }] };
    const a = calc(raw, "a"), b = calc(raw, "b");
    expect(a?.tot.labor).toBeCloseTo(132, 6); expect(b?.tot.labor).toBeCloseTo(44, 6); expect((a?.tot.labor ?? 0) + (b?.tot.labor ?? 0)).toBeCloseTo(176, 6);
    expect(a?.vtTotal).toBe(7); expect(b?.vtTotal).toBe(5);
    expect(a?.travelTotal).toBe(35); expect(b?.travelTotal).toBe(25);
  });
  it("sem RDO usa 8h de escalação, nunca exclui mensais; dia único recebe 100%", () => {
    const m = supportDailyWeights([alloc("s", "a"), alloc("p", "b")], [], [], new Set(["s"]));
    expect(supportShare(m, "2026-10-27", "a", new Set(["b"]))).toBe(1);
    expect(supportShare(m, "2026-10-27", "a", new Set(["a"]))).toBe(0);
  });
  it("sem base conserva o destino da escalação", () => expect(supportShare(new Map(), "2026-10-27", "a", new Set(["a"]))).toBe(1));
  it("usa o serviço registrado no RDO como peso e mantém marcação de viagem do serviço de origem ao fatiar lotes", () => {
    const allocations = [alloc("s", "a"), alloc("p", "a")];
    const rdos = [{ collaborator_id: "p", work_id: "b", report_date: "2026-10-27", present: true, worked_hours: 6 }, { collaborator_id: "s", work_id: "a", report_date: "2026-10-27", present: true, worked_hours: 8 }];
    const weights = supportDailyWeights(allocations, rdos, [], new Set(["s"]));
    expect(supportShare(weights, "2026-10-27", "a", new Set(["b"]))).toBe(1);
    const raw = { ...empty, allocs: allocations.map((a) => ({ ...a, travel_bonus_override: null })), sibAllocs: allocations.map((a) => ({ ...a, travel_bonus_override: null })), sibRdo: rdos, supportIds: ["s"], workTravelRows: [{ work_id: "a", schedule_id: "2026-10-27", pays_bonus: false }], people: [{ id: "s", salary: 10 }, { id: "p", salary: 0 }], tbRules: [{ bonus_amount: 20, minimum_distance: 0, maximum_distance: null }] };
    expect(calc(raw, "b")?.travelTotal).toBe(0);
  });
  it("dias com pesos invertidos usam proporções diárias e não a média mensal", () => {
    const allocations = [alloc("p1", "a"), alloc("p2", "b"), alloc("p1", "a", "2026-10-28"), alloc("p2", "b", "2026-10-28")];
    const rdos = allocations.map((a, i) => ({ collaborator_id: a.collaborator_id, work_id: a.work_id, report_date: a.daily_schedules.schedule_date, present: true, worked_hours: [6, 2, 2, 6][i] }));
    const weights = supportDailyWeights(allocations, rdos, [], new Set());
    expect(supportShare(weights, "2026-10-27", "a", new Set(["a"]))).toBe(0.75);
    expect(supportShare(weights, "2026-10-28", "a", new Set(["a"]))).toBe(0.25);
  });
  it("apoio em dia sem horas de outros usa as horas do mês (Três Corações: apoio seg–sex, equipe no fim de semana)", () => {
    const allocations = [alloc("s", "y", "2026-11-03"), alloc("p1", "b", "2026-11-01"), alloc("p2", "b", "2026-11-08"), alloc("p3", "c", "2026-10-31")];
    const weights = supportDailyWeights(allocations, [], [], new Set(["s"]));
    expect(supportShare(weights, "2026-11-03", "y", new Set(["b"]))).toBe(1);
    expect(supportShare(weights, "2026-11-03", "y", new Set(["y"]))).toBe(0);
    expect(supportShare(weights, "2026-11-03", "y", new Set(["c"]))).toBe(0);
    // Mês ainda sem horas de outros: usa o mês anterior (dezembro segue novembro).
    expect(supportShare(weights, "2026-12-01", "y", new Set(["b"]))).toBe(1);
    // Nem o mês anterior tem horas: fica no serviço da escalação.
    expect(supportShare(weights, "2027-02-01", "y", new Set(["y"]))).toBe(1);
  });
});describe("horas do espelho de ponto no custo", () => {
  it("dia com espelho usa as horas do espelho no lugar das do RDO; sem espelho segue o RDO", () => {
    const a = alloc("p", "a");
    const rdo = [{ work_id: "a", collaborator_id: "p", report_date: "2026-10-27", present: true, worked_hours: 9 }];
    const base = { ...empty, allocs: [a], sibAllocs: [a], rdoWf: rdo, people: [{ id: "p", salary: 10 }] };
    expect(calc(base)?.laborRows[0]?.hours).toBe(9);
    const withMirror = calc({ ...base, mirrorDays: [{ collaborator_id: "p", work_date: "2026-10-27", minutes: 527 }] });
    expect(withMirror?.laborRows[0]?.hours).toBeCloseTo(527 / 60, 5);
  });
  it("espelho não cria horas em dia que o RDO zera (ausente)", () => {
    const a = alloc("p", "a");
    const rdo = [{ work_id: "a", collaborator_id: "p", report_date: "2026-10-27", present: false, worked_hours: 0 }];
    const b = calc({ ...empty, allocs: [a], sibAllocs: [a], rdoWf: rdo, people: [{ id: "p", salary: 10 }], mirrorDays: [{ collaborator_id: "p", work_date: "2026-10-27", minutes: 540 }] });
    expect(b?.tot.labor).toBe(0);
  });
});
describe("folha real (custo real/h importado, 0357)", () => {
  it("no mês com folha, a MO do CLT é horas equivalentes × custo real/h (sem o × 2,6); PJ e outros meses seguem a regra antiga", () => {
    const a = alloc("p", "a");
    const raw = { ...empty, allocs: [a], sibAllocs: [a], people: [{ id: "p", salary: 10, payroll_hourly: [{ ym: "2026-10", hourly_cost: 21.5 }] }] };
    const b = calc(raw);
    expect(b?.tot.labor).toBeCloseTo(9 * 21.5, 6);
    expect(b?.rows[0]?.laborClt).toBeCloseTo(9 * 21.5, 6);
    expect(b?.laborCltPersonYm.get("p|2026-10")).toBeCloseTo(9 * 21.5, 6);
    // mês sem extrato lido: provisório pelo custo real/h do último extrato da pessoa (valor hora igual) = 9 × 21,5
    expect(calc({ ...raw, people: [{ id: "p", salary: 10, payroll_hourly: [{ ym: "2026-09", hourly_cost: 21.5 }] }] })?.tot.labor).toBeCloseTo(193.5, 6);
    // sem nenhum extrato: só folha e encargos (2,20), sem o 2,6 (refeição, EPI, transporte já entram pelo valor exato)
    expect(calc({ ...raw, people: [{ id: "p", salary: 10 }] })?.tot.labor).toBe(198);
    // PJ: sem encargos e fora da MO de CLT
    const pj = calc({ ...raw, people: [{ id: "p", salary: 10, contract_type: "pj", payroll_hourly: [{ ym: "2026-10", hourly_cost: 21.5 }] }] });
    expect(pj?.tot.labor).toBe(90);
    // PJ com nota de serviço do mês nas compras (0361): a nota é a MO dele; a escala não cobra
    expect(calc({ ...raw, people: [{ id: "p", salary: 10, contract_type: "pj", pj_invoice_months: [{ ym: "2026-10" }] }] })?.tot.labor).toBe(0);
    expect(calc({ ...raw, people: [{ id: "p", salary: 10, contract_type: "pj", pj_invoice_months: [{ ym: "2026-09" }] }] })?.tot.labor).toBe(90);
    expect(pj?.rows[0]?.laborClt).toBe(0);
  });
});

import { laborYm } from "./payroll-cost";
describe("ciclo da folha 26–25", () => {
  it("dia 26 em diante é da folha do mês seguinte, só a partir de 26/09/2026", () => {
    expect(laborYm("2026-10-25")).toBe("2026-10");
    expect(laborYm("2026-10-26")).toBe("2026-11");
    expect(laborYm("2026-12-31")).toBe("2027-01");
    expect(laborYm("2026-09-26")).toBe("2026-10");
    expect(laborYm("2026-08-27")).toBe("2026-08");
  });
});

import { cycleHours, payrollRates } from "./payroll-cost";
describe("hora provisória", () => {
  it("ajusta o custo lido às horas do ciclo", () => {
    const hol = ["2026-11-02", "2026-11-20", "2026-12-08", "2026-12-24", "2026-12-25"];
    const f = payrollRates([{ id: "p", payroll_hourly: [{ ym: "2026-11", hourly_cost: 20 }] }], () => 10);
    expect(f("p", "2026-12-10", false)).toBe(20);
    expect(f("p", "2026-12-10", false, hol)).toBeCloseTo(20 * cycleHours("2026-11", hol) / cycleHours("2026-12", hol), 6);
    expect(f("p", "2026-11-10", false, hol)).toBe(20); // mês lido: valor exato
  });
});

describe("escala sem RDO custa as horas padrão, em qualquer serviço (28/12)", () => {
  const run = (w: any, raw: any, today = "2026-10-29") => buildBase(w, raw, "2026-10", "2026-10", { isAll: false, workIds: [w.id], holidays: [], allWorks: [w], today });
  const days = ["2026-10-26", "2026-10-27", "2026-10-30"].map((d) => alloc("p", "a", d)); // seg, ter e sex (futura)
  const first = { work_id: "a", collaborator_id: "p", report_date: "2026-10-26", present: true, worked_hours: 9, position_id: "f" };
  const base = { ...empty, allocs: days, sibAllocs: days, rdoWf: [first], people: [{ id: "p", salary: 10 }] };
  it("9 h de segunda a quinta e 8 h na sexta e no fim de semana", () => {
    expect(["2026-10-26", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"].map(plannedHours)).toEqual([9, 9, 8, 8, 8]);
  });
  it("HH: conta o dia sem RDO no custo e na receita (função do último RDO), sem contar dia futuro", () => {
    const b = run({ id: "a", hh_enabled: true, hh_rates: { f: 50 }, order_value: 10000, orders: [] }, base);
    expect(b?.laborRows[0]?.hours).toBe(18);
    expect(b?.last?.revenue).toBeCloseTo(18 * 50, 6);
    // RDO do dia existe e a pessoa não está nele: nem custo nem receita.
    const out = run({ id: "a", hh_enabled: true, hh_rates: { f: 50 }, order_value: 10000, orders: [] }, { ...base, clientRdos: [{ work_id: "a", report_date: "2026-10-27" }] });
    expect(out?.laborRows[0]?.hours).toBe(9);
    expect(out?.last?.revenue).toBeCloseTo(450, 6);
  });
  it("comum: conta o dia depois do último andamento", () => {
    expect(run({ id: "a", order_value: 10000, orders: [{ value: 10000 }] }, { ...base, progress: [{ work_id: "a", month: "2026-10-26", percent: 50 }] })?.laborRows[0]?.hours).toBe(18);
  });
  it("contrato: conta o mês depois do último faturamento", () => {
    expect(run({ id: "a", contract_enabled: true, contract_months: 12, order_value: 10000 }, { ...base, entries: [{ work_id: "a", category: "faturamento", amount: 100, entry_date: "2026-09-10" }] })?.laborRows[0]?.hours).toBe(18);
  });
  it("HH + Mensal: receita do HH em cada mês, pedido = HH do mês, sem depender de data no pedido", () => {
    const w = { id: "a", hh_enabled: true, monthly_enabled: true, hh_rates: { f: 50 }, order_value: 10000, orders: [{ value: 10000 }], budget_items: { bdi: 1 } };
    const prev = { ...first, report_date: "2026-09-10", worked_hours: 8 };
    const raw = { ...base, rdoWf: [prev, first] };
    const b = run(w, raw);
    expect(b?.last?.revenue).toBeCloseTo(900, 6);
    expect(b?.order).toBeCloseTo(900, 6);
    expect(b?.budget).toBeCloseTo(900 * 0.5885, 1);
    expect(run({ ...w, monthly_enabled: false }, raw)?.last?.revenue).toBeCloseTo(900, 6);
    expect(run({ ...w, monthly_enabled: false }, raw)?.order).toBe(10000);
  });
});
describe("equipe grande num só serviço (Três Corações, 30/12)", () => {
  // Outubro: dia dividido com 14 pessoas em cada serviço. Dezembro: domingo com 15 só em "a" e um dia dividido 1 a 1.
  const people = Array.from({ length: 28 }, (_, i) => ({ id: `p${i}`, full_name: `P${i}`, salary: 10 }));
  const day = (date: string, work: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => alloc(`p${from + i}`, work, date));
  const sib = [...day("2026-10-25", "a", 14), ...day("2026-10-25", "b", 14, 14), ...day("2026-12-06", "a", 15), ...day("2026-12-30", "a", 1), ...day("2026-12-30", "b", 1, 1)];
  const raw = { ...empty, allocs: sib, sibAllocs: sib, people, today: "2026-12-31" };
  const run = (from: string, until: string) => buildBase(works[0], sliceResultRaw(raw, "a"), from, until, { isAll: false, workIds: ["a"], holidays: [], allWorks: works, today: "2026-12-31" });
  it("o domingo da equipe inteira conta no serviço também quando o período é só dezembro", () => {
    const full = run("", "")!.rows.find((r: any) => r.ym === "2026-12")!.labor;
    const dec = run("2026-12", "2026-12")!.tot.labor;
    expect(full).toBeGreaterThan(0);
    expect(dec).toBeCloseTo(full, 6);
  });
});
