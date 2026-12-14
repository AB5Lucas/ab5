/**
 * Regras puras do dashboard de Compras (/compras): período, etapas da esteira, prazo, tempo até a compra,
 * valor comprado (melhor escolha da Recomendação, senão a verba do item) e situação da verba.
 */
import { budgetSignal } from "@/lib/purchase-quotes";
import { deadlineControl } from "@/lib/purchase-requests";

export type PurchasePeriod = "semana" | "mes" | "ano";
export const PURCHASE_PERIODS: { key: PurchasePeriod; label: string }[] = [
  { key: "semana", label: "Semana" }, { key: "mes", label: "Mês" }, { key: "ano", label: "Ano" },
];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** SC encerrada: comprada, almoxarifado, cancelada ou recusada. */
export const PURCHASE_DONE = ["COMPRA EFETIVADA", "ALMOXARIFADO", "CANCELADA", "RECUSADA"];
const BOUGHT_SC = ["COMPRA EFETIVADA", "ALMOXARIFADO"];
const BOUGHT_ITEM = ["COMPRADO", "ALMOXARIFADO"];

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T12:00:00Z`) - Date.parse(`${a.slice(0, 10)}T12:00:00Z`)) / 86400000);
const lastDay = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const shiftMonth = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };

export type PeriodRange = { from: string; to: string; prevFrom: string; prevTo: string; label: string; prevLabel: string; unit: "day" | "month"; buckets: { key: string; label: string }[] };

/** Semana (seg–dom atual), mês atual ou ano atual, com o período anterior do mesmo tamanho. */
export function purchasePeriod(p: PurchasePeriod, today: string): PeriodRange {
  if (p === "semana") {
    const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
    const from = addDays(today, -dow), to = addDays(from, 6);
    return { from, to, prevFrom: addDays(from, -7), prevTo: addDays(from, -1), label: "na semana", prevLabel: "semana anterior", unit: "day",
      buckets: Array.from({ length: 7 }, (_, i) => { const d = addDays(from, i); return { key: d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}` }; }) };
  }
  if (p === "ano") {
    const y = today.slice(0, 4);
    return { from: `${y}-01-01`, to: `${y}-12-31`, prevFrom: `${Number(y) - 1}-01-01`, prevTo: `${Number(y) - 1}-12-31`, label: `em ${y}`, prevLabel: String(Number(y) - 1), unit: "month",
      buckets: MONTHS.map((l, i) => ({ key: `${y}-${String(i + 1).padStart(2, "0")}`, label: l })) };
  }
  const ym = today.slice(0, 7), prev = shiftMonth(ym, -1);
  const n = Number(lastDay(ym).slice(8, 10));
  return { from: `${ym}-01`, to: lastDay(ym), prevFrom: `${prev}-01`, prevTo: lastDay(prev), label: `em ${MONTHS_LONG[Number(ym.slice(5)) - 1]}`, prevLabel: MONTHS_LONG[Number(prev.slice(5)) - 1]!, unit: "day",
    buckets: Array.from({ length: n }, (_, i) => { const d = `${ym}-${String(i + 1).padStart(2, "0")}`; return { key: d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}` }; }) };
}

export type OvSc = { id: string; request_date: string; status: string; status_at: string | null; stage: string; sent_at: string | null; due_date: string | null;
  priority: string | null; category: string | null; fa_state: string | null };
export type OvItem = { id: string; request_id: string; status: string | null; status_at: string | null; budget: number | null };
/** Valor escolhido na Recomendação para o item (null = sem cotação vinculada). */
export type ChosenValue = Map<string, number>;

const inRange = (d: string | null | undefined, a: string, b: string) => !!d && d.slice(0, 10) >= a && d.slice(0, 10) <= b;
const isDone = (s: OvSc) => PURCHASE_DONE.includes(s.status);

/** Itens comprados (COMPRADO/ALMOXARIFADO) com a data do status no intervalo, e o valor de cada um. */
export function boughtItems(items: OvItem[], chosen: ChosenValue, from: string, to: string) {
  return items.filter((i) => BOUGHT_ITEM.includes(i.status ?? "") && inRange(i.status_at, from, to)).map((i) => {
    const c = chosen.get(i.id);
    const value = c ?? (Number(i.budget ?? 0) > 0 ? Number(i.budget) : 0);
    return { ...i, value, quoted: c != null };
  });
}

/** Etapas da esteira: o que está em cada aba agora, e o que entrou/foi comprado no período. */
export function purchaseStages(scs: OvSc[], quotesBySc: Map<string, number>, r: PeriodRange, today: string) {
  const open = scs.filter((s) => !isDone(s));
  const created = scs.filter((s) => inRange(s.request_date, r.from, r.to));
  const drafts = scs.filter((s) => s.stage === "rascunho").length;
  const validating = open.filter((s) => s.stage === "aprovacao");
  const oldestVal = validating.reduce((m, s) => Math.max(m, s.sent_at ? daysBetween(s.sent_at, today) : 0), 0);
  const quoting = open.filter((s) => s.stage === "compras" && s.fa_state !== "em_aprovacao" && s.fa_state !== "aprovada");
  const approving = open.filter((s) => s.stage === "compras" && s.fa_state === "em_aprovacao");
  const approvingDue = approving.filter((s) => s.due_date && s.due_date <= today).length;
  const waitingBuy = open.filter((s) => s.stage === "compras" && s.fa_state === "aprovada").length;
  const bought = scs.filter((s) => BOUGHT_SC.includes(s.status) && inRange(s.status_at, r.from, r.to));
  const partial = open.filter((s) => s.status === "COMPRA PARCIAL").length;
  return {
    created: created.length, drafts,
    validating: validating.length, oldestVal,
    quoting: quoting.length, quotes: quoting.reduce((a, s) => a + (quotesBySc.get(s.id) ?? 0), 0), noQuote: quoting.filter((s) => !quotesBySc.get(s.id)).length,
    approving: approving.length, approvingDue,
    bought: bought.length, waitingBuy, partial,
  };
}

/** Controle de prazo das SCs enviadas e não encerradas (mesma regra da coluna da tabela). */
export function deadlineSummary(scs: OvSc[], today: string) {
  const c = { dentro: 0, limite: 0, fora: 0, sem: 0 };
  for (const s of scs) {
    if (isDone(s) || !s.sent_at) continue;
    const l = deadlineControl({ sent_at: s.sent_at, due_date: s.due_date, status: s.status, status_at: s.status_at ?? today }, today).label;
    if (l === "DENTRO DO PRAZO") c.dentro++; else if (l === "NO LIMITE") c.limite++; else if (l === "FORA DO PRAZO") c.fora++; else c.sem++;
  }
  return { ...c, total: c.dentro + c.limite + c.fora + c.sem };
}

/** Dias da data da SC até a compra (status COMPRA EFETIVADA/ALMOXARIFADO): média no período, nas emergências e nos últimos 6 meses. */
export function leadTimes(scs: OvSc[], r: PeriodRange, today: string) {
  const done = scs.filter((s) => BOUGHT_SC.includes(s.status) && s.status_at).map((s) => ({ s, d: Math.max(0, daysBetween(s.request_date, s.status_at!)) }));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const cur = done.filter((x) => inRange(x.s.status_at, r.from, r.to));
  const ym = today.slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(ym, i - 5)).map((m) => {
    const xs = done.filter((x) => x.s.status_at!.startsWith(m)).map((x) => x.d);
    return { key: m, label: MONTHS[Number(m.slice(5)) - 1]!, avg: avg(xs), n: xs.length };
  });
  return { avg: avg(cur.map((x) => x.d)), n: cur.length, emergency: avg(cur.filter((x) => (x.s.priority ?? "").startsWith("0")).map((x) => x.d)), months };
}

/** Situação da verba dos itens comprados no período (valor da Recomendação × verba do item). */
export function budgetSummary(bought: ReturnType<typeof boughtItems>) {
  const c = { abaixo: 0, igual: 0, acima: 0, sem: 0, budget: 0, spent: 0 };
  for (const i of bought) {
    const b = Number(i.budget ?? 0);
    if (!i.quoted || !(b > 0)) { c.sem++; continue; }
    const t = budgetSignal(i.value, b).tone;
    if (t === "abaixo") c.abaixo++; else if (t === "igual") c.igual++; else if (t === "acima") c.acima++;
    c.budget += b; c.spent += i.value;
  }
  const rated = c.abaixo + c.igual + c.acima;
  return { ...c, rated, pct: rated ? ((c.abaixo + c.igual) / rated) * 100 : null };
}

/** Soma por balde do período (dia ou mês) a partir de uma data. */
export function bucketSum<T>(rows: T[], r: PeriodRange, date: (x: T) => string | null, value: (x: T) => number) {
  const m = new Map(r.buckets.map((b) => [b.key, 0]));
  for (const x of rows) { const d = date(x); if (!d) continue; const k = r.unit === "month" ? d.slice(0, 7) : d.slice(0, 10); if (m.has(k)) m.set(k, m.get(k)! + value(x)); }
  return r.buckets.map((b) => ({ date: b.key, label: b.label, value: m.get(b.key) ?? 0 }));
}

/** SCs abertas no período por categoria (sem categoria = "Sem categoria"), da maior para a menor. */
export function categoryCounts(scs: OvSc[], r: PeriodRange) {
  const m = new Map<string, number>();
  for (const s of scs) if (inRange(s.request_date, r.from, r.to)) { const k = s.category || "Sem categoria"; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** Meses de referência do Relatório para o período: o mês do período (ou os do ano); sem linhas nele, o último mês com linhas antes. */
export function reportMonths(p: PurchasePeriod, today: string, available: string[]) {
  const sorted = [...new Set(available)].sort();
  if (p === "ano") { const y = today.slice(0, 4); return sorted.filter((m) => m.startsWith(y)); }
  const ym = today.slice(0, 7);
  if (sorted.includes(ym)) return [ym];
  const prev = sorted.filter((m) => m < ym).pop();
  return prev ? [prev] : [];
}
export const monthLong = (ym: string) => `${MONTHS_LONG[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
