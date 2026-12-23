/** Compras emergenciais (mig 0371): opções do antigo Forms e as contas do limite mensal. */
export const EMERGENCY_LIMIT = 300;
export const OTHER = "Outra";

/** Nome novo aqui precisa entrar também em emergency_authorizer_id e emergency_my_tabs no banco (migs 0380 e 0381), senão a pessoa não recebe a compra para dar ciência. */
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
export const PAYMENTS = ["CARTÃO DE CRÉDITO", "DINHEIRO", "BOLETO/PIX"];

export type EmergencyPurchase = {
  id: string; user_id: string | null; person_name: string | null; forms_id: number | null; authorized_by: string; authorized_how: string; category: string; destination: string; department: string | null; execution: string | null;
  client_id: string | null; work_id: string | null; cc_code: string | null;
  purchase_date: string; supplier: string; reason: string; amount: number; payment: string; refund: boolean; nf_path: string | null; nf_paths: string[]; nf_missing_reason: string | null;
  counts: boolean; counts_by: string | null; counts_at: string | null; po_number: string | null; po_by: string | null; po_at: string | null; po_file_path: string | null; authorized_user_id: string | null; ack_at: string | null; created_at: string;
};

/** Arquivos da nota fiscal (nf_path sozinho só em registro feito por tela antiga). */
export const nfFiles = (r: Pick<EmergencyPurchase, "nf_path" | "nf_paths">) => (r.nf_paths?.length ? r.nf_paths : r.nf_path ? [r.nf_path] : []);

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

/** Usuário do HUB; no histórico do Forms, o nome de quem não tem usuário. */
export const personKey = (r: Pick<EmergencyPurchase, "user_id" | "person_name">) => r.user_id ?? r.person_name ?? "";

/** Uma linha por pessoa no mês, de quem mais gastou para quem menos gastou. */
export function byPerson(rows: EmergencyPurchase[]) {
  const map = new Map<string, EmergencyPurchase[]>();
  for (const r of rows) map.set(personKey(r), [...(map.get(personKey(r)) ?? []), r]);
  return [...map].map(([key, list]) => ({ key, n: list.length, total: sum(list), ...limitStatus(list) })).sort((a, b) => b.spent - a.spent || b.total - a.total);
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
