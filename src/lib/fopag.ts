/** Apontamento mensal da folha (FOPAG): caminhos no servidor do RH e leitura dos descontos do mês. */
import { matchDriverName } from "./fleet-notes";

const pad = (n: number) => String(n).padStart(2, "0");
/** Competência "2026-11" → pasta "RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/2026/112026". */
export function fopagPaths(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const tag = `${pad(m)}${y}`;
  const folder = `RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/${y}/${tag}`;
  return {
    folder,
    cafe: `${folder}/Desconto café Mars.xlsx`,
    farmacia: `${folder}/Desconto farmácia.pdf`,
    folga: `${folder}/Horas folga.xlsx`,
    apontamentoFolder: `${folder}/APONTAMENTOS`,
    apontamentoName: `Apontamentos_FOL ${tag}.xlsx`,
  };
}

export const CAFE_MARS_DAY = 7.91;
const normEmp = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const dayKey = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "number" ? String(Math.floor(v)) : String(v ?? "").slice(0, 10));

/**
 * Planilha "Desconto café Mars" (aba BASE): coluna L = Empresa (só AB5), M = nome do funcionário, A = data.
 * Conta os dias diferentes por pessoa e casa o nome com o cadastro (pequenas diferenças de escrita aceitas).
 */
export function cafeDiscounts(rows: unknown[][], names: string[]) {
  const days = new Map<string, Set<string>>();
  for (const r of rows.slice(1)) {
    if (!normEmp(r[11]).includes("AB5")) continue;
    // Só café: coluna K (Desjejum) preenchida; linhas de almoço (coluna J, Refeição) não descontam.
    if (!String(r[10] ?? "").trim()) continue;
    const n = String(r[12] ?? "").trim();
    if (!n || r[0] == null || r[0] === "") continue;
    if (!days.has(n)) days.set(n, new Set());
    days.get(n)!.add(dayKey(r[0]));
  }
  const byName = new Map<string, number>(); const unmatched: string[] = [];
  for (const [written, set] of days) {
    const hit = matchDriverName(written, names);
    if (!hit) { unmatched.push(written); continue; }
    byName.set(hit, Math.round(((byName.get(hit) ?? 0) + set.size * CAFE_MARS_DAY) * 100) / 100);
  }
  return { byName, unmatched };
}

const money = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
/** Linhas do PDF "Desconto farmácia" (Drogal): matrícula = 1ª coluna (Cartão Drogal / Código; "0056" = 56), valor = última coluna (Total).
 *  O Cód. Interno às vezes vem na mesma linha, às vezes sozinho na linha de baixo: é ignorado. */
export function pharmacyDiscounts(lines: string[]) {
  const byReg = new Map<number, { name: string; total: number }>();
  for (const l of lines) {
    const m = l.trim().match(/^(\d{1,6})\s+(?:\d{1,5}\s+)?(\D.*?)\s+((?:\d{1,3}(?:\.\d{3})*,\d{2}\s*)+)$/);
    if (!m) continue;
    const vals = m[3]!.trim().split(/\s+/);
    const reg = Number(m[1]);
    if (!reg) continue;
    byReg.set(reg, { name: m[2]!.trim(), total: Math.round(((byReg.get(reg)?.total ?? 0) + money(vals[vals.length - 1]!)) * 100) / 100 });
  }
  return byReg;
}

/** "Horas folga" (ponto): linhas FOLGA COMPENSATORIA, matrícula na coluna A e horas na coluna G (fração de dia ou "hh:mm"); soma em horas por matrícula. */
export function compensatoryHours(rows: unknown[][]) {
  const byReg = new Map<number, number>();
  for (const r of rows.slice(1)) {
    if (!String(r[3] ?? "").toUpperCase().includes("FOLGA COMPENSAT")) continue;
    const reg = Number(String(r[0] ?? "").trim()); if (!reg) continue;
    const v = r[6]; let h = 0;
    if (typeof v === "number") h = v * 24;
    else { const m = String(v ?? "").match(/(\d+):(\d{2})/); if (m) h = Number(m[1]) + Number(m[2]) / 60; }
    if (h) byReg.set(reg, Math.round(((byReg.get(reg) ?? 0) + h) * 100) / 100);
  }
  return byReg;
}
