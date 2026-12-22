/**
 * Custo real por hora da folha (migração 0357, payroll_hourly): importado do extrato mensal do Domínio
 * (payroll-extrato.ts). Vai embutido no select de collaborators; no mês com folha, a MO do CLT no motor de resultados
 * é horas equivalentes × esse custo (sem o × 2,6).
 */
export type PayrollHourlyRow = { ym: string; hourly_cost: number | string | null };

/** Colunas para embutir no select de collaborators (PostgREST). */
export const PAYROLL_HOURLY_EMBED = "payroll_hourly(ym, hourly_cost)" as const;

/** "colaborador|AAAA-MM" → custo real/h. Lista vazia (sem folha importada ou sem permissão) → mapa vazio. */
export function payrollHourlyMap(people: { id: string; payroll_hourly?: PayrollHourlyRow[] | null }[] | null | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of people ?? []) {
    for (const h of p.payroll_hourly ?? []) {
      const v = Number(h.hourly_cost);
      if (v > 0) out.set(`${p.id}|${h.ym}`, v);
    }
  }
  return out;
}
