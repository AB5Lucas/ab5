/**
 * Pedidos › MARS MM, saldo do cliente: aba "SALDO CLIENTE" da planilha "Faturamento MARS <ano>.xlsx", regras puras.
 * A aba é um extrato: linha com nº de pedido (ou RESIDUAL) é entrada de saldo; linha com Nº Orç. é saída (um serviço
 * ou um adicional abatido do saldo). A coluna "Adicional de" (F) diz de qual item do contrato a saída é adicional;
 * vazia = serviço próprio. Cada saída consome os pedidos de saldo do mais antigo para o mais novo e pode pegar um pouco
 * de cada um: no Hub ela vira linhas de pedido "pedido de saldo → valor abatido" no serviço de destino, e a linha do
 * pedido no serviço de origem diminui o mesmo tanto, para o pedido não contar em dobro.
 */
import { isQuote, isSaldoLine, norm, orderOf, type MarsOrder } from "./mars-sync";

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
};

/** Saída que é adicional pelo texto (sem a coluna preenchida fica "a classificar": não vira serviço). */
export const looksAdditional = (description: string) => /^(ADC DE CONTRATO|ADICIONAL|MDO ADICIONAL|MDO ADC)\b/.test(norm(description));

/** Lê a aba de saldo: blocos com título "SALDO - <solicitante>" e cabeçalho Descrição | Nº Orçamento/Pedido | Data | Valor | Saldo | Adicional de. */
export function parseSaldoSheet(rows: unknown[][]): SaldoRow[] {
  const out: SaldoRow[] = [];
  let account = "";
  let col: { description: number; ref: number; date: number; value: number; balance: number; item: number } | null = null;
  let prev: number | null = null;
  for (const raw of rows) {
    const cells = (raw ?? []).map(norm);
    const first = cells.find(Boolean) ?? "";
    if (!first) continue;
    if (/^SALDO\s*-/.test(first) && cells.filter(Boolean).length === 1) { account = String((raw ?? []).find((c) => String(c ?? "").trim()) ?? "").replace(/^\s*SALDO\s*-\s*/i, "").trim(); col = null; prev = null; continue; }
    if (cells.some((c) => c.startsWith("DESCRI")) && cells.some((c) => c === "SALDO")) {
      const at = (p: (c: string) => boolean) => cells.findIndex(p);
      col = {
        description: at((c) => c.startsWith("DESCRI")), ref: at((c) => c.includes("PEDIDO") || c.includes("ORC")), date: at((c) => c === "DATA"),
        value: at((c) => c === "VALOR"), balance: at((c) => c === "SALDO"), item: at((c) => c.startsWith("ADICIONAL")),
      };
      continue;
    }
    if (!col || col.ref < 0 || col.value < 0) continue;
    const get = (i: number) => (i >= 0 ? raw[i] : "");
    const description = String(get(col.description) ?? "").trim();
    const ref = String(get(col.ref) ?? "").trim();
    if (!description && !ref) continue;
    const balanceCell = get(col.balance);
    const balance = balanceCell === "" || balanceCell == null ? null : money(toNum(balanceCell));
    let value = money(toNum(get(col.value)));
    const order = orderOf(ref);
    const residual = /RESIDUAL/.test(norm(ref)) || /^RESIDUAL$/.test(norm(description));
    // Linha de abertura (residual) só traz o saldo: o valor da entrada é o próprio saldo.
    if (residual && !value && balance != null) value = money(balance - (prev ?? 0));
    let kind: SaldoRow["kind"] | null = order || residual ? "credit" : isQuote(ref) ? "debit" : null;
    // Sem pedido nem Nº Orç.: vale o que o saldo corrido da planilha fez na linha.
    if (!kind && balance != null && prev != null && value > 0) kind = balance > prev ? "credit" : "debit";
    if (balance != null) prev = balance;
    if (!kind || !(value > 0)) continue;
    const cited = /(\d{2}\/\d{2,})\s*$/.exec(description)?.[1] ?? "";
    out.push({
      account, kind, description, order: kind === "credit" ? order : null, quote: kind === "debit" ? ref : cited,
      date: sheetDate(get(col.date)), value, balance, item: kind === "debit" ? String(get(col.item) ?? "").trim() : "",
    });
  }
  return out;
}

export type SaldoUse = { credit: number; order: string | null; value: number };
export type SaldoDebit = { row: SaldoRow; uses: SaldoUse[]; uncovered: number };
export type SaldoCredit = { row: SaldoRow; used: number; left: number };
export type SaldoPlan = { debits: SaldoDebit[]; credits: SaldoCredit[]; balance: number; sheetBalance: number | null };

/**
 * Abate cada saída, na ordem da planilha, das entradas que já existiam antes dela, da mais antiga para a mais nova
 * (uma saída maior pega um pouco de cada pedido). O que faltar fica "a descoberto" e é coberto pela próxima entrada.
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
  const balance = money(credits.reduce((a, c) => a + c.left, 0) - debits.reduce((a, d) => a + d.uncovered, 0));
  const sheetBalance = [...rows].reverse().find((r) => r.balance != null)?.balance ?? null;
  return { debits, credits, balance, sheetBalance };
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
  const keep = orders.filter((o) => o.ref !== ref && !(adopt && !isSaldoLine(o) && adopt.has(String(o.number ?? "").trim())));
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
