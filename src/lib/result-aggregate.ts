/**
 * Resultados: visão de um serviço e soma de vários serviços (todos os clientes que a pessoa acessa).
 *
 * serviceView = os ajustes que a página Resultados faz sobre o buildBase de um serviço (contrato e mensal), tirados da
 * página para valerem igual no serviço sozinho e na soma. aggregateViews soma os resultados de cada serviço (mesmo
 * motor, mesmo período): totais = soma dos serviços; percentuais = sobre as somas.
 */
import { yieldToMain } from "./yield";
import { sumCashShift } from "@/lib/cash-shift";
import { billedUntil, contractValueFraction } from "@/lib/contract";
import { monthlyByOrders, isResultMonth } from "@/lib/result-period";
import { marginPercent } from "@/lib/result-labor";
import { bdiBudget, buildBase, monthShare, TAX_RATE, taxRateOf } from "@/lib/results-engine";

type Base = NonNullable<ReturnType<typeof buildBase>>;
export type ViewOpts = { hasPeriod: boolean; fromMonth: string; untilMonth: string; selectedMonths: readonly string[]; fromDate?: string | undefined; toDate?: string | undefined };
export type ServiceView = { calc: Base | null | undefined; monthlyInfo: { order: number; f: number } | null };

/** Mesmo cálculo que estava na página (calcCt → monthlyInfo → calc). */
export function serviceView(w: any, base: Base | null | undefined, isAll: boolean, o: ViewOpts): ServiceView {
  const share = (ym: string) => monthShare(ym, o.fromDate, o.toDate);
  // Contrato: custo orçado e conclusão = faturamentos lançados ÷ meses do contrato.
  let calcRt: Base | null | undefined = base;
  if (base && !isAll && w?.contract_enabled) {
    const billed = billedUntil(base.entries, "9999-12");
    const f = contractValueFraction(billed.amount, Number(w.order_value ?? 0), billed.months, Number(w.contract_months ?? 12));
    const items = base.items.map((i) => {
      const b = i.budget * f;
      return { ...i, budget: b, used: b ? (i.real / b) * 100 : i.real ? 100 : 0 };
    });
    const budget = items.reduce((a, i) => a + i.budget, 0);
    const order = base.order;
    const last = base.last ? { ...base.last, progress: f * 100 } : base.last;
    // Margem orçada do contrato: sempre pelo total (pedido cheio × custo orçado cheio), não acompanha a conclusão.
    const fullBudget = base.items.reduce((a, i) => a + i.budget, 0);
    calcRt = { ...base, items, budget, last, budgetMarginPct: order ? ((order - order * taxRateOf(w) - fullBudget) / order) * 100 : 0 };
  }
  // Mensal: pedido = soma dos pedidos com data no período (sem período = todos); orçado = % fixo do pedido.
  let monthlyInfo: ServiceView["monthlyInfo"] = null;
  if (calcRt && !isAll && monthlyByOrders(w)) {
    const list = (Array.isArray(w.orders) ? w.orders : []) as any[];
    const total = list.reduce((a, x) => a + Number(x.value ?? 0), 0);
    // Com período, o pedido é o do motor (pedidos datados no período + mês só com nota), o mesmo do Financeiro.
    const order = o.hasPeriod ? Number(calcRt.order ?? 0) : total;
    monthlyInfo = { order, f: total ? order / total : 0 };
  }
  // Com período (30/12): o orçado acompanha o que foi realizado no período (orçado do pedido × realizado ÷ pedido). Antes
  // o quadro "Custos orçados × realizado" comparava o custo do período com o orçado do pedido inteiro; e, no geral do
  // cliente, serviço com Custos BDI entrava com orçado zero (MARS MM, dezembro: 226% de consumo com margem de 30%).
  if (calcRt && base && !monthlyInfo && !isAll && o.hasPeriod) {
    const order = Number(base.order ?? 0), rev = Number(base.last?.revenue ?? 0);
    const f = order > 0 ? Math.min(1, Math.max(0, rev / order)) : 0;
    const items = base.items.map((i) => { const b = i.budget * f; return { ...i, budget: b, used: b ? (i.real / b) * 100 : i.real ? 100 : 0 }; });
    const budget = items.reduce((a, i) => a + i.budget, 0);
    const rows = calcRt.rows.map((r) => ({ ...r, consumed: budget ? (r.cost / budget) * 100 : 0 }));
    const last = calcRt.last && rows.length ? { ...calcRt.last, consumed: rows[rows.length - 1]!.consumed } : calcRt.last;
    calcRt = { ...calcRt, items, budget, rows, last };
  }
  if (!calcRt || !monthlyInfo) return { calc: calcRt, monthlyInfo };
  // Mensal: custo orçado = pedidos do período × BDI (distribuído como em Custos BDI)
  const bb = bdiBudget(monthlyInfo.order, Object.fromEntries(calcRt.items.map((i) => [i.key, i.real])), { weights: w?.budget_items?.weights });
  const items = calcRt.items.map((i) => {
    const b = bb[i.key] ?? 0;
    return { ...i, budget: b, used: b ? (i.real / b) * 100 : i.real ? 100 : 0 };
  });
  const budget = items.reduce((a, i) => a + i.budget, 0);
  const order = monthlyInfo.order;
  // A receita (realizado) de cada mês é a do motor, a mesma do Financeiro (30/12): pedidos com data até hoje e, em mês
  // com nota e sem pedido, o faturado. Antes este quadro somava todos os pedidos do período, até os de data futura, e
  // ignorava o mês só com nota: Resultados e Financeiro mostravam realizados diferentes para o mesmo serviço e mês.
  const rows = calcRt.rows.map((r) => ({ ...r, progress: 100, consumed: budget ? (r.cost / budget) * 100 : 0 }));
  const last = rows.length ? { ...rows[rows.length - 1]!, progress: calcRt.last?.progress ?? rows[rows.length - 1]!.progress } : calcRt.last;
  return { calc: { ...calcRt, items, budget, order, rows, last, budgetMarginPct: order ? ((order - order * taxRateOf(w) - budget) / order) * 100 : 0 }, monthlyInfo };
}

/**
 * Os números de cima do Resultados (um serviço ou a soma): realizado, imposto, custos e margem do período. É a mesma conta
 * da linha do serviço no Financeiro (finance-mirror.test.ts compara as duas, por tipo de serviço e mês).
 */
export function periodSummary(calc: { last?: any; items?: { key: string; real: number }[] } | null | undefined, w: any, taxRate = taxRateOf(w)) {
  const items = calc?.items ?? [];
  const real = (k: string) => items.filter((i) => i.key === k).reduce((a, i) => a + i.real, 0);
  const cost = Number(calc?.last?.cost ?? items.reduce((a, i) => a + i.real, 0)) || 0;
  const realized = Number(calc?.last?.revenue ?? 0) || 0;
  const tax = realized * taxRate;
  const mo = real("mo"), transport = real("transporte");
  const margin = realized - tax - cost;
  return { realized, cost, tax, mo, transport, materials: Math.max(0, cost - mo - transport), margin, pct: realized > 0 ? marginPercent(margin, realized) : null };
}

type HourDay = { normal: number; he60: number; he100: number; people: Set<string> };
/** Soma de vários serviços no formato que o dashboard lê (campos do buildBase usados na tela + totais). */
export type AggResult = {
  services: number;
  clients: number;
  order: number;
  billed: number;
  revenue: number;
  /** Imposto médio dos serviços somados (pela receita de cada um). */
  taxRate: number;
  /** Parte da receita vinda do faturado (serviços não mensais sem andamento lançado). */
  billedRevenue: number;
  cost: number;
  /** Ajuste do fluxo de caixa (lib/cash-shift.ts); ausente nos retratos antigos. */
  cashShift?: number;
  margin: number;
  marginPct: number | null;
  budgetMargin: number;
  budgetMarginPct: number;
  progress: number;
  items: { key: string; label: string; budget: number; real: number; used: number }[];
  rows: { ym: string; label: string; monthBilling: number; monthCost: number; revenue: number; progress: number }[];
  monthBars: { label: string; mo: number; transporte: number; materiais: number; faturamento: number }[];
  laborHoursDay: Map<string, HourDay>;
  laborRows: { id: string; name: string; hours: number; cost: number; days: number; rate: number }[];
  people: { id: string; positions: { name: string } | null }[];
  missingRdo: { id: string; date: string }[];
  tot: { labor: number; transport: number; others: number };
  vtTotal: number; driverTotal: number; travelTotal: number;
  transportRows: { date: string }[];
  vtRows: { date: string; people: number }[];
  billingCount: number;
  first: string | undefined; lastDay: string | undefined; days: number;
  top: { label: string; billed: number; revenue: number; cost: number }[];
};

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000) + 1;

export function aggregateViews(entries: { w: any; view: ServiceView }[], people: any[] = []): AggResult {
  const items = new Map<string, { key: string; label: string; budget: number; real: number }>();
  const rows = new Map<string, { ym: string; label: string; monthBilling: number; monthCost: number; rev: number; prog: number; progW: number }>();
  const bars = new Map<string, { label: string; mo: number; transporte: number; materiais: number; faturamento: number }>();
  const hours = new Map<string, HourDay>();
  const labor = new Map<string, AggResult["laborRows"][number]>();
  const out = {
    order: 0, billed: 0, revenue: 0, tax: 0, billedRevenue: 0, cost: 0, budgetMargin: 0, progW: 0, services: 0,
    tot: { labor: 0, transport: 0, others: 0 }, vtTotal: 0, driverTotal: 0, travelTotal: 0, billingCount: 0,
    missingRdo: [] as AggResult["missingRdo"], transportRows: [] as AggResult["transportRows"], vtRows: [] as AggResult["vtRows"],
    first: undefined as string | undefined, lastDay: undefined as string | undefined,
  };
  const clients = new Set<string>();
  const top = new Map<string, AggResult["top"][number]>();
  for (const { w, view } of entries) {
    const c: any = view.calc;
    if (!c) continue;
    out.services++;
    clients.add(w.client_id ?? `n:${w.client ?? ""}`);
    const order = Number(c.order ?? 0);
    const rev = Number(c.last?.revenue ?? 0);
    const cost = Number(c.last?.cost ?? 0);
    const billed = Number(c.last?.billing ?? 0);
    out.order += order;
    out.billed += billed;
    out.revenue += rev;
    out.tax += rev * taxRateOf(w);
    out.billedRevenue += Number(c.last?.billedRevenue ?? 0);
    out.cost += cost;
    out.budgetMargin += order * (Number(c.budgetMarginPct ?? 0) / 100);
    const prog = view.monthlyInfo || w.monthly_enabled ? 100 : Number(c.last?.progress ?? 0);
    out.progW += order * prog;
    const cname = w.clients?.name ?? w.client ?? "Sem cliente";
    const t = top.get(cname) ?? { label: cname, billed: 0, revenue: 0, cost: 0 };
    t.billed += billed; t.revenue += rev; t.cost += cost;
    top.set(cname, t);
    for (const i of c.items ?? []) {
      const x = items.get(i.key) ?? { key: i.key, label: i.label, budget: 0, real: 0 };
      x.budget += Number(i.budget ?? 0); x.real += Number(i.real ?? 0);
      items.set(i.key, x);
    }
    let prevRev = 0;
    (c.rows ?? []).forEach((r: any, idx: number) => {
      const x = rows.get(r.ym) ?? { ym: r.ym, label: r.label, monthBilling: 0, monthCost: 0, rev: 0, prog: 0, progW: 0 };
      x.monthBilling += Number(r.monthBilling ?? 0);
      x.monthCost += Number(r.monthCost ?? 0);
      x.rev += Number(r.revenue ?? 0) - prevRev;
      prevRev = Number(r.revenue ?? 0);
      x.prog += order * Number(r.progress ?? 0); x.progW += order;
      rows.set(r.ym, x);
      const b = c.monthBars?.[idx];
      if (b) {
        const y = bars.get(r.ym) ?? { label: b.label, mo: 0, transporte: 0, materiais: 0, faturamento: 0 };
        y.mo += Number(b.mo ?? 0); y.transporte += Number(b.transporte ?? 0); y.materiais += Number(b.materiais ?? 0); y.faturamento += Number(b.faturamento ?? 0);
        bars.set(r.ym, y);
      }
    });
    for (const [d, h] of (c.laborHoursDay ?? new Map()) as Map<string, HourDay>) {
      const x = hours.get(d) ?? { normal: 0, he60: 0, he100: 0, people: new Set<string>() };
      x.normal += h.normal; x.he60 += h.he60; x.he100 += h.he100; h.people.forEach((p) => x.people.add(p));
      hours.set(d, x);
    }
    for (const l of c.laborRows ?? []) {
      const x = labor.get(l.id) ?? { id: l.id, name: l.name, hours: 0, cost: 0, days: 0, rate: l.rate };
      x.hours += l.hours; x.cost += l.cost; x.days += l.days;
      labor.set(l.id, x);
    }
    out.tot.labor += c.tot?.labor ?? 0; out.tot.transport += c.tot?.transport ?? 0; out.tot.others += c.tot?.others ?? 0;
    out.vtTotal += c.vtTotal ?? 0; out.driverTotal += c.driverTotal ?? 0; out.travelTotal += c.travelTotal ?? 0;
    out.billingCount += c.billingCount ?? 0;
    for (const m of c.missingRdo ?? []) out.missingRdo.push({ id: m.id, date: m.date });
    for (const r of c.transportRows ?? []) out.transportRows.push({ date: r.date });
    for (const r of c.vtRows ?? []) out.vtRows.push({ date: r.date, people: r.people });
    if (c.first && (!out.first || c.first < out.first)) out.first = c.first;
    if (c.lastDay && (!out.lastDay || c.lastDay > out.lastDay)) out.lastDay = c.lastDay;
  }
  const margin = out.revenue - out.tax - out.cost;
  let acc = 0;
  const rowList = [...rows.values()].sort((a, b) => a.ym.localeCompare(b.ym)).map((r) => {
    acc += r.rev;
    return { ym: r.ym, label: r.label, monthBilling: r.monthBilling, monthCost: r.monthCost, revenue: acc, progress: r.progW ? r.prog / r.progW : 0 };
  });
  const ids = new Set(labor.keys());
  return {
    services: out.services,
    clients: clients.size,
    order: out.order,
    billed: out.billed,
    revenue: out.revenue,
    taxRate: out.revenue > 0 ? out.tax / out.revenue : TAX_RATE,
    billedRevenue: out.billedRevenue,
    cost: out.cost,
    margin,
    marginPct: marginPercent(margin, out.revenue),
    budgetMargin: out.budgetMargin,
    budgetMarginPct: out.order ? (out.budgetMargin / out.order) * 100 : 0,
    progress: out.order ? out.progW / out.order : 0,
    items: [...items.values()].map((i) => ({ ...i, used: i.budget ? (i.real / i.budget) * 100 : i.real ? 100 : 0 })),
    rows: rowList,
    monthBars: [...bars.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, b]) => b),
    laborHoursDay: hours,
    laborRows: [...labor.values()].sort((a, b) => b.cost - a.cost),
    people: people.filter((p) => ids.has(p.id)).map((p) => ({ id: p.id, positions: p.positions ?? null })),
    missingRdo: out.missingRdo,
    tot: out.tot,
    vtTotal: out.vtTotal, driverTotal: out.driverTotal, travelTotal: out.travelTotal,
    transportRows: out.transportRows,
    vtRows: out.vtRows,
    billingCount: out.billingCount,
    first: out.first, lastDay: out.lastDay,
    days: out.first && out.lastDay ? dayDiff(out.first, out.lastDay) : 0,
    top: [...top.values()].sort((a, b) => b.billed - a.billed || b.revenue - a.revenue),
  };
}

/** Guardar/ler no navegador (Map/Set viram listas). */
export function aggToJSON(a: AggResult): string {
  return JSON.stringify({ ...a, laborHoursDay: [...a.laborHoursDay.entries()].map(([d, h]) => [d, { ...h, people: [...h.people] }]) });
}
export function aggFromJSON(s: string): AggResult | null {
  try {
    const o = JSON.parse(s);
    if (!o || !Array.isArray(o.laborHoursDay)) return null;
    return { ...o, laborHoursDay: new Map((o.laborHoursDay as [string, any][]).map(([d, h]) => [d, { ...h, people: new Set<string>(h.people) }])) };
  } catch { return null; }
}

/** shiftList: serviços do ano, para o ajuste pegar também quem só teve gasto depois do período.
 * Calcula cada serviço (buildBase do período + serviceView) em pedaços de ~12 ms e soma. null se cancelado. */
export async function buildAggregateAsync(list: any[], rawByWork: Map<string, any>, o: ViewOpts, holidays: string[], allWorks: any[], people: any[], isCancelled: () => boolean, shiftList: any[] = list) {
  const views: { w: any; view: ServiceView }[] = [];
  let t0 = performance.now();
  for (const w of list) {
    if (performance.now() - t0 > 12) {
      await yieldToMain();
      if (isCancelled()) return null;
      t0 = performance.now();
    }
    const raw = rawByWork.get(w.id);
    if (!raw) continue;
    const base = buildBase(w, raw, o.fromMonth, o.untilMonth, { isAll: false, workIds: [w.id], holidays, allWorks, selectedMonths: o.selectedMonths, fromDate: o.fromDate, toDate: o.toDate });
    views.push({ w, view: serviceView(w, base, false, o) });
  }
  const cashShift = await sumCashShift(shiftList, rawByWork, o, holidays, allWorks, isCancelled);
  return cashShift == null ? null : { ...aggregateViews(views, people), cashShift };
}
