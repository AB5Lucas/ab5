import { kindFromText, parseNumberBR } from "./almoxarifado-stock";

/** CA vencido na data. */
export const caExpired = (caValidUntil: string | null | undefined, onDate: string) => !!caValidUntil && caValidUntil < onDate.slice(0, 10);

/** Linha da planilha de catálogo → item (aceita cabeçalhos com ou sem acento). */
const SHEET_UNITS: Record<string, string> = { unidade: "UN", caixa: "CX", galao: "GL", conjunto: "JG", metro: "M" };
export function catalogRowFromSheet(row: Record<string, unknown>) {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const m = new Map(Object.entries(row).map(([k, v]) => [norm(k), v]));
  const get = (...keys: string[]) => { for (const k of keys) { const v = m.get(k); if (v !== undefined && v !== null && String(v).trim() !== "") return v; } return undefined; };
  const str = (v: unknown) => (v === undefined ? "" : String(v).trim());
  const epi = str(get("epi", "eepi", "tipo")).toLowerCase();
  const rawDate = get("validadeca", "validadedoca", "cavalidade", "vencimentoca");
  let ca_valid_until = "";
  if (typeof rawDate === "number") ca_valid_until = new Date(Date.UTC(1899, 11, 30) + rawDate * 86400000).toISOString().slice(0, 10);
  else if (rawDate instanceof Date) ca_valid_until = rawDate.toISOString().slice(0, 10);
  else { const s = str(rawDate); const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); ca_valid_until = br ? `${br[3]}-${br[2]}-${br[1]}` : /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ""; }
  // Item com mais de um CA traz todos, separados por vírgula: ficam todos no cadastro. Traço = sem CA.
  const ca = str(get("ca", "numeroca", "nca", "certificadodeaprovacao")).split(/[,;]/).map((x) => x.trim()).filter((x) => x && !/^[-–—]$/.test(x)).join(", ");
  const uniform = norm(epi).startsWith("uniforme");
  const days = Number(str(get("trocadias", "troca", "periodicidade", "periodicidadedias", "validadedias")).replace(",", "."));
  return {
    code: str(get("codigo", "cod", "sku")),
    name: str(get("nome", "descricao", "item", "produto")),
    unit: SHEET_UNITS[norm(str(get("unidade", "un", "und")))] ?? (str(get("unidade", "un", "und")).toUpperCase() || "UN"),
    category: uniform ? "Uniforme" : "", // a planilha não traz mais Categoria (pedido do usuário); uniforme vem do Tipo
    is_epi: ["s", "sim", "x", "epi", "true", "1"].includes(epi) || !!ca,
    ca_number: ca,
    ca_valid_until,
    replace_days: Number.isFinite(days) && days > 0 ? String(Math.round(days)) : "",
    kind: kindFromText(get("tipo", "tipodoitem", "classe"), ["s", "sim", "x", "epi", "true", "1"].includes(epi) || !!ca),
    min_qty: numOrEmpty(get("minimo", "estoqueminimo", "qtdminima")),
    unit_cost: numOrEmpty(get("custounitario", "custo", "valorunitario", "precounitario", "customedio")),
  };
}
const numOrEmpty = (v: unknown) => { const n = parseNumberBR(v); return Number.isFinite(n) && n >= 0 ? String(n) : ""; };
