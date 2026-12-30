/**
 * Observações do relatório financeiro (30/12): frases curtas, por serviço e período, que respondem o que um diretor
 * perguntaria ao ler a linha (por que a margem está tão alta ou negativa, por que o realizado não é o faturado, o que
 * ainda é estimativa). Mesma função no Financeiro, no Fechamento e em Resultados. Só leitura do que já foi calculado.
 */
import { monthlyByOrders, monthlyByHH } from "@/lib/result-period";

export type NoteInput = {
  realized: number; billed: number; mo: number; transport: number; materials: number; margin: number; pct: number | null;
  /** Parte do realizado que veio do faturado por falta de andamento lançado. */
  billedRevenue?: number;
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Margem acima disto pede explicação (a meta da empresa é 35%). */
export const NOTE_HIGH_MARGIN = 50;

export function financeNotes(w: any, raw: any, s: NoteInput, inPeriod: (ym: string) => boolean, today: string): string[] {
  if (!w || w.hist || w.payroll) return [];
  const out: string[] = [];
  const cost = s.mo + s.transport + s.materials;
  const orders = ((Array.isArray(w.orders) ? w.orders : []) as any[]).filter((o) => o?.date && inPeriod(String(o.date).slice(0, 7)));
  const mensal = monthlyByOrders(w), hh = !!w.hh_enabled;
  const entries = (raw?.entries ?? []) as any[];

  // 1. De onde vem o realizado, quando ele não é o faturado.
  if (Math.abs(s.realized - s.billed) > Math.max(1000, 0.05 * Math.max(s.realized, s.billed))) {
    const rule = hh || monthlyByHH(w) ? "horas trabalhadas × valor do HH" : mensal ? "pedidos com data no período" : w.contract_enabled ? "parcela mensal do contrato" : "pedido × avanço do andamento no período";
    out.push(`Realizado (${brl(s.realized)}) diferente do faturado (${brl(s.billed)}): o realizado é ${rule}; o faturado são as notas emitidas no período, que podem ser de serviço feito em outro mês.`);
  }
  if (mensal) {
    const future = orders.filter((o) => String(o.date).slice(0, 10) > today);
    if (future.length) out.push(`${future.length} pedido(s) com data depois de hoje (${future.map((o) => dm(String(o.date))).join(", ")}; ${brl(future.reduce((a, o) => a + Number(o.value ?? 0), 0))}) ainda não entram no realizado.`);
    // Pedido do período cujo número não aparece em nenhuma nota lançada.
    const notes = entries.filter((e) => e.category === "faturamento").map((e) => String(e.description ?? "")).join(" | ");
    if (notes.trim()) {
      const open = orders.filter((o) => String(o.date).slice(0, 10) <= today && String(o.number ?? "").trim() && !notes.includes(String(o.number).trim()));
      if (open.length) out.push(`Pedido(s) sem nota lançada: ${open.map((o) => `${String(o.number).trim()} (${dm(String(o.date))})`).join(", ")}, ${brl(open.reduce((a, o) => a + Number(o.value ?? 0), 0))}. Conferir se falta faturar ou se o pedido está repetido.`);
    }
    if (!orders.length && s.realized > 0) out.push("Sem pedido com data no período: o realizado é o valor das notas do mês.");
  } else if ((s.billedRevenue ?? 0) > 0) {
    out.push("Sem andamento (% de conclusão) lançado: o realizado está usando o valor faturado até o andamento ser informado.");
  }

  // 2. Mão de obra estimada: dias com equipe na escala e sem RDO do serviço.
  const rdoDays = new Set(((raw?.rdoWf ?? []) as any[]).filter((r) => r.work_id === w.id).map((r) => String(r.report_date).slice(0, 10)));
  const teamDays = new Set<string>();
  for (const a of (raw?.allocs ?? []) as any[]) {
    const d = a.daily_schedules?.schedule_date as string | undefined;
    if (d && a.work_id === w.id && d <= today && inPeriod(d.slice(0, 7))) teamDays.add(d.slice(0, 10));
  }
  const noRdo = [...teamDays].filter((d) => !rdoDays.has(d));
  if (noRdo.length && s.mo > 0) out.push(`${noRdo.length} de ${teamDays.size} dia(s) com equipe sem RDO: a mão de obra desses dias é estimada pela escala (jornada padrão)${hh ? ", e a receita do HH também" : ""}. Hora extra, falta ou gente fora da escala não aparecem.`);

  // 3. Margem fora do comum.
  if (s.realized > 0 && cost <= 0) out.push("Receita sem nenhum custo lançado no período (mão de obra, transporte ou materiais): a margem mostrada é só receita menos imposto.");
  else if (s.realized <= 0 && cost > 0) out.push(`Custos de ${brl(cost)} sem receita realizada no período${mensal ? " (nenhum pedido com data nele)" : hh ? "" : " (sem avanço de andamento lançado)"}: a margem negativa pode ser só de calendário.`);
  else if (s.pct != null && s.pct > NOTE_HIGH_MARGIN) {
    const miss = [s.mo <= 0 ? "mão de obra" : "", s.materials <= 0 ? "materiais" : "", s.transport <= 0 ? "transporte" : ""].filter(Boolean);
    out.push(`Margem de ${s.pct.toFixed(1).replace(".", ",")}%, acima de ${NOTE_HIGH_MARGIN}%${miss.length ? `; sem custo de ${miss.join(" e ")} no período` : ""}. Conferir se todos os custos entraram (compras do mês, terceiros, RDOs).`);
  } else if (s.margin < 0 && s.realized > 0) out.push(`Margem negativa: custos de ${brl(cost)} e imposto para um realizado de ${brl(s.realized)}.`);
  return out;
}
