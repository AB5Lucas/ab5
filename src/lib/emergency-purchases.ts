/** Compras emergenciais (mig 0371): opções do antigo Forms e as contas do limite mensal. */
export const EMERGENCY_LIMIT = 300;
export const OTHER = "Outra";

export const AUTHORIZERS = [
  "CAROLINA RONDINI PEREIRA", "FÁBIO TEIXEIRA", "FELIPE HIDEKI OKI", "JÉSSICA LETICIA GELAIN", "MARCELO BARRELLA MARTIN", "MARCELO HENRIQUE NERY DE CARVALHO",
  "RICARDO CENEDESI", "SUZIELMO DE SOUZA SANTOS", "THIAGO BRUNO QUARESMA", "VITÓRIA DE MELO BRASILINO", "VIVIANE ABEJON MARTIN",
];
export const AUTH_HOW = ["Verbal", "WhatsApp", "Ligação", OTHER];
export const EMERGENCY_CATEGORIES: { v: string; hint?: string }[] = [
  { v: "MANUTENÇÃO DE EQUIPAMENTOS/FERRAMENTAS" },
  { v: "MANUTENÇÃO PREDIAL", hint: "Ab5 ou canteiro" },
  { v: "MANUTENÇÃO DA LINHA DE PRODUÇÃO" },
  { v: "OBRA EXTERNA/CLIENTE", hint: "qualquer material usado em serviço para cliente, mesmo que seja elétrico, hidráulico ou ferragem" },
  { v: "REPOSIÇÃO DE ITEM EM FALTA", hint: "falta do item em estoque ou uso imediato" },
  { v: "FERRAMENTA EM FALTA PARA REALIZAÇÃO DO SERVIÇO" },
  { v: OTHER },
];
export const DESTINATIONS = [
  "ADIMAX", "INDÚSTRIA", "BOEHRINGER", "CASTERTECH", "COCA COLA", "CORTEVA", "CRISTÁLIA ITAPIRA", "CRISTÁLIA JAGUARIÚNA", "HYSTER-YALE", "MARS", "MARS GUARAREMA",
  "SERVIÇOS", "SUZANO", "SYENSQO", "TENNECO", "TRÊS CORAÇÕES", "TODAS AS OBRAS", "YARA", OTHER,
];
/** Destinos com departamento em lista (obrigatório); nos demais o campo é livre e opcional. */
export const DEPARTMENTS: Record<string, string[]> = {
  "INDÚSTRIA": ["Geral", "Pátio", "Escritório", "Comercial", "Portaria", "Almoxarifado", "Pintura a Pó", "Jato", "Remoção/Banhos", "Pintura Líquida", "Cliente Externo (in loco)"],
  "MARS": ["Geral", "Almoxarifado", "Caldeiraria", "Operações", "Sanitização"],
  "TRÊS CORAÇÕES": ["Geral", "Batatas", "Yokitos", "Amendoim", OTHER],
};
export const EXECUTIONS = ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", OTHER];
export const PAYMENTS = ["CARTÃO DE CRÉDITO", "DINHEIRO", "BOLETO/PIX"];
export const NF_MISSING = ["O arquivo ou foto não está comigo agora", "A NF ainda não foi entregue pelo fornecedor", "A NF ficou com outra pessoa", "Vou enviar depois", OTHER];

export type EmergencyPurchase = {
  id: string; user_id: string; authorized_by: string; authorized_how: string; category: string; destination: string; department: string | null; execution: string | null;
  purchase_date: string; supplier: string; reason: string; amount: number; payment: string; refund: boolean; nf_path: string | null; nf_missing_reason: string | null;
  counts: boolean; counts_by: string | null; counts_at: string | null; created_at: string;
};

const cents = (v: number) => Math.round(Number(v) * 100);
const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + cents(r.amount), 0) / 100;

/** Gasto que desconta do limite, saldo (nunca negativo) e quanto passou. */
export function limitStatus(rows: Pick<EmergencyPurchase, "amount" | "counts">[]) {
  const spent = sum(rows.filter((r) => r.counts));
  const diff = cents(EMERGENCY_LIMIT) - cents(spent);
  return { spent, left: Math.max(0, diff) / 100, over: Math.max(0, -diff) / 100, state: stateOf(spent) };
}
export type LimitState = "over" | "reached" | "near" | "ok";
/** Ultrapassou (> 300), atingiu (= 300), perto (80% ou mais) ou dentro. */
export function stateOf(spent: number): LimitState {
  const c = cents(spent), lim = cents(EMERGENCY_LIMIT);
  return c > lim ? "over" : c === lim ? "reached" : c >= lim * 0.8 ? "near" : "ok";
}

/** Uma linha por pessoa no mês, de quem mais gastou para quem menos gastou. */
export function byPerson(rows: EmergencyPurchase[]) {
  const map = new Map<string, EmergencyPurchase[]>();
  for (const r of rows) map.set(r.user_id, [...(map.get(r.user_id) ?? []), r]);
  return [...map].map(([user_id, list]) => ({ user_id, n: list.length, total: sum(list), ...limitStatus(list) })).sort((a, b) => b.spent - a.spent || b.total - a.total);
}

export function totalBy(rows: EmergencyPurchase[], key: (r: EmergencyPurchase) => string) {
  const map = new Map<string, EmergencyPurchase[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map].map(([label, list]) => ({ label, value: sum(list), n: list.length })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
export const totalOf = sum;

/** "AAAA-MM" somado de n meses. */
export function shiftMonth(ym: string, n: number) {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
