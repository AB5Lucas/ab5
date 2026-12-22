/**
 * Cronograma de compras (Compras › Comprador › Cronograma), pelas regras da skill "cronograma-compras" do setor:
 * - Inventário de EPI's e Uniformes: 3 primeiros dias úteis a partir do dia 1 (atualizar o Valida EPI).
 * - Compras de EPI's e Uniformes: os 3 dias úteis seguintes ao inventário.
 * - Inventário da Mars: dia 15 (ou o próximo útil); compras da Mars nos 3 dias úteis seguintes.
 * - Solicitação de Ferramentas: 2ª quarta-feira; Consumo e Pintura: 2ª e 4ª segunda (vai para o próximo útil, normalmente
 *   a terça); Papelaria e Limpeza: 3ª terça. Prazo dessas compras: o dia da solicitação + 2 dias úteis.
 * Dia útil = segunda a sexta, fora dos feriados (Configurações › Feriados) e das exceções informadas. É só orientação:
 * nada é travado.
 */
/** Exceção: um dia (date) ou um intervalo (date até to), com o motivo. */
export type ScheduleException = { date: string; to?: string | undefined; reason: string };
export type ScheduleKind = "inventario" | "compra" | "ferramentas" | "consumo" | "papelaria" | "mars" | "mars-compra" | "manual";
export type ScheduleEvent = { kind: ScheduleKind; label: string; dates: string[]; due?: string | undefined; note?: string | undefined };
export type ScheduleAdjustment = { label: string; text: string };
export type ScheduleResult = { events: ScheduleEvent[]; adjustments: ScheduleAdjustment[]; message: string };
/** Kinds de solicitação (o lembrete padrão é o de envio da SC). */
export const REQUEST_KINDS: ScheduleKind[] = ["ferramentas", "consumo", "papelaria"];
export const DEFAULT_GUIDANCE = "Este é um lembrete para o envio da Solicitação de Compras, conforme o cronograma estabelecido.\n\nPor gentileza, verifique se todas as informações estão completas e envie dentro do prazo.";

export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEKDAY = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

export const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
export const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
export const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** N-ésimo dia da semana do mês (ex.: 2ª quarta = nth(y, m, 3, 2)). */
function nth(y: number, m: number, wd: number, n: number): string {
  let d = iso(y, m, 1);
  while (weekday(d) !== wd) d = addDays(d, 1);
  return addDays(d, 7 * (n - 1));
}

/** "01, 02 e 03/08"; datas de meses diferentes viram "30/09, 01 e 02/10". */
export function joinDates(dates: string[]): string {
  const groups: string[][] = [];
  for (const d of dates) {
    const g = groups[groups.length - 1];
    if (g && g[0]!.slice(0, 7) === d.slice(0, 7)) g.push(d); else groups.push([d]);
  }
  const parts = groups.map((g) => {
    const days = g.map((d) => d.slice(8, 10));
    const mm = g[0]!.slice(5, 7);
    return days.length === 1 ? `${days[0]}/${mm}` : `${days.slice(0, -1).join(", ")} e ${days[days.length - 1]}/${mm}`;
  });
  return parts.join(", ");
}

/** Datas de cada exceção (o intervalo De/Até vira um dia por data; Até vazio = só o dia). */
export function expandExceptions(list: ScheduleException[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of list) {
    if (!e.date) continue;
    const end = e.to && e.to > e.date ? e.to : e.date;
    for (let d = e.date, n = 0; d <= end && n < 400; d = addDays(d, 1), n++) out.set(d, e.reason.trim());
  }
  return out;
}

/** Junta exceções antigas, gravadas dia a dia, em intervalos quando o motivo é o mesmo e só há fim de semana entre elas. */
export function mergeExceptions(list: ScheduleException[]): ScheduleException[] {
  const days = [...expandExceptions(list)].sort(([a], [b]) => a.localeCompare(b));
  const out: ScheduleException[] = [];
  for (const [d, reason] of days) {
    const last = out[out.length - 1];
    const end = last ? last.to ?? last.date : "";
    let gapOk = !!last && last.reason === reason;
    if (gapOk) for (let x = addDays(end, 1); x < d; x = addDays(x, 1)) if (weekday(x) !== 0 && weekday(x) !== 6) { gapOk = false; break; }
    if (last && gapOk) last.to = d; else out.push({ date: d, reason });
  }
  return out;
}

export function buildSchedule(year: number, month: number, holidays: Map<string, string>, exceptions: ScheduleException[], now = new Date()): ScheduleResult {
  const exc = expandExceptions(exceptions);
  const why = (d: string): string | null => {
    const wd = weekday(d);
    if (wd === 0 || wd === 6) return `cai num ${WEEKDAY[wd]}`;
    if (holidays.has(d)) return `é feriado (${holidays.get(d)})`;
    if (exc.has(d)) return exc.get(d) ? `está bloqueado para compra programada (${exc.get(d)})` : "está bloqueado para compra programada";
    return null;
  };
  const useful = (d: string) => why(d) === null;
  const nextUseful = (d: string) => { let x = d; while (!useful(x)) x = addDays(x, 1); return x; };
  const following = (d: string, n: number) => { const out: string[] = []; let x = d; while (out.length < n) { x = addDays(x, 1); if (useful(x)) out.push(x); } return out; };
  const adjustments: ScheduleAdjustment[] = [];
  const fixed = (target: string, label: string) => {
    const d = nextUseful(target);
    if (d !== target) adjustments.push({ label, text: `${label}: o dia ${dm(target)} ${why(target)}, então passou para ${dm(d)} (${WEEKDAY[weekday(d)]}).` });
    return d;
  };

  const events: ScheduleEvent[] = [];
  // Inventário de EPI's e Uniformes: 3 dias úteis a partir do dia 1.
  const first = iso(year, month, 1);
  const inv = [nextUseful(first)];
  inv.push(...following(inv[0]!, 2));
  const skipped = [first, addDays(first, 1), addDays(first, 2)].filter((d) => !inv.includes(d));
  if (skipped.length) adjustments.push({ label: "Inventário de EPI's e Uniformes", text: `Inventário de EPI's e Uniformes: ${skipped.map((d) => `${dm(d)} ${why(d)}`).join("; ")}, então ficou em ${joinDates(inv)}.` });
  events.push({ kind: "inventario", label: "Inventário de EPI's e Uniformes", dates: inv, note: "Atualizar o inventário no Valida EPI" });
  events.push({ kind: "compra", label: "Compras de EPI's e Uniformes", dates: following(inv[inv.length - 1]!, 3) });

  const request = (kind: ScheduleKind, label: string, target: string) => {
    const d = fixed(target, label);
    const due = following(d, 2).at(-1);
    events.push({ kind, label, dates: [d], due, note: due ? `Compra finalizada até ${dm(due)}` : undefined });
  };
  request("ferramentas", "Solicitação de Ferramentas", nth(year, month, 3, 2));
  request("consumo", "1ª Solicitação de Materiais de Consumo e Pintura", nth(year, month, 1, 2));
  const mars = fixed(iso(year, month, 15), "Inventário de EPI's e Uniformes da Mars");
  events.push({ kind: "mars", label: "Inventário de EPI's e Uniformes da Mars", dates: [mars] });
  events.push({ kind: "mars-compra", label: "Compras de EPI's e Uniformes para a Mars", dates: following(mars, 3) });
  request("papelaria", "Solicitação de Papelaria e Materiais de Limpeza", nth(year, month, 2, 3));
  request("consumo", "2ª Solicitação de Materiais de Consumo e Pintura", nth(year, month, 1, 4));

  events.sort((a, b) => a.dates[0]!.localeCompare(b.dates[0]!));
  return { events, adjustments, message: scheduleMessage(month, events, adjustments.map((a) => a.text), now) };
}

/** Mensagem pronta para o WhatsApp, no padrão da skill. */
export function scheduleMessage(month: number, events: Pick<ScheduleEvent, "label" | "dates">[], adjustments: string[], now = new Date()): string {
  const list = events.filter((e) => e.dates.length).slice().sort((a, b) => a.dates[0]!.localeCompare(b.dates[0]!));
  const hour = Number(now.toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  const greet = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  return [
    `${greet} a todos, segue abaixo o cronograma de compras para ${MONTHS[month - 1]}, já considerando os prazos e etapas fixas de cada tipo de solicitação${adjustments.length ? " e os ajustes de calendário abaixo" : ""}:`,
    ...(adjustments.length ? ["", ...adjustments.map((a) => `• ${a}`)] : []),
    "",
    ...list.map((e) => `${e.label} – ${joinDates(e.dates.slice().sort())}`),
    "",
    "Caso alguém tenha alguma dúvida ou necessidade de ajuste nas datas, por favor, me avise para alinharmos!",
  ].join("\n");
}
