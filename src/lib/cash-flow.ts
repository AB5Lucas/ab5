import { marginPercent } from "@/lib/result-labor";

/** Teve andamento no período = receita realizada diferente de zero (pedido × avanço; mensal, contrato e sem andamento lançado = o faturado). */
export const hadProgress = (revenue: number | null | undefined) => Math.abs(Number(revenue ?? 0)) > 0.5;

/**
 * Fluxo de caixa (28/12/2026, pedido do usuário): só entra o que teve andamento no período. Serviço ou linha sem receita
 * realizada (afastamentos e treinamentos, pátio, ADM, serviço sem pedido ou sem avanço) fica fora, com receita e custo;
 * o custo que ficou fora volta em idleCost, para aparecer no quadro.
 */
export function cashFlow(lines: { revenue: number; cost: number }[], taxRate: number) {
  let realized = 0, cost = 0, idleCost = 0;
  for (const l of lines) {
    if (hadProgress(l.revenue)) { realized += l.revenue; cost += l.cost; }
    else idleCost += l.cost;
  }
  const cash = realized * (1 - taxRate) - cost;
  return { realized, cash, idleCost, pct: realized > 0 ? marginPercent(cash, realized) : null };
}
