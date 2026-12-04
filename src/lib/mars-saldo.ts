/**
 * Pedidos › MARS MM, saldo do cliente: aba "SALDO CLIENTE" da planilha "Faturamento MARS <ano>.xlsx", regras puras.
 * A aba é um extrato: linha com nº de pedido (ou RESIDUAL) é entrada de saldo; linha com Nº Orç. é saída (um serviço
 * ou um adicional abatido do saldo). A coluna "Adicional de" (F) diz de qual item do contrato a saída é adicional;
 * vazia = serviço próprio. Cada saída consome os pedidos de saldo do mais antigo para o mais novo e pode pegar um pouco
 * de cada um: no Hub ela vira linhas de pedido "pedido de saldo → valor abatido" no serviço de destino, e a linha do
 * pedido no serviço de origem diminui o mesmo tanto, para o pedido não contar em dobro.
 */
import { blankNumber, isQuote, isSaldoLine, norm, orderOf, sameName, type MarsOrder, type MarsRow } from "./mars-sync";

export const SALDO_SHEET = "SALDO CLIENTE";
/** "Pedido" das linhas abatidas do saldo residual (entrada sem número de pedido). */
export const SALDO_RESIDUAL = "SALDO RESIDUAL";
export const saldoRef = (quote: string) => `saldo:${quote}`;

const money = (n: number) => Math.round(n * 100) / 100;
const toNum = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0);
/** Data do Excel (nº de série) ou texto dd/mm/aaaa → aaaa-mm-dd. */
export function sheetDate(v: unknown): string | null {
  if (typeof v === "number" && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 86400_000)).toISOString().slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v ?? "").trim());
  return m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : null;
}

export type SaldoRow = {
  /** Conta (título "SALDO - <solicitante>"). */
  account: string; kind: "credit" | "debit"; description: string;
  /** Entrada: nº do pedido (null = residual). Saída: null. */
  order: string | null;
  /** Saída: Nº Orç. Entrada: Nº Orç. citado na descrição (serviço de origem), se houver. */
  quote: string; date: string | null; value: number;
  /** Saldo corrido que a planilha mostra na linha (conferência). */
  balance: number | null;
  /** Coluna "Adicional de": item do contrato que a saída complementa ("" = serviço próprio). */
  item: string;
  /** Entrada aberta por um Nº Orç. (pedido ainda não chegou): `quote` é o próprio Nº Orç. da entrada. */
  byQuote?: boolean;
};

/** Saída que é adicional pelo texto (sem a coluna preenchida fica "a classificar": não vira serviço). */
export const looksAdditional = (description: string) => /^(ADC DE CONTRATO|ADICIONAL|MDO ADICIONAL|MDO ADC)\b/.test(norm(description));

/**
 * Lê a aba de saldo. A aba pode ter várias tabelas iguais, uma por conta de saldo (solicitante/cliente), empilhadas
 * ou lado a lado: cada cabeçalho "Descrição | Nº Orçamento/Pedido | Data | Valor | Saldo | Adicional de" abre uma
 * tabela a partir da coluna da Descrição, e o título acima dela (ou o mais próximo à esquerda) dá o nome da conta:
 * "SALDO - <nome>" ou "CLIENTE:" com o nome na célula ao lado. A linha decide entrada ou saída pelo que o saldo
 * corrido fez: Nº Orç. que aumenta o saldo (ex.: a linha de abertura só com o saldo) é entrada sem pedido. Toda leitura procura todas as tabelas; tabela nova entra sozinha.
 */
export function parseSaldoSheet(rows: unknown[][]): SaldoRow[] {
  type Cols = { description: number; ref: number; date: number; value: number; balance: number; item: number };
  type Block = { start: number; end: number; account: string; col: Cols; prev: number | null };
  const out: SaldoRow[] = [];
  let blocks: Block[] = [];
  const titles = new Map<number, string>(); // coluna do título → nome da conta
  for (const raw0 of rows) {
    const raw = raw0 ?? [];
    const cells = raw.map(norm);
    if (!cells.some(Boolean)) continue;
    // Linha de título: só células "SALDO - <nome>" (uma por tabela). Linha de dados nunca é só isso.
    const isTitle = (c: string) => /^SALDO\s*-\s*\S/.test(c);
    // "CLIENTE:" com o nome na célula ao lado (ou na mesma célula).
    const label = cells.findIndex((c) => /^CLIENTE\s*:/.test(c));
    const labelName = label < 0 ? "" : (String(raw[label] ?? "").replace(/^[^:]*:\s*/, "").trim() || String(raw[label + 1] ?? "").trim());
    const hadTitle = cells.filter(Boolean).every(isTitle) || !!labelName;
    if (labelName) titles.set(label, labelName);
    else if (hadTitle) cells.forEach((c, i) => { if (isTitle(c)) titles.set(i, String(raw[i] ?? "").replace(/^\s*SALDO\s*-\s*/i, "").trim()); });
    // Cabeçalhos da linha: uma tabela por célula "Descrição" que tenha, até a próxima, as colunas de pedido, valor e saldo.
    const starts = cells.map((c, i) => (c.startsWith("DESCRI") ? i : -1)).filter((i) => i >= 0);
    const fresh: Block[] = [];
    starts.forEach((s, k) => {
      const e = starts[k + 1] ?? cells.length;
      const at = (p: (c: string) => boolean) => { for (let i = s; i < e; i++) if (p(cells[i] ?? "")) return i; return -1; };
      const col: Cols = {
        description: s, ref: at((c) => c.includes("PEDIDO") || c.includes("ORC")), date: at((c) => c === "DATA"),
        value: at((c) => c === "VALOR"), balance: at((c) => c === "SALDO"), item: at((c) => c.startsWith("ADICIONAL")),
      };
      if (col.ref < 0 || col.value < 0 || col.balance < 0) return;
      const inside = [...titles].filter(([i]) => i >= s && i < e).sort((a, b) => a[0] - b[0])[0]?.[1];
      const left = [...titles].filter(([i]) => i < s).sort((a, b) => b[0] - a[0])[0]?.[1];
      fresh.push({ start: s, end: e, account: inside ?? left ?? "", col, prev: null });
    });
    if (fresh.length) {
      // Tabela nova substitui a que ocupava as mesmas colunas (tabelas empilhadas); as vizinhas continuam.
      blocks = [...blocks.filter((b) => !fresh.some((f) => f.start < b.end && b.start < f.end)), ...fresh];
      for (const f of fresh) for (const i of [...titles.keys()]) if (i >= f.start && i < f.end) titles.delete(i);
      continue;
    }
    if (hadTitle) continue;
    for (const b of blocks) {
      const get = (i: number) => (i >= 0 ? raw[i] : "");
      const description = String(get(b.col.description) ?? "").trim();
      const ref = String(get(b.col.ref) ?? "").trim();
      if (!description && !ref) continue;
      const balanceCell = get(b.col.balance);
      const balance = balanceCell === "" || balanceCell == null ? null : money(toNum(balanceCell));
      let value = money(toNum(get(b.col.value)));
      const order = orderOf(ref);
      const residual = /RESIDUAL/.test(norm(ref)) || /^RESIDUAL$/.test(norm(description));
      // O que o saldo corrido fez na linha (a 1ª linha da tabela parte de zero).
      const delta = balance != null ? money(balance - (b.prev ?? 0)) : null;
      // Linha que só traz o saldo (abertura): o valor é o quanto o saldo andou.
      if (!value && delta != null) value = Math.abs(delta);
      // Nº Orç. que aumenta o saldo é entrada (orçamento aprovado que virou saldo, ainda sem pedido).
      const byQuote = !order && !residual && isQuote(ref) && delta != null && delta > 0 && Math.abs(delta - value) <= 0.05;
      let kind: SaldoRow["kind"] | null = order || residual || byQuote ? "credit" : isQuote(ref) ? "debit" : null;
      // Sem pedido nem Nº Orç.: vale o que o saldo corrido da planilha fez na linha.
      if (!kind && balance != null && b.prev != null && value > 0) kind = balance > b.prev ? "credit" : "debit";
      if (balance != null) b.prev = balance;
      if (!kind || !(value > 0)) continue;
      const cited = /(\d{2}\/\d{2,})\s*$/.exec(description)?.[1] ?? "";
      out.push({
        account: b.account, kind, description, order: kind === "credit" ? order : null, quote: kind === "debit" || byQuote ? ref : cited,
        date: sheetDate(get(b.col.date)), value, balance, item: kind === "debit" ? String(get(b.col.item) ?? "").trim() : "",
        ...(byQuote ? { byQuote: true } : {}),
      });
    }
  }
  return out;
}

export type SaldoUse = { credit: number; order: string | null; value: number };
export type SaldoDebit = { row: SaldoRow; uses: SaldoUse[]; uncovered: number };
export type SaldoCredit = { row: SaldoRow; used: number; left: number };
/** Conferência de uma conta: saldo calculado pelo Hub × último saldo que a tabela dela mostra na planilha. */
export type SaldoAccount = { account: string; balance: number; sheetBalance: number | null; ok: boolean };
export type SaldoPlan = { debits: SaldoDebit[]; credits: SaldoCredit[]; balance: number; sheetBalance: number | null; accounts: SaldoAccount[] };

/**
 * Abate cada saída, na ordem da planilha, das entradas da mesma conta que já existiam antes dela, da mais antiga para
 * a mais nova (uma saída maior pega um pouco de cada pedido). O que faltar fica "a descoberto" e é coberto pela
 * próxima entrada. Cada conta (tabela) é conferida com o saldo que a planilha mostra para ela.
 */
export function planSaldo(rows: SaldoRow[]): SaldoPlan {
  const credits: SaldoCredit[] = [];
  const debits: SaldoDebit[] = [];
  const cover = (d: SaldoDebit) => {
    for (let i = 0; i < credits.length && d.uncovered > 0; i++) {
      const c = credits[i]!;
      if (c.row.account !== d.row.account || !(c.left > 0)) continue;
      const take = money(Math.min(c.left, d.uncovered));
      c.left = money(c.left - take); c.used = money(c.used + take); d.uncovered = money(d.uncovered - take);
      const same = d.uses.find((u) => u.credit === i);
      if (same) same.value = money(same.value + take); else d.uses.push({ credit: i, order: c.row.order, value: take });
    }
  };
  for (const row of rows) {
    if (row.kind === "credit") {
      credits.push({ row, used: 0, left: row.value });
      for (const d of debits) if (d.uncovered > 0) cover(d);
    } else {
      const d: SaldoDebit = { row, uses: [], uncovered: row.value };
      debits.push(d);
      cover(d);
    }
  }
  const accounts: SaldoAccount[] = [...new Set(rows.map((r) => r.account))].map((account) => {
    const balance = money(credits.filter((c) => c.row.account === account).reduce((a, c) => a + c.left, 0)
      - debits.filter((d) => d.row.account === account).reduce((a, d) => a + d.uncovered, 0));
    const sheetBalance = [...rows].reverse().find((r) => r.account === account && r.balance != null)?.balance ?? null;
    return { account, balance, sheetBalance, ok: sheetBalance == null || Math.abs(balance - sheetBalance) <= 0.05 };
  });
  const balance = money(accounts.reduce((a, x) => a + x.balance, 0));
  const sheetBalance = accounts.some((x) => x.sheetBalance != null) ? money(accounts.reduce((a, x) => a + (x.sheetBalance ?? x.balance), 0)) : null;
  return { debits, credits, balance, sheetBalance, accounts };
}

/** Linhas de pedido de uma saída no serviço de destino: uma por pedido de saldo, com o valor abatido e a data da saída. */
export function saldoLines(d: SaldoDebit, fallbackDate: string): MarsOrder[] {
  const by = new Map<string, number>();
  for (const u of d.uses) by.set(u.order ?? SALDO_RESIDUAL, money((by.get(u.order ?? SALDO_RESIDUAL) ?? 0) + u.value));
  return [...by].map(([number, value]) => ({ number, value, date: d.row.date ?? fallbackDate, ref: saldoRef(d.row.quote) }));
}

const sameLines = (a: MarsOrder[], b: MarsOrder[]) => JSON.stringify(a.map((o) => [String(o.number ?? ""), money(Number(o.value ?? 0)), o.date ?? "", o.ref ?? ""]))
  === JSON.stringify(b.map((o) => [String(o.number ?? ""), money(Number(o.value ?? 0)), o.date ?? "", o.ref ?? ""]));

/**
 * Troca, no serviço de destino, as linhas de abatimento da saída pelas novas (nunca acumula). `adopt` (serviço próprio):
 * a linha antiga sem marca com um dos pedidos de saldo (o serviço repetia o pedido com o valor inteiro) também sai.
 * null = nada a gravar.
 */
export function applySaldoLines(orders: MarsOrder[], quote: string, lines: MarsOrder[], adopt?: Set<string>): MarsOrder[] | null {
  const ref = saldoRef(quote);
  const total = money(lines.reduce((a, o) => a + Number(o.value ?? 0), 0));
  // Serviço próprio ainda sem pedido: a linha sem número com o valor da saída também é a que o abatimento substitui.
  const replaced = (o: MarsOrder) => !!adopt && (adopt.has(String(o.number ?? "").trim()) || (blankNumber(o.number) && money(Number(o.value ?? 0)) === total));
  const keep = orders.filter((o) => o.ref !== ref && !(adopt && !isSaldoLine(o) && replaced(o)));
  const next = [...keep, ...lines];
  return sameLines(orders, next) ? null : next;
}

/**
 * Linha do pedido de saldo no serviço de origem (sem marca de abatimento): pelo valor da entrada, pelo valor já
 * reduzido gravado antes (`tracked`) ou, sem igual, pela única linha a até 3% do valor (medições antigas rateadas).
 */
export function holderLine(orders: MarsOrder[], order: string, value: number, tracked?: number | null): number {
  const idx = orders.map((o, i) => ({ o, i })).filter((x) => !isSaldoLine(x.o) && String(x.o.number ?? "").trim() === order);
  const eq = (n: number) => idx.find((x) => money(Number(x.o.value ?? 0)) === money(n))?.i ?? -1;
  let i = eq(value);
  if (i < 0 && tracked != null) i = eq(tracked);
  if (i < 0) {
    const near = idx.filter((x) => Math.abs(Number(x.o.value ?? 0) - value) <= value * 0.03);
    if (near.length === 1) i = near[0]!.i;
  }
  return i;
}

/**
 * Lista suspensa da coluna "Adicional de": aba auxiliar (oculta) que o Hub regrava a cada leitura, uma coluna por
 * conta de saldo: linha 1 = nome da conta como está no título da tabela, linha 2 = quantos itens, linha 3 em diante =
 * os serviços daquele cliente (coluna CLIENTE da aba do mês). A validação da coluna F (nome SaldoLista da planilha)
 * acha o "CLIENTE:" acima da linha e mostra a coluna dele; conta sem coluna cai nos itens do contrato (ItensContrato).
 */
export const SALDO_LISTS_SHEET = "LISTAS SALDO";
export const SALDO_LISTS_ROWS = 300;
export const SALDO_LISTS_COLS = 26;
export const SALDO_LISTS_RANGE = "A1:Z300";

/** Serviços de cada conta de saldo: linhas da aba do mês com o mesmo cliente (sem acento/caixa), ordens primeiro. */
export function saldoLists(parsed: MarsRow[], saldo: SaldoRow[]): { account: string; items: string[] }[] {
  const accounts = [...new Set(saldo.map((r) => r.account.trim()).filter(Boolean))];
  // A própria saída/entrada do saldo não é opção de "adicional de".
  const own = new Set(saldo.filter((r) => isQuote(r.quote) && (r.kind === "debit" || r.byQuote)).map((r) => r.quote));
  // Nem a linha do pedido de entrada na aba do mês (sem Nº Orç.; item do contrato continua valendo).
  const credits = new Set(saldo.filter((r) => r.kind === "credit" && !!r.order).map((r) => r.order!));
  const rows = [...parsed.filter((r) => r.table === "ordens"), ...parsed.filter((r) => r.table !== "ordens")]
    .filter((r) => !r.cancelled && !(r.contract && !r.contractItem) && !own.has(r.quote) && !!r.description.trim()
      && !(!!r.order && credits.has(r.order) && !isQuote(r.quote) && !r.contractItem));
  return accounts.map((account) => {
    const seen = new Set<string>();
    const items: string[] = [];
    for (const r of rows) {
      if (norm(r.requester) !== norm(account)) continue;
      const k = sameName(r.description);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      items.push(r.description.replace(/\s+/g, " ").trim());
    }
    return { account, items: items.slice(0, SALDO_LISTS_ROWS - 2) };
  }).slice(0, SALDO_LISTS_COLS);
}

/** Conteúdo da aba auxiliar no tamanho fixo de SALDO_LISTS_RANGE (vazio = "", para apagar o que sobrou de antes). */
export function saldoListsMatrix(lists: { account: string; items: string[] }[]): (string | number)[][] {
  const m: (string | number)[][] = Array.from({ length: SALDO_LISTS_ROWS }, () => Array.from({ length: SALDO_LISTS_COLS }, () => ""));
  lists.forEach((l, c) => {
    m[0]![c] = l.account;
    m[1]![c] = l.items.length;
    l.items.forEach((it, i) => { m[i + 2]![c] = it; });
  });
  return m;
}
