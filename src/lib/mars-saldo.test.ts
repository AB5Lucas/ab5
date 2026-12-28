import { describe, expect, it } from "vitest";
import { SALDO_RESIDUAL, applySaldoLines, holderLine, looksAdditional, parseSaldoSheet, planSaldo, saldoLines, saldoLists, saldoListsMatrix, sheetDate } from "./mars-saldo";
import { carryContract, contractMonthLines, type MarsOrder, type MarsRow } from "./mars-sync";

// Aba SALDO CLIENTE como estava em 02/12/2026 (saldo final R$ 8.476,89).
const aba: unknown[][] = [
  ["SALDO - BEATRIZ FRANCO"],
  ["Descrição", "N° Orçamento/Pedido", "Data", "Valor", "Saldo", "Adicional de (item do contrato)"],
  ["RESIDUAL", "RESIDUAL", 46321, "", 2206.33, ""],
  ["FORNECIMENTO DE MDO PARA LIMPEZA AÉREA - ESTRUTURAS DRY - 26/553", 4500778915, 46321, 8017, 10223.33, ""],
  ["MDO ADICIONAL DE DOMINGO CONTRATO SANITATION - 01.11", "26/577", 46327, 1160.86, 9062.47, ""],
  ["FORNECIMENTO DE MDO PARA LIMPEZA DE COBERTURA EM PASSARELAS", "26/618", 46342, 1883.28, 7179.19, ""],
  ["FORNECIMENTO DE MDO PARA LIMPEZA DO TAMBOR DE RECOBRIMENTO", "26/619", 46343, 3788.92, 3390.27, ""],
  ["MDO limp dos roletes esteiras do Biscrok - Novembro 2026", 4800321874, 46343, 5598.63, 8988.9, ""],
  ["MDO ADICIONAL DE DOMINGO CONTRATO SANITATION - 22.11", "26/625", 46348, 1160.86, 7828.04, "Adc - Ciclofiltro MA/MT"],
  ["FORNECIMENTO DE MDO PARA LIMPEZA DE TUBULAÇÃO DE EQUIPAMENTOS - MT - 271126", "26/651", 46353, 3788.92, 4039.12, ""],
  ["MDO ADICIONAL DE DOMINGO CONTRATO SANITATION - 29.11", "26/653", 46355, 1160.86, 2878.26, ""],
  ["MDO limp dos roletes esteiras do Biscrok - Dezembro 2026", 4800322233, 46327, 5598.63, 8476.89, ""],
];

describe("aba SALDO CLIENTE", () => {
  it("lê entradas (pedido ou residual) e saídas (Nº Orç.), com a coluna Adicional de", () => {
    const rows = parseSaldoSheet(aba);
    expect(rows.map((r) => r.kind)).toEqual(["credit", "credit", "debit", "debit", "debit", "credit", "debit", "debit", "debit", "credit"]);
    expect(rows[0]).toMatchObject({ account: "BEATRIZ FRANCO", order: null, value: 2206.33, date: "2026-10-26" });
    expect(rows[1]).toMatchObject({ order: "4500778915", value: 8017, quote: "26/553" });
    expect(rows[3]).toMatchObject({ quote: "26/618", value: 1883.28, date: "2026-11-16", item: "" });
    expect(rows[6]).toMatchObject({ quote: "26/625", item: "Adc - Ciclofiltro MA/MT" });
    expect(sheetDate("17/11/2026")).toBe("2026-11-17");
  });

  it("abate do pedido mais antigo e pega um pouco de cada; o saldo bate com o da planilha", () => {
    const plan = planSaldo(parseSaldoSheet(aba));
    expect(plan.balance).toBe(8476.89);
    expect(plan.sheetBalance).toBe(8476.89);
    const uses = Object.fromEntries(plan.debits.map((d) => [d.row.quote, d.uses.map((u) => [u.order ?? SALDO_RESIDUAL, u.value])]));
    expect(uses["26/577"]).toEqual([[SALDO_RESIDUAL, 1160.86]]);
    expect(uses["26/618"]).toEqual([[SALDO_RESIDUAL, 1045.47], ["4500778915", 837.81]]);
    expect(uses["26/619"]).toEqual([["4500778915", 3788.92]]);
    expect(uses["26/625"]).toEqual([["4500778915", 1160.86]]);
    // Saída maior que o que sobrou de um pedido: completa com o seguinte.
    expect(uses["26/651"]).toEqual([["4500778915", 2229.41], ["4800321874", 1559.51]]);
    expect(uses["26/653"]).toEqual([["4800321874", 1160.86]]);
    expect(plan.credits.map((c) => [c.row.order, c.used, c.left])).toEqual([[null, 2206.33, 0], ["4500778915", 8017, 0], ["4800321874", 2720.37, 2878.26], ["4800322233", 0, 5598.63]]);
    expect(plan.debits.every((d) => d.uncovered === 0)).toBe(true);
  });

  it("saldo insuficiente fica a descoberto até a próxima entrada", () => {
    const plan = planSaldo(parseSaldoSheet([aba[0]!, aba[1]!, ["RESIDUAL", "RESIDUAL", 46321, "", 100, ""], ["SERVIÇO", "26/700", 46322, 250, -150, ""]]));
    expect(plan.debits[0]!.uncovered).toBe(150);
    expect(plan.balance).toBe(-150);
    const later = planSaldo(parseSaldoSheet([aba[0]!, aba[1]!, ["RESIDUAL", "RESIDUAL", 46321, "", 100, ""], ["SERVIÇO", "26/700", 46322, 250, -150, ""], ["PEDIDO NOVO", 4500790000, 46330, 500, 350, ""]]));
    expect(later.debits[0]!.uncovered).toBe(0);
    expect(later.debits[0]!.uses.map((u) => u.value)).toEqual([100, 150]);
    expect(later.balance).toBe(350);
  });

  it("adicional pelo texto", () => {
    expect(looksAdditional("MDO ADICIONAL DE DOMINGO CONTRATO SANITATION - 29.11")).toBe(true);
    expect(looksAdditional("ADC DE CONTRATO LIMP. CICLONES MA E MT - DOMINGO 221126")).toBe(true);
    expect(looksAdditional("FORNECIMENTO DE MDO PARA LIMPEZA DE COBERTURA EM PASSARELAS")).toBe(false);
  });
});

describe("linhas de abatimento no serviço", () => {
  const plan = planSaldo(parseSaldoSheet(aba));
  const debit = (q: string) => plan.debits.find((d) => d.row.quote === q)!;
  const credits = new Set(["4500778915", "4800321874", "4800322233"]);

  it("serviço próprio: a linha antiga com o pedido inteiro dá lugar às linhas abatidas (mesmo total)", () => {
    const old: MarsOrder[] = [{ number: "4500778915", value: 3788.92, date: "2026-11-30" }];
    const next = applySaldoLines(old, "26/651", saldoLines(debit("26/651"), "2026-12-02"), credits)!;
    expect(next).toEqual([
      { number: "4500778915", value: 2229.41, date: "2026-11-27", ref: "saldo:26/651" },
      { number: "4800321874", value: 1559.51, date: "2026-11-27", ref: "saldo:26/651" },
    ]);
    // Reler não muda nada.
    expect(applySaldoLines(next, "26/651", saldoLines(debit("26/651"), "2026-12-02"), credits)).toBeNull();
    expect(saldoLines(debit("26/618"), "2026-12-02").map((o) => [o.number, o.value])).toEqual([[SALDO_RESIDUAL, 1045.47], ["4500778915", 837.81]]);
  });

  it("adicional: entra no item do contrato sem mexer na linha do contrato do mês", () => {
    const item: MarsOrder[] = [{ number: "4800321874", value: 10637.89, date: "2026-11-17" }, { number: "4800322233", value: 10468.26, date: "2026-12-01" }];
    const next = applySaldoLines(item, "26/625", saldoLines(debit("26/625"), "2026-12-02"))!;
    expect(next).toHaveLength(3);
    expect(next[2]).toEqual({ number: "4500778915", value: 1160.86, date: "2026-11-22", ref: "saldo:26/625" });
    // A regra do contrato não confunde a linha de abatimento com a linha do mês, nem a repete no mês seguinte.
    const w = { id: "w", name: "Adc - Ciclofiltro MA/MT", quote_number: null, orders: [...item, { number: "4800321874", value: 500, date: "2026-11-29", ref: "saldo:26/999" }] };
    expect(contractMonthLines(w, "2026-11", "4800321874")).toEqual([0]);
    expect(carryContract([w], "2026-12", new Set(["w"]), (n) => n === "4800321874")[0]!.value).toBe(10637.89);
  });

  it("acha a linha do pedido no serviço de origem (valor igual, já reduzido, ou a única parecida)", () => {
    expect(holderLine([{ number: "4500778915", value: 8017 }], "4500778915", 8017)).toBe(0);
    expect(holderLine([{ number: "4500778915", value: 1160.86 }], "4500778915", 8017, 1160.86)).toBe(0);
    expect(holderLine([{ number: "4500778915", value: 1160.86 }], "4500778915", 8017)).toBe(-1);
    // Medição de novembro rateada: Roletes 5.689,35 para uma entrada de 5.598,63.
    expect(holderLine([{ number: "4800321874", value: 5689.35 }], "4800321874", 5598.63)).toBe(0);
    expect(holderLine([{ number: "4800321874", value: 5318.93 }], "4800321874", 5598.63)).toBe(-1);
    // Linha de abatimento nunca é a origem.
    expect(holderLine([{ number: "4500778915", value: 8017, ref: "saldo:26/1" }], "4500778915", 8017)).toBe(-1);
  });
});

describe("várias tabelas de saldo na mesma aba", () => {
  const head = ["Descrição", "N° Orçamento/Pedido", "Data", "Valor", "Saldo", "Adicional de (item do contrato)"];
  it("tabelas empilhadas: cada título abre uma conta e as contas não se misturam", () => {
    const rows = parseSaldoSheet([
      ...aba,
      [],
      ["SALDO - NATÁLIA PERES"],
      head,
      ["PEDIDO DE SALDO LOGÍSTICA", 4500777806, 46330, 5006.85, 5006.85, ""],
      ["MDO EMERG. PALLET TOMBADO 281126", "26/665", 46354, 1454.94, 3551.91, ""],
    ]);
    expect([...new Set(rows.map((r) => r.account))]).toEqual(["BEATRIZ FRANCO", "NATÁLIA PERES"]);
    const plan = planSaldo(rows);
    expect(plan.accounts).toEqual([
      { account: "BEATRIZ FRANCO", balance: 8476.89, sheetBalance: 8476.89, ok: true },
      { account: "NATÁLIA PERES", balance: 3551.91, sheetBalance: 3551.91, ok: true },
    ]);
    // A saída da Natália só usa o pedido da Natália, mesmo com saldo sobrando na conta da Beatriz.
    expect(plan.debits.find((d) => d.row.quote === "26/665")!.uses.map((u) => [u.order, u.value])).toEqual([["4500777806", 1454.94]]);
    expect(plan.balance).toBe(12028.8);
  });

  it("tabelas lado a lado: cada cabeçalho Descrição abre a sua, com o título de cima", () => {
    const rows = parseSaldoSheet([
      ["SALDO - BEATRIZ FRANCO", "", "", "", "", "", "", "SALDO - NATÁLIA PERES"],
      [...head, "", ...head],
      ["RESIDUAL", "RESIDUAL", 46321, "", 100, "", "", "PEDIDO X", 4500777806, 46330, 500, 500, ""],
      ["SERVIÇO A", "26/700", 46322, 40, 60, "", "", "SERVIÇO B", "26/701", 46331, 200, 300, "Adc - Roletes C&T"],
      ["", "", "", "", "", "", "", "SERVIÇO C", "26/702", 46332, 50, 250, ""],
    ]);
    expect(rows.map((r) => [r.account, r.kind, r.quote || r.order, r.value])).toEqual([
      ["BEATRIZ FRANCO", "credit", null, 100], ["NATÁLIA PERES", "credit", "4500777806", 500],
      ["BEATRIZ FRANCO", "debit", "26/700", 40], ["NATÁLIA PERES", "debit", "26/701", 200],
      ["NATÁLIA PERES", "debit", "26/702", 50],
    ]);
    expect(rows[3]!.item).toBe("Adc - Roletes C&T");
    expect(planSaldo(rows).accounts.map((a) => [a.account, a.balance, a.ok])).toEqual([["BEATRIZ FRANCO", 60, true], ["NATÁLIA PERES", 250, true]]);
  });

  it("uma conta que não bate com a planilha é apontada sozinha", () => {
    const plan = planSaldo(parseSaldoSheet([
      ["SALDO - A"], head, ["RESIDUAL", "RESIDUAL", 46321, "", 100, ""],
      ["SALDO - B"], head, ["RESIDUAL", "RESIDUAL", 46321, "", 100, ""], ["SERVIÇO", "26/700", 46322, 40, 75, ""],
    ]));
    expect(plan.accounts.map((a) => [a.account, a.ok])).toEqual([["A", true], ["B", false]]);
  });
});

// Aba como estava em 03/12/2026: título "CLIENTE:" com o nome ao lado e a 2ª tabela (Luis Damáglio) aberta por um Nº Orç.
const aba0312: unknown[][] = [
  ["CLIENTE:", "BEATRIZ FRANCO"],
  ...aba.slice(1),
  ["FORNECIMENTO DE MDO PARA LIMPEZA DO RESFRIADOR - L2", "26/689", 46359, 4816.51, 3660.38, ""],
  ["LIMPEZA DO QUEIMADOR DO SECADOR L4 REV1", "26/690", 46359, 3660.38, 0, ""],
  [], [],
  ["CLIENTE:", "LUIS DAMÁGLIO"],
  ["Descrição", "N° Orçamento/Pedido", "Data", "Valor", "Saldo", "Adicional de (item do contrato)"],
  ["MANUTENÇÃO EM TUBULAÇÃO DE ÁGUA - FILLERS REV1", "26/612", 46359, "", 25998, ""],
  ["FORNECIMENTO DE MDO PARA LIMPEZA DAS AUTOCLAVES - WET", "26/576", 46358, 13914.39, 12083.61, ""],
  ["FECHAMENTO DE FRESTA COM CHAPA GALVANIZADA #28 - BISCROK", "26/673", 46358, 7270, 4813.61, ""],
];

describe("aba SALDO CLIENTE com duas contas (03/12)", () => {
  const rows = parseSaldoSheet(aba0312);
  it("separa as contas pelo título CLIENTE: e lê a entrada aberta por Nº Orç.", () => {
    expect([...new Set(rows.map((r) => r.account))]).toEqual(["BEATRIZ FRANCO", "LUIS DAMÁGLIO"]);
    const luis = rows.filter((r) => r.account === "LUIS DAMÁGLIO");
    expect(luis.map((r) => [r.kind, r.quote, r.value])).toEqual([["credit", "26/612", 25998], ["debit", "26/576", 13914.39], ["debit", "26/673", 7270]]);
    expect(luis[0]).toMatchObject({ order: null, byQuote: true });
    expect(rows.filter((r) => r.account === "BEATRIZ FRANCO" && r.byQuote)).toEqual([]);
  });
  it("cada conta fecha com o saldo da própria tabela e não usa a entrada da outra", () => {
    const plan = planSaldo(rows);
    expect(plan.accounts).toEqual([
      { account: "BEATRIZ FRANCO", balance: 0, sheetBalance: 0, ok: true },
      { account: "LUIS DAMÁGLIO", balance: 4813.61, sheetBalance: 4813.61, ok: true },
    ]);
    const uses = Object.fromEntries(plan.debits.map((d) => [d.row.quote, d.uses.map((u) => [u.order ?? SALDO_RESIDUAL, u.value])]));
    expect(uses["26/689"]).toEqual([["4800321874", 2878.26], ["4800322233", 1938.25]]);
    expect(uses["26/690"]).toEqual([["4800322233", 3660.38]]);
    expect(uses["26/576"]).toEqual([[SALDO_RESIDUAL, 13914.39]]);
    expect(uses["26/673"]).toEqual([[SALDO_RESIDUAL, 7270]]);
  });
  it("serviço próprio sem pedido: a linha sem número do mesmo valor dá lugar ao abatimento", () => {
    const d = planSaldo(rows).debits.find((x) => x.row.quote === "26/576")!;
    const next = applySaldoLines([{ number: "", value: 13914.39, date: "2026-11-17" }], "26/576", saldoLines(d, "2026-12-03"), new Set<string>());
    expect(next).toEqual([{ number: SALDO_RESIDUAL, value: 13914.39, date: "2026-12-02", ref: "saldo:26/576" }]);
  });
});

describe("tabela nova entra sozinha e a lista do \"Adicional de\" é por cliente (04/12)", () => {
  // 3ª tabela (Natália Peres): abre com o pedido e só o saldo; termina com uma linha só de saldo.
  const rows = parseSaldoSheet([
    ...aba0312, [],
    ["CLIENTE:", "NATÁLIA PERES"],
    ["Descrição", "N° Orçamento/Pedido", "Data", "Valor", "Saldo", "Adicional de (item do contrato)"],
    [" 26/668MARS - RETROATIVO CONTRATO 2025", 4500777806, 46357, "", 5006.85, ""],
    ["MDO EMERG. PALLET TOMBADO 281126", "26/665", 46356, 1454.94, 3551.91, ""],
    ["MDO EMERG. PALLET TOMBADO", "26/666", 46356, 1454.94, 2096.97, ""],
    ["", "", "", "", 2096.97, ""],
  ]);
  it("lê a conta nova sem mexer nas outras", () => {
    expect(planSaldo(rows).accounts.map((a) => [a.account, a.balance, a.ok])).toEqual([["BEATRIZ FRANCO", 0, true], ["LUIS DAMÁGLIO", 4813.61, true], ["NATÁLIA PERES", 2096.97, true]]);
    expect(rows.filter((r) => r.account === "NATÁLIA PERES").map((r) => [r.kind, r.order ?? r.quote, r.value])).toEqual([["credit", "4500777806", 5006.85], ["debit", "26/665", 1454.94], ["debit", "26/666", 1454.94]]);
  });
  it("lista de cada conta = serviços do cliente na aba do mês (sem acento/caixa), fora as próprias linhas do saldo", () => {
    const row = (quote: string, requester: string, description: string, x: Partial<MarsRow> = {}): MarsRow => ({
      table: "ordens", key: quote + description, quote, order: null, requester, category: "", description, value: 1, status: "", notes: "", cancelled: false, contract: false, contractItem: false, responsible: "", suffix: "", ...x,
    });
    const lists = saldoLists([
      row("Medição", "Beatriz Franco", "CONTRATO SANITATION - DEZEMBRO (Medição Completa)", { contract: true }),
      row("Medição", "Beatriz Franco", "Adc - Roletes C&T", { contract: true, contractItem: true, order: "4800322233" }),
      row("26/689", "Beatriz Franco", "FORNECIMENTO DE MDO PARA LIMPEZA DO RESFRIADOR - L2"),
      row("26/533", "Luís Damáglio", "ANDAIME DE ACESSO - ETE"),
      row("26/612", "Luis Damáglio", "MANUTENÇÃO EM TUBULAÇÃO DE ÁGUA - FILLERS REV1"),
      row("26/611", "Natália Peres", "REPARO DOCA 2 LOG MOM"),
      row("SALDO", "Natália Peres", "26668MARS - RETROATIVO CONTRATO 2025", { order: "4500777806" }),
      row("26/700", "Natália Peres", "CANCELADO", { cancelled: true }),
    ], rows);
    expect(lists).toEqual([
      { account: "BEATRIZ FRANCO", items: ["Adc - Roletes C&T"] },
      { account: "LUIS DAMÁGLIO", items: ["ANDAIME DE ACESSO - ETE"] },
      { account: "NATÁLIA PERES", items: ["REPARO DOCA 2 LOG MOM"] },
    ]);
    const m = saldoListsMatrix(lists);
    expect([m.length, m[0]!.length, m[0]!.slice(0, 4), m[1]!.slice(0, 4), m[2]![2], m[3]![0]]).toEqual([300, 26, ["BEATRIZ FRANCO", "LUIS DAMÁGLIO", "NATÁLIA PERES", ""], [1, 1, 1, ""], "REPARO DOCA 2 LOG MOM", ""]);
  });
});
