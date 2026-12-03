import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "./fetch-all";
import { resultAbsenceCheck } from "./result-labor";
import { standardHours } from "./labor-cost";
import { periodOf } from "./closing";

/**
 * Comparativo: horas apontadas × horas pagas no espelho de ponto, por pessoa, no período do espelho.
 * Apontado por pessoa e dia:
 *  - folga/férias/atestado no HUB → 0;
 *  - está no RDO do dia → horas do RDO (presente: worked_hours ?? jornada; ausente: 0). Em dois RDOs no mesmo dia,
 *    soma só se couber na jornada; acima disso vale o maior (a mesma pessoa lançada com o dia cheio em duas obras);
 *  - escalado e alguma das obras dele teve RDO no dia sem ele → 0; escalado sem RDO → jornada do dia
 *    (9 h seg–qui, 8 h sex; sábado/domingo/feriado 8 h).
 * Espelho dia a dia (timesheet_mirror_days). Ficam FORA da diferença, cada um no seu total:
 *  - Abonos: dia pago sem trabalho (abono, folga compensatória, atestado, ASO, declaração, aviso de demitido);
 *  e, quando a pessoa bateu ponto num dia sem escala, sem RDO e sem ausência no HUB ("sem apontamento"):
 *  - Treinamento/quadros: está num quadro da Programação no dia (ex.: TREINAMENTO ALPINISMO);
 *  - Motorista: cargo Motorista (não é escalado nem entra em RDO);
 *  - Feriado: feriado nacional (holidays sem cidade);
 *  - Fim de semana: sábado ou domingo.
 * Entram na diferença: o resto do espelho, inclusive os "dias soltos" (dia útil sem escala nem RDO, também somados à
 * parte para mostrar). Diferença = espelho comparável − apontado (positivo: pagamos mais).
 * Divisão: dia útil sem feriado → normais até a jornada, excedente HE 60%; sábado HE 60%; domingo/feriado HE 100%.
 * No espelho: Horas Normais = normais; Horas Extras = HE 60% (HE 100% no domingo/feriado); HE Feriado = HE 100%.
 * Espelho importado antes da tabela diária: usa só o resumo (sem separar abonos/sem apontamento além das horas abonadas).
 */
export type HoursSplit = { normal: number; he60: number; he100: number; total: number; days: number };
/** Horas do espelho que ficam fora da diferença, por motivo. */
export type ForaSplit = { abonos: number; quadros: number; motorista: number; feriado: number; fimSemana: number };
export const FORA_LABELS: { key: keyof ForaSplit; label: string; hint: string }[] = [
  { key: "abonos", label: "Abonos", hint: "Dias pagos sem trabalho: abono, folga compensatória, atestado, ASO, declaração, aviso de demitido" },
  { key: "quadros", label: "Treinamento", hint: "Ponto batido com a pessoa num quadro da Programação (treinamento etc.), sem escala nem RDO" },
  { key: "feriado", label: "Feriado", hint: "Ponto batido em feriado sem escala nem RDO" },
  { key: "fimSemana", label: "Fim de semana", hint: "Ponto batido no sábado ou domingo sem escala nem RDO" },
  { key: "motorista", label: "Motorista", hint: "Motorista: não é escalado nem entra em RDO" },
];
const zeroFora = (): ForaSplit => ({ abonos: 0, quadros: 0, motorista: 0, feriado: 0, fimSemana: 0 });
export const foraTotal = (f: ForaSplit) => f.abonos + f.quadros + f.motorista + f.feriado + f.fimSemana;
export type CompareRow = {
  key: string;
  collaboratorId: string | null;
  reg: string;
  name: string;
  kind: "efetivo" | "intermitente" | "pj" | null;
  start: string;
  end: string;
  apontado: HoursSplit;
  /** Espelho comparável com o apontado (sem o que fica fora; inclui os dias soltos). */
  pago: HoursSplit | null;
  /** Espelho inteiro (normais + HE 60% + HE 100%). */
  pagoTotal: number | null;
  fora: ForaSplit;
  /** Dias úteis com ponto sem escala nem RDO (entram na diferença). */
  soltos: number;
  soltosDays: number;
  diff: number | null;
  /** Dias com horas no apontado ou no espelho. A soma de diff dos dias = diff da pessoa. */
  days: CompareDay[];
};
/** O que o HUB tem da pessoa no dia: RDO, só escala, ausência (folga/férias/atestado) ou nada. */
export type HubSource = "rdo" | "escala" | "ausencia" | null;
export type CompareDay = {
  date: string;
  /** Obras do dia (RDO; sem RDO, as da escala). Vazio = sem obra. */
  works: string[];
  hub: HubSource;
  apontado: number;
  /** Horas pagas no espelho no dia (null = sem espelho com dias). */
  pago: number | null;
  /** Parte do espelho do dia que entra na diferença. */
  pagoCmp: number | null;
  fora: keyof ForaSplit | null;
  solto: boolean;
  just: string | null;
  diff: number | null;
};
const zero = (): HoursSplit => ({ normal: 0, he60: 0, he100: 0, total: 0, days: 0 });
const r2 = (n: number) => Math.round(n * 100) / 100;
const dowOf = (d: string) => new Date(d + "T12:00:00").getDay();

function eachDay(start: string, end: string, fn: (d: string) => void) {
  const d = new Date(start + "T12:00:00");
  const last = new Date(end + "T12:00:00");
  while (d <= last) { fn(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
}

export async function loadHoursCompare(month: string): Promise<{ rows: CompareRow[]; hasMirror: boolean; hasDays: boolean; period: { start: string; end: string }; workNames: Record<string, string> }> {
  const p0 = periodOf(month); // fim exclusivo (dia 26) → período 26–25 inclusivo
  const endIncl = new Date(p0.end + "T12:00:00"); endIncl.setDate(endIncl.getDate() - 1);
  const period = { start: p0.start, end: endIncl.toISOString().slice(0, 10) };
  const { data: mirrorsRaw, error: mErr } = await supabase.from("timesheet_mirrors")
    .select("id, collaborator_id, registration_number, name, kind, period_start, period_end, normal_min, he60_min, he100_min, abonadas_min, days_worked")
    .eq("cycle_month", month);
  if (mErr) throw mErr;
  const mirrors = mirrorsRaw ?? [];
  let from = period.start, to = period.end;
  for (const m of mirrors) {
    if (m.period_start && m.period_start < from) from = m.period_start;
    if (m.period_end && m.period_end > to) to = m.period_end;
  }
  const mirrorIds = mirrors.map((m) => m.id);
  const dayRows: any[] = [];
  for (let i = 0; i < mirrorIds.length; i += 100) {
    const part = mirrorIds.slice(i, i + 100);
    dayRows.push(...(await fetchAll<any>((a, b) => supabase.from("timesheet_mirror_days").select("id, mirror_id, work_date, day_kind, justification, normal_min, extra_min, holiday_min").in("mirror_id", part).order("id").range(a, b))));
  }
  const daysByMirror = new Map<string, any[]>();
  for (const d of dayRows) daysByMirror.set(d.mirror_id, [...(daysByMirror.get(d.mirror_id) ?? []), d]);

  const [people, allocs, rdoRows, rdoHeads, daysOff, vacations, leaves, hol, boxes, works] = await Promise.all([
    fetchAll<any>((a, b) => supabase.from("collaborators").select("id, full_name, registration_number, contract_type, positions(name)").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("daily_allocations").select("id, work_id, collaborator_id, daily_schedules!inner(schedule_date)")
      .gte("daily_schedules.schedule_date", from).lte("daily_schedules.schedule_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("rdo_workforce").select("id, work_id, collaborator_id, report_date, present, worked_hours")
      .gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("rdos").select("id, work_id, report_date").gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("days_off").select("collaborator_id, date, end_date").lte("date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("vacations").select("collaborator_id, start_date, end_date").lte("start_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("medical_leaves").select("collaborator_id, start_date, end_date").lte("start_date", to).order("id").range(a, b)),
    supabase.from("holidays").select("date, city").gte("date", from).lte("date", to),
    fetchAll<any>((a, b) => supabase.from("daily_status_entries").select("id, collaborator_id, daily_schedules!inner(schedule_date)")
      .gte("daily_schedules.schedule_date", from).lte("daily_schedules.schedule_date", to).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("works").select("id, name").order("id").range(a, b)),
  ]);
  const workNames: Record<string, string> = Object.fromEntries(works.map((w) => [w.id, w.name ?? ""]));
  const inBox = new Set<string>(boxes.filter((b) => b.daily_schedules?.schedule_date).map((b) => `${b.collaborator_id}|${b.daily_schedules.schedule_date}`));
  const holidays = new Set(((hol.data ?? []) as any[]).filter((h) => !h.city).map((h) => h.date as string));
  const jornada = (date: string) => { const w = dowOf(date); return w >= 1 && w <= 5 && !holidays.has(date) ? standardHours(date) : 8; };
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

  /** null = nada no HUB para a pessoa no dia (sem escala, sem RDO, sem ausência). */
  const hoursOn = (id: string, date: string): number | null => {
    const k = `${id}|${date}`;
    const rows = rdoByPerson.get(k);
    const works = allocByPerson.get(k);
    const off = absent(id, date);
    if (!rows && !works && !off) return null;
    if (off) return 0;
    const std = jornada(date);
    if (rows) {
      const hs = rows.map((r) => (r.present ? Math.max(0, Number(r.worked_hours ?? std)) : 0));
      const sum = hs.reduce((s, h) => s + h, 0);
      return hs.length > 1 && sum > std ? Math.max(...hs) : sum;
    }
    return works!.some((w) => rdoDays.has(`${w}|${date}`)) ? 0 : std;
  };
  const hubOf = (id: string, date: string): HubSource => {
    const k = `${id}|${date}`;
    return absent(id, date) ? "ausencia" : rdoByPerson.has(k) ? "rdo" : allocByPerson.has(k) ? "escala" : null;
  };
  const worksOn = (id: string, date: string): string[] => {
    const k = `${id}|${date}`;
    const rows = rdoByPerson.get(k);
    return [...new Set((rows ? rows.map((r) => r.work_id) : allocByPerson.get(k) ?? []).filter(Boolean) as string[])];
  };
  /** Dia só do apontado (sem espelho com dias). */
  const hubDay = (id: string, date: string): CompareDay | null => {
    const a = hoursOn(id, date) ?? 0;
    if (!a) return null;
    return { date, works: worksOn(id, date), hub: hubOf(id, date), apontado: r2(a), pago: null, pagoCmp: null, fora: null, solto: false, just: null, diff: null };
  };
  const addSplit = (s: HoursSplit, date: string, h: number) => {
    if (!h) return;
    s.days += 1;
    const w = dowOf(date);
    if (w === 0 || holidays.has(date)) s.he100 += h;
    else if (w === 6) s.he60 += h;
    else { const std = standardHours(date); s.normal += Math.min(h, std); s.he60 += Math.max(0, h - std); }
  };
  const fin = (s: HoursSplit) => { s.normal = r2(s.normal); s.he60 = r2(s.he60); s.he100 = r2(s.he100); s.total = r2(s.normal + s.he60 + s.he100); return s; };

  const byId = new Map<string, any>(people.map((p) => [p.id, p]));
  const byReg = new Map<string, any>(people.map((p) => [String(p.registration_number ?? "").trim(), p]));
  const rows: CompareRow[] = [];
  const covered = new Set<string>();
  for (const m of mirrors) {
    const p = (m.collaborator_id && byId.get(m.collaborator_id)) || byReg.get(String(m.registration_number).trim()) || null;
    const start = m.period_start ?? period.start, end = m.period_end ?? period.end;
    const apontado = zero();
    const pago = zero();
    const fora = zeroFora();
    let soltos = 0, soltosDays = 0;
    const isDriver = /motorista/i.test(String(p?.positions?.name ?? ""));
    const pagoTotal = r2((m.normal_min + m.he60_min + m.he100_min) / 60);
    const days = daysByMirror.get(m.id);
    if (p) covered.add(p.id);
    const dayList: CompareDay[] = [];
    if (days?.length) {
      const byDate = new Map<string, any>(days.map((d) => [d.work_date, d]));
      eachDay(start, end, (date) => {
        const d = byDate.get(date);
        const paid = d ? (d.normal_min + d.extra_min + d.holiday_min) / 60 : 0;
        const a = p ? hoursOn(p.id, date) : null;
        const push = (cmp: number, why: keyof ForaSplit | null, solto = false) => {
          if (!paid && !a) return;
          dayList.push({ date, works: p ? worksOn(p.id, date) : [], hub: p ? hubOf(p.id, date) : null, apontado: r2(a ?? 0), pago: r2(paid), pagoCmp: r2(cmp),
            fora: why, solto, just: d?.justification || null, diff: r2(cmp - (a ?? 0)) });
        };
        if (d?.day_kind === "abono") { fora.abonos += paid; addSplit(apontado, date, a ?? 0); push(0, "abonos"); return; }
        // Sem apontamento: ponto batido sem escala/RDO/ausência no HUB. Treinamento, motorista, feriado e fim de semana
        // ficam fora; dia útil solto entra na diferença.
        let solto = false;
        if (paid > 0 && a === null) {
          const w = dowOf(date);
          const why: keyof ForaSplit | null = p && inBox.has(`${p.id}|${date}`) ? "quadros" : isDriver ? "motorista"
            : holidays.has(date) ? "feriado" : w === 0 || w === 6 ? "fimSemana" : null;
          if (why) { fora[why] += paid; push(0, why); return; }
          soltos += paid; soltosDays += 1; solto = true;
        }
        push(d && paid > 0 ? paid : 0, null, solto);
        addSplit(apontado, date, a ?? 0);
        if (!d || paid <= 0) return;
        pago.days += 1;
        const w = dowOf(date);
        pago.normal += d.normal_min / 60;
        if (w === 0 || holidays.has(date)) pago.he100 += d.extra_min / 60; else pago.he60 += d.extra_min / 60;
        pago.he100 += d.holiday_min / 60;
      });
    } else {
      // Sem tabela diária: resumo do espelho menos as horas abonadas (saem das normais).
      if (p) eachDay(start, end, (date) => { addSplit(apontado, date, hoursOn(p.id, date) ?? 0); const hd = hubDay(p.id, date); if (hd) dayList.push(hd); });
      fora.abonos = m.abonadas_min / 60;
      pago.normal = Math.max(0, (m.normal_min - m.abonadas_min) / 60); pago.he60 = m.he60_min / 60; pago.he100 = m.he100_min / 60; pago.days = m.days_worked;
    }
    fin(apontado); fin(pago);
    rows.push({ key: `${m.registration_number}|${start}`, collaboratorId: p?.id ?? null, reg: m.registration_number, name: p?.full_name ?? m.name,
      kind: (m.kind as CompareRow["kind"]) ?? p?.contract_type ?? null, start, end, apontado, pago, pagoTotal,
      fora: { abonos: r2(fora.abonos), quadros: r2(fora.quadros), motorista: r2(fora.motorista), feriado: r2(fora.feriado), fimSemana: r2(fora.fimSemana) },
      soltos: r2(soltos), soltosDays, diff: r2(pago.total - apontado.total), days: dayList });
  }
  // Quem tem horas apontadas no ciclo mas não está em nenhum espelho importado (PJ, espelho ainda não importado, matrícula diferente).
  const ids = new Set<string>([...rdoByPerson.keys(), ...allocByPerson.keys()].map((k) => k.split("|")[0]!));
  for (const id of ids) {
    if (covered.has(id)) continue;
    const p = byId.get(id);
    if (!p) continue;
    const apontado = zero();
    const dayList: CompareDay[] = [];
    eachDay(period.start, period.end, (date) => { addSplit(apontado, date, hoursOn(id, date) ?? 0); const hd = hubDay(id, date); if (hd) dayList.push(hd); });
    fin(apontado);
    if (!apontado.total) continue;
    rows.push({ key: `${p.registration_number}|${id}`, collaboratorId: id, reg: p.registration_number, name: p.full_name, kind: p.contract_type ?? null,
      start: period.start, end: period.end, apontado, pago: null, pagoTotal: null, fora: zeroFora(), soltos: 0, soltosDays: 0, diff: null, days: dayList });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return { rows, hasMirror: mirrors.length > 0, hasDays: dayRows.length > 0, period, workNames };
}

/** Totais para o gráfico: com espelho, só as pessoas que têm espelho; o que fica fora (por motivo) e os dias soltos à parte. */
export function compareTotals(rows: CompareRow[], hasMirror: boolean) {
  const base = hasMirror ? rows.filter((r) => r.pago) : rows;
  const sum = (f: (r: CompareRow) => number) => r2(base.reduce((s, r) => s + f(r), 0));
  return {
    apontado: { normal: sum((r) => r.apontado.normal), he60: sum((r) => r.apontado.he60), he100: sum((r) => r.apontado.he100), total: sum((r) => r.apontado.total) },
    pago: hasMirror ? { normal: sum((r) => r.pago!.normal), he60: sum((r) => r.pago!.he60), he100: sum((r) => r.pago!.he100), total: sum((r) => r.pago!.total) } : null,
    pagoTotal: hasMirror ? sum((r) => r.pagoTotal ?? 0) : null,
    fora: { abonos: sum((r) => r.fora.abonos), quadros: sum((r) => r.fora.quadros), motorista: sum((r) => r.fora.motorista), feriado: sum((r) => r.fora.feriado), fimSemana: sum((r) => r.fora.fimSemana) } as ForaSplit,
    soltos: sum((r) => r.soltos),
    people: base.length,
  };
}

/** Por que o dia tem (ou não) diferença, em palavras. */
export function daySituation(d: CompareDay): string {
  if (d.fora === "abonos") return `Abono${d.just ? `: ${d.just}` : ""} (fora)`;
  if (d.fora) return `${FORA_LABELS.find((f) => f.key === d.fora)?.label ?? d.fora}, sem escala nem RDO (fora)`;
  if (d.pago === null) return d.hub === "escala" ? "Escalado sem RDO (conta a jornada)" : "Sem espelho";
  if (d.solto) return "Ponto sem escala nem RDO (dia solto)";
  if (!d.pago) return d.just ? `Sem horas no espelho: ${d.just}` : "Sem horas no espelho";
  if (d.hub === "ausencia") return "Ausência no HUB, ponto pago";
  if (d.hub === "escala" && !d.apontado) return "Escalado, fora do RDO da obra";
  if (d.hub === "escala") return "Escalado sem RDO (conta a jornada)";
  if (d.hub === "rdo" && !d.apontado) return "Ausente no RDO, ponto pago";
  const dd = d.diff ?? 0;
  return Math.abs(dd) < 0.05 ? "Igual" : dd > 0 ? "Espelho maior que o RDO" : "RDO maior que o espelho";
}
