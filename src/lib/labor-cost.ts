/** Custo de mão de obra com adicionais.
 * Dia útil: até a jornada normal × 1 (standardHours: 9 h de segunda a quinta, 8 h na sexta = 44 h); acima, × 1,6.
 * Sábado: todas as horas × 1,6 até 15/12/2026; a partir de 16/12/2026, × 2 (100%, como domingo). Domingo/feriado: todas × 2.
 * Adicional noturno (serviço noturno): +50% sobre as horas entre 22h e 05h.
 * Depois × encargos (2,6; PJ × 1). */
/** Jornada da sexta (e base antiga de todos os dias úteis). */
export const STANDARD_HOURS = 8;
/** Jornada normal do dia útil: 9 h de segunda a quinta, 8 h na sexta (02/12: antes 8 h em todos os dias úteis). */
export function standardHours(date: string): number {
  return new Date(date + "T12:00:00").getDay() === 5 ? STANDARD_HOURS : 9;
}
/** Horas padrão de quem foi escalado e não tem RDO no dia (28/12): 9 h de segunda a quinta, 8 h na sexta e no fim de semana. */
export function plannedHours(date: string): number {
  const dow = new Date(date.slice(0, 10) + "T12:00:00").getDay();
  return dow >= 1 && dow <= 4 ? 9 : STANDARD_HOURS;
}
/** A partir deste dia o sábado é pago a 100% (× 2), como o domingo; antes, 60% (× 1,6). */
export const SATURDAY_100_FROM = "2026-12-16";
/** Multiplicador das horas do sábado na data. */
export const saturdayMultiplier = (date: string) => (date >= SATURDAY_100_FROM ? 2 : 1.6);
export const ENCARGOS = 2.6;
export const NIGHT_PREMIUM = 0.5;

const toMin = (t?: string | null) => {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h! * 60 + (m ?? 0);
};

/** Horas trabalhadas dentro da janela 22:00–05:00 (intervalo descontado dessas horas). */
export function nightHours(entry?: string | null, exit?: string | null, breakMin = 60) {
  const e = toMin(entry), x0 = toMin(exit);
  if (e == null || x0 == null) return 0;
  let x = x0;
  if (x <= e) x += 24 * 60;
  let overlap = 0;
  // Janelas noturnas: [-2h,5h], [22h,29h], [46h,53h] em minutos a partir de 00:00 do dia de entrada
  for (const [a, b] of [[-120, 300], [1320, 1740], [2760, 3180]]) overlap += Math.max(0, Math.min(x, b!) - Math.max(e, a!));
  const worked = Math.max(0, x - e - breakMin);
  return Math.round((Math.min(worked, Math.max(0, overlap - breakMin)) / 60) * 100) / 100;
}

export function laborCost(hours: number, rate: number, isPj: boolean, date: string, holidays: Set<string>, nightH = 0, noPremium = false) {
  const dow = new Date(date + "T12:00:00").getDay();
  let eq: number;
  if (noPremium) eq = hours;
  else if (dow === 0 || holidays.has(date)) eq = hours * 2;
  else if (dow === 6) eq = hours * saturdayMultiplier(date);
  else { const std = standardHours(date); eq = Math.min(hours, std) + Math.max(0, hours - std) * 1.6; }
  eq += Math.min(nightH, hours) * NIGHT_PREMIUM;
  return eq * rate * (isPj ? 1 : ENCARGOS);
}
