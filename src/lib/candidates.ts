// Regras puras do Banco de currículos (Contratações): famílias de função, datas/nome do arquivo, status, duplicados e ranking.
import { nameScore, normName } from "./medical-leaves";

export const CV_FOLDER = "RH/01 PROCESSO R&S E ADMISSÃO/00 CURRICULOS";
export const CV_EXT = /\.(pdf|docx?|jpe?g|png)$/i;
export const CV_IGNORE = /^00 CONTROLE DE CANDIDATOS/i;
export const NEAR_CITIES = ["MOGI GUACU", "ESTIVA GERBI", "MOGI MIRIM"];
export type FamilyScore = { family: string; score: number; reason?: string };

/** Família = nome da função sem o nível (N1–N4); grafias com/sem acento viram uma só. */
export const familyKey = (s: string | null | undefined) => normName((s ?? "").replace(/\s+N\d+\s*$/i, ""));
export function familiesFrom(positionNames: string[]): string[] {
  const seen = new Map<string, string>();
  for (const n of positionNames) { const base = n.replace(/\s+N\d+\s*$/i, "").trim(); const k = familyKey(base); if (k && !seen.has(k)) seen.set(k, base); }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
export function canonicalFamily(s: string | null | undefined, families: string[]): string | null {
  const k = familyKey(s); if (!k) return null;
  return families.find(f => familyKey(f) === k) ?? null;
}

export const titleCase = (s: string) => s.toLowerCase().replace(/[\\/:*?"<>|#%]/g, " ").replace(/\s+/g, " ").trim()
  .split(" ").map((w, i) => (i > 0 && ["da", "de", "do", "das", "dos", "e"].includes(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const validDate = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2015 && y <= 2100; };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** Data de recebimento: prefixo do nome (DD.MM.AAAA, DD.MM.AA, DD.MMAAAA, com " - " opcional) ou a data do arquivo no drive (horário de Brasília). */
export function receivedDate(fileName: string, fallbackISO: string | null): { date: string | null; fromName: boolean } {
  const m = fileName.match(/^\s*(\d{2})\.(\d{2})\.?(\d{4}|\d{2})(?=[\s._-])/);
  if (m) { const d = +m[1]!, mo = +m[2]!; let y = +m[3]!; if (y < 100) y += 2000; if (validDate(y, mo, d)) return { date: iso(y, mo, d), fromName: true }; }
  if (!fallbackISO) return { date: null, fromName: false };
  const local = new Date(Date.parse(fallbackISO) - 3 * 3600_000).toISOString().slice(0, 10);
  return { date: local, fromName: false };
}
export function candidateFileName(date: string, nome: string, ext: string): string {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y} ${titleCase(nome)}.${ext.toLowerCase()}`;
}

/** Planilha: data AAAA-MM-DD válida, senão nulo (o texto vai para a observação). */
export function sheetDate(s: string | null | undefined): string | null {
  const m = (s ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m && validDate(+m[1]!, +m[2]!, +m[3]!) ? m[0] : null;
}
export function statusFromObs(obs: string | null | undefined): "disponivel" | "contratado" | "descartado" {
  const o = normName(obs);
  if (!o) return "disponivel";
  if (/\bEXCLUID|NAO CONTRATAR|DESCART/.test(o)) return "descartado";
  if (/\bNAO CONTRATAD/.test(o)) return "disponivel";
  if (/\bCONTRATAD|\bTRABALHANDO\b/.test(o)) return "contratado";
  return "disponivel";
}

export const phoneDigits = (s: string | null | undefined) => { let d = (s ?? "").replace(/\D/g, ""); if (d.startsWith("55") && d.length >= 12) d = d.slice(2); return d.length >= 8 ? d.slice(-8) : ""; };
export const phonesOf = (...xs: (string | null | undefined)[]) => [...new Set(xs.map(phoneDigits).filter(Boolean))];
export const normEmail = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

export type CandidateLite = { id: string; nome: string; nome_norm: string; phones: string[]; email: string | null; data_recebimento: string | null };
/** Mesmo candidato: telefone ou e-mail igual (com nome parecido), ou nome tolerante a erro de digitação quando único. */
export function findCandidate(nome: string, phones: string[], email: string | null, list: CandidateLite[]): CandidateLite | null {
  const nn = normName(nome); const em = normEmail(email);
  const close = (c: CandidateLite) => c.nome_norm === nn || Number.isFinite(nameScore(nome, c.nome)) || Number.isFinite(nameScore(c.nome, nome)) || c.nome_norm.split(" ")[0] === nn.split(" ")[0];
  const byContact = list.filter(c => (phones.length && c.phones.some(p => phones.includes(p))) || (em && normEmail(c.email) === em)).filter(close);
  const pick = (xs: CandidateLite[]) => xs.sort((a, b) => (b.data_recebimento ?? "").localeCompare(a.data_recebimento ?? ""))[0] ?? null;
  if (byContact.length) return pick(byContact);
  if (nn.split(" ").length < 2) return null;
  const exact = list.filter(c => c.nome_norm === nn); if (exact.length) return pick(exact);
  const hits = list.map(c => ({ c, s: nameScore(nome, c.nome) })).filter(h => Number.isFinite(h.s));
  if (!hits.length) return null;
  const best = Math.min(...hits.map(h => h.s)); const win = hits.filter(h => h.s === best);
  return win.length === 1 ? win[0]!.c : null;
}

export type RankInput = { id: string; familias: FamilyScore[] | null; familia_primaria: string | null; familia_secundaria: string | null; cidade: string | null; data_recebimento: string | null; status: string; collaborator_active?: boolean };
/** Ranking para a vaga: aderência da IA + função primária/secundária + cidade próxima + currículo recente. */
export function rankCandidate(c: RankInput, family: string, today: string): { score: number; reason: string } | null {
  if (c.status !== "disponivel" || c.collaborator_active) return null;
  const k = familyKey(family); const parts: string[] = []; let score = 0;
  const fit = (c.familias ?? []).find(f => familyKey(f.family) === k);
  if (fit) { score += fit.score * 0.5; parts.push(`aderência ${fit.score}%${fit.reason ? ` (${fit.reason})` : ""}`); }
  if (familyKey(c.familia_primaria) === k) { score += 40; parts.push("função primária"); }
  else if (familyKey(c.familia_secundaria) === k) { score += 25; parts.push("função secundária"); }
  if (!fit && !parts.length) return null;
  const city = normName(c.cidade); const near = NEAR_CITIES.findIndex(n => city.includes(n));
  if (near >= 0) { score += 20 - near * 3; parts.push(titleCase(c.cidade ?? "")); }
  if (c.data_recebimento) { const days = (Date.parse(today) - Date.parse(c.data_recebimento)) / 86400000; score += Math.max(0, 10 - days / 73); parts.push(`recebido em ${c.data_recebimento.split("-").reverse().join("/")}`); }
  return { score: Math.round(score * 10) / 10, reason: parts.join(" · ") };
}
