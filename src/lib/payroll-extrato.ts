/**
 * Folha real (22/12/2026, pedido do usuário): "114-Extrato Mensal.pdf" do Domínio, na pasta do mês do FOPAG
 * (RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/AAAA/MMAAAA). Um bloco por empregado (Empr./Contr.) com as rubricas
 * (código, nome, quantidade, valor, P/D), Base INSS e Valor FGTS; no fim, o resumo da empresa (INSS empresa, RAT,
 * terceiros, FGTS).
 *
 * Custo real por hora de cada pessoa no mês (payrollSummary):
 * - Trabalho = rubricas do tempo trabalhado (horas normais, DSR, extras e reflexos, noturno, intra/interjornada,
 *   adicionais, dias do mensalista, horas do intermitente).
 * - + provisão de 13º (1/12) e de férias com 1/3 (1/9) sobre o trabalho (intermitente já recebe as duas no mês);
 * - × (1 + INSS da empresa com RAT e terceiros do mês + FGTS 8%).
 * - ÷ horas equivalentes pagas (normais × 1, HE 60% × 1,6, HE 100% × 2, noturno × 0,5; mensalista: dias × 44/7),
 *   a mesma régua das horas equivalentes do sistema (labor-cost.ts).
 * O sistema lança a MO de cada serviço = horas equivalentes × esse custo/h. O resto da folha (férias pagas no mês,
 * afastados, rescisões, comissões, horas pagas sem serviço) fica numa linha própria do Financeiro.
 * VT, prêmios, café da manhã e reembolsos ficam fora: o sistema já os lança à parte. Pró-labore (Diretor) fica fora.
 */

export type ExtratoRubric = { code: number; name: string; qty: number; value: number };
export type ExtratoEmployee = {
  code: number; name: string; cpf: string; situacao: string; vinculo: string; cc: number | null; cargo: string;
  salary: number; proventos: number; baseInss: number; fgts: number; rubrics: ExtratoRubric[];
};
export type ExtratoCompany = {
  totalProventos: number; inssEmpresa: number; rat: number; terceiros: number; baseInss: number; fgts: number; fgtsResc: number;
};
export type Extrato = { calc: string; ym: string; employees: ExtratoEmployee[]; company: ExtratoCompany };

/** Valor no formato brasileiro ("1.234,56", "-802,38") → número. */
export const brNum = (s: string | undefined | null) => {
  const t = (s ?? "").trim();
  if (!t) return 0;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const NUM = String.raw`-?[\d.]+,\d{2}`;
const RUBRIC = new RegExp(String.raw`(\d+)\s+(.+?)\s*(${NUM})\s+(${NUM})\s+([PD])(?=\s|$)`, "g");
const HEADER = /^(Empresa:|CNPJ:|Cálculo:|Competência:|EXTRATO MENSAL|Data de pagamento|Assinatura|<<PAGE>>)/;

type PosItem = { s: string; x: number; y: number; w: number };
/** Itens de texto de uma página (pdfjs) → linhas: mesma altura (±2 pt), da esquerda para a direita; espaço largo vira 3 espaços. */
export function pageLines(items: PosItem[]): string[] {
  const rows: { y: number; its: PosItem[] }[] = [];
  for (const it of items) {
    if (!it.s.trim()) continue;
    let r = rows.find((x) => Math.abs(x.y - it.y) < 2);
    if (!r) rows.push((r = { y: it.y, its: [] }));
    r.its.push(it);
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.its.sort((a, b) => a.x - b.x);
    let s = "", end = -1;
    for (const it of r.its) {
      if (s) s += it.x - end > 4 ? "   " : it.x - end > 0.8 ? " " : "";
      s += it.s.trim();
      end = it.x + it.w;
    }
    return s;
  });
}

const lastNum = (lines: string[], label: string) => {
  const re = new RegExp(String.raw`(?:^|\s)${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\s+(${NUM})`);
  let v = 0;
  for (const l of lines) { const m = re.exec(l); if (m) v = brNum(m[1]); }
  return v;
};

/** Linhas do extrato (todas as páginas, com "<<PAGE>>" entre elas ou não) → empregados e resumo da empresa. */
export function parseExtrato(lines: string[]): Extrato {
  let calc = "", ym = "";
  const employees: ExtratoEmployee[] = [];
  let cur: ExtratoEmployee | null = null;
  let pendingName: { code: number; name: string } | null = null;
  for (const raw of lines) {
    const l = raw.trim();
    if (!calc) { const m = /^Cálculo:\s+(.+?)(?:\s{2,}|$)/.exec(l); if (m) calc = m[1]!.trim(); }
    if (!ym) { const m = /^Competência:\s+(\d{2})\/(\d{4})/.exec(l); if (m) ym = `${m[2]}-${m[1]}`; }
    if (HEADER.test(l)) continue;
    const emp = /^(?:Empr\.|Contr\.?):\s+(\d+)\s+(.+?)\s*Situação:\s*(.+?)\s+CPF:\s*([\d.\-]+)/.exec(l);
    if (emp) {
      cur = { code: Number(emp[1]), name: emp[2]!.trim(), situacao: emp[3]!.trim(), cpf: emp[4]!.replace(/\D/g, ""), vinculo: "", cc: null, cargo: "", salary: 0, proventos: 0, baseInss: 0, fgts: 0, rubrics: [] };
      employees.push(cur);
      pendingName = null;
      continue;
    }
    if (!cur) continue;
    const vin = /^Vínculo:\s+(.+?)\s+CC:\s*(\d+)?/.exec(l);
    if (vin) { cur.vinculo = vin[1]!.trim(); cur.cc = vin[2] ? Number(vin[2]) : null; continue; }
    const cargo = /^Cargo:\s+(.+?)\s+C\.B\.O:.*?Salário:\s*([\d.,]+)/.exec(l);
    if (cargo) { cur.cargo = cargo[1]!.trim(); cur.salary = brNum(cargo[2]); continue; }
    if (/^ND:/.test(l)) { const m = new RegExp(`Proventos:\\s+(${NUM})`).exec(l); if (m) cur.proventos = brNum(m[1]); continue; }
    if (/^NF:/.test(l)) {
      const b = new RegExp(`Base INSS:\\s+(${NUM})`).exec(l), f = new RegExp(`Valor FGTS:\\s+(${NUM})`).exec(l);
      cur.baseInss = brNum(b?.[1]); cur.fgts = brNum(f?.[1]);
      cur = null; // fim do bloco
      continue;
    }
    // Nome da rubrica numa linha e quantidade/valor na seguinte (nome comprido).
    let text = l;
    if (pendingName) {
      const m = new RegExp(`^(${NUM})\\s+(${NUM})\\s+([PD])(?=\\s|$)(.*)$`).exec(l);
      if (m) {
        if (m[3] === "P") cur.rubrics.push({ code: pendingName.code, name: pendingName.name, qty: brNum(m[1]), value: brNum(m[2]) });
        text = m[4] ?? "";
      }
      pendingName = null;
    }
    let found = false;
    for (const m of text.matchAll(RUBRIC)) {
      found = true;
      if (m[5] === "P") cur.rubrics.push({ code: Number(m[1]), name: m[2]!.trim(), qty: brNum(m[3]), value: brNum(m[4]) });
    }
    if (!found) { const m = /^(\d+)\s+([^\d\s].*?)\s*$/.exec(text.trim()); if (m && !/,\d{2}/.test(m[2]!)) pendingName = { code: Number(m[1]), name: m[2]! }; }
  }
  const company: ExtratoCompany = {
    totalProventos: lastNum(lines, "Total Geral Proventos"),
    inssEmpresa: lastNum(lines, "Empresa"),
    rat: lastNum(lines, "RAT"),
    terceiros: lastNum(lines, "Terceiros"),
    baseInss: lastNum(lines, "Base total"),
    fgts: lastNum(lines, "Valor do FGTS"),
    fgtsResc: lastNum(lines, "Valor FGTS Rescisório"),
  };
  return { calc, ym, employees, company };
}

/** Rubricas do tempo trabalhado → peso nas horas equivalentes (0 = só custo). */
const WORK: Record<number, number> = {
  1: 1, 205: 1.6, 200: 2, 255: 0.5, 9179: 1, // horas normais, HE 60%, HE 100%, noturno, saldo de salário (horas)
  9435: 1, 565: 1.6, 563: 2, 522: 2, 571: 0.5, // intermitente
  10: 0, 250: 0, 854: 0, 564: 0, 9438: 0, 467: 0, 469: 0, 149: 0, 540: 0, // DSR, reflexos, inter/intrajornada, periculosidade
  9441: 0, 9442: 0, 9443: 0, // 13º, férias e 1/3 do intermitente (pagos no mês)
};
/** Mensalista: dias normais e saldo de salário em dias → horas (44 h por semana de 7 dias). */
const WORK_DAYS = new Set([8781, 9180]);
export const DAY_HOURS = 44 / 7;
/** Fora do custo da folha no sistema: VT, prêmios, café da manhã, reembolsos, trocos/estouros, estornos, salário-família
 *  e maternidade (o INSS devolve), devolução de INSS do empregado, pró-labore. */
const EXCLUDED = new Set([251, 280, 437, 479, 434, 208, 444, 499, 502, 519, 521, 398, 258, 992, 990, 8130, 9744, 9754, 9755, 995, 4, 9365, 836, 9380]);
/** Provisões sobre o trabalho do celetista: 13º (1/12) e férias com 1/3 (1/12 × 4/3). */
export const PROV_13 = 1 / 12;
export const PROV_FERIAS = 1 / 9;
export const FGTS_RATE = 0.08;

export type OtherKind = "ferias" | "afastamentos" | "rescisoes" | "comissoes" | "outros";
export function otherKind(name: string): OtherKind {
  const n = name.toUpperCase();
  if (/COMISS/.test(n)) return "comissoes";
  if (/RESCIS|AVISO|INDENIZ|1\/12|MULTA|ESTABILIDADE/.test(n)) return "rescisoes";
  if (/F[EÉ]RIAS|ABONO/.test(n)) return "ferias";
  if (/AFAST|APOSENT|JUSTIFIC|AUSENCIA|DOENCA|ACID/.test(n)) return "afastamentos";
  return "outros";
}

export type PayrollPerson = {
  code: number; name: string; cpf: string; vinculo: string; situacao: string; cc: number | null; cargo: string; salary: number;
  intermitente: boolean; proventos: number; baseInss: number; fgts: number;
  workPay: number; workCost: number; otherPay: number; paidEqHours: number; hourly: number | null;
  rubrics: ExtratoRubric[];
};
export type PayrollTotals = {
  workPay: number; ferias: number; afastamentos: number; rescisoes: number; comissoes: number; outros: number;
  inss: number; fgts: number; prov13: number; total: number; workCost: number; paidEqHours: number; inssRate: number; people: number;
};
export type PayrollSummary = { ym: string; calc: string; people: PayrollPerson[]; totals: PayrollTotals; checks: { proventos: number; parsed: number } };

/**
 * 13º real (pedido do usuário, 22/12/2026): extrato do 13º do ano na pasta FOPAG/AAAA/13AAAA.
 * Integral (2ª parcela): 13º bruto pago (rubricas de provento, sem troco). Só o adiantamento (1ª parcela, rubrica 13 =
 * metade do 13º com médias): 2 × o adiantamento. O valor do mês = 13º do ano ÷ avos (quantidade da rubrica do 13º),
 * isto é, o proporcional de cada mês trabalhado pelo valor realmente pago. Chave: CPF (só dígitos).
 */
export function decimoMonthly(ex: Extrato): Map<string, number> {
  const out = new Map<string, number>();
  const integral = /integral/i.test(ex.calc);
  if (!integral && !/13/.test(ex.calc)) return out;
  for (const e of ex.employees) {
    const main = e.rubrics.find((r) => r.code === 13) ?? e.rubrics.find((r) => /13/.test(r.name) && r.qty > 0 && r.qty <= 12);
    const avos = main && main.qty >= 1 && main.qty <= 12 ? main.qty : 12;
    const paid = integral ? e.rubrics.filter((r) => !/TROCO/i.test(r.name)).reduce((a, r) => a + r.value, 0) : 2 * (main?.value ?? 0);
    if (paid > 0 && e.cpf) out.set(e.cpf, r2(paid / avos));
  }
  return out;
}

/** Extratos do 13º do ano, na ordem de preferência (integral antes do adiantamento). */
export function decimoPaths(ym: string): string[] {
  const y = ym.slice(0, 4);
  const base = `RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/${y}/13${y}`;
  return [`${base}/2 PARCELA/114-Extrato Mensal.pdf`, `${base}/2 PARCELA/114-Extrato Mensal 13º integral.pdf`, `${base}/114-Extrato Mensal 13º integral.pdf`, `${base}/1 PARCELA/114-Extrato Mensal.pdf`];
}

export function payrollSummary(ex: Extrato, decimo?: Map<string, number>): PayrollSummary {
  const c = ex.company;
  const inssRate = c.baseInss > 0 ? (c.inssEmpresa + c.rat + c.terceiros) / c.baseInss : 0;
  const t: PayrollTotals = { workPay: 0, ferias: 0, afastamentos: 0, rescisoes: 0, comissoes: 0, outros: 0, inss: c.inssEmpresa + c.rat + c.terceiros, fgts: c.fgts + c.fgtsResc, prov13: 0, total: 0, workCost: 0, paidEqHours: 0, inssRate, people: 0 };
  const people: PayrollPerson[] = [];
  let parsed = 0;
  for (const e of ex.employees) {
    parsed += e.proventos;
    if (!/celetista|aprendiz/i.test(e.vinculo)) continue; // Diretor (pró-labore) e contribuintes
    const intermitente = /intermitente/i.test(e.vinculo);
    let workPay = 0, otherPay = 0, eq = 0;
    for (const r of e.rubrics) {
      if (EXCLUDED.has(r.code)) continue;
      if (r.code in WORK) { workPay += r.value; eq += r.qty * WORK[r.code]!; continue; }
      if (WORK_DAYS.has(r.code)) { workPay += r.value; eq += r.qty * DAY_HOURS; continue; }
      otherPay += r.value;
      t[otherKind(r.name)] += r.value;
    }
    // 13º do mês: o valor pago no 13º do ano (decimoMonthly) quando o extrato do 13º já existe; senão a provisão de 1/12.
    const d13 = intermitente ? 0 : decimo?.get(e.cpf) ?? workPay * PROV_13;
    const prov = intermitente ? 0 : d13 + workPay * PROV_FERIAS;
    const workCost = (workPay + prov) * (1 + inssRate + FGTS_RATE);
    t.workPay += workPay;
    t.prov13 += d13 * (1 + inssRate + FGTS_RATE);
    t.workCost += workCost;
    t.paidEqHours += eq;
    t.people += 1;
    people.push({
      code: e.code, name: e.name, cpf: e.cpf, vinculo: e.vinculo, situacao: e.situacao, cc: e.cc, cargo: e.cargo, salary: e.salary,
      intermitente, proventos: e.proventos, baseInss: e.baseInss, fgts: e.fgts,
      workPay: r2(workPay), workCost: r2(workCost), otherPay: r2(otherPay), paidEqHours: r2(eq), hourly: eq > 0.5 ? r4(workCost / eq) : null, rubrics: e.rubrics,
    });
  }
  t.total = t.workPay + t.ferias + t.afastamentos + t.rescisoes + t.comissoes + t.outros + t.inss + t.fgts + t.prov13;
  for (const k of Object.keys(t) as (keyof PayrollTotals)[]) if (k !== "inssRate" && k !== "people") t[k] = r2(t[k]);
  return { ym: ex.ym, calc: ex.calc, people, totals: t, checks: { proventos: c.totalProventos, parsed: r2(parsed) } };
}
const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/** Pasta do mês no FOPAG e o arquivo do extrato (2026-11 → ".../2026/112026/114-Extrato Mensal.pdf"). */
export function extratoPath(ym: string): string {
  const [y, m] = ym.split("-");
  return `RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/${y}/${m}${y}/114-Extrato Mensal.pdf`;
}
export { PAYROLL_FROM } from "./payroll-cost";

/** Lê o PDF no navegador (pdfjs) e devolve as linhas de todas as páginas. */
export async function readExtratoPdf(data: ArrayBuffer | Uint8Array, onPage?: (n: number, total: number) => void): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const pdf = await pdfjs.getDocument({ data: data instanceof Uint8Array ? data : new Uint8Array(data) }).promise;
  const lines: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    const items = (tc.items as any[]).filter((i) => typeof i.str === "string" && i.transform).map((i) => ({ s: i.str as string, x: i.transform[4] as number, y: i.transform[5] as number, w: Number(i.width ?? 0) }));
    lines.push(...pageLines(items), "<<PAGE>>");
    onPage?.(n, pdf.numPages);
  }
  await pdf.destroy();
  return lines;
}
