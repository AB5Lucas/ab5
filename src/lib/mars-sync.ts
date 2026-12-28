/**
 * Pedidos › MARS MM: leitura da planilha "Faturamento MARS <ano>.xlsx" (aba "<ano> - <Mês>"), regras puras.
 * Em cima fica GESTÃO DE FATURAMENTO e embaixo GESTÃO DE ORDENS DE SERVIÇOS. Cada item vira um serviço próprio
 * (nunca mensal, BDI e andamento 100%). O CONTRATO SANITATION (medição mensal) não cria serviço: desde 12/2026 cada item
 * do contrato vem numa linha própria da planilha e entra como a linha do mês no serviço que já existe (sem rateio); o
 * pedido do mês (um número novo por mês) começa sem número e é preenchido quando chega.
 */
export const MARS_CLIENT = "MARS MM";
/** Pedido da 1ª medição do contrato: os serviços que têm esse pedido são os serviços do contrato. */
export const MARS_CONTRACT_ORDER = "4500777910";
export const MARS_CONTRACT_VALUE = 188131.05;
/** Pedidos com "andaime" na descrição não viram serviço: entram como linhas do serviço Contrato Andaimes. */
export const MARS_SCAFFOLD_WORK = "Contrato Andaimes";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const marsFile = (ym: string) => `Serviços/SERVIÇOS EXTERNOS/MARS MM/Faturamento MARS ${ym.slice(0, 4)}.xlsx`;
export const marsSheetName = (ym: string) => `${ym.slice(0, 4)} - ${MONTHS[Number(ym.slice(5, 7)) - 1]}`;
export const prevMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

export type MarsTable = "faturamento" | "ordens";
export type MarsRow = {
  table: MarsTable; key: string; quote: string; order: string | null; requester: string; category: string;
  description: string; value: number; status: string; notes: string; cancelled: boolean;
  /** Linha que não vira serviço: a medição "cheia" do contrato (ou item com CONTRATO SANITATION na descrição). */
  contract: boolean;
  /** Item do contrato lançado separado: linha "Medição" logo abaixo da linha CONTRATO SANITATION. */
  contractItem: boolean;
  /** Encarregado: coluna RESPONSÁVEL (ou ENCARREGADO) das ordens; vazio = não informado. */
  responsible: string;
  /** Sufixo do CC do serviço (coluna C da planilha); vazio = sem sufixo informado. */
  suffix: string;
};

export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
/** Mesma descrição de um item, sem contar a revisão do orçamento ("REV1", "REV 2", "- REV3"): a MARS troca/tira a
 *  revisão na planilha sem mudar o item, e isso não pode travar a leitura como "Nº Orç. desencontrado". */
export const descKey = (s: unknown) => norm(s).replace(/[\s\-–]*\bREV\.?\s*\d+\b/g, "").replace(/[\s\-–.,]+$/g, "").replace(/\s+/g, " ").trim();
export const sameDescription = (a: unknown, b: unknown) => descKey(a) === descKey(b);
/** Trecho onde duas descrições começam a diferir (para o aviso mostrar o que mudou, não só o começo igual). */
export const descDiff = (a: unknown, b: unknown, width = 40): [string, string] => {
  const x = String(a ?? "").trim(), y = String(b ?? "").trim();
  let k = 0;
  while (k < x.length && k < y.length && x[k] === y[k]) k++;
  const from = Math.max(0, k - 10);
  const cut = (t: string) => (from > 0 ? "…" : "") + t.slice(from, from + width) + (t.length > from + width ? "…" : "");
  return [cut(x), cut(y)];
};
const toNum = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0);
/** Nº do pedido só quando é número (Medição, SEM, "Enviar dia 15/10" = sem pedido). */
export const orderOf = (v: unknown) => { const s = String(v ?? "").replace(/\s/g, ""); return /^\d{6,}$/.test(s) ? s : null; };
export const isQuote = (s: string) => /^\d{2}\/\d+/.test(s);

export function rowKey(r: Pick<MarsRow, "quote" | "order" | "description">) {
  if (isQuote(r.quote)) return `Q:${r.quote}`;
  return r.order ? `P:${r.order}:${norm(r.description)}` : `D:${norm(r.description)}`;
}

/**
 * Coluna do sufixo do CC: título com "SUFIXO"/"SULFIXO"/"CC"/"CENTRO DE CUSTO"; sem título assim, a coluna C
 * quando ela não é nenhuma das outras (Nº Orç., pedido, cliente…).
 */
/** Sufixo do CC com 3 dígitos (regra do cadastro de serviços): "12" → "012"; CC inteiro ("2004221") → os 3 últimos;
 * outra coisa (texto, número longo) → vazio, para não gravar valor inválido. */
export function ccSuffix(raw: unknown): string {
  const d = String(raw ?? "").trim().replace(/\.0+$/, "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length <= 3) return d.padStart(3, "0");
  if (d.length <= 7) return d.slice(-3);
  return "";
}

export function suffixCol(cells: string[]): number {
  const byName = cells.findIndex((c) => /SU?L?FIXO|^CC$|CENTRO DE CUSTO/.test(c));
  if (byName >= 0) return byName;
  const c = cells[2] ?? "";
  return !c || !/ORC|PEDIDO|CLIENTE|CATEGORIA|DESCRI|VALOR|STATUS|OBSERVA|NF|DATA|RESPONS|PRAZO/.test(c) ? 2 : -1;
}

/** Lê as duas tabelas da aba do mês pelos títulos e cabeçalhos (colunas achadas pelo nome). */
export function parseMarsSheet(rows: unknown[][]): MarsRow[] {
  const out: MarsRow[] = [];
  let table: MarsTable | null = null;
  let col: Record<string, number> | null = null;
  // Bloco do contrato: a linha CONTRATO SANITATION (medição cheia) e, logo abaixo, uma linha "Medição" por item.
  let head: MarsRow | null = null;
  for (const raw of rows) {
    const cells = (raw ?? []).map(norm);
    const first = cells.find(Boolean) ?? "";
    if (first.startsWith("GESTAO DE FATURAMENTO")) { table = "faturamento"; col = null; head = null; continue; }
    if (first.startsWith("GESTAO DE ORDENS")) { table = "ordens"; col = null; head = null; continue; }
    if (!table) continue;
    if (!col) {
      if (cells.some((c) => c.includes("PEDIDO")) && cells.some((c) => c.startsWith("DESCRI"))) {
        const at = (p: (c: string) => boolean) => cells.findIndex(p);
        col = {
          quote: at((c) => c.includes("ORC")), order: at((c) => c.includes("PEDIDO")), requester: at((c) => c === "CLIENTE"),
          category: at((c) => c === "CATEGORIA"), description: at((c) => c.startsWith("DESCRI")), value: at((c) => c === "VALOR"),
          status: at((c) => c === "STATUS"), notes: at((c) => c.startsWith("OBSERVA")),
          suffix: suffixCol(cells), responsible: at((c) => /^(RESPONSAVEL|ENCARREGADO)/.test(c)),
        };
      }
      continue;
    }
    const get = (k: string) => (col![k]! >= 0 ? raw[col![k]!] : "");
    const description = String(get("description") ?? "").trim();
    const quote = String(get("quote") ?? "").trim();
    if (!description && !quote) { table = null; col = null; head = null; continue; } // linha do total: fim da tabela
    const value = Math.round(toNum(get("value")) * 100) / 100;
    const order = orderOf(get("order"));
    const status = String(get("status") ?? "").trim();
    const notes = String(get("notes") ?? "").trim();
    const suffix = ccSuffix(get("suffix"));
    const nd = norm(description);
    const loose = !isQuote(quote); // "Medição", "Contrato", vazio: linha sem Nº Orç.
    const full = loose && /^CONTRATO SANITATION/.test(nd);
    let contract = /CONTRATO SANITATION/.test(nd);
    let contractItem = false;
    if (full) {
      // "CONTRATO SANITATION" sozinho e com valor, dentro do bloco, é o item do serviço Contrato Sanitation.
      if (head && value > 0 && sameName(description) === "CONTRATO SANITATION") { contract = false; contractItem = true; }
    } else if (head && loose && /^MEDICAO/.test(norm(quote)) && !/INBOUND|CARTA DE MEDICAO/.test(nd)) {
      contractItem = true;
      // Bloco sem a linha cheia: começou direto pelo item "CONTRATO SANITATION" com valor.
      if (head.contract && head.value > 0 && sameName(head.description) === "CONTRATO SANITATION") { head.contract = false; head.contractItem = true; }
    } else head = null;
    const r = {
      table, quote, order, description, value, status, notes, suffix, contract, contractItem,
      responsible: String(get("responsible") ?? "").trim(),
      requester: String(get("requester") ?? "").trim(), category: String(get("category") ?? "").trim(),
      cancelled: /CANCELAD/.test(norm(`${status} ${notes}`)),
    };
    const row: MarsRow = { ...r, key: rowKey(r) };
    if (full && !head) head = row;
    out.push(row);
  }
  return out;
}

/** Calderaria da MARS: serviço no nome do Carlos Alberto ("Kaká") ou do Silvio tem o RDO feito pelo Gleydson (pedido do usuário, 28/12). */
export const rdoPersonName = (text: string) => /\b(KAKA|SILVIO|CARLOS ALBERTO)\b/.test(norm(text)) ? "Gleydson Roberto" : text;

/**
 * Colaborador do nome curto da planilha ("Jacó Abrantes", "Neilson", "Kaká/Silvio"): 1º nome igual e todas as palavras no
 * nome completo. Nome repetido: vale quem tem acesso ao cliente (preferred). Sem um único resultado, não chuta.
 */
export function matchPerson(text: string, people: { id: string; full_name: string }[], preferred: ReadonlySet<string> = new Set()): string | null {
  for (const part of text.split(/[/,;]| E /i)) {
    const w = norm(part).split(" ").filter(Boolean);
    if (!w.length) continue;
    const hit = people.filter((p) => { const n = norm(p.full_name).split(" "); return n[0] === w[0] && w.every((x) => n.includes(x)); });
    const pick = hit.length > 1 ? hit.filter((p) => preferred.has(p.id)) : hit;
    if (pick.length === 1) return pick[0]!.id;
  }
  return null;
}

/** ref "saldo:<Nº Orç.>" = linha de abatimento de saldo (lib/mars-saldo.ts): não é a linha do contrato do mês. */
export type MarsOrder = { number?: string | null; value?: number | string | null; date?: string | null; ref?: string | null };
export const isSaldoLine = (o: MarsOrder) => String(o.ref ?? "").startsWith("saldo:");
export type MarsWork = { id: string; name: string; quote_number: string | null; orders: MarsOrder[] | null; active?: boolean | null };

/**
 * Serviço que já tem o item: mesmo Nº Orç.; o pedido já lançado em algum serviço (menos a Base Calderaria, encerrada em
 * 01/12, e menos um serviço de outro Nº Orç. — mesmo pedido em outro orçamento é serviço próprio); serviço com o mesmo
 * nome (criado à mão, sem Nº Orç.); medição Inbound vai ao serviço Inbound. Assim a leitura não duplica serviços.
 * `skip` = serviços do contrato: só recebem os itens do contrato, nunca um item comum pelo pedido ou pelo nome
 * (o pedido da medição aparece também em itens "abatidos do saldo").
 */
export function matchWork(r: MarsRow, works: MarsWork[], skip?: Set<string>): MarsWork | undefined {
  if (isQuote(r.quote)) { const w = works.find((x) => (x.quote_number ?? "").trim() === r.quote); if (w) return w; }
  const pool = works.filter((x) => !/^BASE CALDE?I?RARIA/.test(norm(x.name)) && !skip?.has(x.id));
  if (r.order) {
    const w = pool.find((x) => (x.orders ?? []).some((o) => String(o.number ?? "") === r.order)
      && !(isQuote(r.quote) && isQuote(x.quote_number ?? "") && (x.quote_number ?? "").trim() !== r.quote));
    if (w) return w;
  }
  const name = sameName(r.description);
  if (name) { const w = pool.find((x) => sameName(x.name) === name); if (w) return w; }
  for (const l of PENDING_MANUAL_LINKS) {
    if (!l.test(name)) continue;
    const w = pool.find((x) => x.id === l.workId && !isQuote((x.quote_number ?? "").trim()));
    if (w) return w;
  }
  if (/INBOUND/.test(norm(r.description))) return works.find((x) => /INBOU/.test(norm(x.name)));
  return undefined;
}

/**
 * Serviços criados à mão antes do item existir na planilha, com nome que não bate exatamente: o item da planilha
 * cujo nome passa no teste é ligado a esse serviço em vez de criar outro (só enquanto o serviço não tem Nº Orç.).
 * `test` recebe o nome comparável (sameName).
 */
export const PENDING_MANUAL_LINKS: { workId: string; label: string; test: (name: string) => boolean }[] = [
  {
    // 19/12/2026 (pedido do usuário): "LIMPEZA DO CICLONE DE SECADOR L2", criado à mão.
    workId: "3d4eccbe-7dff-47a2-b5d6-bd4b38d0e483",
    label: "LIMPEZA DO CICLONE DE SECADOR L2",
    test: (n) => /\bCICLONES?\b/.test(n) && /\bSECADOR(ES)?\b/.test(n) && /\b(L ?2|LINHA 2)\b/.test(n)
      && !/\b(RESFRIADOR|ADC|DOMINGO|ANDAIME)\b/.test(n),
  },
];
/** Nome comparável (sem acento, pontuação e espaços repetidos). */
export const sameName = (s: string | null | undefined) => norm(s ?? "").replace(/[^A-Z0-9]+/g, " ").trim();

/**
 * Itens a tratar: a tabela de ordens e, da de faturamento, só o que não está nas ordens (mesmo Nº Orç. ou pedido):
 * pedido faturado que nunca passou pela tabela de ordens também precisa existir. Na 1ª leitura, o faturamento inteiro.
 * Um por chave; sem cancelados e sem valor.
 */
export function rowsToSync(rows: MarsRow[], firstRun: boolean): MarsRow[] {
  const seen = new Set<string>();
  // A tabela de ordens vale mais (valor do pedido; no faturamento o mesmo orçamento pode vir em parcelas).
  // Item das ordens ainda sem pedido: o pedido que já aparece no faturamento (mesmo Nº Orç.) vale para ele.
  const billedOrder = new Map(rows.filter((r) => r.table === "faturamento" && isQuote(r.quote) && r.order).map((r) => [r.quote, r.order]));
  const ordens = rows.filter((r) => r.table === "ordens").map((r) => (!r.order && isQuote(r.quote) && billedOrder.has(r.quote) ? { ...r, order: billedOrder.get(r.quote)! } : r));
  const quotes = new Set(ordens.map((r) => r.quote).filter((q) => isQuote(q)));
  const orders = new Set(ordens.map((r) => r.order).filter(Boolean));
  const sorted = [...ordens, ...rows.filter((r) => r.table === "faturamento")];
  return sorted.filter((r) => {
    if (r.contract || r.contractItem || r.cancelled || !(r.value > 0)) return false;
    if (r.table === "faturamento" && !firstRun && ((isQuote(r.quote) && quotes.has(r.quote)) || (r.order && orders.has(r.order)) || (!r.order && !isQuote(r.quote)))) return false;
    if (seen.has(r.key)) return false;
    seen.add(r.key);
    return true;
  });
}

const money = (n: number) => Math.round(n * 100) / 100;
const numOf = (o: MarsOrder) => String(o.number ?? "").trim();
const monthOf = (o: MarsOrder) => String(o.date ?? "").slice(0, 7);
/** Linha de pedido ainda sem número ("", "-", SEM, S/N). */
export const blankNumber = (n: unknown) => { const s = norm(n); return !s || s === "-" || /^(SEM|S\/N)\b/.test(s); };

/**
 * Pedido de um item num serviço que já existe, sem duplicar a linha: o serviço já tem o número → nada; tem uma única
 * linha sem número com o mesmo valor → o número entra nela (o pedido chegou); senão, linha nova. null = nada a gravar.
 */
export function attachOrder(orders: MarsOrder[], order: string | null, value: number, date: string): MarsOrder[] | null {
  if (!order) return null;
  if (orders.some((o) => numOf(o) === order)) return null;
  const blanks = orders.map((o, i) => ({ o, i })).filter((x) => blankNumber(x.o.number) && money(Number(x.o.value ?? 0)) === money(value));
  if (blanks.length === 1) {
    const next = orders.slice();
    next[blanks[0]!.i] = { ...blanks[0]!.o, number: order };
    return next;
  }
  return [...orders, { number: order, value, date }];
}

// ---- Contrato Sanitation: itens lançados separados na planilha (desde 12/2026) ----

/** Número provisório das leituras antigas ("MEDIÇÃO 2026-12"); hoje a linha do mês nasce sem número. */
export const isContractPlaceholder = (n: unknown) => /^MEDI[ÇC][ÃA]O \d{4}-\d{2}$/i.test(String(n ?? "").trim());

/** Serviços do contrato: os que têm o pedido da 1ª medição ou uma linha provisória de medição, e os já ligados a um item. */
export function contractWorkIds(works: MarsWork[], known: Iterable<string> = []): Set<string> {
  const has = new Set(works.map((w) => w.id));
  const ids = new Set<string>([...known].filter((id) => has.has(id)));
  for (const w of works) if ((w.orders ?? []).some((o) => numOf(o) === MARS_CONTRACT_ORDER || isContractPlaceholder(numOf(o)))) ids.add(w.id);
  return ids;
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

export type ContractItem = { workId: string; name: string; value: number; rows: { nameKey: string; description: string; value: number }[] };

/**
 * Cada item do contrato vai para o serviço que já existe, nunca para um novo: pelo vínculo já gravado (`known`: nome do
 * item → serviço), pelo mesmo nome e, por último, pelo nome quase igual (até 2 letras de diferença, ex.: "Ciclfiltro" ×
 * "Ciclofiltro") entre os serviços do contrato que sobraram. Dois itens do mesmo serviço somam. Sem serviço = `unmatched`.
 */
export function matchContractItems(rows: MarsRow[], works: MarsWork[], known: Map<string, string>, ids: Set<string>): { items: ContractItem[]; unmatched: MarsRow[] } {
  const taken = new Map<string, ContractItem>();
  const add = (r: MarsRow, w: MarsWork) => {
    const cur = taken.get(w.id) ?? { workId: w.id, name: w.name, value: 0, rows: [] };
    cur.value = money(cur.value + r.value);
    cur.rows.push({ nameKey: sameName(r.description), description: r.description, value: r.value });
    taken.set(w.id, cur);
  };
  const pool = works.filter((x) => !/^BASE CALDE?I?RARIA/.test(norm(x.name)));
  const later: MarsRow[] = [];
  for (const r of rows) {
    const k = sameName(r.description);
    const w = (known.has(k) ? works.find((x) => x.id === known.get(k)) : undefined)
      ?? pool.find((x) => ids.has(x.id) && sameName(x.name) === k)
      ?? pool.find((x) => sameName(x.name) === k);
    if (w) add(r, w); else later.push(r);
  }
  const unmatched: MarsRow[] = [];
  for (const r of later) {
    const k = sameName(r.description);
    const near = pool.filter((x) => ids.has(x.id) && !taken.has(x.id)).map((x) => ({ x, d: editDistance(sameName(x.name), k) }))
      .filter((c) => c.d <= 2).sort((a, b) => a.d - b.d);
    if (near.length && (near.length === 1 || near[0]!.d < near[1]!.d)) add(r, near[0]!.x); else unmatched.push(r);
  }
  return { items: [...taken.values()], unmatched };
}

/** Pedido que a planilha traz no bloco do contrato (o mais repetido entre os itens). */
export function contractSheetOrder(rows: MarsRow[]): string | null {
  const count = new Map<string, number>();
  for (const r of rows) if (r.order) count.set(r.order, (count.get(r.order) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Linhas do contrato do mês num serviço: data no mês e número = o pedido do mês, o provisório antigo ou sem número.
 * É por elas que a leitura acha a linha que já lançou, para atualizar em vez de criar outra.
 */
export function contractMonthLines(w: MarsWork, ym: string, number = ""): number[] {
  return (w.orders ?? []).flatMap((o, i) =>
    (!isSaldoLine(o) && monthOf(o) === ym && (blankNumber(o.number) || isContractPlaceholder(numOf(o)) || (!!number && numOf(o) === number)) ? [i] : []));
}

/**
 * Começo do mês, antes de a planilha trazer os itens: cada serviço do contrato repete o valor da sua linha do contrato
 * no último mês lançado (a planilha corrige o valor e o pedido preenche o número depois).
 */
export function carryContract(works: MarsWork[], ym: string, ids: Set<string>, isContractNumber: (n: string) => boolean): ContractItem[] {
  const lines = works.filter((w) => ids.has(w.id)).flatMap((w) => (w.orders ?? [])
    .filter((o) => !isSaldoLine(o) && monthOf(o) && monthOf(o) < ym && isContractNumber(numOf(o)))
    .map((o) => ({ w, month: monthOf(o), value: Number(o.value ?? 0) })));
  const last = lines.reduce((m, l) => (l.month > m ? l.month : m), "");
  const out = new Map<string, ContractItem>();
  for (const l of lines) {
    if (l.month !== last || !(l.value > 0)) continue;
    const cur = out.get(l.w.id) ?? { workId: l.w.id, name: l.w.name, value: 0, rows: [] };
    cur.value = money(cur.value + l.value);
    out.set(l.w.id, cur);
  }
  return [...out.values()];
}

/**
 * Linhas do contrato no mês, uma por serviço, com o valor do item e o pedido do mês ("" = sem número): atualiza a linha
 * que já existe (nunca cria a 2ª no mesmo mês; sobra repetida é tirada), cria a que falta e tira a de quem saiu do
 * contrato (`drop`). Devolve só os serviços que mudaram, com a lista nova de pedidos.
 */
export function planContractMonth(works: MarsWork[], ym: string, items: { workId: string; value: number }[], number: string, date: string, drop: string[] = []): Map<string, MarsOrder[]> {
  const changed = new Map<string, MarsOrder[]>();
  for (const it of items) {
    const w = works.find((x) => x.id === it.workId);
    if (!w) continue;
    const orders = (w.orders ?? []).slice();
    const [first, ...extra] = contractMonthLines(w, ym, number);
    if (first === undefined) { changed.set(w.id, [...orders, { number, value: it.value, date }]); continue; }
    const cur = orders[first]!;
    if (numOf(cur) === number && money(Number(cur.value ?? 0)) === money(it.value) && !extra.length) continue;
    orders[first] = { ...cur, number, value: it.value };
    changed.set(w.id, orders.filter((_, i) => !extra.includes(i)));
  }
  for (const id of drop) {
    const w = works.find((x) => x.id === id);
    const idx = w ? contractMonthLines(w, ym, number) : [];
    if (w && idx.length) changed.set(id, (w.orders ?? []).filter((_, i) => !idx.includes(i)));
  }
  return changed;
}

/** Item de andaime pela Categoria (coluna B; sem categoria, pela descrição): vai para o Contrato Andaimes em vez de criar serviço. */
export const isScaffoldRow = (r: Pick<MarsRow, "description"> & { category?: string }) =>
  (r.category ?? "").trim() ? /ANDAIME/.test(norm(r.category)) : /ANDAIME/.test(norm(r.description));
export const findScaffoldWork = (works: MarsWork[]) => works.find((w) => norm(w.name) === norm(MARS_SCAFFOLD_WORK));
/** Item de caldeiraria pela Categoria (CALDEIRARIA/MECANICA…): vai para a Base Calderaria em vez de criar serviço. */
export const isBoilerRow = (r: { category?: string }) => /CALDE?I?RARIA|CALDERARIA/.test(norm(r.category ?? ""));
export const findBoilerWork = (works: MarsWork[]) => works.find((w) => /^BASE CALDE?I?RARIA/.test(norm(w.name)));
