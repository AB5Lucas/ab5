import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "./fetch-all";
import { resultAbsenceCheck } from "./result-labor";
import { standardHours } from "./labor-cost";
import { periodOf } from "./closing";

/**
 * Comparativo: horas apontadas × horas pagas no espelho de ponto (timesheet_mirrors), por pessoa, no período do espelho.
 * Apontado por pessoa e dia (mesma precedência de Resultados/resultHours):
 *  - folga/férias/atestado → 0;
 *  - está no RDO do dia → soma das linhas (presente: worked_hours ?? 8; ausente: 0);
 *  - escalado e alguma das obras dele teve RDO no dia sem ele → 0; escalado sem RDO → 8 h (cálculo base).
 * Divisão: dia útil sem feriado → normais até a jornada (9 h seg–qui, 8 h sex), excedente HE 60%;
 * sábado → HE 60%; domingo ou feriado nacional (holidays sem cidade) → HE 100%.
 * Pago (espelho) = Horas Normais + HE 60% + HE 100%. Diferença = pago − apontado (positivo: pagamos mais).
 */
export type HoursSplit = { normal: number; he60: number; he100: number; total: number; days: number };
export type CompareRow = {
  key: string;
  collaboratorId: string | null;
  reg: string;
  name: string;
  kind: "efetivo" | "intermitente" | "pj" | null;
  start: string;
  end: string;
  apontado: HoursSplit;
  pago: HoursSplit | null;
  diff: number | null;
};
const DEFAULT_HOURS = 8;
const zero = (): HoursSplit => ({ normal: 0, he60: 0, he100: 0, total: 0, days: 0 });
const r2 = (n: number) => Math.round(n * 100) / 100;

function eachDay(start: string, end: string, fn: (d: string) => void) {
  const d = new Date(start + "T12:00:00");
  const last = new Date(end + "T12:00:00");
  while (d <= last) { fn(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
}

export async function loadHoursCompare(month: string): Promise<{ rows: CompareRow[]; hasMirror: boolean; period: { start: string; end: string } }> {
  const p0 = periodOf(month); // fim exclusivo (dia 26) → período 26–25 inclusivo
  const endIncl = new Date(p0.end + "T12:00:00"); endIncl.setDate(endIncl.getDate() - 1);
  const period = { start: p0.start, end: endIncl.toISOString().slice(0, 10) };
  const { data: mirrorsRaw, error: mErr } = await supabase.from("timesheet_mirrors")
    .select("collaborator_id, registration_number, name, kind, period_start, period_end, normal_min, he60_min, he100_min, days_worked")
    .eq("cycle_month", month);
  if (mErr) throw mErr;
  const mirrors = mirrorsRaw ?? [];
  let from = period.start, to = period.end;
  for (const m of mirrors) {
    if (m.period_start && m.period_start < from) from = m.period_start;
    if (m.period_end && m.period_end > to) to = m.period_end;
  }

  const [people, allocs, rdoRows, rdoHeads, daysOff, vacations, leaves, hol] = await Promise.all([
    fetchAll<any>((a, b) => supabase.from("collaborators").select("id, full_name, registration_number, contract_type, status, hire_date, termination_date").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("daily_allocations").select("id, work_id, collaborator_id, daily_schedules!inner(schedule_date)")
      .gte("daily_schedules.schedule_date", from).lte("daily_schedules.schedule_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("rdo_workforce").select("id, work_id, collaborator_id, report_date, present, worked_hours")
      .gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("rdos").select("id, work_id, report_date").gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("days_off").select("collaborator_id, date, end_date").lte("date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("vacations").select("collaborator_id, start_date, end_date").lte("start_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("medical_leaves").select("collaborator_id, start_date, end_date").lte("start_date", to).order("id").range(a, b)),
    supabase.from("holidays").select("date, city").gte("date", from).lte("date", to),
  ]);
  const holidays = new Set(((hol.data ?? []) as any[]).filter((h) => !h.city).map((h) => h.date as string));
  const absent = resultAbsenceCheck({ daysOff, vacations, leaves });
  const rdoDays = new Set<string>([...rdoHeads, ...rdoRows].map((r) => `${r.work_id}|${r.report_date}`));
  const rdoByPerson = new Map<string, any[]>();
  for (const r of rdoRows) {
    if (!r.collaborator_id) continue;
    const k = `${r.collaborator_id}|${r.report_date}`;
    rdoByPerson.set(k, [...(rdoByPerson.get(k) ?? []), r]);
  }
  const allocByPerson = new Map<string, string[]>();
  for (const a of allocs) {
    const date = a.daily_schedules?.schedule_date;
    if (!date || !a.collaborator_id) continue;
    const k = `${a.collaborator_id}|${date}`;
    allocByPerson.set(k, [...(allocByPerson.get(k) ?? []), a.work_id]);
  }

  const hoursOn = (id: string, date: string): number | null => {
    const k = `${id}|${date}`;
    const rows = rdoByPerson.get(k);
    const works = allocByPerson.get(k);
    if (!rows && !works) return null;
    if (absent(id, date)) return 0;
    if (rows) return rows.reduce((s, r) => s + (r.present ? Math.max(0, Number(r.worked_hours ?? DEFAULT_HOURS)) : 0), 0);
    return works!.some((w) => rdoDays.has(`${w}|${date}`)) ? 0 : DEFAULT_HOURS;
  };
  const apontadoOf = (id: string, start: string, end: string): HoursSplit => {
    const s = zero();
    eachDay(start, end, (date) => {
      const h = hoursOn(id, date);
      if (!h) return;
      s.days += 1;
      const dow = new Date(date + "T12:00:00").getDay();
      if (dow === 0 || holidays.has(date)) s.he100 += h;
      else if (dow === 6) s.he60 += h;
      else { const std = standardHours(date); s.normal += Math.min(h, std); s.he60 += Math.max(0, h - std); }
    });
    s.total = s.normal + s.he60 + s.he100;
    return s;
  };

  const byId = new Map<string, any>(people.map((p) => [p.id, p]));
  const byReg = new Map<string, any>(people.map((p) => [String(p.registration_number ?? "").trim(), p]));
  const rows: CompareRow[] = [];
  const covered = new Set<string>();
  for (const m of mirrors) {
    const p = (m.collaborator_id && byId.get(m.collaborator_id)) || byReg.get(String(m.registration_number).trim()) || null;
    const start = m.period_start ?? period.start, end = m.period_end ?? period.end;
    const pago: HoursSplit = { normal: r2(m.normal_min / 60), he60: r2(m.he60_min / 60), he100: r2(m.he100_min / 60), total: 0, days: m.days_worked };
    pago.total = r2(pago.normal + pago.he60 + pago.he100);
    const apontado = p ? apontadoOf(p.id, start, end) : zero();
    if (p) covered.add(p.id);
    rows.push({ key: `${m.registration_number}|${start}`, collaboratorId: p?.id ?? null, reg: m.registration_number, name: p?.full_name ?? m.name,
      kind: (m.kind as CompareRow["kind"]) ?? p?.contract_type ?? null, start, end, apontado, pago, diff: r2(pago.total - apontado.total) });
  }
  // Quem tem horas apontadas no ciclo mas não está em nenhum espelho importado (PJ, espelho ainda não importado, matrícula diferente).
  const ids = new Set<string>([...rdoByPerson.keys(), ...allocByPerson.keys()].map((k) => k.split("|")[0]!));
  for (const id of ids) {
    if (covered.has(id)) continue;
    const p = byId.get(id);
    if (!p) continue;
    const apontado = apontadoOf(id, period.start, period.end);
    if (!apontado.total) continue;
    rows.push({ key: `${p.registration_number}|${id}`, collaboratorId: id, reg: p.registration_number, name: p.full_name, kind: p.contract_type ?? null,
      start: period.start, end: period.end, apontado, pago: null, diff: null });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return { rows, hasMirror: mirrors.length > 0, period };
}

/** Totais para o gráfico (só linhas com espelho entram no "pago"; o apontado soma todos os que têm espelho quando há espelho). */
export function compareTotals(rows: CompareRow[], hasMirror: boolean) {
  const base = hasMirror ? rows.filter((r) => r.pago) : rows;
  const sum = (f: (r: CompareRow) => number) => r2(base.reduce((s, r) => s + f(r), 0));
  return {
    apontado: { normal: sum((r) => r.apontado.normal), he60: sum((r) => r.apontado.he60), he100: sum((r) => r.apontado.he100), total: sum((r) => r.apontado.total) },
    pago: hasMirror ? { normal: sum((r) => r.pago!.normal), he60: sum((r) => r.pago!.he60), he100: sum((r) => r.pago!.he100), total: sum((r) => r.pago!.total) } : null,
    people: base.length,
  };
}
