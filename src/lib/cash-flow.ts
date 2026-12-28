import { marginPercent } from "@/lib/result-labor";

/** Teve andamento no período = receita realizada diferente de zero (pedido × avanço; mensal, contrato e sem andamento lançado = o faturado). */
export const hadProgress = (revenue: number | null | undefined) => Math.abs(Number(revenue ?? 0)) > 0.5;

/**
 * Custo da empresa, com ou sem obra: ADM, Comercial, Indústria, Pátio e o grupo Afastamentos e Treinamentos (com as horas
 * pagas sem serviço). Não tem andamento a medir e se repete todo mês, então sempre baixa o fluxo de caixa.
 */
const COMPANY_CLIENTS = new Set(["ADM", "COMERCIAL", "INDUSTRIA", "PATIO", "AFASTAMENTOS E TREINAMENTOS"]);
export const alwaysInCash = (w: { client?: string | null; clients?: { name?: string | null } | null } | null | undefined) =>
  COMPANY_CLIENTS.has((w?.clients?.name ?? w?.client ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase());

/**
 * Fluxo de caixa (28/12/2026, pedido do usuário): entram os serviços com andamento no período e, sempre, os custos da
 * empresa (always = alwaysInCash). Serviço de cliente sem receita realizada (sem pedido ou sem avanço) fica fora: a receita
 * dele ainda não foi medida. O custo que ficou fora volta em idleCost, para aparecer no quadro.
 */
export function cashFlow(lines: { revenue: number; cost: number; always?: boolean }[], taxRate: number) {
  let realized = 0, cost = 0, idleCost = 0;
  for (const l of lines) {
    if (l.always || hadProgress(l.revenue)) { realized += l.revenue; cost += l.cost; }
    else idleCost += l.cost;
  }
  const cash = realized * (1 - taxRate) - cost;
  return { realized, cash, idleCost, pct: realized > 0 ? marginPercent(cash, realized) : null };
}
