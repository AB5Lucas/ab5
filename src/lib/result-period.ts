/** Exact month selection from Financeiro; gaps exclude unselected months. */
export function isResultMonth(ym: string, from: string, until: string, selected?: readonly string[]) {
  return (!from || ym >= from) && (!until || ym <= until) && (!selected?.length || selected.includes(ym));
}

type Modes = { monthly_enabled?: boolean | null; hh_enabled?: boolean | null } | null | undefined;
/** Mensal cuja receita vem dos pedidos com data em cada mês. */
export const monthlyByOrders = (w: Modes) => !!w?.monthly_enabled && !w?.hh_enabled;
/** HH + Mensal (28/12): a receita segue o HH (horas do RDO × valor); pedido e orçado passam a ser os do período visto. */
export const monthlyByHH = (w: Modes) => !!w?.monthly_enabled && !!w?.hh_enabled;
