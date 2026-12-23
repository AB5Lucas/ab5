// Regras puras dos atestados (pasta do RH, nome do arquivo, CID, casamento com colaboradores).
export const ATESTADO_BASE = "RH/01 DEPARTAMENTO PESSOAL/01  RELOGIO PONTO/01 ATESTADO MEDICO";
export function atestadoFolder(ym: string): string {
  const [y, m] = ym.split("-");
  return `${ATESTADO_BASE}/${y}/${m}${y}/LANÇADOS NO PONTO`;
}
export function syncMonths(now: Date): string[] {
  const y = now.getFullYear(), m = now.getMonth() + 1;
  const cur = `${y}-${String(m).padStart(2, "0")}`;
  if (now.getDate() > 5) return [cur];
  return [cur, `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}`];
}
export const normName = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
export const normCid = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const cidParts = (s: string) => s.toUpperCase().match(/[A-Z]\d{2}(?:\.?[A-Z0-9]{1,2})?/g) ?? [];
export function formatCid(s: string | null | undefined): string {
  if (!s || /SEM\s*CID/i.test(s)) return "SEM CID";
  const parts = cidParts(s);
  return parts.length ? parts.map(c => { const n = normCid(c); return n.length > 3 ? `${n.slice(0, 3)}.${n.slice(3)}` : n; }).join(", ") : "SEM CID";
}
/** Completo na tabela > diagnóstico lido > categoria de três caracteres. */
export function cidDescription(code: string | null | undefined, table: Map<string, string>, aiDescription?: string | null): string | null {
  const parts = cidParts(code ?? "");
  if (!parts.length) return null;
  const descriptions = (aiDescription ?? "").split(/\s*(?:\/|;)\s*/);
  return parts.map((p, i) => {
    const c = normCid(p);
    return table.get(c)?.trim() || (descriptions.length === parts.length ? descriptions[i]?.trim() : aiDescription?.trim()) || table.get(c.slice(0, 3))?.trim();
  }).filter(Boolean).join(" / ") || null;
}
const titleWord = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
export function atestadoFileName(reg: string, fullName: string, startDate: string, isHours: boolean, ext: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const first = titleWord(words[0] ?? "");
  const last = words.length > 1 ? titleWord(words[words.length - 1] ?? "") : "";
  const [, mm, dd] = startDate.split("-");
  return `${String(reg).replace(/^0+(?=\d)/, "")} ${[first, last].filter(Boolean).join(" ")} ${dd}.${mm}${isHours ? " (Dec. de horas)" : ""}.${ext.toLowerCase()}`;
}
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 2; ; i++) { const n = `${base} (${i})${ext}`; if (!taken.has(n.toLowerCase())) return n; }
}
export const fileRegistration = (name: string) => name.match(/^\s*(\d{1,6})\s/)?.[1]?.replace(/^0+(?=\d)/, "") ?? null;
export function filePersonName(name: string): string {
  if (/^\s*(whatsapp|scan|img|image|document|photo|foto)\b/i.test(name)) return "";
  return name.replace(/^\s*\d+\s+/, "").replace(/\.[^.]+$/, "").split(/\b\d{1,2}[.\/-]\d{1,2}\b/)[0]?.replace(/\([^)]*\)/g, "").trim() ?? "";
}
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + "T12:00:00Z")) && new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s;
export function validateMedicalDate(ai: string | null | undefined, file: string, ym: string): string {
  const [ys, ms] = ym.split("-"); const y = Number(ys), m = Number(ms);
  const low = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
  const high = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  const inRange = (s: string) => validDate(s) && s >= low && s <= high;
  const date = /^\s*(whatsapp|scan|img|image)\b/i.test(file) ? null : file.replace(/\.[^.]+$/, "").match(/\b(\d{1,2})\.(\d{1,2})(?:\.\d{4})?\b/);
  const correct = (day: string, mon: string) => `${m === 1 && Number(mon) === 12 ? y - 1 : y}-${mon.padStart(2, "0")}-${day.padStart(2, "0")}`;
  if (date?.[1] && date[2]) { const candidate = correct(date[1], date[2]); if (inRange(candidate)) return candidate; throw new Error("data fora do mês da pasta"); }
  if (ai && inRange(ai)) return ai;
  const parts = ai?.match(/^\d{4}-(\d{2})-(\d{2})$/);
  if (parts?.[1] && parts[2]) { const candidate = correct(parts[2], parts[1]); if (inRange(candidate)) return candidate; }
  throw new Error(ai ? "data fora do mês da pasta" : "data do atestado não lida");
}
export type CollabLite = { id: string; full_name: string; social_name: string | null; registration_number: string | null; status: string };
export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) { const next = [i + 1]; for (let j = 0; j < b.length; j++) next.push(Math.min((next[j] ?? 0) + 1, (row[j + 1] ?? 0) + 1, (row[j] ?? 0) + (a[i] === b[j] ? 0 : 1))); row = next; }
  return row[b.length] ?? 0;
}
const words = (s: string) => normName(s).split(" ").filter(w => w && !["DE", "DA", "DO", "DOS", "DAS", "E"].includes(w));
export function nameScore(name: string, full: string): number {
  const a = words(name), b = words(full);
  if (a.length < 2 || !a[0] || !b[0]) return Infinity;
  const distance = (x: string, z: string) => { const d = editDistance(x, z); return d <= (Math.max(x.length, z.length) > 6 ? 2 : 1) ? d : Infinity; };
  const first = distance(a[0], b[0]);
  const assign = (i: number, used: Set<number>): number => {
    if (i >= a.length) return 0;
    const w = a[i]; if (!w) return Infinity;
    let best = Infinity;
    for (let j = 1; j < b.length; j++) { const z = b[j]; if (!z || used.has(j)) continue; const d = distance(w, z); if (!Number.isFinite(d)) continue; best = Math.min(best, d + assign(i + 1, new Set([...used, j]))); }
    return best;
  };
  return first + assign(1, new Set());
}
export function matchCollaborator(name: string, list: CollabLite[], reg?: string | null, fileName?: string): { match: CollabLite | null; reason?: string } {
  if (reg) { const matches = list.filter(c => String(c.registration_number ?? "").replace(/^0+(?=\d)/, "") === reg); if (matches.length === 1 && matches[0]) return { match: matches[0] }; }
  for (const candidate of [fileName ? filePersonName(fileName) : "", name].filter(Boolean)) {
    const hits = list.map(c => ({ c, score: Math.min(nameScore(candidate, c.full_name), c.social_name ? nameScore(candidate, c.social_name) : Infinity) })).filter(h => Number.isFinite(h.score));
    const active = hits.filter(h => h.c.status === "active"); const pool = active.length ? active : hits;
    const best = Math.min(...pool.map(h => h.score)); const tied = pool.filter(h => h.score === best);
    // Empate: se o nome lido no atestado é o nome inteiro de um só deles, esse vence quem apenas contém o nome
    // (José Souza × José Pereira Souza). O nome curto do arquivo sozinho (primeiro + último, digitado pelo RH) não desempata.
    const key = normName(candidate);
    const whole = key === normName(name) ? tied.filter(h => normName(h.c.full_name) === key || normName(h.c.social_name) === key) : [];
    const winners = whole.length === 1 ? whole : tied;
    if (winners.length === 1 && winners[0]) return { match: winners[0].c };
    if (winners.length > 1) return { match: null, reason: `nome ambíguo: ${winners.map(h => `${h.c.full_name} (${h.c.registration_number ?? "sem matrícula"})`).join(", ")}` };
  }
  return { match: null, reason: "colaborador não encontrado" };
}
export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000) + 1;
