/**
 * SC do TOTVS no Hub: leitura da planilha "SC TOTVS.xlsx" (aba exsSolicitacaoCompras, uma linha por item de SC do
 * TOTVS, consulta ODBC ao banco do TOTVS). Regras puras, sem acesso ao banco nem ao SharePoint.
 */

/** Arquivo no OneDrive do servidordados (mesmo drive das outras leituras). */
export const TOTVS_SC_FILE = "Geral/06 SOLICITAÇÕES DE COMPRAS/TOTVS/SC TOTVS.xlsx";
export const TOTVS_SC_SHEET = "exsSolicitacaoCompras";
/** Só SCs do TOTVS emitidas a partir desta data entram no Hub (pedido do usuário: deste ano em diante). */
export const TOTVS_IMPORT_FROM = "2026-01-01";
/** Script do PC: considera ligado se perguntou ao Hub nos últimos 3 minutos. */
export const TOTVS_AGENT_ONLINE_MS = 3 * 60_000;

/** Colunas lidas pelo nome do cabeçalho (a ordem no arquivo não importa). */
export const TOTVS_COLUMNS = {
  issued: "DATA DA EMISSAO", numero: "NUMERO", item: "ITEM", product: "PRODUTO", description: "DESCRICAO", quantity: "QUANTIDADE",
  unit: "UNIDADE", notes: "OBSERVACAO", cc: "CENTRO CUSTO", order: "PEDIDO COMPRA", orderItem: "ITEM PEDIDO", requester: "SOLICITANTE",
} as const;
const REQUIRED: (keyof typeof TOTVS_COLUMNS)[] = ["numero", "item", "description", "quantity", "unit", "cc", "order"];

export type TotvsRow = {
  numero: string; item: string; issued_on: string | null; product: string | null; description: string; quantity: number;
  unit: string | null; notes: string | null; cc_code: string | null; order_number: string | null; order_item: string | null; requester_login: string | null;
};

const fold = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase().replace(/\s+/g, " ");
const text = (v: unknown) => { const s = String(v ?? "").trim(); return s === "" ? null : s; };

/** Nº da SC do TOTVS com 6 dígitos (37, "000037" e "SC 37" = "000037"); vazio = null. */
export function totvsNumber(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  if (!d) return null;
  return (d.replace(/^0+/, "") || "0").padStart(6, "0");
}
/** Item com 4 dígitos ("13" → "0013"). */
export const totvsItem = (v: unknown): string | null => {
  const d = String(v ?? "").replace(/\D/g, "");
  return d ? (d.replace(/^0+/, "") || "0").padStart(4, "0") : null;
};
/** Pedido/item do pedido: só os dígitos, com os zeros do TOTVS (6 e 4); vazio = null. */
const digitsPad = (v: unknown, n: number) => { const d = String(v ?? "").replace(/\D/g, ""); return d ? d.padStart(n, "0") : null; };

/** Quantidade: número da planilha ou texto com vírgula decimal ("12,4", "1.800,5"). */
export function totvsQuantity(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : null;
}

/** Data: Date, número serial do Excel, "dd/mm/aaaa" ou "aaaammdd" → "aaaa-mm-dd". */
export function totvsDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400_000)).toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s) ?? /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export type TotvsParse = { rows: TotvsRow[]; missing: string[]; skipped: number };

/**
 * Linhas da aba (primeira linha = cabeçalho). Colunas pelo nome; falta de coluna obrigatória volta em `missing`.
 * Linha sem número/item é pulada; a mesma chave NUMERO + ITEM repetida fica com a última.
 */
export function parseTotvsSheet(values: unknown[][]): TotvsParse {
  const headerAt = values.findIndex((r) => (r ?? []).some((c) => fold(c) === TOTVS_COLUMNS.numero) && (r ?? []).some((c) => fold(c) === TOTVS_COLUMNS.item));
  const header = (values[headerAt] ?? []).map(fold);
  const col = Object.fromEntries(Object.entries(TOTVS_COLUMNS).map(([k, name]) => [k, header.indexOf(name)])) as Record<keyof typeof TOTVS_COLUMNS, number>;
  const missing = headerAt < 0 ? REQUIRED.map((k) => TOTVS_COLUMNS[k]) : REQUIRED.filter((k) => col[k] < 0).map((k) => TOTVS_COLUMNS[k]);
  if (missing.length) return { rows: [], missing, skipped: 0 };
  const get = (r: unknown[], k: keyof typeof TOTVS_COLUMNS) => (col[k] >= 0 ? r[col[k]] : undefined);
  const byKey = new Map<string, TotvsRow>();
  let skipped = 0;
  for (const r of values.slice(headerAt + 1)) {
    if (!r) continue;
    const numero = totvsNumber(get(r, "numero")), item = totvsItem(get(r, "item"));
    if (!numero || !item) { if (r.some((c) => text(c))) skipped++; continue; }
    byKey.set(`${numero}|${item}`, {
      numero, item, issued_on: totvsDate(get(r, "issued")), product: text(get(r, "product")),
      description: text(get(r, "description")) ?? "", quantity: totvsQuantity(get(r, "quantity")) ?? 0, unit: text(get(r, "unit"))?.toUpperCase() ?? null,
      notes: text(get(r, "notes")), cc_code: text(get(r, "cc"))?.replace(/\s+/g, "") ?? null,
      order_number: digitsPad(get(r, "order"), 6), order_item: digitsPad(get(r, "orderItem"), 4), requester_login: text(get(r, "requester")),
    });
  }
  return { rows: [...byKey.values()], missing: [], skipped };
}

/**
 * Proteção contra planilha com problema: sem linhas, ou com menos da metade das linhas da leitura anterior, a
 * sincronização para sem alterar nada (um export incompleto marcaria centenas de itens como "removido no TOTVS").
 */
export function totvsSanity(prevCount: number | null | undefined, rows: number): string | null {
  if (rows === 0) return "A planilha não tem nenhuma linha de SC";
  if (prevCount && prevCount > 20 && rows < prevCount / 2) return `A planilha veio com ${rows} linhas, menos da metade da leitura anterior (${prevCount})`;
  return null;
}

/** Linhas de uma SC, na ordem dos itens. */
export const rowsOf = (rows: TotvsRow[], numero: string) => rows.filter((r) => r.numero === numero).sort((a, b) => a.item.localeCompare(b.item));

/**
 * O solicitante do TOTVS é a pessoa? Compara o login (VITORIA.BRASILINO, "VITORIA BRASILINO") com o nome do cadastro,
 * sem acento e sem caixa: cada parte do login precisa estar entre as palavras do nome. Login vazio = não dá para dizer.
 */
export function totvsRequesterMatches(login: string | null | undefined, fullName: string | null | undefined): boolean | null {
  const parts = fold(login).split(/[.\s_-]+/).filter((p) => p.length > 1);
  if (!parts.length) return null;
  const words = new Set(fold(fullName).split(/\s+/));
  return parts.every((p) => words.has(p));
}

/** Data/hora para os avisos ("08/12/2026, 09:16"), em Brasília. */
export const brDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

/** Data (aaaa-mm-dd) de um instante em Brasília (data do PDF do pedido). */
export const spDate = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10);
