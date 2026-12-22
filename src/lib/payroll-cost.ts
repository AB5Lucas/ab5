/**
 * Custo real por hora da folha (migração 0357, payroll_hourly): importado do extrato mensal do Domínio
 * (payroll-extrato.ts). Vai embutido no select de collaborators; no mês com folha, a MO do CLT no motor de resultados
 * é horas equivalentes × esse custo (sem o × 2,6).
 *
 * Mês ainda sem extrato lido (22/12, pedido do usuário): o 2,6 da planilha Custo MDO também cobre, por média, refeição,
 * EPI/uniforme, transporte/VT, exames e PLR, que o sistema já lança pelo valor exato (compras de cada obra, escala de
 * carros, VT e prêmios por dia). Para não contar duas vezes, a MO provisória usa só folha + encargos:
 * - o custo real/h da própria pessoa (média dos 3 últimos extratos lidos), corrigido pelo valor hora de hoje;
 * - sem extrato da pessoa: valor hora × fator real da empresa no último extrato (mediana de custo real/h ÷ valor hora);
 * - sem nenhum extrato lido: valor hora × FOLHA_FACTOR (parte da folha na planilha, 2,20).
 * Antes de PAYROLL_FROM (meses fechados pelo histórico) e PJ seguem a regra antiga.
 */
import { standardHours } from "./labor-cost";

export type PayrollHourlyRow = { ym: string; hourly_cost: number | string | null };

/** Colunas para embutir no select de collaborators (PostgREST). */
export const PAYROLL_HOURLY_EMBED = "payroll_hourly(ym, hourly_cost), pj_invoice_months(ym)" as const;

/** A partir deste mês a MO dos serviços usa a folha (real ou provisória pela folha); antes, valor hora × 2,6. */
export const PAYROLL_FROM = "2026-10";
/** Parte da folha (salário, 13º, férias, INSS, FGTS) no 2,6 da planilha Custo MDO: 2,20 × o valor hora. */
export const FOLHA_FACTOR = 2.2;

/**
 * Ciclo da folha (pedido do usuário, 22/12/2026): de 26/09/2026 em diante a hora trabalhada é paga na folha do ciclo
 * de 26 a 25 (folha de outubro = 26/09 a 25/10), então o custo real/h de um dia vem da folha do ciclo dele (dia 26 em
 * diante → folha do mês seguinte). Os meses do Fechamento continuam no calendário (ver AGENTS.md).
 */
export const LABOR_CYCLE_FROM = "2026-09-26";
export function laborYm(date: string): string {
  const d = date.slice(0, 10);
  if (d < LABOR_CYCLE_FROM || Number(d.slice(8, 10)) < 26) return d.slice(0, 7);
  const [y = 0, m = 1] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
}

/** Dias úteis do ciclo da folha (26 do mês anterior a 25) → horas da jornada do sistema, sem os feriados. */
export function cycleHours(ym: string, holidays: Iterable<string> = []): number {
  const hol = new Set(holidays);
  const [y = 0, m = 1] = ym.split("-").map(Number);
  let h = 0;
  for (let t = Date.UTC(y, m - 2, 26); t <= Date.UTC(y, m - 1, 25); t += 86400000) {
    const d = new Date(t).toISOString().slice(0, 10), dow = new Date(t).getUTCDay();
    if (dow === 0 || dow === 6 || hol.has(d)) continue;
    h += standardHours(d);
  }
  return h;
}

type Person = { id: string; payroll_hourly?: PayrollHourlyRow[] | null; pj_invoice_months?: { ym: string }[] | null };
const monthLastDay = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
};

/** "colaborador|AAAA-MM" → custo real/h. Lista vazia (sem folha importada ou sem permissão) → mapa vazio. */
export function payrollHourlyMap(people: Person[] | null | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of people ?? []) {
    for (const h of p.payroll_hourly ?? []) {
      const v = Number(h.hourly_cost);
      if (v > 0) out.set(`${p.id}|${h.ym}`, v);
    }
  }
  return out;
}

/**
 * Custo por hora equivalente do CLT na data: o real do mês (extrato lido) ou o provisório pela folha.
 * null = regra antiga (PJ, mês antes de PAYROLL_FROM ou sem valor hora).
 * holidays: com os feriados, o provisório é ajustado às horas do ciclo (o salário do mês é o mesmo: ciclo curto, hora mais cara).
 */
export function payrollRates(people: Person[] | null | undefined, rateOn: (person: any, date: string) => number) {
  const exact = payrollHourlyMap(people);
  const byId = new Map<string, Person>();
  const hist = new Map<string, { ym: string; v: number }[]>();
  for (const p of people ?? []) {
    byId.set(p.id, p);
    const rows = (p.payroll_hourly ?? []).map((h) => ({ ym: h.ym, v: Number(h.hourly_cost) })).filter((h) => h.v > 0).sort((a, b) => a.ym.localeCompare(b.ym));
    if (rows.length) hist.set(p.id, rows);
  }
  // Fator real da empresa por mês lido: mediana de custo real/h ÷ valor hora do fim do mês.
  const ratios = new Map<string, number[]>();
  for (const [id, rows] of hist) for (const h of rows) {
    const r = rateOn(byId.get(id), monthLastDay(h.ym));
    if (r > 0) { const a = ratios.get(h.ym) ?? []; a.push(h.v / r); ratios.set(h.ym, a); }
  }
  const factors = [...ratios.entries()].filter(([, a]) => a.length >= 10).map(([ym, a]) => {
    a.sort((x, y) => x - y);
    return { ym, f: a[Math.floor(a.length / 2)]! };
  }).sort((a, b) => a.ym.localeCompare(b.ym));
  const factorFor = (ym: string, adj: (from: string) => number) => {
    const x = [...factors].reverse().find((f) => f.ym < ym) ?? factors[0];
    return x ? x.f * adj(x.ym) : FOLHA_FACTOR;
  };
  const cycles = new WeakMap<string[], Map<string, number>>();
  const cycleOf = (hol: string[], ym: string) => {
    const m = cycles.get(hol) ?? new Map<string, number>();
    cycles.set(hol, m);
    let h = m.get(ym);
    if (h === undefined) { h = cycleHours(ym, hol); m.set(ym, h); }
    return h;
  };
  // PJ pela nota (0361): no mês em que a nota de serviço do PJ está nas compras, ela é a MO dele (lançada nas obras pelo
  // centro de custo) e a escala não cobra mais nada: custo/h 0. Sem nota, hora × valor hora (regra antiga).
  const pjPaid = new Set<string>();
  for (const p of people ?? []) for (const m of p.pj_invoice_months ?? []) pjPaid.add(`${p.id}|${m.ym}`);
  return (id: string, date: string, isPj: boolean, holidays?: string[]): number | null => {
    if (isPj) return pjPaid.has(`${id}|${date.slice(0, 7)}`) ? 0 : null;
    const ym = laborYm(date);
    const v = exact.get(`${id}|${ym}`);
    if (v != null) return v;
    if (ym < PAYROLL_FROM) return null;
    const rate = rateOn(byId.get(id), date);
    if (!(rate > 0)) return null;
    const now = holidays?.length ? cycleOf(holidays, ym) : 0;
    const adj = (from: string) => (now > 0 ? cycleOf(holidays!, from) / now : 1);
    // Média de até 3 meses lidos, cada um ajustado às horas do ciclo da data.
    const past = (hist.get(id) ?? []).filter((h) => h.ym < ym).slice(-3)
      .map((h) => { const then = rateOn(byId.get(id), monthLastDay(h.ym)); return then > 0 ? (h.v / then) * adj(h.ym) : 0; }).filter((x) => x > 0);
    if (past.length) return rate * (past.reduce((a, b) => a + b, 0) / past.length);
    return rate * factorFor(ym, adj);
  };
}
