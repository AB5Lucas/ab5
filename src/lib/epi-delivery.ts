import { kindFromText, parseNumberBR } from "./almoxarifado-stock";
/** Regras puras da Entrega de EPI (termo, documento canônico, prazos e conferência facial). */

export const EPI_TERM_VERSION = "v1-2026-12";

/** Texto do termo de adesão à assinatura eletrônica e ao uso da biometria facial (validar com o jurídico). */
export const EPI_TERM_TEXT = `TERMO DE ADESÃO À ASSINATURA ELETRÔNICA E AO USO DE BIOMETRIA FACIAL — FICHA DE EPI

Eu, colaborador(a) identificado(a) neste termo, declaro que:

1. Concordo em registrar o recebimento, a troca e a devolução de Equipamentos de Proteção Individual (EPI) fornecidos pela AB5 Indústria e Comércio Ltda. por meio eletrônico, no sistema AB5 HUB, conforme permite a NR-6 (registro do fornecimento em livros, fichas ou sistema eletrônico, inclusive biométrico).

2. Reconheço como válida e como minha a assinatura eletrônica feita no sistema, composta por: (a) fotografias do meu rosto colhidas no momento da assinatura, com prova de vida (movimentos solicitados pela tela); (b) conferência do meu rosto com o cadastro facial feito neste termo; (c) assinatura desenhada por mim na tela; (d) data, hora, endereço IP, aparelho e, quando autorizada, localização. Esta adesão é feita nos termos do art. 10, § 2º, da MP 2.200-2/2001, que admite outros meios de comprovação de autoria e integridade de documentos eletrônicos aceitos pelas partes.

3. Fui informado(a) de que cada registro recebe um código de integridade (SHA-256) e um carimbo de tempo, e de que posso conferir qualquer registro pelo código ou QR Code do comprovante, que me será disponibilizado.

4. Autorizo o tratamento dos meus dados biométricos (imagem e modelo matemático do rosto) exclusivamente para identificar-me na assinatura das fichas de EPI e prevenir fraudes, com base no art. 11, II, "a" e "g", da Lei 13.709/2018 (LGPD). Os dados ficam guardados com acesso restrito pelo prazo necessário ao cumprimento de obrigações legais e à defesa em processos, e não serão usados para outra finalidade.

5. Comprometo-me, conforme a NR-6, a: usar o EPI apenas para a finalidade a que se destina; responsabilizar-me pela sua guarda e conservação; comunicar ao empregador qualquer alteração que o torne impróprio para uso; e cumprir as determinações do empregador sobre o uso adequado. Estou ciente de que a recusa injustificada ao uso do EPI constitui ato faltoso (CLT, art. 158, parágrafo único).

6. Posso revogar esta adesão a qualquer momento, por escrito; nesse caso, as entregas seguintes serão registradas em ficha física, sem prejuízo da validade dos registros já feitos.`;

export const EPI_REASONS = ["Primeira entrega", "Troca periódica", "Desgaste/dano", "Perda/extravio", "Mudança de função", "Devolução"] as const;

/** Distância facial máxima (face-api, euclidiana) para aceitar a mesma pessoa. */
export const FACE_MATCH_MAX = 0.45;
/** Entre os quadros da prova de vida (mesma sessão): tolerância um pouco maior por causa dos ângulos. */
export const FACE_SESSION_MAX = 0.6;

export function faceDistance(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || !a.length) return Number.POSITIVE_INFINITY;
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i]! - b[i]!; s += d * d; }
  return Math.sqrt(s);
}

export const isDescriptor = (d: unknown): d is number[] =>
  Array.isArray(d) && d.length === 128 && d.every((x) => typeof x === "number" && Number.isFinite(x));

/** Média dos descritores (modelo facial de referência do termo). */
export function meanDescriptor(ds: number[][]): number[] {
  const out = new Array<number>(128).fill(0);
  for (const d of ds) for (let i = 0; i < 128; i++) out[i]! += d[i]! / ds.length;
  return out;
}

/** Maior distância entre os quadros e a referência (pior caso decide). */
export const worstDistance = (frames: number[][], ref: number[]) => Math.max(...frames.map((f) => faceDistance(f, ref)));

/** Maior distância entre pares de quadros da mesma sessão (detecta troca de pessoa no meio da prova de vida). */
export function sessionSpread(frames: number[][]): number {
  let m = 0;
  for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) m = Math.max(m, faceDistance(frames[i]!, frames[j]!));
  return m;
}

/** JSON com chaves ordenadas: o mesmo conteúdo gera sempre o mesmo texto (e o mesmo SHA-256). */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
}

/** Próxima troca: data da entrega + periodicidade do item (dias). */
export function nextReplacement(signedDate: string, days: number | null | undefined): string | null {
  if (!days || days <= 0) return null;
  const d = new Date(`${signedDate.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** CA vencido na data da entrega (EPI sem CA válido equivale a não fornecido). */
export const caExpired = (caValidUntil: string | null | undefined, onDate: string) => !!caValidUntil && caValidUntil < onDate.slice(0, 10);

export function replacementState(next: string | null, today: string): "Sem prazo" | "Vencida" | "Vence em 15 dias" | "Em dia" {
  if (!next) return "Sem prazo";
  if (next < today) return "Vencida";
  const t = new Date(`${today}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 15);
  return next <= t.toISOString().slice(0, 10) ? "Vence em 15 dias" : "Em dia";
}

/** CPF mascarado para a página pública de conferência (LGPD). */
export function maskCpf(cpf: string | null | undefined): string {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : "—";
}

/** Nome abreviado para a página pública: primeiro nome + iniciais. */
export function shortName(name: string | null | undefined): string {
  const p = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "—";
  return [p[0], ...p.slice(1).map((x) => `${x[0]!.toUpperCase()}.`)].join(" ");
}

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
