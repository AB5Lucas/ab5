import { describe, expect, it } from "vitest";
import { brNum, cycleHours, extratoPath, otherKind, pageLines, parseExtrato, payrollSummary } from "./payroll-extrato";

// Extrato fictício no formato do Domínio (linhas como o pdfjs monta).
const LINES = [
  "Empresa:   114 - EMPRESA TESTE   Página:   1/2",
  "Cálculo:   Folha Mensal   Horas:   11:37:40",
  "Competência:   11/2026",
  "EXTRATO MENSAL",
  "Empr.:   10 FULANO DE TAL   Situação: Trabalhando   CPF: 111.222.333-44   Adm:   19/01/2026",
  "Vínculo:   Celetista   CC: 3   Depto: 12   Horas Mês:   220,00",
  "Cargo:   100 PINTOR INDUSTRIAL N1   C.B.O: 716610   Filial: 1   Salário:   10,00",
  "1 HORAS NORMAIS   160,00   1.600,00 P   998   I.N.S.S.   7,50   150,00 D",
  "10 HORAS REPOUSO REMUNERADO   60,00   600,00 P   981   DESC.ADIANT.SALARIAL   800,00   800,00 D",
  "205 HORAS EXTRAS 60%   10,00   160,00 P",
  "251 VALE TRANSPORTE   200,00   200,00 P",
  "931 1/3 DAS FERIAS   33,33   100,00 P",
  "ND:   0   Proventos:   2.660,00   Descontos:   950,00   Informativa:   200,00   Informativa Dedutora:   0   Líquido:   1.710,00",
  "NF:   0   Base INSS:   2.460,00 Excedente INSS:   0,00   Base FGTS:   2.460,00   Valor FGTS:   196,80   Base IRRF:   1.000,00",
  "<<PAGE>>",
  "Empr.:   11 BELTRANO COM NOME MUITO GRANDE DA SILVASituação: Trabalhando   CPF: 555.666.777-88   Adm:   01/09/2026",
  "Vínculo:   Celetista Contrato Intermitente   CC: 22   Depto: 42   Horas Mês:   220,00",
  "Cargo:   22 AJUDANTE   C.B.O: 514325   Filial: 1   Salário:   12,00",
  "9435 HORAS TRAB INTERMITENTE   8,00   96,00 P",
  "563 HORAS EXTRAS 100% INTERMITENTE   2,00   48,00 P",
  "9755 ESTORNO DESC PROV EMPRESTIMO TRAB ADIANT",
  "10,00   10,00 P",
  "9441 13 SALARIO TRAB INTERMITENTE   1,00   12,00 P",
  "ND:   0   Proventos:   166,00   Descontos:   0,00   Informativa:   0   Informativa Dedutora:   0   Líquido:   166,00",
  "NF:   0   Base INSS:   156,00 Excedente INSS:   0,00   Base FGTS:   156,00   Valor FGTS:   12,48   Base IRRF:   0,00",
  "Contr:   1 SOCIO   Situação: Trabalhando   CPF: 999.888.777-66   Adm:   01/11/2009",
  "Vínculo:   Diretor   CC: 8   Depto: 1   Horas Mês:",
  "9380 PRO-LABORE DIAS   30,00   3.000,00 P   843   INSS EMPREGADOR   11,00   330,00 D",
  "ND:   0   Proventos:   3.000,00   Descontos:   330,00   Informativa:   0   Informativa Dedutora:   0   Líquido:   2.670,00",
  "NF:   0   Base INSS:   3.000,00 Excedente INSS:   0,00   Base FGTS:   0,00   Valor FGTS:   0,00   Base IRRF:   2.392,80",
  "Total Geral Proventos:   5.826,00   Total Geral Descontos:   1.280,00",
  "Base total:   2.616,00   Valor do FGTS:   209,28",
  "Empresa:   400,00   Valor FGTS Rescisório:   50,00",
  "RAT:   80,00",
  "Terceiros:   152,00",
];

describe("extrato da folha", () => {
  it("lê empregados, rubricas e o resumo da empresa", () => {
    const ex = parseExtrato(LINES);
    expect(ex.calc).toBe("Folha Mensal");
    expect(ex.ym).toBe("2026-11");
    expect(ex.employees.map((e) => e.code)).toEqual([10, 11, 1]);
    const [a, b] = ex.employees;
    expect(a!.cpf).toBe("11122233344");
    expect(a!.salary).toBe(10);
    expect(a!.rubrics.map((r) => r.code)).toEqual([1, 10, 205, 251, 931]); // descontos ficam de fora
    expect(a!.baseInss).toBe(2460);
    expect(a!.fgts).toBe(196.8);
    // nome colado em "Situação", rubrica com nome numa linha e valores na seguinte
    expect(b!.name).toBe("BELTRANO COM NOME MUITO GRANDE DA SILVA");
    expect(b!.rubrics.find((r) => r.code === 9755)?.value).toBe(10);
    expect(ex.company).toEqual({ totalProventos: 5826, inssEmpresa: 400, rat: 80, terceiros: 152, baseInss: 2616, fgts: 209.28, fgtsResc: 50, baseFgtsResc: 0 });
  });

  it("custo da hora com encargos diluídos ÷ horas na régua do sistema", () => {
    const hol = ["2026-11-02", "2026-11-15", "2026-11-20"];
    const s = payrollSummary(parseExtrato(LINES), { holidays: hol });
    const r = (400 + 80 + 152) / 2616, enc = 1 + r + 0.08;
    const [a, b] = s.people;
    expect(s.people).toHaveLength(2); // pró-labore fora
    // ciclo 26/10–25/11: 21 dias úteis sem 02 e 20/11 = 186 h
    expect(cycleHours("2026-11", hol)).toBe(186);
    expect(a!.workPay).toBe(2360); // horas normais + DSR + HE (VT fora; 1/3 de férias já diluído)
    expect(a!.paidEqHours).toBe(202); // mês cheio (160 + 60 = 220 h) → 186 + 10 × 1,6
    const resc = 50 / (2360 + 144); // multa do FGTS diluída
    expect(a!.workCost).toBeCloseTo(2360 * ((1 + 1 / 11 + 4 / 33) * enc + resc), 1);
    expect(a!.hourly).toBeCloseTo(a!.workCost / 202, 3);
    // intermitente: 13º e férias já vêm no mês, estorno de empréstimo fora
    expect(b!.workPay).toBe(144);
    expect(b!.detail.decimo).toBe(12);
    expect(b!.paidEqHours).toBe(12); // 8 + 2 × 2
    // férias pagas não somam; o total é o custo das horas
    expect(s.totals.pagoFerias).toBe(100);
    expect(s.totals.total).toBeCloseTo(a!.workCost + b!.workCost, 1);
    expect(s.checks).toEqual({ proventos: 5826, parsed: 5826 });
  });

  it("faltas, afastado pelo INSS, atestado, comissão e rescisão", () => {
    const e = (code: number, rubrics: [number, string, number, number][], deductions: [number, string, number, number][] = []) => {
      const m = (x: [number, string, number, number][]) => x.map(([c, name, qty, value]) => ({ code: c, name, qty, value }));
      return { code, name: `P${code}`, situacao: "", cpf: String(code), vinculo: "Celetista", cc: null, cargo: "", salary: 10, proventos: 0, baseInss: 0, fgts: 0, rubrics: m(rubrics), deductions: m(deductions) };
    };
    const s = payrollSummary({ calc: "Folha Mensal", ym: "2026-11", company: { totalProventos: 0, inssEmpresa: 28, rat: 0, terceiros: 0, baseInss: 100, fgts: 0, fgtsResc: 0 }, employees: [
      e(1, [[1, "HORAS NORMAIS", 176, 1760], [10, "HORAS REPOUSO REMUNERADO", 44, 440], [37, "COMISSOES.", 1000, 1000]], [[8792, "DIAS FALTAS", 1, 73.33], [8794, "DIAS FALTAS DSR", 1, 73.33], [8069, "HORAS FALTAS PARCIAL", 2, 20]]),
      e(2, [[5, "HORAS AFAST.INSS (P/DOENC*", 220, 2200]], [[988, "DESCONTO HORAS AFASTADAS", 220, 2200]]),
      e(3, [[8697, "HORAS AFAST. P/DOENCA C/DIR.INTEGRAIS", 10, 100], [8550, "13 SALARIO INTEGRAL RESCISAO", 6, 900], [9591, "AVISO PREVIO", 30, 500]], [[49, "AVISO PREVIO REAVIDO", 30, 200]]),
    ] }, { decimo: new Map([["1", 200]]) });
    const p = s.people[0]!;
    expect(p.workPay).toBeCloseTo(3200 - 166.66, 2); // comissão na hora do vendedor, faltas fora
    expect(p.detail.hours.faltas).toBeCloseTo(10.8, 2); // 1 dia útil (8,8 h) + 2 h
    expect(p.detail.decimo).toBeCloseTo(200 * 12 / 11, 1);
    expect(s.totals.afastInss).toBe(2200);
    expect(s.totals.afastamentos).toBeCloseTo(100 * 1.36, 2); // só o atestado pago pela empresa
    expect(s.totals.pagoDecimo).toBe(900); // já diluído: não soma
    expect(s.totals.rescExtra).toBe(300);
  });

  it("classifica as demais rubricas", () => {
    expect(otherKind("MEDIA HORAS FERIAS")).toBe("ferias");
    expect(otherKind("HORAS APOSENT. INVALIDEZ")).toBe("afastamentos");
    expect(otherKind("13 SALARIO INTEGRAL RESCISAO")).toBe("decimo");
    expect(otherKind("1/3 FERIAS PROPORCIONAIS RESCISAO")).toBe("ferias");
    expect(otherKind("AVISO PREVIO")).toBe("rescisoes");
    expect(otherKind("REFLEXO COMISSOES DSR")).toBe("comissoes");
    expect(otherKind("DIFERENÇA DE SALÁRIO")).toBe("outros");
  });

  it("monta linhas a partir dos itens do pdfjs", () => {
    const lines = pageLines([
      { s: "Empr.:", x: 0, y: 700, w: 20 },
      { s: "10 FULANO", x: 47, y: 700.5, w: 40 },
      { s: "1 HORAS NORMAIS", x: 29, y: 690, w: 60 },
      { s: "160,00", x: 300, y: 690, w: 20 },
    ]);
    expect(lines).toEqual(["Empr.:   10 FULANO", "1 HORAS NORMAIS   160,00"]);
  });

  it("caminho do extrato e números", () => {
    expect(extratoPath("2026-11")).toBe("RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/2026/112026/114-Extrato Mensal.pdf");
    expect(brNum("1.234,56")).toBe(1234.56);
    expect(brNum("-802,38")).toBe(-802.38);
  });
});

describe("linha da folha no Financeiro", () => {
  it("afastamentos e horas pagas sem serviço à parte, só nos meses com folha", async () => {
    const { buildFinanceGroups, PAYROLL_GROUP, moCltByMonth } = await import("./finance-data");
    const payroll = [{ ym: "2026-11", calc: "Folha Mensal", file_name: null, file_modified: null, imported_at: "", totals: { v: 2, total: 1100, workCost: 1000, afastamentos: 100 }, checks: null }];
    const g = buildFinanceGroups([], new Map(), ["2026-10", "2026-11"], "2026", [], [], [], payroll);
    const lines = g.find((x) => x.key === PAYROLL_GROUP)!.lines;
    expect(lines.map((l) => l.mo)).toEqual([100, 0, 0, 0, 1000]);
    // extrato na conta antiga: o total continua inteiro até a releitura
    const old = [{ ...payroll[0]!, totals: { total: 1100, workCost: 900, afastamentos: 100 } }];
    expect(buildFinanceGroups([], new Map(), ["2026-11"], "2026", [], [], [], old)[0]!.lines.map((l) => l.mo)).toEqual([100, 0, 0, 0, 1000]);
    expect(buildFinanceGroups([], new Map(), ["2026-10"], "2026", [], [], [], payroll)).toHaveLength(0);
    // com a divisão (0415): atestado × afastamento pela proporção bruta da folha; folga e licença saem das horas sem serviço
    const split = [{ ...payroll[0]!, split: { atestado: 30, afastamento: 10, folga: 200, licenca: 50, medico: 50 } }];
    const sl = buildFinanceGroups([], new Map(), ["2026-11"], "2026", [], [], [], split)[0]!.lines;
    expect(sl.map((l) => [l.work.name, Math.round(l.mo)])).toEqual([["Atestados", 75], ["Afastamentos (15 primeiros dias)", 25], ["Folgas", 200], ["Licenças e consultas médicas", 100], ["Horas pagas sem serviço", 700]]);
    // folgas acima do que sobra da folha: limitadas, o total do mês não passa da folha
    const big = [{ ...payroll[0]!, split: { folga: 3000, licenca: 1000 } }];
    expect(buildFinanceGroups([], new Map(), ["2026-11"], "2026", [], [], [], big)[0]!.lines.map((l) => Math.round(l.mo))).toEqual([100, 0, 750, 250, 0]);
    // mês sem folha lida (0416): só as estimativas pelos dias da Programação, sem horas pagas sem serviço
    const est = [{ ym: "2026-12", calc: "", file_name: null, file_modified: null, imported_at: "", totals: {}, checks: null, est: true, split: { est_atestado: 40, est_afastamento: 60, folga: 300, medico: 20 } }];
    expect(buildFinanceGroups([], new Map(), ["2026-12"], "2026", [], [], [], est)[0]!.lines.map((l) => l.mo)).toEqual([40, 60, 300, 20, 0]);
    expect(moCltByMonth([{ moClt: { "2026-11": 300 } }, { moClt: { "2026-11": 200, "2026-10": 5 } }] as never).get("2026-11")).toBe(500);
  });
});

import { decimoMonthly, decimoPaths } from "./payroll-extrato";
describe("13º real (extrato do 13º)", () => {
  const emp = (cpf: string, rubrics: { code: number; name: string; qty: number; value: number }[]) => ({ code: 1, name: "X", situacao: "", cpf, vinculo: "Celetista", cc: null, cargo: "", salary: 0, proventos: 0, baseInss: 0, fgts: 0, rubrics });
  it("adiantamento não vale (sem as médias); integral: bruto ÷ avos", () => {
    const ad = decimoMonthly({ calc: "13o Adiantamento", ym: "2026-11", employees: [emp("1", [{ code: 13, name: "13 SALARIO ADIANTADO", qty: 11, value: 1375.37 }, { code: 860, name: "TROCO DO ADIANTAMENTO 13o", qty: 0, value: 0.63 }])], company: {} as never });
    expect(ad.size).toBe(0);
    const it = decimoMonthly({ calc: "13o Integral", ym: "2026-12", employees: [emp("2", [{ code: 12, name: "13o SALARIO INTEGRAL", qty: 12, value: 3600 }])], company: {} as never });
    expect(it.get("2")).toBe(300);
    expect(decimoPaths("2026-10").at(-1)).toBe("RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/2026/132026/1 PARCELA/114-Extrato Mensal.pdf");
  });
});
