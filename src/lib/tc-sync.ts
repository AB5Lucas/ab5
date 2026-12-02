/**
 * Pedidos › Três Corações: leitura da planilha "GM - FATURAMENTO - <ano>.xlsx" (uma aba por mês: "Agosto", "Setembro"…),
 * regras puras. Em cada aba ficam GESTÃO DE FATURAMENTO (em cima) e GESTÃO DE ORDENS DE SERVIÇOS (embaixo).
 * Colunas: Nº ORÇ. | Nº PC | CLIENTE | CATEGORIA | DESCRIÇÃO | VALOR | Nº NF ou STATUS | DATA CONCLUSÃO ou PROGRAMAÇÃO.
 * CLIENTE e CATEGORIA não são usadas. Nas ordens só entram linhas com Nº PC. Cada pedido vira uma linha (número, valor,
 * data) do serviço do produto da descrição (BATATA → Limpeza Setor de Batatas, EXTRUSADOS → Yokitos, AMENDOIM →
 * Amendoim); produto sem serviço fica pendente na aba até alguém escolher o serviço (escolha lembrada pelo produto).
 */
export const TC_CLIENT = "TRÊS CORAÇÕES";
/** Primeiro mês lido: antes disso os pedidos estão só no histórico financeiro (finance_history). */
export const TC_START = "2026-08";
export const TC_DIR = "Serviços/SERVIÇOS EXTERNOS/3 CORAÇÕES/GESTÃO - TRÊS CORAÇÕES/03 CORAÇÕES - FATURAMENTO";
/** O nome do arquivo muda com o ano (GM - FATURAMENTO - 2027.xlsx na virada). */
export const tcFile = (year: number | string) => `${TC_DIR}/GM - FATURAMENTO - ${year}.xlsx`;
/** Controle em mars_sync_items (mesmo formato da MARS, sem tabela nova): itens "3C:<pedido>", escolhas "3CP:<produto>". */
export const TC_ITEM_PREFIX = "3C:";
export const TC_PRODUCT_PREFIX = "3CP:";

const MONTHS = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const money = (n: number) => Math.round(n * 100) / 100;
const toNum = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/[R$\s]/g, "").replace(/\./g, "").replace(",", ".")) || 0);

/** Mês da aba pelo nome ("Agosto" → "2026-08" no arquivo de 2026); aba que não é mês (Relação Manutenção) → null. */
export function sheetMonth(name: string, year: number): string | null {
  const i = MONTHS.indexOf(norm(name));
  return i < 0 ? null : `${year}-${String(i + 1).padStart(2, "0")}`;
}

/** Nº PC: um ou mais números de 6+ dígitos ("200857081-200863209" = dois). "-", vazio ou texto = sem pedido. */
export function orderNumbers(v: unknown): string[] {
  const s = typeof v === "number" ? String(Math.trunc(v)) : String(v ?? "");
  return [...new Set(s.match(/\d{6,}/g) ?? [])];
}

/** Data da planilha (número de série do Excel, "dd/mm/aaaa" ou "aaaa-mm-dd") → "aaaa-mm-dd"; "A definir" → null. */
export function sheetDate(v: unknown): string | null {
  if (typeof v === "number" && v > 30000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export type TcTable = "faturamento" | "ordens";
export type TcRow = {
  table: TcTable; ym: string; line: number; quote: string; orders: string[]; description: string; value: number;
  /** Nº NF (faturamento) ou STATUS (ordens). */
  info: string;
  /** Data de conclusão (faturamento) ou de programação (ordens); null quando a planilha não tem data. */
  date: string | null;
};

/**
 * Lê as duas tabelas de uma aba. O título "GESTÃO DE FATURAMENTO"/"GESTÃO DE ORDENS" decide a tabela das linhas
 * abaixo; a linha de títulos (com DESCRIÇÃO e VALOR) define as colunas. Linha de total (sem descrição) é pulada.
 */
export function parseTcSheet(grid: unknown[][], ym: string): TcRow[] {
  const out: TcRow[] = [];
  let table: TcTable | null = null;
  let cols: Record<string, number> | null = null;
  grid.forEach((line, i) => {
    const cells = (line ?? []).map((c) => norm(c));
    const joined = cells.join(" ");
    if (joined.includes("GESTAO DE FATURAMENTO")) { table = "faturamento"; cols = null; return; }
    if (joined.includes("GESTAO DE ORDENS")) { table = "ordens"; cols = null; return; }
    if (!table) return;
    const desc = cells.findIndex((c) => c === "DESCRICAO");
    if (desc >= 0 && cells.some((c) => c === "VALOR")) {
      const find = (re: RegExp, fallback: number) => { const k = cells.findIndex((c) => re.test(c)); return k >= 0 ? k : fallback; };
      cols = {
        quote: find(/^N.? ?ORC/, 0), order: find(/^N.? ?(PC|PEDIDO)|^PEDIDO/, 1), desc, value: cells.indexOf("VALOR"),
        info: find(table === "faturamento" ? /^N.? ?NF/ : /^STATUS/, 6), date: find(/^DATA|PROGRAMACAO/, 7),
      };
      return;
    }
    if (!cols) return;
    const c = cols;
    const description = String(line?.[c["desc"]!] ?? "").replace(/\s+/g, " ").trim();
    if (!description) return;
    out.push({
      table, ym, line: i + 1, quote: String(line?.[c["quote"]!] ?? "").trim(), orders: orderNumbers(line?.[c["order"]!]),
      description, value: money(toNum(line?.[c["value"]!])), info: String(line?.[c["info"]!] ?? "").trim(), date: sheetDate(line?.[c["date"]!]),
    });
  });
  return out;
}

/** Produto da linha (o que liga a linha ao serviço): o começo da descrição antes do " - ", sem "ADENDO (…)". */
export function productOf(description: string): string {
  const parts = norm(description).split(/\s[-–]\s/).map((p) => p.trim()).filter(Boolean);
  const first = parts.find((p) => !/^ADENDO\b/.test(p)) ?? parts[0] ?? "";
  return first.replace(/[^A-Z0-9 ]/g, "").trim();
}

/** Palavra que identifica o serviço de cada produto (pelo nome do serviço no Hub). */
const PRODUCT_WORK: { product: RegExp; work: RegExp }[] = [
  { product: /BATATA/, work: /BATATA/ },
  { product: /EXTRUSAD|YOKITO/, work: /YOKITO|EXTRUSAD/ },
  { product: /AMENDOIM/, work: /AMENDOIM/ },
];

export type TcWork = { id: string; name: string; active?: boolean | null; orders: TcOrder[] | null };
export type TcOrder = { number?: string | null; value?: number | null; date?: string | null; [k: string]: unknown };

/** Serviço do produto: a escolha gravada (3CP:<produto>) vale primeiro; senão o serviço ativo cujo nome tem a palavra. */
export function workForProduct(product: string, works: TcWork[], chosen: Map<string, string>): TcWork | null {
  const id = chosen.get(product);
  if (id) return works.find((w) => w.id === id) ?? null;
  const rule = PRODUCT_WORK.find((r) => r.product.test(product));
  if (!rule) return null;
  const hits = works.filter((w) => rule.work.test(norm(w.name)));
  return hits.find((w) => w.active !== false) ?? hits[0] ?? null;
}

/** Pedido consolidado: o que a leitura grava como uma linha do serviço. */
export type TcItem = {
  key: string; orders: string[]; number: string; value: number; date: string; quote: string; description: string;
  product: string; source: TcTable; ym: string; info: string; rows: number;
};

/**
 * Junta as linhas por pedido. Faturamento manda: as linhas do faturamento (de todas as abas) somam, data = a
 * conclusão mais antiga. Pedido que só está nas ordens: as linhas da aba mais nova somam (a mesma ordem copiada de
 * um mês para o outro não dobra), data = a programação mais antiga dela. Sem data na planilha = dia 1º da aba.
 * Linhas sem pedido ficam fora (ordens sem Nº PC não entram; faturamento sem pedido vai para `skipped`).
 */
export function consolidate(rows: TcRow[], start = TC_START): { items: TcItem[]; skipped: TcRow[] } {
  const skipped: TcRow[] = [];
  const groups = new Map<string, TcRow[]>();
  for (const r of rows) {
    if (r.ym < start) continue;
    if (!r.orders.length) { if (r.table === "faturamento") skipped.push(r); continue; }
    if (!(r.value > 0)) { skipped.push(r); continue; }
    const key = r.orders.join("-");
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const items: TcItem[] = [];
  for (const [key, list] of groups) {
    const fat = list.filter((r) => r.table === "faturamento");
    let use = fat;
    if (!fat.length) {
      const last = list.map((r) => r.ym).sort().pop()!;
      use = list.filter((r) => r.ym === last);
    }
    const first = use.slice().sort((a, b) => (a.date ?? `${a.ym}-01`).localeCompare(b.date ?? `${b.ym}-01`))[0]!;
    items.push({
      key: `${TC_ITEM_PREFIX}${key}`, orders: first.orders, number: first.orders.join(" / "), value: money(use.reduce((a, r) => a + r.value, 0)),
      date: first.date ?? `${first.ym}-01`, quote: first.quote, description: first.description, product: productOf(first.description),
      source: fat.length ? "faturamento" : "ordens", ym: first.ym, info: [...new Set(use.map((r) => r.info).filter(Boolean))].join(", "), rows: use.length,
    });
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  return { items, skipped };
}

const digits = (v: unknown) => String(v ?? "").match(/\d{6,}/g) ?? [];
/** Linha do pedido num serviço: alguma das linhas tem um dos números do pedido. */
export function findOrderLine(works: TcWork[], numbers: string[]): { work: TcWork; index: number } | null {
  for (const work of works) {
    const index = (work.orders ?? []).findIndex((o) => digits(o.number).some((n) => numbers.includes(n)));
    if (index >= 0) return { work, index };
  }
  return null;
}

export type TcAction =
  | { kind: "add"; workId: string; order: TcOrder }
  | { kind: "update"; workId: string; index: number; order: TcOrder; before: TcOrder }
  | { kind: "same"; workId: string }
  | { kind: "pending" };

/**
 * O que fazer com cada pedido. Pedido que já está em algum serviço da Três Corações fica nele (nunca é movido) e
 * recebe o valor e a data da planilha (vale a planilha); pedido novo entra no serviço do produto; sem serviço, pendente.
 */
export function planItem(item: TcItem, works: TcWork[], chosen: Map<string, string>): TcAction {
  const hit = findOrderLine(works, item.orders);
  if (hit) {
    const before = (hit.work.orders ?? [])[hit.index]!;
    const sameValue = money(Number(before.value ?? 0)) === item.value;
    const sameDate = String(before.date ?? "").slice(0, 10) === item.date;
    if (sameValue && sameDate) return { kind: "same", workId: hit.work.id };
    return { kind: "update", workId: hit.work.id, index: hit.index, before, order: { ...before, value: item.value, date: item.date } };
  }
  const work = workForProduct(item.product, works, chosen);
  if (!work) return { kind: "pending" };
  return { kind: "add", workId: work.id, order: { number: item.number, value: item.value, date: item.date } };
}

/**
 * Rateio das lavadoras (pedido do usuário, 02/12/2026): o custo de cada lavadora é dividido em 24 execuções. Cada
 * execução (linha de pedido do serviço, da mais antiga para a mais nova, a partir da primeira) recebe um lançamento por
 * item = valor unitário (total ÷ 24) × quantidade, até a 24ª. Execução de um mês que já tem lançamento manual de
 * lavadora (descrição com "lavadora", fora do rateio) não recebe: vale o manual; ela conta nas 24 do mesmo jeito.
 */
export const TC_RATEIO_EXECUTIONS = 24;
export const TC_RATEIO_CATEGORY = "ferramentas";
export type RateioItem = { name: string; qty: number; unit: number };
export const TC_RATEIO: { product: string; items: RateioItem[] }[] = [
  { product: "BATATA", items: [
    { name: "Lavadora 10/25 new", qty: 4, unit: 750 },
    { name: "Lavadora 7/18 new", qty: 1, unit: 337.5 },
    { name: "Lavadora 7/16 cage", qty: 1, unit: 1527.78 },
  ] },
  { product: "EXTRUSADOS", items: [
    { name: "Lavadora 10/25 new", qty: 2, unit: 750 },
    { name: "Lavadora 7/18 new", qty: 2, unit: 337.5 },
  ] },
];
/** Descrição do lançamento; o "pedido <nº>" no fim é o que a leitura usa para não lançar duas vezes. */
export const rateioDescription = (item: RateioItem, n: number, order: string) =>
  `${item.name}${item.qty > 1 ? ` (${item.qty} un)` : ""} · rateio ${n}/${TC_RATEIO_EXECUTIONS} · pedido ${order}`;
const RATEIO_RE = /^(.*?)(?: \(\d+ un\))? · rateio \d+\/\d+ · pedido (.+)$/;
const rateioKey = (description: string) => { const m = description.match(RATEIO_RE); return m ? `${m[1]}|${m[2]}` : null; };

export type RateioEntry = { entry_date: string; description: string; amount: number; category: string };
/**
 * Lançamentos do rateio que faltam num serviço: as 24 primeiras execuções (linhas com número de pedido e data) × itens,
 * menos as que já existem (mesmo item e pedido na descrição) e as de mês com lavadora lançada à mão. Nunca apaga nem
 * renumera os já lançados.
 */
export function rateioEntries(orders: TcOrder[], items: RateioItem[], existing: { description: string; entry_date: string }[]): RateioEntry[] {
  const have = new Set(existing.map((e) => rateioKey(e.description)).filter((k): k is string => !!k));
  const manualMonths = new Set(existing.filter((e) => /lavadora/i.test(e.description) && !RATEIO_RE.test(e.description)).map((e) => String(e.entry_date).slice(0, 7)));
  const execs = orders
    .filter((o) => String(o.number ?? "").trim() && /^\d{4}-\d{2}-\d{2}/.test(String(o.date ?? "")))
    .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)))
    .slice(0, TC_RATEIO_EXECUTIONS);
  const out: RateioEntry[] = [];
  execs.forEach((o, i) => {
    const date = String(o.date).slice(0, 10);
    if (manualMonths.has(date.slice(0, 7))) return;
    const order = String(o.number).trim();
    for (const it of items) {
      if (have.has(`${it.name}|${order}`)) continue;
      out.push({ entry_date: date, description: rateioDescription(it, i + 1, order), amount: money(it.unit * it.qty), category: TC_RATEIO_CATEGORY });
    }
  });
  return out;
}

/** Arquivos lidos numa execução: o do ano atual e o do anterior (dezembro ainda é acertado em janeiro). */
export function tcYears(today: string): number[] {
  const y = Number(today.slice(0, 4));
  return [y - 1, y].filter((x) => `${x}-12` >= TC_START);
}
