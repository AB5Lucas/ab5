/** Contrato de experiência (migração 0269): 1º período de 45 dias a partir de experience_start e, renovado, mais 45 (até o 90º dia). */
export const EXPERIENCE_DAYS = 45;

export type ExperienceInfo = {
  /** first/second = em experiência; done = passou do 90º dia no 2º período (efetivado); dismissed = dispensado. */
  phase: "first" | "second" | "done" | "dismissed";
  start: string;
  /** Último dia do período atual (1º: início + 44; 2º: início + 89). */
  end: string;
  /** 1º período já venceu sem renovação nem dispensa. */
  overdue: boolean;
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export const todaySP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export function experienceInfo(
  c: { experience_status?: string | null; experience_start?: string | null; status?: string | null },
  today = todaySP(),
): ExperienceInfo | null {
  const st = c.experience_status;
  const start = c.experience_start;
  if (!st || !start) return null;
  if (st === "dismissed") return { phase: "dismissed", start, end: addDays(start, 2 * EXPERIENCE_DAYS - 1), overdue: false };
  if (st === "second") {
    const end = addDays(start, 2 * EXPERIENCE_DAYS - 1);
    return { phase: today > end ? "done" : "second", start, end, overdue: false };
  }
  const end = addDays(start, EXPERIENCE_DAYS - 1);
  return { phase: "first", start, end, overdue: today > end };
}

/** Na lista "Em experiência": ativo e no 1º ou 2º período (inclui 1º período vencido, para o RH decidir). */
export const inExperience = (c: Parameters<typeof experienceInfo>[0]) => {
  const e = experienceInfo(c);
  return c.status === "active" && !!e && (e.phase === "first" || e.phase === "second");
};

export const secondPeriodEnd = (start: string) => addDays(start, 2 * EXPERIENCE_DAYS - 1);
export const secondPeriodStart = (start: string) => addDays(start, EXPERIENCE_DAYS);
