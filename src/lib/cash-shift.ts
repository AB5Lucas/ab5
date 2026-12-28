import { monthlyByOrders, isResultMonth } from "./result-period";
import { buildBase } from "./results-engine";
import { yieldToMain } from "./yield";

/**
 * Ajuste do fluxo de caixa (28/12/2026, pedido do usuário): serviço que já estava em 100% (ou mensal) e teve gasto num mês
 * sem receita. Esse gasto é da receita que já entrou, então sai do mês em que foi pago e baixa o último mês em que o
 * serviço teve receita (em geral o anterior). Só o Fluxo de caixa usa; Resultado do período, tabela e Fechamento não mudam.
 * Fora do ajuste: custos da empresa (ADM, Comercial, Indústria, Pátio), faturamento parcial, serviço que nunca teve receita
 * e mês que já tem pedido (mesmo com data adiante: a receita dele ainda vai entrar nesse mês).
 */
const COMPANY_CLIENTS = new Set(["ADM", "COMERCIAL", "INDUSTRIA", "PATIO"]);
const HAS = 0.5;
const ordersOf = (w: any) => (Array.isArray(w?.orders) ? w.orders : []) as { date?: string; value?: number | string }[];

/** Pode ter ajuste: mensal, ou com andamento de 100% lançado. */
function mayShift(w: any, progress: { percent?: number | string }[] | null) {
  if (!w || w.hist || w.payroll || w.contract_enabled) return false;
  const client = String(w.clients?.name ?? w.client ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
  if (COMPANY_CLIENTS.has(client)) return false;
  return monthlyByOrders(w) || !!w.hh_enabled || !progress || progress.some((p) => Number(p.percent) >= 100);
}

/** Entre anos, só de janeiro a março: é até onde as telas leem o ano seguinte (financeUntil). Depois disso o gasto fica no mês dele. */
const sameYear = (target: string, ym: string) => target.slice(0, 4) === ym.slice(0, 4) || (Number(ym.slice(0, 4)) === Number(target.slice(0, 4)) + 1 && ym.slice(5) <= "03");

type Row = { ym: string; revenue: number; monthCost: number; progress: number };
/** Custo que entra (+) ou sai (−) do período. rows = meses do serviço inteiro, com a receita acumulada. */
export function cashShiftOf(w: any, rows: Row[], inPeriod: (ym: string) => boolean): number {
  if (!mayShift(w, null)) return 0;
  const orderMonths = new Set(ordersOf(w).map((o) => String(o?.date ?? "").slice(0, 7)));
  let shift = 0, target = "", prevRevenue = 0, prevProgress = 0;
  for (const r of rows) {
    const revenue = Number(r.revenue ?? 0) - prevRevenue;
    const done = monthlyByOrders(w) ? !orderMonths.has(r.ym) : prevProgress >= 100;
    if (Math.abs(revenue) > HAS) target = r.ym;
    else if (target && done && r.monthCost && sameYear(target, r.ym)) shift += (inPeriod(target) ? r.monthCost : 0) - (inPeriod(r.ym) ? r.monthCost : 0);
    prevRevenue = Number(r.revenue ?? 0);
    prevProgress = Number(r.progress ?? 0);
  }
  return shift;
}

export type ShiftPeriod = { hasPeriod: boolean; fromMonth: string; untilMonth: string; selectedMonths: readonly string[]; fromDate?: string | undefined; toDate?: string | undefined };
const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** Soma do ajuste de vários serviços, em pedaços de ~12 ms. Sem período ou com mês pela metade não há ajuste. null se cancelado. */
export async function sumCashShift(list: any[], rawByWork: Map<string, any>, o: ShiftPeriod, holidays: string[], allWorks: any[], isCancelled: () => boolean): Promise<number | null> {
  if (!o.hasPeriod || (o.fromDate && o.fromDate.slice(8) !== "01") || (o.toDate && o.toDate !== lastDay(o.toDate.slice(0, 7)))) return 0;
  const inPeriod = (ym: string) => isResultMonth(ym, o.fromMonth, o.untilMonth, o.selectedMonths);
  let sum = 0, t0 = performance.now();
  for (const w of list) {
    const raw = rawByWork.get(w.id);
    if (!raw || !mayShift(w, raw.progress ?? [])) continue;
    if (performance.now() - t0 > 12) {
      await yieldToMain();
      if (isCancelled()) return null;
      t0 = performance.now();
    }
    const full = buildBase(w, raw, "", "", { isAll: false, workIds: [w.id], holidays, allWorks });
    if (full) sum += cashShiftOf(w, full.rows as Row[], inPeriod);
  }
  return isCancelled() ? null : sum;
}
