import { plannedHours } from "./labor-cost";

export type ResultAbsences = {
  daysOff?: { collaborator_id: string; date: string; end_date: string | null }[];
  vacations?: { collaborator_id: string; start_date: string; end_date: string | null }[];
  leaves?: { collaborator_id: string; start_date: string; end_date: string | null }[];
  noVtRows?: { collaborator_id: string; daily_schedules?: { schedule_date: string } | null }[];
};

/** Registered absence ranges are inclusive; a single-day folga has no end date. */
export function resultAbsenceCheck(raw: ResultAbsences) {
  const ranges = new Map<string, { start: string; end: string }[]>();
  const add = (id: string, start: string, end: string | null) => {
    const list = ranges.get(id) ?? [];
    list.push({ start, end: end ?? start });
    ranges.set(id, list);
  };
  for (const r of raw.daysOff ?? []) add(r.collaborator_id, r.date, r.end_date);
  for (const r of [...(raw.vacations ?? []), ...(raw.leaves ?? [])]) add(r.collaborator_id, r.start_date, r.end_date);
  for (const r of raw.noVtRows ?? []) {
    const date = r.daily_schedules?.schedule_date;
    if (date) add(r.collaborator_id, date, date);
  }
  return (id: string, date: string) => (ranges.get(id) ?? []).some((r) => r.start <= date && date <= r.end);
}

/** Escalado sem RDO nenhum no dia = horas padrão da data (plannedHours).
 * Absences never create worked days; otherwise preserve the four RDO precedence cases. */
export function resultHours(row: any, hasWorkRdo: boolean, hasOtherClientRdo = false, absent = false, date?: string): number {
  if (absent) return 0;
  if (row) return row.present ? Math.max(0, Number(row.worked_hours ?? 8)) : 0;
  return hasOtherClientRdo || hasWorkRdo ? 0 : date ? plannedHours(date) : 8;
}

export function marginPercent(margin: number, revenue: number): number | null {
  return revenue > 0 ? (margin / revenue) * 100 : null;
}

/** Keep the existing arithmetic mean, but never manufacture a percentage for an undefined denominator. */
export function meanMarginPercent(values: (number | null)[], margin: number): number | null {
  if (!values.length || values.some((v) => v === null)) return null;
  const average = values.reduce<number>((s, v) => s + (v ?? 0), 0) / values.length;
  return margin < 0 && average >= 0 ? null : average;
}

export function supportDailyWeights(allocs: any[], rdos: any[], headers: any[], supportIds: Set<string>, otherClientRdos: any[] = [], absent: (id: string, date: string) => boolean = () => false) {
  const days = new Set<string>([...headers, ...rdos].map((r) => `${r.work_id}|${String(r.report_date).slice(0, 10)}`));
  const elsewhere = new Set<string>(otherClientRdos.map((r) => `${r.collaborator_id}|${r.report_date}`));
  const byPerson = new Map<string, any>(rdos.map((r) => [`${r.collaborator_id}|${r.report_date}`, r]));
  const weights = new Map<string, Map<string, number>>();
  const seen = new Set<string>();
  const allocated = new Set<string>();
  const add = (wid: string, date: string, h: number) => {
    if (!wid || h <= 0) return;
    const m = weights.get(date) ?? new Map<string, number>();
    m.set(wid, (m.get(wid) ?? 0) + h);
    weights.set(date, m);
  };
  for (const a of allocs) {
    const dt = a.daily_schedules?.schedule_date;
    if (!dt || !a.collaborator_id) continue;
    const key = `${a.collaborator_id}|${dt}`;
    allocated.add(key);
    if (supportIds.has(a.collaborator_id) || seen.has(key)) continue;
    seen.add(key);
    const rdo = byPerson.get(key);
    add(rdo?.work_id ?? a.work_id, dt, resultHours(rdo, days.has(`${a.work_id}|${dt}`), elsewhere.has(key), absent(a.collaborator_id, dt), dt));
  }
  // Unscheduled people explicitly present in an RDO are valid activity weights, not extra costs.
  for (const r of rdos) {
    const key = `${r.collaborator_id}|${r.report_date}`;
    if (!r.collaborator_id || allocated.has(key) || supportIds.has(r.collaborator_id) || seen.has(key)) continue;
    seen.add(key);
    add(r.work_id, r.report_date, resultHours(r, true, false, absent(r.collaborator_id, r.report_date)));
  }
  return weights;
}

const MONTH_WEIGHTS = new WeakMap<Map<string, Map<string, number>>, Map<string, Map<string, number>>>();
const sumOf = (m: Map<string, number> | undefined) => [...(m?.values() ?? [])].reduce((s, h) => s + h, 0);
/**
 * Base do rateio do apoio num dia: as horas dos outros nesse dia; dia sem horas de mais ninguém (ex.: o apoio
 * trabalha de segunda a sexta e a equipe no fim de semana) = as horas do mês inteiro (horas trabalhadas no período).
 * Mês ainda sem horas de outros = as do mês anterior. Sem nenhuma, undefined (o custo fica no serviço da escalação).
 */
export function supportWeightsFor(weights: Map<string, Map<string, number>>, date: string): Map<string, number> | undefined {
  const day = weights.get(date);
  if (sumOf(day) > 0) return day;
  let months = MONTH_WEIGHTS.get(weights);
  if (!months) {
    months = new Map();
    for (const [d, m] of weights) {
      const ym = String(d).slice(0, 7);
      const acc = months.get(ym) ?? new Map<string, number>();
      for (const [wid, h] of m) acc.set(wid, (acc.get(wid) ?? 0) + h);
      months.set(ym, acc);
    }
    MONTH_WEIGHTS.set(weights, months);
  }
  const ym = String(date).slice(0, 7);
  const month = months.get(ym);
  if (sumOf(month) > 0) return month;
  // Mês ainda sem horas de mais ninguém (ex.: começo do mês, equipe só no fim de semana): usa o mês anterior.
  const [y, mo] = ym.split("-").map(Number) as [number, number];
  const prev = months.get(mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`);
  return sumOf(prev) > 0 ? prev : undefined;
}

export function supportShare(weights: Map<string, Map<string, number>>, date: string, sourceWork: string, selected: Set<string>): number {
  const m = supportWeightsFor(weights, date);
  const total = sumOf(m);
  if (!total) return selected.has(sourceWork) ? 1 : 0;
  return [...(m?.entries() ?? [])].reduce((s, [wid, h]) => s + (selected.has(wid) ? h : 0), 0) / total;
}
/**
 * Linha do RDO por pessoa/dia (`colaborador|data`). Sem divisão: a última linha, como sempre foi. Dia dividido entre
 * serviços do cliente (alguma linha com split_from_id): uma linha só com as horas somadas, entrada do primeiro trecho,
 * saída do último e `parts` = horas por serviço (base do rateio do custo do dia).
 */
export function rdoByPersonDay(rows: any[]): Map<string, any> {
  const groups = new Map<string, any[]>();
  for (const r of rows) {
    if (!r?.collaborator_id) continue;
    const k = `${r.collaborator_id}|${r.report_date}`;
    const list = groups.get(k);
    if (list) list.push(r); else groups.set(k, [r]);
  }
  const out = new Map<string, any>();
  for (const [k, list] of groups) {
    const last = list[list.length - 1];
    if (list.length < 2 || !list.some((r) => r.split_from_id)) { out.set(k, last); continue; }
    // Uma linha por serviço (a mesma linha pode vir do RDO do serviço e dos RDOs do cliente).
    const byWork = new Map<string, any>();
    for (const r of list) byWork.set(r.work_id, r);
    const parts = [...byWork.values()];
    if (parts.length < 2) { out.set(k, last); continue; }
    const present = parts.filter((r) => r.present);
    const hours = new Map<string, number>(parts.map((r) => [r.work_id, r.present ? Math.max(0, Number(r.worked_hours ?? 0)) : 0]));
    const t = (x: any) => String(x ?? "");
    const byEntry = [...present].sort((a, b) => t(a.entry_time).localeCompare(t(b.entry_time)));
    const first = byEntry[0] ?? parts[0];
    const exit = present.map((r) => t(r.exit_time)).sort().pop() || first.exit_time;
    out.set(k, {
      ...first,
      present: present.length > 0,
      worked_hours: [...hours.values()].reduce((s, h) => s + h, 0),
      entry_time: first.entry_time,
      exit_time: exit,
      parts: hours,
    });
  }
  return out;
}

/** Fração do dia dividido que cabe aos serviços `ids` (horas deles / horas do dia). null = dia não dividido. */
export function splitShare(row: any, ids: Set<string>): number | null {
  const parts: Map<string, number> | undefined = row?.parts;
  if (!parts) return null;
  let total = 0;
  let mine = 0;
  for (const [w, h] of parts) { total += h; if (ids.has(w)) mine += h; }
  return total > 0 ? mine / total : 0;
}
