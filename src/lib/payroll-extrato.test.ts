import { describe, expect, it } from "vitest";
import { brNum, extratoPath, otherKind, pageLines, parseExtrato, payrollSummary } from "./payroll-extrato";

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
    expect(ex.company).toEqual({ totalProventos: 5826, inssEmpresa: 400, rat: 80, terceiros: 152, baseInss: 2616, fgts: 209.28, fgtsResc: 50 });
  });

  it("custo real por hora: trabalho + 13º e férias + INSS do mês + FGTS, ÷ horas equivalentes", () => {
    const s = payrollSummary(parseExtrato(LINES));
    const r = (400 + 80 + 152) / 2616;
    const [a, b] = s.people;
    expect(s.people).toHaveLength(2); // pró-labore fora
    // trabalho = horas normais + DSR + HE 60% (VT fora; 1/3 de férias vai para "férias")
    expect(a!.workPay).toBe(2360);
    expect(a!.paidEqHours).toBe(176); // 160 + 10 × 1,6
    expect(a!.workCost).toBeCloseTo(2360 * (1 + 1 / 12 + 1 / 9) * (1 + r + 0.08), 1);
    expect(a!.hourly).toBeCloseTo(a!.workCost / 176, 3);
    expect(a!.otherPay).toBe(100);
    // intermitente: sem provisão (13º e férias já pagos), estorno fora
    expect(b!.intermitente).toBe(true);
    expect(b!.workPay).toBe(156);
    expect(b!.paidEqHours).toBe(12); // 8 + 2 × 2
    expect(b!.workCost).toBeCloseTo(156 * (1 + r + 0.08), 1);
    expect(s.totals.ferias).toBe(100);
    expect(s.totals.fgts).toBe(259.28);
    expect(s.totals.total).toBeCloseTo(2360 + 156 + 100 + 632 + 259.28 + 2360 / 12 * (1 + r + 0.08), 1);
    expect(s.checks).toEqual({ proventos: 5826, parsed: 5826 });
  });

  it("classifica as demais rubricas", () => {
    expect(otherKind("MEDIA HORAS FERIAS")).toBe("ferias");
    expect(otherKind("HORAS APOSENT. INVALIDEZ")).toBe("afastamentos");
    expect(otherKind("13 SALARIO INTEGRAL RESCISAO")).toBe("rescisoes");
    expect(otherKind("1/3 FERIAS PROPORCIONAIS RESCISAO")).toBe("rescisoes");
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
  it("custo total da folha − MO de CLT dos serviços, só nos meses com folha", async () => {
    const { buildFinanceGroups, PAYROLL_GROUP, moCltByMonth } = await import("./finance-data");
    const payroll = [{ ym: "2026-11", calc: "Folha Mensal", file_name: null, file_modified: null, imported_at: "", totals: { total: 1000 }, checks: null }];
    const g = buildFinanceGroups([], new Map(), ["2026-10", "2026-11"], "2026", [], [], [], payroll);
    const line = g.find((x) => x.key === PAYROLL_GROUP)!.lines[0]!;
    expect(line.mo).toBe(1000);
    expect(line.margin).toBe(-1000);
    expect(buildFinanceGroups([], new Map(), ["2026-10"], "2026", [], [], [], payroll)).toHaveLength(0);
    expect(moCltByMonth([{ moClt: { "2026-11": 300 } }, { moClt: { "2026-11": 200, "2026-10": 5 } }] as never).get("2026-11")).toBe(500);
  });
});

import { decimoMonthly, decimoPaths } from "./payroll-extrato";
describe("13º real (extrato do 13º)", () => {
  const emp = (cpf: string, rubrics: { code: number; name: string; qty: number; value: number }[]) => ({ code: 1, name: "X", situacao: "", cpf, vinculo: "Celetista", cc: null, cargo: "", salary: 0, proventos: 0, baseInss: 0, fgts: 0, rubrics });
  it("adiantamento: 2 × rubrica 13 ÷ avos; integral: bruto ÷ avos", () => {
    const ad = decimoMonthly({ calc: "13o Adiantamento", ym: "2026-11", employees: [emp("1", [{ code: 13, name: "13 SALARIO ADIANTADO", qty: 11, value: 1375.37 }, { code: 860, name: "TROCO DO ADIANTAMENTO 13o", qty: 0, value: 0.63 }])], company: {} as never });
    expect(ad.get("1")).toBeCloseTo(250.07, 2);
    const it = decimoMonthly({ calc: "13o Integral", ym: "2026-12", employees: [emp("2", [{ code: 12, name: "13o SALARIO INTEGRAL", qty: 12, value: 3600 }])], company: {} as never });
    expect(it.get("2")).toBe(300);
    expect(decimoPaths("2026-10").at(-1)).toBe("RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/2026/132026/1 PARCELA/114-Extrato Mensal.pdf");
  });
});
