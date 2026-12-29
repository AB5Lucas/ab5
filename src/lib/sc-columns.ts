/** Colunas da tabela do Comprador na ordem pedida pela Vitória (29/12/2026). `always` = não dá para esconder. */
export const SC_BUYER_COLUMNS: { key: string; label: string; always?: boolean }[] = [
  { key: "date", label: "Criada / Enviada" },
  { key: "number", label: "Nº da solicitação", always: true },
  { key: "status", label: "Status", always: true },
  { key: "status_at", label: "Data do status" },
  { key: "actions", label: "Ações", always: true },
  { key: "deadline", label: "Controle de prazo" },
  { key: "due", label: "Prazo" },
  { key: "category", label: "Categoria" },
  { key: "priority", label: "Prioridade" },
  { key: "nature", label: "Natureza" },
  { key: "client", label: "Cliente" },
  { key: "delivery", label: "Local de entrega" },
  { key: "buyer", label: "Obs. comprador" },
  { key: "order", label: "Pedido de compras AB5" },
  { key: "requester", label: "Solicitante" },
  { key: "stage", label: "Etapa" },
];
/** Ficam paradas à esquerda enquanto o resto rola. */
export const SC_PINNED = ["date", "number", "status", "status_at", "actions"];
const FREE = SC_BUYER_COLUMNS.map((c) => c.key).filter((k) => !SC_PINNED.includes(k));

export type ScColumnPrefs = { order: string[]; hidden: string[] };

/** Preferência lida do navegador: tira o que não existe mais e põe no fim as colunas criadas depois. */
export function sanitizeColumns(raw: unknown): ScColumnPrefs {
  const r = (raw ?? {}) as { order?: unknown; hidden?: unknown };
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : []);
  const order = list(r.order).filter((k) => FREE.includes(k));
  const canHide = SC_BUYER_COLUMNS.filter((c) => !c.always).map((c) => c.key);
  return { order: [...order, ...FREE.filter((k) => !order.includes(k))], hidden: list(r.hidden).filter((k) => canHide.includes(k)) };
}

export function moveColumn(order: string[], key: string, by: -1 | 1) {
  const i = order.indexOf(key), j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const out = [...order];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
