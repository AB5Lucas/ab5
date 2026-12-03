/**
 * Frota › Abastecimento › Fiscal: faturas quinzenais do posto (PDF da Blaster) lidas da pasta 03 FATURAS.
 * O PDF tem o texto em claro (Tj/TJ); quando o conteúdo vem comprimido (FlateDecode), é descomprimido antes.
 */

export const DEFAULT_INVOICE_FOLDER = "Compras/04 COMPRAS/03 RATEIOS E CONFERÊNCIAS/02 CONFERÊNCIA/04 CONSUMO VEICULAR/03 FATURAS";

export type FleetInvoice = {
  number: string; issued_on: string | null; due_on: string | null; total: number | null;
  period_from: string | null; period_to: string | null; coupon_keys: string[];
};

const latin1 = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return s; };

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate");
  const out = new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

/** Texto de uma string literal do PDF: "(...)" com escapes \( \) \\ \n \ddd. */
function literal(s: string): string {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, e: string) =>
    e === "n" ? "\n" : e === "r" ? "\r" : e === "t" ? "\t" : e === "b" ? "\b" : e === "f" ? "\f"
      : /^[0-7]+$/.test(e) ? String.fromCharCode(parseInt(e, 8)) : /^\r?\n$/.test(e) ? "" : e);
}

/** Textos escritos no PDF, na ordem (cada Tj/TJ vira um item). */
export async function pdfTexts(buf: ArrayBuffer | Uint8Array): Promise<string[]> {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const raw = latin1(bytes);
  const out: string[] = [];
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    re.lastIndex = end;
    const dict = raw.slice(Math.max(0, raw.lastIndexOf("<<", m.index)), m.index);
    // Os dados vão até o /Length; a quebra de linha antes do "endstream" (PDFsharp, cupom NFC-e do posto)
    // não faz parte deles e faz o descompactador recusar o stream.
    const len = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1];
    const dataEnd = len && start + Number(len) <= end ? start + Number(len) : end - (raw.slice(end - 2, end) === "\r\n" ? 2 : raw[end - 1] === "\n" || raw[end - 1] === "\r" ? 1 : 0);
    let content = raw.slice(start, dataEnd);
    if (/FlateDecode/.test(dict)) {
      try { content = latin1(await inflate(bytes.subarray(start, dataEnd))); } catch { continue; }
    }
    if (!/T[jJ]/.test(content)) continue;
    // (texto) Tj  e  [(a) -10 (b)] TJ
    const ops = /\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/gs;
    let o: RegExpExecArray | null;
    while ((o = ops.exec(content))) {
      if (o[1] != null) out.push(literal(o[1]));
      else out.push([...o[2]!.matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map((x) => literal(x[1]!)).join(""));
    }
  }
  return out.map((t) => t.trim()).filter(Boolean);
}

const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const iso = (d: string | undefined | null) => { const x = d?.match(/(\d{2})\/(\d{2})\/(\d{4})/); return x ? `${x[3]}-${x[2]}-${x[1]}` : null; };
const MONEY = /^\d{1,3}(?:\.\d{3})*,\d{2}$/;
const money = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

/**
 * Fatura do Posto Apollo (Linx: "EXTRATO DE NOTAS A PRAZO EM ABERTO" + boleto Itaú). Número = "Núm. do documento"
 * do boleto (é o nome do arquivo, ex.: 22497.pdf); emissão = "Data do documento"; vencimento do boleto; total a pagar;
 * período do extrato. O extrato lista o nº da NF dos cupons, não a chave: coupon_keys fica vazio.
 */
function parseApolloInvoice(text: string, fileName?: string): FleetInvoice | null {
  if (!/EXTRATO DE NOTAS A PRAZO|N[úu]m\.?\s*do\s*documento/i.test(text)) return null;
  const D = "(\\d{2}\\/\\d{2}\\/\\d{4})";
  const after = (label: string, value: string) => text.match(new RegExp(`${label}[^0-9]{0,80}?${value}`, "i"))?.[1] ?? null;
  const number = after("N[úu]m\\.?\\s*do\\s*documento", "(\\d{1,12})(?![\\d/.,])") ?? fileName?.match(/^(\d{3,})\.pdf$/i)?.[1] ?? null;
  if (!number) return null;
  const totalText = text.match(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*TOTAL A PAGAR/i)?.[1]
    ?? after("TOTAL A PAGAR", "(\\d{1,3}(?:\\.\\d{3})*,\\d{2})")
    ?? after("Valor do Documento", "(\\d{1,3}(?:\\.\\d{3})*,\\d{2})");
  const period = text.match(new RegExp(`Per[íi]odo\\s+de\\s+${D}\\s+\\S{1,3}\\s+${D}`, "i"));
  return {
    number: number.replace(/^0+/, "") || "0",
    issued_on: iso(after("Data do documento", D) ?? after("Emitido em", D)),
    due_on: iso(after("Vencimento", D)),
    total: totalText ? money(totalText) : null,
    period_from: iso(period?.[1]), period_to: iso(period?.[2]), coupon_keys: [],
  };
}

/** Dados da fatura a partir dos textos do PDF. Null se não achar o número da fatura. */
export function parseInvoiceTexts(parts: string[], fileName?: string): FleetInvoice | null {
  const idx = parts.findIndex((p) => /^\d{6,}-\d{2}$/.test(p));
  if (idx < 0) return parseApolloInvoice(parts.join(" ").replace(/\s+/g, " "), fileName);
  const after = parts.slice(idx + 1, idx + 12);
  const dates = after.filter((p) => DATE.test(p));
  const value = after.find((p) => MONEY.test(p));
  const full = parts.join(" ");
  const period = full.match(/PER[IÍ]ODO FATURADO\s*:?\s*DE\s+(\d{2}\/\d{2}\/\d{4})\s+\S{1,3}\s+(\d{2}\/\d{2}\/\d{4})/i);
  const keys = [...new Set([...full.matchAll(/(?<!\d)(\d{4}(?:\s+\d{4}){10})(?!\d)/g)].map((k) => k[1]!.replace(/\s+/g, "")))];
  return {
    number: parts[idx]!.split("-")[0]!.replace(/^0+/, "") || "0",
    issued_on: iso(dates[0]), due_on: iso(dates[1]), total: value ? money(value) : null,
    period_from: iso(period?.[1]), period_to: iso(period?.[2]), coupon_keys: keys,
  };
}

/**
 * Mês e quinzena da cobrança, pela data de emissão (regra de Compras): emitida do dia 1 ao 5 = 2ª quinzena do mês
 * anterior; do dia 16 ao 20 = 1ª quinzena do mesmo mês. Emitida em outro dia: pelo período faturado do PDF
 * (início até o dia 15 = 1ª quinzena) e, sem período, pela emissão (até o dia 15 = 2ª do mês anterior).
 */
export function invoiceFortnight(periodFrom: string | null, issuedOn: string | null): { month: number | null; year: number | null; fortnight: 1 | 2 | null } {
  const prevMonth = (y: number, m: number) => (m === 1 ? { month: 12, year: y - 1 } : { month: m - 1, year: y });
  const issued = issuedOn ? (issuedOn.split("-").map(Number) as [number, number, number]) : null;
  if (issued) {
    const [y, m, d] = issued;
    if (d >= 1 && d <= 5) return { ...prevMonth(y, m), fortnight: 2 };
    if (d >= 16 && d <= 20) return { month: m, year: y, fortnight: 1 };
  }
  if (periodFrom) {
    const [y, m, d] = periodFrom.split("-").map(Number) as [number, number, number];
    return { month: m, year: y, fortnight: d <= 15 ? 1 : 2 };
  }
  if (!issued) return { month: null, year: null, fortnight: null };
  const [y, m, d] = issued;
  return d > 15 ? { month: m, year: y, fortnight: 1 } : { ...prevMonth(y, m), fortnight: 2 };
}

/** Número como na planilha de Compras: 9 dígitos ("1105629" → "001105629"). */
export const invoiceNumber = (n: string) => n.padStart(9, "0");
