// Regras puras dos atestados (pasta do RH, nome do arquivo, CID, casamento com colaboradores).
export const ATESTADO_BASE = "RH/01 DEPARTAMENTO PESSOAL/01  RELOGIO PONTO/01 ATESTADO MEDICO";

/** Pasta do mês: .../<AAAA>/<MMAAAA>/LANÇADOS NO PONTO (ym = "2026-12"). */
export function atestadoFolder(ym: string): string {
  const [y, m] = ym.split("-");
  return `${ATESTADO_BASE}/${y}/${m}${y}/LANÇADOS NO PONTO`;
}

/** Mês atual e, até o dia 5, também o anterior. */
export function syncMonths(now: Date): string[] {
  const y = now.getFullYear(), m = now.getMonth() + 1;
  const cur = `${y}-${String(m).padStart(2, "0")}`;
  if (now.getDate() > 5) return [cur];
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return [cur, `${py}-${String(pm).padStart(2, "0")}`];
}

export const normName = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();

export const normCid = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Descrição do CID pela tabela: código completo e depois os 3 primeiros caracteres. */
export function cidDescription(code: string | null | undefined, table: Map<string, string>): string | null {
  const c = normCid(code);
  if (!c) return null;
  return table.get(c) ?? table.get(c.slice(0, 3)) ?? null;
}

const titleWord = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** "<MATRÍCULA> <Primeiro> <Último> <DD.MM>[ (Dec. de horas)].<ext>" */
export function atestadoFileName(reg: string, fullName: string, startDate: string, isHours: boolean, ext: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const first = titleWord(words[0] ?? "");
  const last = words.length > 1 ? titleWord(words[words.length - 1]!) : "";
  const [, mm, dd] = startDate.split("-");
  return `${String(reg).replace(/^0+(?=\d)/, "")} ${[first, last].filter(Boolean).join(" ")} ${dd}.${mm}${isHours ? " (Dec. de horas)" : ""}.${ext.toLowerCase()}`;
}

/** Nome livre na pasta: " (2)", " (3)"… antes da extensão. */
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 2; ; i++) { const n = `${base} (${i})${ext}`; if (!taken.has(n.toLowerCase())) return n; }
}

/** Matrícula no início do nome do arquivo ("1375 Maicon ..."). */
export const fileRegistration = (fileName: string) => fileName.match(/^\s*(\d{2,6})\s/)?.[1]?.replace(/^0+(?=\d)/, "") ?? null;

export type CollabLite = { id: string; full_name: string; social_name: string | null; registration_number: string | null; status: string };

/** Casa pelo nome (completo/social; primeiro+último ou prefixo), preferindo ativos. Ambíguo/nenhum = null. */
export function matchCollaborator(name: string, list: CollabLite[], reg?: string | null): { match: CollabLite | null; reason?: string } {
  if (reg) {
    const byReg = list.filter((c) => String(c.registration_number ?? "").replace(/^0+(?=\d)/, "") === reg);
    if (byReg.length === 1) return { match: byReg[0]! };
  }
  const n = normName(name);
  if (!n) return { match: null, reason: "nome não lido" };
  const nw = n.split(" ");
  const tests: ((c: string) => boolean)[] = [
    (c) => c === n,
    (c) => c.startsWith(n + " ") || n.startsWith(c + " "),
    (c) => { const w = c.split(" "); return nw.length >= 2 && w[0] === nw[0] && w[w.length - 1] === nw[nw.length - 1]; },
  ];
  for (const t of tests) {
    const hits = list.filter((c) => t(normName(c.full_name)) || (!!c.social_name && t(normName(c.social_name))));
    const active = hits.filter((c) => c.status === "active");
    const pool = active.length ? active : hits;
    if (pool.length === 1) return { match: pool[0]! };
    if (pool.length > 1) return { match: null, reason: `nome ambíguo (${pool.length} colaboradores)` };
  }
  return { match: null, reason: "colaborador não encontrado" };
}

export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000) + 1;
