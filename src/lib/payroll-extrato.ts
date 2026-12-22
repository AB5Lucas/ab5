/**
 * Folha real (22/12/2026, pedido do usuário): "114-Extrato Mensal.pdf" do Domínio, na pasta do mês do FOPAG
 * (RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/AAAA/MMAAAA). Um bloco por empregado (Empr./Contr.) com as rubricas
 * (código, nome, quantidade, valor, P/D), Base INSS e Valor FGTS; no fim, o resumo da empresa (INSS empresa, RAT,
 * terceiros, FGTS).
 *
 * Custo da hora de cada pessoa no mês (payrollSummary, regra de 22/12/2026, pedido do usuário: encargos não são despesa
 * à parte, entram no valor da hora; o demonstrativo fica em PayrollPerson.detail):
 * - Pagamento do trabalho = horas normais, DSR e feriados, extras, noturno, adicionais e comissões (vendedores), menos as
 *   faltas descontadas;
 * - + 13º (o pago no ano ÷ meses, ou 1/11), férias com 1/3 (4/3 ÷ 11 meses trabalhados) e rescisões (custo extra dos
 *   últimos 12 meses lidos ÷ pagamento do trabalho desses meses);
 * - + INSS da empresa (com RAT e terceiros) e FGTS 8% sobre pagamento, 13º e férias;
 * - ÷ horas equivalentes na régua do sistema (labor-cost.ts): a jornada do ciclo 26–25 (9 h seg–qui, 8 h sex, sem feriado)
 *   na proporção do mês pago, menos as horas de falta, + HE 60% × 1,6, HE 100% × 2 e noturno × 0,5.
 * Férias, 13º e rescisões pagos no mês não somam de novo: já estão diluídos. Afastamentos e atestados pagos pela empresa
 * vão para a linha própria do Fechamento; os pagos pelo INSS entram e saem do extrato (custo zero).
 * VT, prêmios, café da manhã e reembolsos ficam fora: o sistema já os lança à parte. Pró-labore (Diretor) fica fora.
 */

import { standardHours } from "./labor-cost";

export type ExtratoRubric = { code: number; name: string; qty: number; value: number };
export type ExtratoEmployee = {
  code: number; name: string; cpf: string; situacao: string; vinculo: string; cc: number | null; cargo: string;
  salary: number; proventos: number; baseInss: number; fgts: number; rubrics: ExtratoRubric[];
  /** Rubricas de desconto (D): faltas, afastados pagos pelo INSS, aviso reavido, desconto do café… */
  deductions?: ExtratoRubric[];
};
export type ExtratoCompany = {
  totalProventos: number; inssEmpresa: number; rat: number; terceiros: number; baseInss: number; fgts: number; fgtsResc: number; baseFgtsResc?: number;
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
      cur = { code: Number(emp[1]), name: emp[2]!.trim(), situacao: emp[3]!.trim(), cpf: emp[4]!.replace(/\D/g, ""), vinculo: "", cc: null, cargo: "", salary: 0, proventos: 0, baseInss: 0, fgts: 0, rubrics: [], deductions: [] };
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
        (m[3] === "P" ? cur.rubrics : cur.deductions!).push({ code: pendingName.code, name: pendingName.name, qty: brNum(m[1]), value: brNum(m[2]) });
        text = m[4] ?? "";
      }
      pendingName = null;
    }
    let found = false;
    for (const m of text.matchAll(RUBRIC)) {
      found = true;
      (m[5] === "P" ? cur.rubrics : cur.deductions!).push({ code: Number(m[1]), name: m[2]!.trim(), qty: brNum(m[3]), value: brNum(m[4]) });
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
    baseFgtsResc: lastNum(lines, "Base FGTS Rescisório"),
  };
  return { calc, ym, employees, company };
}

type PayKind = "normal" | "dsr" | "extra" | "noturno" | "adicional" | "comissao" | "outros" | "falta" | "decimoInt" | "feriasInt";
/** Rubricas do tempo trabalhado → grupo do demonstrativo e peso nas horas equivalentes (0 = só custo). */
const WORK: Record<number, [PayKind, number]> = {
  205: ["extra", 1.6], 200: ["extra", 2], 565: ["extra", 1.6], 563: ["extra", 2], 522: ["extra", 2],
  250: ["extra", 0], 564: ["extra", 0], // reflexo das extras no DSR
  255: ["noturno", 0.5], 571: ["noturno", 0.5], 854: ["noturno", 0],
  9435: ["normal", 1], // intermitente: horas trabalhadas
  10: ["dsr", 0], 9438: ["dsr", 0],
  467: ["adicional", 0], 469: ["adicional", 0], 149: ["adicional", 0], 540: ["adicional", 0], // inter/intrajornada, periculosidade
  9441: ["decimoInt", 0], 9442: ["feriasInt", 0], 9443: ["feriasInt", 0], // 13º, férias e 1/3 do intermitente (pagos no mês)
};
/** Horas normais e saldo de salário do horista (o DSR, cód. 10, completa o mês: dias × 7,3333 h). */
const MONTH_HOURS = new Set([1, 9179]);
const DSR_CODE = 10;
/** Mensalista: dias normais e saldo de salário em dias (mês de 30 dias). */
const WORK_DAYS = new Set([8781, 9180]);
/** Hora do dia na folha (220 h ÷ 30 dias) e no dia útil do sistema (44 h ÷ 5). */
export const DAY_HOURS = 220 / 30;
export const WEEKDAY_HOURS = 44 / 5;
/** Fora do custo da folha no sistema: VT, prêmios, café da manhã, reembolsos, trocos/estouros, estornos, salário-família
 *  e maternidade (o INSS devolve), devolução de INSS do empregado, pró-labore. */
const EXCLUDED = new Set([251, 280, 437, 479, 434, 208, 444, 499, 502, 519, 521, 398, 258, 992, 990, 8130, 9744, 9754, 9755, 995, 4, 9365, 836, 9380]);
/** Diluição no ano: em 12 meses a pessoa trabalha 11 e tira 1 de férias, então 13º = 1/11 e férias com 1/3 = 4/3 ÷ 11 de cada mês trabalhado. */
export const PROV_13 = 1 / 11;
export const PROV_FERIAS = 4 / 3 / 11;
/** Versão da conta gravada em payroll_months.totals.v: mês lido com versão menor é relido sozinho no Comparativo. */
export const PAYROLL_VERSION = 2;
export const FGTS_RATE = 0.08;

export type OtherKind = "ferias" | "afastamentos" | "decimo" | "rescisoes" | "comissoes" | "outros";
/** Grupo das rubricas que não são tempo trabalhado. "ferias" e "decimo" (inclusive os da rescisão) já estão diluídos na hora. */
export function otherKind(name: string): OtherKind {
  const n = name.toUpperCase();
  if (/AVISO|INDENIZ|1\/12|MULTA|ESTABILIDADE/.test(n)) return "rescisoes";
  if (/F[EÉ]RIAS|\bFER\b|ABONO/.test(n)) return "ferias";
  if (/\b13/.test(n)) return "decimo";
  if (/COMISS/.test(n)) return "comissoes";
  if (/RESCIS/.test(n)) return "rescisoes";
  if (/AFAST|APOSENT|JUSTIFIC|AUSENCIA|DOENCA|ACID/.test(n)) return "afastamentos";
  return "outros";
}

/** Demonstrativo do custo da hora (R$ do mês por item) e as horas que dividem. */
export type HourDetail = {
  pay: { normal: number; dsr: number; extra: number; noturno: number; adicional: number; comissao: number; outros: number; faltas: number };
  decimo: number; decimoReal: boolean; ferias: number; rescisao: number; inss: number; fgts: number;
  inssRate: number; rescRate: number;
  hours: { jornada: number; mes: number; faltas: number; extra: number; noturno: number; eq: number };
};
export type PayrollPerson = {
  code: number; name: string; cpf: string; vinculo: string; situacao: string; cc: number | null; cargo: string; salary: number;
  intermitente: boolean; proventos: number; baseInss: number; fgts: number;
  /** Pagamento do trabalho (com comissões, sem faltas) e o custo com 13º, férias, rescisões e encargos. */
  workPay: number; workCost: number; otherPay: number; paidEqHours: number; hourly: number | null;
  rubrics: ExtratoRubric[]; detail: HourDetail;
};
export type PayrollTotals = {
  v: number;
  /** Custo do mês: horas (com tudo diluído) + afastamentos pagos pela empresa. */
  total: number; workCost: number; workPay: number; afastamentos: number;
  /** Diluído nas horas do mês (dentro de workCost). */
  prov13: number; provFerias: number; provResc: number; comissoes: number; faltas: number;
  /** Pago no mês pelo extrato (só conferência; não soma no custo). */
  pagoFerias: number; pagoDecimo: number; rescExtra: number; afastInss: number;
  inss: number; fgts: number; inssRate: number; rescRate: number; paidEqHours: number; people: number;
};
export type PayrollSummary = { ym: string; calc: string; people: PayrollPerson[]; totals: PayrollTotals; checks: { proventos: number; parsed: number } };

/** Dias úteis do ciclo da folha (26 do mês anterior a 25) → horas da jornada do sistema, sem os feriados. */
export function cycleHours(ym: string, holidays: Iterable<string> = []): number {
  const hol = new Set(holidays);
  const [y = 0, m = 1] = ym.split("-").map(Number);
  let h = 0;
  for (let t = Date.UTC(y, m - 2, 26); t <= Date.UTC(y, m - 1, 25); t += 86400000) {
    const d = new Date(t).toISOString().slice(0, 10), dow = new Date(t).getUTCDay();
    if (dow === 0 || dow === 6 || hol.has(d)) continue;
    h += standardHours(d);
  }
  return h;
}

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

export type SummaryOptions = {
  /** 13º do ano por mês trabalhado, por CPF (decimoMonthly). */
  decimo?: Map<string, number>;
  /** Feriados (AAAA-MM-DD) do calendário do sistema. */
  holidays?: Iterable<string>;
  /** Totais dos meses anteriores já lidos (até 11), para diluir as rescisões no ano. */
  previous?: Partial<PayrollTotals>[];
};
/** Custo da hora por pessoa e totais do mês. */
export function payrollSummary(ex: Extrato, opts: SummaryOptions = {}): PayrollSummary {
  const c = ex.company;
  const inssRate = c.baseInss > 0 ? (c.inssEmpresa + c.rat + c.terceiros) / c.baseInss : 0;
  const enc = 1 + inssRate + FGTS_RATE;
  const cycle = cycleHours(ex.ym, opts.holidays);
  const [y = 0, m = 1] = ex.ym.split("-").map(Number);
  const monthDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const t: PayrollTotals = { v: PAYROLL_VERSION, total: 0, workCost: 0, workPay: 0, afastamentos: 0, prov13: 0, provFerias: 0, provResc: 0, comissoes: 0, faltas: 0, pagoFerias: 0, pagoDecimo: 0, rescExtra: 0, afastInss: 0, inss: 0, fgts: 0, inssRate, rescRate: 0, paidEqHours: 0, people: 0 };
  let parsed = 0, afast = 0;
  type Row = { e: ExtratoEmployee; intermitente: boolean; pay: HourDetail["pay"]; dInt: number; fInt: number; other: number; f: number; hours: HourDetail["hours"]; base: number };
  const rows: Row[] = [];
  for (const e of ex.employees) {
    parsed += e.proventos;
    if (!/celetista|aprendiz/i.test(e.vinculo)) continue; // Diretor (pró-labore) e contribuintes
    const pay = { normal: 0, dsr: 0, extra: 0, noturno: 0, adicional: 0, comissao: 0, outros: 0, faltas: 0 };
    const hours = { jornada: 0, mes: 0, faltas: 0, extra: 0, noturno: 0, eq: 0 };
    let dInt = 0, fInt = 0, other = 0, monthH = 0, monthD = 0, intH = 0;
    for (const r of e.rubrics) {
      if (EXCLUDED.has(r.code)) continue;
      if (MONTH_HOURS.has(r.code)) { pay.normal += r.value; monthH += r.qty; continue; }
      if (WORK_DAYS.has(r.code)) { pay.normal += r.value; monthD += r.qty; continue; }
      const w = WORK[r.code];
      if (w) {
        const [kind, weight] = w;
        if (r.code === DSR_CODE) monthH += r.qty;
        if (kind === "decimoInt") dInt += r.value;
        else if (kind === "feriasInt") fInt += r.value;
        else pay[kind as "normal"] += r.value;
        if (kind === "normal") intH += r.qty * weight;
        else if (kind === "extra") hours.extra += r.qty * weight;
        else if (kind === "noturno") hours.noturno += r.qty * weight;
        continue;
      }
      const k = otherKind(r.name);
      if (k === "comissoes") pay.comissao += r.value;
      else if (k === "outros") pay.outros += r.value;
      else {
        other += r.value;
        if (k === "ferias") t.pagoFerias += r.value;
        else if (k === "decimo") t.pagoDecimo += r.value;
        else if (k === "rescisoes") t.rescExtra += r.value;
        else afast += r.value;
      }
    }
    for (const r of e.deductions ?? []) {
      const n = r.name.toUpperCase();
      if (/HORAS AFASTADAS/.test(n)) { afast -= r.value; t.afastInss += r.value; }
      else if (/AVISO/.test(n) && /REAVIDO|DESC/.test(n)) t.rescExtra -= r.value;
      else if (/FALTA|ATRASO/.test(n)) {
        pay.faltas += r.value;
        if (!/DSR/.test(n)) hours.faltas += /^DIAS/.test(n) ? r.qty * WEEKDAY_HOURS : r.qty;
      }
    }
    // Parte do mês paga como trabalho (admissão, férias, afastamento e desligamento reduzem) × a jornada do ciclo.
    const f = Math.min(1, monthH / (monthDays * DAY_HOURS) + monthD / 30);
    hours.mes = cycle;
    hours.jornada = f * cycle + intH;
    hours.eq = Math.max(0, hours.jornada - hours.faltas) + hours.extra + hours.noturno;
    const base = pay.normal + pay.dsr + pay.extra + pay.noturno + pay.adicional + pay.comissao + pay.outros - pay.faltas;
    t.workPay += base; t.comissoes += pay.comissao; t.faltas += pay.faltas; t.people += 1;
    rows.push({ e, intermitente: /intermitente/i.test(e.vinculo), pay, dInt, fInt, other, f, hours, base });
  }
  // Multa do FGTS (o que o rescisório passa dos 8%) + avisos e indenizações − avisos reavidos, diluídos pelos meses lidos.
  t.rescExtra += Math.max(0, c.fgtsResc - FGTS_RATE * (c.baseFgtsResc ?? 0));
  const prev = (opts.previous ?? []).filter((p) => Number(p.v) === PAYROLL_VERSION).slice(-11);
  const rBase = prev.reduce((a, p) => a + Number(p.workPay ?? 0), t.workPay);
  t.rescRate = rBase > 0 ? Math.max(0, prev.reduce((a, p) => a + Number(p.rescExtra ?? 0), t.rescExtra) / rBase) : 0;
  const people: PayrollPerson[] = rows.map(({ e, intermitente, pay, dInt, fInt, other, f, hours, base }) => {
    // 13º: o do ano (extrato do 13º) por mês trabalhado; sem ele, 1/11 do pagamento. Intermitente já recebe no mês.
    const real = intermitente ? undefined : opts.decimo?.get(e.cpf);
    const decimo = intermitente ? dInt : base <= 0 ? 0 : real != null ? real * (12 / 11) * f : base * PROV_13;
    const ferias = intermitente ? fInt : Math.max(0, base) * PROV_FERIAS;
    const rescisao = Math.max(0, base) * t.rescRate;
    const taxed = base + decimo + ferias;
    const inss = taxed * inssRate, fgts = taxed * FGTS_RATE;
    const cost = taxed + inss + fgts + rescisao;
    t.prov13 += decimo; t.provFerias += ferias; t.provResc += rescisao; t.inss += inss; t.fgts += fgts;
    t.workCost += cost; t.paidEqHours += hours.eq;
    const round = <T extends Record<string, number>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v)])) as T;
    return {
      code: e.code, name: e.name, cpf: e.cpf, vinculo: e.vinculo, situacao: e.situacao, cc: e.cc, cargo: e.cargo, salary: e.salary,
      intermitente, proventos: e.proventos, baseInss: e.baseInss, fgts: e.fgts,
      workPay: r2(base), workCost: r2(cost), otherPay: r2(other), paidEqHours: r2(hours.eq), hourly: hours.eq > 0.5 && cost > 0 ? r4(cost / hours.eq) : null,
      rubrics: e.rubrics,
      detail: { pay: round(pay), decimo: r2(decimo), decimoReal: real != null, ferias: r2(ferias), rescisao: r2(rescisao), inss: r2(inss), fgts: r2(fgts), inssRate: r4(inssRate), rescRate: r4(t.rescRate), hours: round(hours) },
    };
  });
  t.afastamentos = Math.max(0, afast) * enc;
  t.total = t.workCost + t.afastamentos;
  for (const k of Object.keys(t) as (keyof PayrollTotals)[]) if (!["inssRate", "rescRate", "people", "v"].includes(k)) t[k] = r2(t[k]);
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
