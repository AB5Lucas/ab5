/** HUB: custo de MO das escalações separado em horas normais e horas extras (mesmas regras de labor-cost.ts).
 * Dia útil: até a jornada normal (9 h seg–qui, 8 h sex) = normal; acima = HE × 1,6. Sábado = tudo HE × 1,6 (× 2 a partir de 16/12/2026); domingo/feriado = tudo HE × 2. × encargos (PJ × 1). */
import { ENCARGOS, saturdayMultiplier, standardHours } from "./labor-cost";

export function laborSplit(hours: number, rate: number, isPj: boolean, date: string, holidays: Set<string>) {
  const enc = rate * (isPj ? 1 : ENCARGOS);
  const dow = new Date(date + "T12:00:00").getDay();
  if (dow === 0 || holidays.has(date)) return { normal: 0, extra: hours * 2 * enc, normalH: 0, extraH: hours };
  if (dow === 6) return { normal: 0, extra: hours * saturdayMultiplier(date) * enc, normalH: 0, extraH: hours };
  const std = standardHours(date);
  const n = Math.min(hours, std), x = Math.max(0, hours - std);
  return { normal: n * enc, extra: x * 1.6 * enc, normalH: n, extraH: x };
}
