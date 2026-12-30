/** Pesquisa de itens nas SCs (Solicitações, Comprador e Aprovador): texto aproximado, CC e pedido. O recorte (quem, cliente, data) vem do banco. */
import { splitOrders } from "@/lib/purchase-orders";

export type ScSearchFilters = {
  from: string; to: string; clients: string[];
  /** Serviço (id) ou `rateio:<cliente>`; vazio = Todos. */
  works: string[];
  mine: boolean; copied: boolean; byUsers: boolean; users: string[]; all: boolean;
  orders: string;
};
export const EMPTY_FILTERS: ScSearchFilters = { from: "", to: "", clients: [], works: [], mine: true, copied: true, byUsers: false, users: [], all: false, orders: "" };

export type ScSearchItem = { id: string; item_no: number | null; totvs_item: string | null; description: string; work_id: string | null; cc_code: string | null; order_number: string | null };
export type ScSearchHit<T> = { sc: T; own: boolean; items: ScSearchItem[] };
export type Range = [number, number];
export type ScFound<T> = { sc: T; own: boolean; items: { item: ScSearchItem; ranges: Range[] }[] };

/** Texto sem acento e minúsculo, com a posição de cada letra no texto original (para destacar). */
function fold(s: string) {
  let text = "";
  const at: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace("ø", "o");
    for (const ch of c) { text += ch; at.push(i); }
  }
  return { text, at };
}
export const foldText = (s: string) => fold(s).text;
export const searchWords = (q: string) => [...new Set(foldText(q).split(/\s+/).map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9"%]+$/g, "")).filter(Boolean))];

/** Menor número de erros (troca, falta, sobra ou inversão de letras) entre a palavra digitada e o começo de `token`. */
export function prefixDistance(word: string, token: string) {
  const n = token.length;
  let before: number[] = [], prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= word.length; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (word[i - 1] === token[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && word[i - 1] === token[j - 2] && word[i - 2] === token[j - 1]) v = Math.min(v, before[j - 2]! + 1);
      cur.push(v);
    }
    before = prev; prev = cur;
  }
  return Math.min(...prev);
}
/** Erros aceitos: nenhum em palavra curta ou com número (medida, bitola), 1 até 7 letras, 2 a partir de 8. */
export const allowedErrors = (word: string) => (/\d/.test(word) || word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

/** Pedaço do texto que corresponde à palavra; null = não corresponde. `fuzzy` = aceitar erro de digitação. */
function findWord(text: string, word: string, fuzzy: boolean): Range | null {
  // Plural digitado também acha o singular ("luvas" acha LUVA).
  for (const w of word.length > 4 && word.endsWith("s") ? [word, word.slice(0, -1)] : [word]) {
    const i = text.indexOf(w);
    if (i >= 0) return [i, i + w.length];
  }
  const max = fuzzy ? allowedErrors(word) : 0;
  if (!max) return null;
  let best: { d: number; r: Range } | null = null;
  for (const m of text.matchAll(/[a-z0-9]+/g)) {
    const d = prefixDistance(word, m[0]);
    if (d <= max && (!best || d < best.d)) best = { d, r: [m.index, m.index + m[0].length] };
  }
  return best?.r ?? null;
}

const orderKey = (s: string) => s.replace(/\s/g, "").replace(/^0+/, "").toUpperCase();
export const searchOrders = (s: string) => [...new Set(splitOrders(s).map(orderKey).filter(Boolean))];
const hasOrder = (i: ScSearchItem, wanted: string[]) => splitOrders(i.order_number).some((o) => wanted.includes(orderKey(o)));

/** CC do item para o filtro: o serviço; sem serviço, o serviço dono do CC; sem CC ou CC final 999, o rateio geral do cliente. */
export const itemWorkKey = (i: Pick<ScSearchItem, "work_id" | "cc_code">, clientId: string | null, workOfCc: Map<string, string>) =>
  i.work_id ?? (i.cc_code ? workOfCc.get(i.cc_code) : undefined) ?? (!i.cc_code || /999$/.test(i.cc_code) ? `rateio:${clientId ?? ""}` : `cc:${i.cc_code}`);

/** SCs que passam no texto (um item com todas as palavras), no CC e no pedido, com os itens que corresponderam. */
export function searchScs<T extends { client_id: string | null }>(hits: ScSearchHit<T>[], text: string, f: Pick<ScSearchFilters, "works" | "orders">, workOfCc: Map<string, string>): ScFound<T>[] {
  const words = searchWords(text), orders = searchOrders(f.orders);
  const folded = new Map(hits.flatMap((h) => h.items.map((i) => [i, fold(i.description ?? "")] as const)));
  // Palavra de 4 ou 5 letras que existe certinha em algum item não busca parecidas ("cabo" não traz CANO).
  const fuzzy = new Map(words.map((w) => [w, w.length >= 6 || ![...folded.values()].some((x) => findWord(x.text, w, false))]));
  return hits.flatMap((h) => {
    if (f.works.length && !h.items.some((i) => f.works.includes(itemWorkKey(i, h.sc.client_id, workOfCc)))) return [];
    if (f.orders.trim() && !h.items.some((i) => hasOrder(i, orders))) return [];
    if (!text.trim()) return [{ sc: h.sc, own: h.own, items: orders.length ? h.items.filter((i) => hasOrder(i, orders)).map((item) => ({ item, ranges: [] })) : [] }];
    const items = !words.length ? [] : h.items.flatMap((item) => {
      const x = folded.get(item)!;
      const found = words.map((w) => findWord(x.text, w, fuzzy.get(w)!));
      if (found.some((r) => !r)) return [];
      return [{ item, ranges: mergeRanges((found as Range[]).map(([a, b]) => [x.at[a]!, x.at[b - 1]! + 1])) }];
    });
    return items.length ? [{ sc: h.sc, own: h.own, items }] : [];
  });
}

function mergeRanges(list: Range[]) {
  const out: Range[] = [];
  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/** O que impede de pesquisar com estes filtros; null = pode. */
export function filtersError(f: ScSearchFilters): string | null {
  if (f.from && f.to && f.to < f.from) return "A data de criação até não pode ser anterior à data de.";
  if (f.all) return f.clients.length ? null : "Escolha pelo menos um cliente para mostrar todas.";
  if (f.byUsers && !f.users.length) return "Escolha pelo menos um usuário em Feitas por.";
  return f.mine || f.copied || f.byUsers ? null : "Marque pelo menos uma opção em Mostrar.";
}
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** Filtros ativos em texto, um por filtro (a bolinha conta quantos são). */
export function activeFilters(f: ScSearchFilters, names: { client: (id: string) => string; work: (id: string) => string; user: (id: string) => string }): string[] {
  const list = (one: string, many: string, ids: string[], name: (id: string) => string) =>
    `${ids.length > 1 ? many : one}: ${ids.slice(0, 3).map(name).join(", ")}${ids.length > 3 ? ` e mais ${ids.length - 3}` : ""}`;
  const who = [f.mine && "feitas por mim", f.copied && "em cópia", f.byUsers && f.users.length && list("feitas por", "feitas por", f.users, names.user)].filter(Boolean).join(", ");
  return [
    f.clients.length ? list("Cliente", "Clientes", f.clients, names.client) : "",
    f.from && f.to ? `${day(f.from)} a ${day(f.to)}` : f.from ? `Desde ${day(f.from)}` : f.to ? `Até ${day(f.to)}` : "",
    f.works.length ? list("Centro de custo", "Centros de custo", f.works, names.work) : "",
    f.all ? "Mostrar: todas" : f.mine && f.copied && !f.byUsers ? "" : `Mostrar: ${who}`,
    searchOrders(f.orders).length ? `${searchOrders(f.orders).length > 1 ? "Pedidos" : "Pedido"}: ${searchOrders(f.orders).join(", ")}` : "",
  ].filter(Boolean);
}
