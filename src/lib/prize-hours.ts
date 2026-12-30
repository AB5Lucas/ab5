import { saturdayMultiplier } from "./labor-cost";
export function prizePeriod(month: string) {
  const [year, number] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year ?? 2026, (number ?? 1) - 2, 26));
  const end = new Date(Date.UTC(year ?? 2026, (number ?? 1) - 1, 25));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/** Domingo e feriado = 100% (× 2); sábado = 60% (× 1,6) até 15/12/2026 e 100% (× 2) a partir de 16/12/2026; dia de semana = hora normal (× 1). */
export function prizeMultiplier(date: string, holidays: string[]): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (day === 0 || holidays.includes(date)) return 2;
  return day === 6 ? saturdayMultiplier(date) : 1;
}

export const prizeDayLabel = (date: string, holidays: string[]) =>
  holidays.includes(date) ? "Feriado" : (["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][new Date(`${date}T12:00:00Z`).getUTCDay()] ?? "");

/** Colunas da competência: sábados, domingos e feriados, mais os dias de semana que já têm HP lançada. */
export function prizeDates(month: string, holidays: string[], withEntries: string[] = []): string[] {
  const { start, end } = prizePeriod(month);
  const dates: string[] = [];
  for (const day = new Date(`${start}T12:00:00Z`); day.toISOString().slice(0, 10) <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (prizeMultiplier(date, holidays) > 1 || withEntries.includes(date)) dates.push(date);
  }
  return dates;
}

/** Opções do adicional no popup "Adicionar HP"; o padrão de cada dia vem de prizeMultiplier. */
export const PRIZE_OPTIONS = [{ value: 1, label: "Normal" }, { value: 1.6, label: "60%" }, { value: 2, label: "100%" }] as const;

export const prizeAmount = (hours: number, rate: number, multiplier: number) => Math.round(hours * rate * multiplier * 100) / 100;
export const canManagePrizeHours = (role: string) => role === "admin" || role === "programmer";