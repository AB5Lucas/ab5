/** Regras puras do Almoxarifado (fase 1: requisições sem saldo de estoque). */
export const ALM_ITEM_STATUSES = ["REQUISIÇÃO ENVIADA", "ALMOXARIFADO", "COMPRAR", "CANCELADO", "SC GERADA"] as const;
export type AlmItemStatus = (typeof ALM_ITEM_STATUSES)[number];
export type AlmItemLite = { status: string; restock: boolean; purchase_item_id: string | null };

export const itemStatusClass = (s: string) =>
  s === "ALMOXARIFADO" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
  : s === "COMPRAR" ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
  : s === "SC GERADA" ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200"
  : s === "CANCELADO" ? "bg-muted text-muted-foreground line-through"
  : "bg-secondary text-foreground";

/** Situação da requisição a partir dos itens (sent = já enviada ao almoxarifado; antes disso é rascunho). */
export function requestStatus(items: AlmItemLite[], cancelled: boolean, sent = true): string {
  if (cancelled) return "CANCELADA";
  if (!sent) return "EM PREPARAÇÃO";
  const live = items.filter((i) => i.status !== "CANCELADO");
  if (!live.length) return "CANCELADA";
  if (live.some((i) => i.status === "REQUISIÇÃO ENVIADA")) return live.some((i) => i.status !== "REQUISIÇÃO ENVIADA") ? "EM ATENDIMENTO" : "REQUISIÇÃO ENVIADA";
  if (pendingForSc(live).length) return "AGUARDANDO SC";
  if (live.some((i) => i.status === "SC GERADA")) return "SC GERADA";
  return "ATENDIDA";
}

/** Itens que entram na próxima SC: a comprar ou atendidos com reposição, ainda sem SC. */
export const pendingForSc = <T extends AlmItemLite>(items: T[]) =>
  items.filter((i) => !i.purchase_item_id && (i.status === "COMPRAR" || (i.status === "ALMOXARIFADO" && i.restock)));

/** Controle do prazo do almoxarifado enquanto há item sem resposta. */
export function deadlineState(due: string, today: string, waiting: boolean): "Atrasada" | "Vence hoje" | "Vence amanhã" | "No prazo" | "Respondida" {
  if (!waiting) return "Respondida";
  if (due < today) return "Atrasada";
  if (due === today) return "Vence hoje";
  const t = new Date(`${today}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 1);
  return due === t.toISOString().slice(0, 10) ? "Vence amanhã" : "No prazo";
}

/** Prazos do cabeçalho: almoxarifado ≥ hoje; itens ≥ almoxarifado. */
export function dueError(warehouseDue: string, itemsDue: string, today: string): string | null {
  if (!warehouseDue || !itemsDue) return "Preencha os dois prazos";
  if (warehouseDue < today) return "O prazo do almoxarifado não pode ser antes de hoje";
  if (itemsDue < warehouseDue) return "O prazo dos itens não pode ser antes do prazo do almoxarifado";
  return null;
}
