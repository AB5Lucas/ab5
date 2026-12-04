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
  // Fonte Identity-H (ex.: fatura do Posto Apollo juntada no iLovePDF): o texto vem em códigos <hex> traduzidos
  // pela tabela ToUnicode de cada fonte, e cada página tem as suas fontes (/F1 de uma página ≠ /F1 da outra).
  if (/\/Identity-H/.test(raw)) {
    const texts = await pageTexts(bytes, raw).catch(() => []);
    if (texts.length) return texts;
  }
  return streamTexts(bytes, raw);
}

/** Leitura simples: texto em claro de todos os streams, sem olhar fontes. */
async function streamTexts(bytes: Uint8Array, raw: string): Promise<string[]> {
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

/** "<< ... >>" balanceado a partir de i (i aponta para o primeiro "<"). */
function balancedDict(s: string, i: number): string {
  let depth = 0;
  for (let k = i; k < s.length - 1; k++) {
    if (s[k] === "<" && s[k + 1] === "<") { depth++; k++; }
    else if (s[k] === ">" && s[k + 1] === ">") { depth--; k++; if (!depth) return s.slice(i, k + 1); }
  }
  return s.slice(i);
}

/** Tabela ToUnicode (bfchar/bfrange) → código → texto. */
function parseCMap(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  const utf16 = (h: string) => { let s = ""; for (let i = 0; i + 4 <= h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s; };
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(parseInt(m[1]!, 16), utf16(m[2]!));
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<[0-9A-Fa-f]+>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1]!, 16), hi = parseInt(m[2]!, 16);
      if (hi - lo > 0xffff) continue;
      if (m[3]!.startsWith("[")) {
        [...m[3]!.matchAll(/<([0-9A-Fa-f]+)>/g)].forEach((d, k) => map.set(lo + k, utf16(d[1]!)));
      } else {
        const start = m[3]!.slice(1, -1);
        const last = parseInt(start.slice(-4), 16);
        for (let c = lo; c <= hi; c++) map.set(c, utf16(start.slice(0, -4)) + String.fromCharCode(last + c - lo));
      }
    }
  }
  return map;
}

/**
 * Texto por página, seguindo as fontes de cada uma: string (literal ou <hex>) com fonte Type0 = códigos de 2 bytes;
 * a tabela ToUnicode da fonte traduz o código (sem tabela, vale o próprio byte, como na leitura simples).
 */
async function pageTexts(bytes: Uint8Array, raw: string): Promise<string[]> {
  const objs = new Map<string, { at: number; body: string }>();
  for (const m of raw.matchAll(/(?<![\d])(\d+)\s+\d+\s+obj\b/g)) {
    const end = raw.indexOf("endobj", m.index!);
    if (end > 0) objs.set(m[1]!, { at: m.index! + m[0].length, body: raw.slice(m.index! + m[0].length, end) });
  }
  const ref = (s: string | undefined) => s?.match(/^\s*(\d+)\s+\d+\s+R/)?.[1];
  const dictOf = (num: string | undefined) => { const o = num ? objs.get(num) : undefined; const i = o?.body.indexOf("<<") ?? -1; return o && i >= 0 ? balancedDict(o.body, i) : ""; };
  /** Valor de /Key num dicionário: dicionário inline ou o do objeto referenciado. */
  const sub = (dict: string, key: string) => {
    const i = dict.search(new RegExp(`/${key}(?![A-Za-z])`));
    if (i < 0) return "";
    const rest = dict.slice(i + key.length + 1);
    const j = rest.search(/\S/);
    return rest.slice(j, j + 2) === "<<" ? balancedDict(rest, j) : dictOf(ref(rest));
  };
  const stream = async (num: string): Promise<string> => {
    const o = objs.get(num);
    if (!o) return "";
    const m = /stream\r?\n/.exec(o.body);
    if (!m) return "";
    const dict = o.body.slice(0, m.index);
    const start = o.at + m.index + m[0].length;
    const len = Number(dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1] ?? NaN);
    const lenRef = dict.match(/\/Length\s+(\d+)\s+\d+\s+R/)?.[1];
    const refLen = lenRef ? Number(objs.get(lenRef)?.body.trim()) : NaN;
    const n = Number.isFinite(len) ? len : Number.isFinite(refLen) ? refLen : raw.indexOf("endstream", start) - start;
    const data = bytes.subarray(start, start + n);
    return /FlateDecode/.test(dict) ? latin1(await inflate(data)) : latin1(data);
  };

  type Font = { wide: boolean; cmap: Map<number, string> | null };
  const fontCache = new Map<string, Font>();
  const font = async (num: string): Promise<Font> => {
    if (fontCache.has(num)) return fontCache.get(num)!;
    const d = dictOf(num);
    const tu = d.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/)?.[1];
    const f: Font = { wide: /\/Subtype\s*\/Type0/.test(d), cmap: tu ? parseCMap(await stream(tu)) : null };
    fontCache.set(num, f);
    return f;
  };
  const decode = (s: string, f: Font | undefined) => {
    const codes: number[] = [];
    if (f?.wide) for (let i = 0; i + 1 < s.length; i += 2) codes.push((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
    else for (let i = 0; i < s.length; i++) codes.push(s.charCodeAt(i));
    return codes.map((c) => f?.cmap?.get(c) ?? (f?.wide ? "" : String.fromCharCode(c))).join("");
  };
  const str = (tok: string) => tok.startsWith("(") ? literal(tok.slice(1, -1))
    : (tok.slice(1, -1).replace(/\s+/g, "") + (tok.replace(/[<>\s]/g, "").length % 2 ? "0" : "")).replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)));

  const out: string[] = [];
  for (const [num, o] of objs) {
    if (!/\/Type\s*\/Page(?![a-zA-Z])/.test(o.body)) continue;
    const page = dictOf(num);
    const fontsDict = sub(sub(page, "Resources"), "Font");
    const fonts = new Map<string, string>();
    for (const m of fontsDict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) fonts.set(m[1]!, m[2]!);
    const contents = page.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/)?.[1] ?? "";
    let content = "";
    for (const r of contents.matchAll(/(\d+)\s+\d+\s+R/g)) content += `${await stream(r[1]!)}\n`;
    let current: Font | undefined;
    const ops = /\/([^\s/<>[\]()]+)\s+-?[\d.]+\s+Tf|\[((?:\\.|[^\]\\])*)\]\s*TJ|(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>)\s*(?:Tj|'|")/gs;
    for (const m of content.matchAll(ops)) {
      if (m[1]) { const fnum = fonts.get(m[1]); current = fnum ? await font(fnum) : undefined; continue; }
      const toks = m[2] != null ? [...m[2].matchAll(/\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>/g)].map((t) => t[0]) : [m[3]!];
      out.push(toks.map((t) => decode(str(t), current)).join(""));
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
  const keys = [...new Set([...full.matchAll(/(?<![\d/])(\d{4}(?:\s+\d{4}){10})(?!\d)/g)].map((k) => k[1]!.replace(/\s+/g, "")))];
  return {
    number: parts[idx]!.split("-")[0]!.replace(/^0+/, "") || "0",
    issued_on: iso(dates[0]), due_on: iso(dates[1]), total: value ? money(value) : null,
    period_from: iso(period?.[1]), period_to: iso(period?.[2]), coupon_keys: keys,
  };
}

/** CNPJ dos postos com fatura lida. */
export const STATION_GUACU = "09429269000162";
export const STATION_APOLLO = "16581582000187";
/**
 * Posto da fatura (a tabela não guarda o emitente). Com cupons: o CNPJ da chave (posições 7 a 20). Sem cupons
 * (algumas da Blaster vêm sem a lista; a do Apollo nunca tem): nº da Blaster (Guaçu Brasil) tem 7+ dígitos
 * (ex.: 1103612); o do Apollo é o nº do boleto (ex.: 22497).
 */
export function invoiceStation(inv: { number: string | null; coupon_keys: unknown }): string {
  const key = Array.isArray(inv.coupon_keys) ? inv.coupon_keys.find((k): k is string => typeof k === "string" && /^\d{44}$/.test(k)) : undefined;
  if (key) return key.slice(6, 20);
  return (inv.number ?? "").replace(/^0+/, "").length >= 7 ? STATION_GUACU : STATION_APOLLO;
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
