import { BILLING_START, documentKey, excelDate, moneyCents, type BillingNote } from "./billing-sync";

export const MONTHS = ["JANEIRO","FEVEREIRO","MARÇO","ABRIL","MAIO","JUNHO","JULHO","AGOSTO","SETEMBRO","OUTUBRO","NOVEMBRO","DEZEMBRO"];
export const MONTHS_SHORT = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
export const TOLERANCE_DAYS = 7;

/** "027578" → "27578"; preserves "0". */
export function stripZeros(v: unknown): string {
  const s = String(v ?? "").trim();
  return s.replace(/^0+(?=\d)/, "");
}

const SERVICE_MAP: Record<string, string> = { PPO: "PPO", N: "PPO", REN: "PPO", "PPO N": "PPO", CARR: "Carrinhos", PLQ: "Pliq", REM: "Remoção", JATO: "Jato" };
export function classifyService(code: unknown): string | null {
  const k = String(code ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  return SERVICE_MAP[k] ?? null;
}

/** ym = "2026-10" */
export function ordersFileName(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return `${String(y).slice(2)} ${MONTHS_SHORT[m - 1]}.xlsx`;
}
export function invoiceFolderName(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return `${String(m).padStart(2, "0")} ${MONTHS[m - 1]} ${y}`;
}
export function servicesFileName(year: number) { return `VENDAS SERVIÇOS ${year}.xlsx`; }

/** Months to read on `today` (YYYY-MM-DD): current, plus previous while inside tolerance. */
export function monthsToSync(today: string, tolerance = TOLERANCE_DAYS): string[] {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const cur = `${y}-${String(m).padStart(2, "0")}`;
  if (d > tolerance) return [cur];
  const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1;
  return [`${py}-${String(pm).padStart(2, "0")}`, cur];
}
/** How many past order sheets an unmatched invoice searches before staying pending. */
export const ORDER_LOOKBACK_MONTHS = 12;
/** The `count` months before ym, newest first: previousMonths("2026-02", 3) → ["2026-01","2025-12","2025-11"]. */
export function previousMonths(ym: string, count = ORDER_LOOKBACK_MONTHS): string[] {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const t = y * 12 + (m - 1) - (i + 1);
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
}
/** Only the orders an invoice is waiting for: an old sheet never brings its other orders along. */
export function pickOrders(orders: IndustryOrder[], wanted: Set<string>): IndustryOrder[] {
  return orders.filter(o => wanted.has(o.order) || o.aliases.some(a => wanted.has(a)));
}
/** Missing file for ym is "waiting" while within tolerance days of the month start. */
export function missingStatus(ym: string, today: string, tolerance = TOLERANCE_DAYS): "waiting" | "access_error" {
  const start = new Date(`${ym}-01T00:00:00Z`).getTime();
  const days = (new Date(`${today}T00:00:00Z`).getTime() - start) / 86400000;
  return days < tolerance ? "waiting" : "access_error";
}

export type IndustryOrder = { order: string; aliases: string[]; client: string; code: string; service: string | null; amount: number; mp: number | null; date: string | null; issue?: string;
  splits?: { service: string; code: string; amount: number; mp: number | null }[];
  /** Each spreadsheet line of the OP, kept separate with its exact value. */
  lines?: { service: string; amount: number; date: string | null }[] };
const num = (v: unknown) => { const c = moneyCents(v); return c === null ? null : c / 100; };

/** Sheet "Dados": B=OP, D=Cliente, G=DIV, J=MP, M=Valor, O=Data. */
/** Older sheets have no DIV code (e.g. "VENDA"); infer the service from the client/material text. */
export function serviceFromText(text: unknown): string | null {
  const t = String(text ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/CARRINHO|\bCARR\b/.test(t)) return "Carrinhos";
  if (/REMOCAO|\bREM\b/.test(t)) return "Remoção";
  if (/\bJATO\b/.test(t)) return "Jato";
  if (/\bPLIQ|\bPLQ\b/.test(t)) return "Pliq";
  return null;
}
export function parseOrders(rows: unknown[][]): { orders: IndustryOrder[]; ignored: number } {
  const h = rows.findIndex(r => String(r[1] ?? "").trim().toUpperCase() === "OP");
  const head = (rows[h] ?? []).map(v => String(v ?? "").trim().toUpperCase());
  const col = (names: string[], def: number) => { const i = head.findIndex(x => names.includes(x)); return i >= 0 ? i : def; };
  const cClient = col(["CLIENTE"], 3), cDiv = col(["DIV"], 6), cMp = col(["MP REAL"], 9), cAmt = col(["REALIZ. R$"], 12), cDate = col(["DATA FINAL", "TERM EFETIVO"], 14), cMat = col(["MATERIAL"], -1);
  // Fallbacks when realized values are blank: FAT. R$ for value, PREV. MP for raw material, DATA PREV for date.
  const cMpF = col(["PREV. MP"], -1), cDateF = col(["DATA PREV"], -1);
  const blank = (v: unknown) => v === "" || v == null;
  const pick = (r: unknown[], a: number, b: number) => !blank(r[a]) ? r[a] : b >= 0 ? r[b] : "";
  // Order numbers come from "FATURAMENTO" when filled; otherwise from column B (OP). Several numbers split the line value equally.
  const cFat = col(["FATURAMENTO"], -1);
  const out = new Map<string, IndustryOrder>(); let ignored = 0;
  for (const r of rows.slice(h + 1)) {
    const fat = cFat >= 0 ? String(r[cFat] ?? "").trim() : "";
    const op = String(r[1] ?? "").trim();
    const multi = /^\d+(\s*[\/,;e&+\-]\s*\d+)*$/i;
    const raw = fat && multi.test(fat) ? fat : /^\d+$/.test(op) ? op : "";
    if (!raw) { if (fat || op) ignored++; continue; }
    const nums = [...new Set(raw.match(/\d+/g)!.map(stripZeros))];
    const code = String(r[cDiv] ?? "").trim();
    const service = classifyService(code) ?? serviceFromText(`${r[cClient] ?? ""} ${cMat >= 0 ? r[cMat] ?? "" : ""}`);
    // Only orders with a date in column O (DATA FINAL) are imported, even when the value is 0.
    const vDate = r[cDate];
    const date = blank(vDate) ? null : excelDate(vDate);
    if (!date) { ignored++; continue; }
    const vAmt = r[cAmt];
    const vMp = r[cMp]; void pick; void cMpF;
    const amountAll = blank(vAmt) ? 0 : num(vAmt); const mpAll = blank(vMp) ? null : num(vMp);
    void cDateF;
    const issue = !service ? `Código de serviço desconhecido: ${code || "vazio"}` : amountAll === null ? "Valor inválido" : undefined;
    const share = (v: number, i: number) => { const c = Math.round(v * 100); const base = Math.floor(c / nums.length); return (base + (i < c - base * nums.length ? 1 : 0)) / 100; };
    nums.forEach((order, i) => {
      const amount = share(amountAll ?? 0, i); const mp = mpAll === null ? null : share(mpAll, i);
      const prev = out.get(order);
      const addLine = (o: IndustryOrder) => { (o.lines ??= []).push({ service: service ?? "", amount, date }); };
      const addPart = (o: IndustryOrder) => {
        const key = service ?? "";
        const parts = (o.splits ??= []);
        const p = parts.find(x => x.service === key);
        if (p) { p.amount = Math.round((p.amount + amount) * 100) / 100; if (mp !== null) p.mp = Math.round(((p.mp ?? 0) + mp) * 100) / 100; }
        else parts.push({ service: key, code, amount, mp });
      };
      if (prev) {
        // Same OP on several lines (items): sum value and raw material.
        prev.amount = Math.round((prev.amount + amount) * 100) / 100;
        if (mp !== null) prev.mp = Math.round(((prev.mp ?? 0) + mp) * 100) / 100;
        if (date && (!prev.date || date > prev.date)) prev.date = date;
        if (!prev.service && service) { prev.service = service; prev.code = code; delete prev.issue; }
        addPart(prev); addLine(prev);
        return;
      }
      const o: IndustryOrder = { order, aliases: [], client: String(r[cClient] ?? "").trim() || "Cliente não informado", code, service, amount, mp, date, ...(issue ? { issue } : {}) };
      addPart(o); addLine(o); out.set(order, o);
    });
  }
  // OP split across sectors (DIV): each sector keeps its own value; the largest is the main service.
  for (const o of out.values()) {
    const parts = (o.splits ?? []).filter(p => p.service);
    if (parts.length > 1) {
      parts.sort((a, b) => b.amount - a.amount);
      o.splits = parts; o.service = parts[0]!.service; o.code = parts[0]!.code;
    } else delete o.splits;
  }
  return { orders: [...out.values()], ignored };
}

export type IndustryInvoice = { invoice: string; date: string; order: string; client: string; amount: number; items: { order: string; amount: number }[] };
/** Fat. Por Vendedor: B=NF, H=Emissão, M=Cliente, Q=Pedido, AR=Valor. Items of the same NF+date are summed. */
export function isWorksBilling(desc: unknown) {
  const text = String(desc ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  return text.includes("SERVICOS COBRANCA OBRAS") || text.includes("SERVICOS OBRAS EXTERNAS MANUT/REPARO");
}
/** "SERVICOS COBRANCA OBRAS 3%" já vem da planilha de Serviços: ignorada na Indústria. */
export function isWorksChargeOnly(desc: unknown) {
  return String(desc ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes("SERVICOS COBRANCA OBRAS");
}
/** Works invoices from the industry report use the Serviços matching and audit flow. */
export function parseWorksBillingRows(rows: unknown[][]): BillingNote[] {
  const notes = new Map<string, BillingNote>();
  for (const [index, raw] of rows.entries()) {
    if (!isWorksBilling(raw[25]) || isWorksChargeOnly(raw[25])) continue;
    const invoice = stripZeros(raw[1]); const issuedAt = excelDate(raw[7]);
    const amountCents = moneyCents(raw[43]); const client = String(raw[12] ?? "").trim();
    if (!/^\d+$/.test(invoice) || !issuedAt || issuedAt < BILLING_START || amountCents === null || amountCents <= 0 || !client) continue;
    const order = stripZeros(raw[16]);
    const key = ["INDUSTRIA-OBRAS", issuedAt, documentKey(invoice), client.toUpperCase(), documentKey(order)].join("|");
    const existing = notes.get(key);
    if (existing) existing.amountCents += amountCents;
    else notes.set(key, { key, invoice, issuedAt, client, order, quote: "", amountCents, cancelled: false, raw, row: index + 1 });
  }
  return [...notes.values()];
}
/** Clientes faturados pela aba Serviços: nunca entram no faturamento da Indústria. */
export const SERVICES_ONLY_CLIENTS = ["TENNECO", "MOINHO"];
export function isServicesClient(client: unknown) {
  const c = String(client ?? "").toUpperCase();
  return SERVICES_ONLY_CLIENTS.some(k => c.includes(k));
}
export function parseInvoices(rows: unknown[][]): IndustryInvoice[] {
  const map = new Map<string, IndustryInvoice>();
  for (const r of rows) {
    const nf = String(r[1] ?? "").trim();
    if (!/^\d+$/.test(nf)) continue;
    // Medições de obras (Serviços) não pertencem ao faturamento fabril.
    if (isWorksBilling(r[25]) || isServicesClient(r[12])) continue;
    const date = excelDate(r[7]); const cents = moneyCents(r[43]);
    if (!date || cents === null) continue;
    const invoice = stripZeros(nf); const order = stripZeros(r[16]);
    const key = `${invoice}|${date}`;
    const cur = map.get(key) ?? { invoice, date, order, client: String(r[12] ?? "").trim(), amount: 0, items: [] };
    cur.amount = Math.round(cur.amount * 100 + cents) / 100;
    cur.items.push({ order, amount: cents / 100 });
    if (!cur.order && order) cur.order = order;
    map.set(key, cur);
  }
  return [...map.values()];
}

/** Notas já lançadas na Serviços têm prioridade: a mesma NF (só o número) sai da Indústria. */
export function dropServicesInvoices(list: IndustryInvoice[], services: { invoice: string; date?: string }[]) {
  const keys = new Set(services.map(s => stripZeros(String(s.invoice ?? ""))).filter(Boolean));
  return list.filter(i => !keys.has(stripZeros(String(i.invoice))));
}
