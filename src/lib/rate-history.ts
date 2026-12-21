/**
 * Valor hora por data (migração 0336): collaborator_rate_history guarda o valor de um colaborador até uma data
 * (valid_until, inclusive). Para a data D vale a linha de menor valid_until >= D; sem linha, vale o salary atual.
 * Ex.: valor hora 210h desde 16/12/2026 → linha até 15/12 com o valor anterior.
 */
export type RateHistoryRow = { valid_until: string; salary: number | string | null };

/** Colunas para embutir no select de collaborators (PostgREST). */
export const RATE_HISTORY_EMBED = "collaborator_rate_history(valid_until, salary)" as const;

export function rateOn(
  person: { salary?: number | string | null; collaborator_rate_history?: RateHistoryRow[] | null } | null | undefined,
  date: string | null | undefined,
): number {
  if (!person) return 0;
  const d = (date ?? "").slice(0, 10);
  if (d) {
    let best: RateHistoryRow | null = null;
    for (const h of person.collaborator_rate_history ?? []) {
      if (h.valid_until >= d && (!best || h.valid_until < best.valid_until)) best = h;
    }
    if (best && best.salary != null) return Number(best.salary) || 0;
  }
  return Number(person.salary ?? 0) || 0;
}
