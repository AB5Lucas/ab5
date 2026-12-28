/**
 * Folga do feriado municipal (migração 0394, municipal_folga_holidays / v_municipal_folga_status).
 * Cada colaborador tem direito a um feriado municipal por semestre: o da cidade onde atuou na semana do feriado
 * (ex.: Mogi Mirim); quem não atuou em nenhuma dessas cidades acompanha a sede (Mogi Guaçu). Sem conseguir o da
 * sua cidade, pode folgar no da outra; sem folga no semestre, recebe 100%.
 */
export type MunicipalFolgaHoliday = { date: string; city: string; name: string; is_hq: boolean; semester: number };

export const plainCity = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Segunda a domingo da semana da data (YYYY-MM-DD). */
export function weekBounds(date: string): { from: string; to: string } {
  const d = new Date(`${date}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = segunda
  const from = new Date(d);
  from.setUTCDate(d.getUTCDate() - dow);
  const to = new Date(from);
  to.setUTCDate(from.getUTCDate() + 6);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

/** Cidade onde a pessoa mais atuou na semana (pelas escalas); empate = a que apareceu primeiro. */
export function dominantCity(cities: (string | null | undefined)[]): string | null {
  const count = new Map<string, { n: number; label: string }>();
  for (const c of cities) {
    const k = plainCity(c);
    if (!k) continue;
    const cur = count.get(k) ?? { n: 0, label: c as string };
    cur.n += 1;
    count.set(k, cur);
  }
  let best: { n: number; label: string } | null = null;
  for (const v of count.values()) if (!best || v.n > best.n) best = v;
  return best?.label ?? null;
}

/**
 * Tem direito à folga neste feriado? Feriado de cidade (não sede): quem atuou nela na semana.
 * Feriado da sede: quem não atuou em nenhuma das outras cidades com feriado de folga (inclui quem não foi escalado).
 */
export function entitledTo(holiday: Pick<MunicipalFolgaHoliday, "city" | "is_hq">, weekCity: string | null, otherCities: string[]): boolean {
  const wc = plainCity(weekCity);
  if (!holiday.is_hq) return !!wc && wc === plainCity(holiday.city);
  return !otherCities.some((c) => plainCity(c) === wc);
}

export const FOLGA_STATUS_LABEL: Record<string, string> = {
  folgou: "Já folgou",
  pendente: "Sem folga ainda",
  pago_100: "Sem folga — recebe 100%",
};
