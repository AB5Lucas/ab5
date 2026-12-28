import { describe, expect, it } from "vitest";
import {
  attachOrder, carryContract, contractMonthLines, contractSheetOrder, contractWorkIds, findBoilerWork, findScaffoldWork, isBoilerRow, isScaffoldRow,
  marsFile, marsSheetName, matchContractItems, matchPerson, rdoPersonName, matchWork, parseMarsSheet, planContractMonth, rowsToSync, type MarsWork,
} from "./mars-sync";

const sheet: unknown[][] = [
  ["FATURAMENTO MARS 2026"],
  ["GESTÃO DE FATURAMENTO"],
  ["Nº Orç.", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "Nº NF", "DATA CONCLUSÃO"],
  ["Medição", "Enviar dia 15/10", "Beatriz", "Limpeza", "CONTRATO SANITATION - OUTUBRO", 188131.05, 1871, ""],
  ["26/540", 4500778184, "Luís", "Engenharia", "FECHAMENTO VAOS", 30000, 1863, ""],
  ["26/553", 4500778915, "Beatriz", "Saldo", "LIMPEZA AÉREA DRY", 8017, "", ""],
  ["26/540", 4500778184, "Luís", "Engenharia", "FECHAMENTO VAOS", 25001.85, "", ""],
  ["", "", "", "", "", 251150.9, "", ""],
  ["GESTÃO DE ORDENS DE SERVIÇOS"],
  ["Nº ORÇ.", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "STATUS", "RESPONSÁVEL", "PRAZO", "OBSERVAÇÃO"],
  ["Medição", "Medição", "Beatriz", "Limpeza", "CONTRATO SANITATION - NOVEMBRO", 188131.05, "Em execução", "", "", ""],
  ["26/506", 4500777849, "Natália", "Manutenção", "REPARO DOCA 2", 27952.48, "Já Realizado", "", "", "Pedido Cancelado"],
  ["26/540", 4500778184, "Luís", "Engenharia", "FECHAMENTO VAOS", 30000, "Aguardando execução", "Jacó", "", ""],
  ["26/580", "SEM", "João", "Andaime", "ANDAIME ROSCA 20", 10935.67, "Já realizado", "", "", ""],
  ["", "", "", "", "", 257019.2, "", ""],
];

describe("planilha da MARS", () => {
  it("arquivo e aba do mês", () => {
    expect(marsFile("2026-11")).toBe("Serviços/SERVIÇOS EXTERNOS/MARS MM/Faturamento MARS 2026.xlsx");
    expect(marsSheetName("2026-03")).toBe("2026 - Março");
  });
  it("lê as duas tabelas, contrato e cancelados", () => {
    const rows = parseMarsSheet(sheet);
    expect(rows.filter((r) => r.table === "faturamento")).toHaveLength(4);
    expect(rows.filter((r) => r.table === "ordens")).toHaveLength(4);
    expect(rows.filter((r) => r.contract).map((r) => r.table)).toEqual(["faturamento", "ordens"]);
    expect(rows.find((r) => r.quote === "26/506")?.cancelled).toBe(true);
    expect(rows.find((r) => r.quote === "26/580")?.order).toBeNull();
  });
  it("lê o RESPONSÁVEL e acha o colaborador sem chutar", () => {
    expect(parseMarsSheet(sheet).find((r) => r.table === "ordens" && r.quote === "26/540")?.responsible).toBe("Jacó");
    const people = [{ id: "j", full_name: "Jaco de Souza Abrantes" }, { id: "g1", full_name: "Genivaldo Nicácio da Silva" }, { id: "g2", full_name: "Genivaldo Ribeiro Costa" }];
    expect(matchPerson("Jacó Abrantes", people)).toBe("j");
    expect(matchPerson("Genivaldo", people)).toBeNull();
    expect(matchPerson("Genivaldo", people, new Set(["g2"]))).toBe("g2");
    expect(matchPerson("Kaká/Silvio", people)).toBeNull();
    expect(["Kaká/Silvio", "Carlos Alberto", "Neilson"].map(rdoPersonName)).toEqual(["Gleydson Roberto", "Gleydson Roberto", "Neilson"]);
  });
  it("ordens + faturamento que não está nas ordens; sem repetir o orçamento", () => {
    const rows = parseMarsSheet(sheet);
    // 26/540 está nas ordens (não repete pelo faturamento); 26/553 só foi faturado: entra.
    expect(rowsToSync(rows, false).map((r) => r.key)).toEqual(["Q:26/540", "Q:26/580", "Q:26/553"]);
    const first = rowsToSync(rows, true);
    expect(first.map((r) => r.key)).toEqual(["Q:26/540", "Q:26/580", "Q:26/553"]);
    expect(first[0]!.value).toBe(30000);
  });
  it("acha o serviço pelo orçamento, pelo pedido ou Inbound", () => {
    const works: MarsWork[] = [
      { id: "a", name: "Serviço", quote_number: null, orders: [{ number: "4500778184", value: 1 }] },
      { id: "b", name: "MARS MM - INBOUD", quote_number: null, orders: [] },
    ];
    const [r] = rowsToSync(parseMarsSheet(sheet), false);
    expect(matchWork(r!, works)?.id).toBe("a");
    // Mesmo pedido em outro Nº Orç. é serviço próprio; Base Calderaria (encerrada) nunca recebe item.
    expect(matchWork(r!, [{ ...works[0]!, quote_number: "26/484" }])).toBeUndefined();
    expect(matchWork(r!, [{ ...works[0]!, name: "Base Calderaria" }])).toBeUndefined();
    // Serviço criado à mão com o mesmo nome (sem Nº Orç./pedido) não é duplicado.
    expect(matchWork(r!, [{ id: "m", name: ` ${r!.description.toLowerCase()} `, quote_number: null, orders: [] }])?.id).toBe("m");
    expect(matchWork({ ...r!, quote: "Medição", order: "4800321760", description: "Carta de medição Inbound" }, works)?.id).toBe("b");
  });
  it("liga o item da planilha ao serviço criado à mão com nome parecido (PENDING_MANUAL_LINKS)", () => {
    const manual: MarsWork = { id: "3d4eccbe-7dff-47a2-b5d6-bd4b38d0e483", name: "LIMPEZA DO CICLONE DE SECADOR L2", quote_number: null, orders: [] };
    const row = (description: string) => ({ ...rowsToSync(parseMarsSheet(sheet), false)[0]!, quote: "26/713", order: null, description });
    expect(matchWork(row("LIMPEZA DO SECADOR L2 E CICLONE DO SECADOR L2"), [manual])?.id).toBe(manual.id);
    expect(matchWork(row("Limpeza ciclone secador - linha 2"), [manual])?.id).toBe(manual.id);
    expect(matchWork(row("LIMPEZA DO CICLONE DO SECADOR L4"), [manual])).toBeUndefined();
    expect(matchWork(row("LIMPEZA DO CICLONE DO RESFRIADOR L2"), [manual])).toBeUndefined();
    expect(matchWork(row("LIMPEZA DO SECADOR L2 E CICLONE DO SECADOR L2"), [{ ...manual, quote_number: "26/700" }])).toBeUndefined();
  });
  it("serviço do contrato não recebe item comum pelo pedido nem pelo nome", () => {
    const works: MarsWork[] = [{ id: "c", name: "Contrato Sanitation", quote_number: "10 - Carta", orders: [{ number: "4800321874", value: 80000, date: "2026-11-17" }] }];
    const [r] = rowsToSync(parseMarsSheet(sheet), false);
    const row = { ...r!, quote: "26/653", order: "4800321874" };
    expect(matchWork(row, works)?.id).toBe("c");
    expect(matchWork(row, works, new Set(["c"]))).toBeUndefined();
  });
  it("andaime vai para o Contrato Andaimes", () => {
    expect(isScaffoldRow({ description: "MONTAGEM DE ANDAIME PARA TROCA DE SILOS" })).toBe(true);
    expect(isScaffoldRow({ description: "LIMPEZA DO SECADOR" })).toBe(false);
    expect(findScaffoldWork([{ id: "x", name: "Contrato Andaimes", quote_number: null, orders: [] }])?.id).toBe("x");
  });
});

describe("sufixo do CC (coluna C)", () => {
  it("lê a coluna pelo título ou, sem título, a coluna C", () => {
    const rows = [
      ["GESTÃO DE ORDENS DE SERVIÇOS"],
      ["Nº ORÇ.", "SUFIXO", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "STATUS"],
      ["26/600", "224", "4500780144", "Anderson", "Facilities", "REPAROS", 12000, "Em execução"],
    ];
    expect(parseMarsSheet(rows)[0]!.suffix).toBe("224");
    const old = [["GESTÃO DE ORDENS DE SERVIÇOS"], ["Nº ORÇ.", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR"], ["26/600", "4500780144", "A", "F", "REPAROS", 1]];
    expect(parseMarsSheet(old)[0]!.suffix).toBe("");
    const noTitle = [["GESTÃO DE ORDENS DE SERVIÇOS"], ["Nº ORÇ.", "N° PEDIDO", "", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR"], ["26/600", "4500780144", "223", "A", "F", "REPAROS", 1]];
    expect(parseMarsSheet(noTitle)[0]!.suffix).toBe("223");
  });
});

describe("ccSuffix", () => {
  it("normaliza para 3 dígitos ou descarta", async () => {
    const { ccSuffix } = await import("./mars-sync");
    expect(ccSuffix("12")).toBe("012");
    expect(ccSuffix(5)).toBe("005");
    expect(ccSuffix("221")).toBe("221");
    expect(ccSuffix("2004221")).toBe("221");
    expect(ccSuffix("221.0")).toBe("221");
    expect(ccSuffix("PEDIDO 4500777910")).toBe("");
    expect(ccSuffix("")).toBe("");
  });
});

describe("pedido só no faturamento", () => {
  it("item das ordens sem pedido recebe o pedido do faturamento com o mesmo Nº Orç.", () => {
    const rows = parseMarsSheet([
      ["GESTÃO DE FATURAMENTO"],
      ["Nº Orç.", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR"],
      ["26/580", 4500781230, "A", "F", "LOCAÇÃO DE ANDAIME", 10935.67],
      ["GESTÃO DE ORDENS DE SERVIÇOS"],
      ["Nº ORÇ.", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "STATUS"],
      ["26/580", "", "A", "F", "LOCAÇÃO DE ANDAIME", 10935.67, "Em execução"],
    ]);
    const out = rowsToSync(rows, false);
    expect(out.length).toBe(1);
    expect(out[0]!.order).toBe("4500781230");
    expect(out[0]!.table).toBe("ordens");
  });
});

describe("categoria (coluna B)", () => {
  it("andaime e caldeiraria pela categoria", () => {
    expect(isScaffoldRow({ description: "LDV PROVISÓRIA", category: "ANDAIMES" })).toBe(true);
    expect(isScaffoldRow({ description: "MONTAGEM DE ANDAIME", category: "ALPINISMO" })).toBe(false);
    expect(isScaffoldRow({ description: "MONTAGEM DE ANDAIME", category: "" })).toBe(true);
    expect(isBoilerRow({ category: "CALDEIRARIA/MECANICA" })).toBe(true);
    expect(isBoilerRow({ category: "Calderaria" })).toBe(true);
    expect(isBoilerRow({ category: "Engenharia" })).toBe(false);
    expect(findBoilerWork([{ id: "b", name: "Base Calderaria", quote_number: null, orders: [] }])?.id).toBe("b");
  });
});

describe("item só com Nº Orç. (sem pedido)", () => {
  it("entra na leitura com a chave do orçamento e pedido vazio", () => {
    const rows = parseMarsSheet([
      ["GESTÃO DE ORDENS DE SERVIÇOS"],
      ["Nº ORÇ.", "N° PEDIDO", "CLIENTE", "CATEGORIA", "DESCRIÇÃO", "VALOR", "STATUS"],
      ["26/700", "", "A", "Limpeza", "LIMPEZA NOVA", 1500, "Em execução"],
      ["26/701", "SEM PEDIDO", "A", "Limpeza", "OUTRA LIMPEZA", 900, "Em execução"],
    ]);
    const out = rowsToSync(rows, false);
    expect(out.map((r) => [r.key, r.order])).toEqual([["Q:26/700", null], ["Q:26/701", null]]);
  });
});

describe("contrato com os itens lançados separados (12/2026)", () => {
  // Aba de dezembro: a linha cheia sem valor e, abaixo, uma linha "Medição" por item, todas com o pedido do mês.
  const dez: unknown[][] = [
    ["GESTÃO DE ORDENS DE SERVIÇOS"],
    ["Nº ORÇ.", "CATEGORIA", "SULFIXO C.C", "N° PEDIDO", "CLIENTE", "DESCRIÇÃO", "VALOR", "STATUS", "RESPONSÁVEL", "PRAZO", "OBSERVAÇÃO"],
    ["Medição", "SANITIZAÇÃO", 224, 4800322233, "Beatriz", "CONTRATO SANITATION - DEZEMBRO (Medição Completa)", "", "Em execução", "", "", ""],
    ["Medição", "SANITIZAÇÃO", 224, 4800322233, "Beatriz", "CONTRATO SANITATION", 81713.12, "Em execução", "", "", ""],
    ["Medição", "SANITIZAÇÃO", 224, 4800322233, "Beatriz", "Adc - Ciclofiltro MT", 14720.92, "Em execução", "", "", ""],
    ["Medição", "SANITIZAÇÃO", 224, 4800322233, "Beatriz", "Adc - Ciclofiltro MA/MT", 10468.26, "Em execução", "", "", ""],
    ["Medição", "SALDO CLIENTE", 237, 4800322233, "Beatriz", "Adc - Roletes C&T", 5598.63, "Em execução", "", "", ""],
    ["Contrato", "LOGÍSTICA", 235, 4500744891, "Natália", "LIMPEZA E ASPIRAÇÃO DE RACKS", 2713.34, "Em execução", "", "", ""],
    ["26/540", "OPERAÇÕES", 223, 4500778184, "Luís", "FECHAMENTO VAOS", 30000, "Aguardando execução", "", "", ""],
    ["Medição", "OPERAÇÕES", 223, "SEM", "Diego", "11 - Carta de medição Inbound - Novembro 2026", 1454.92, "Já realizado", "", "", ""],
    ["26/653", "SALDO CLIENTE", 237, 4800321874, "Beatriz", "MDO ADICIONAL DE DOMINGO CONTRATO SANITATION - 29.11", 1160.86, "Abatido do Saldo", "", "", ""],
  ];
  const line = (number: string, value: number, date: string) => ({ number, value, date });
  const mk = (): MarsWork[] => [
    { id: "s", name: "Contrato Sanitation", quote_number: "10 - Carta", orders: [line("4500777910", 81713.12, "2026-10-21"), line("4800321874", 83037.27, "2026-11-17"), line("MEDIÇÃO 2026-12", 83037.27, "2026-12-01")] },
    { id: "mt", name: "Adc - Ciclfiltro MT", quote_number: "10 - Carta", orders: [line("4500777910", 14720.92, "2026-10-21"), line("4800321874", 14959.47, "2026-11-17"), line("MEDIÇÃO 2026-12", 14959.47, "2026-12-01")] },
    { id: "mamt", name: "Adc - Ciclofiltro MA/MT", quote_number: "10 - Carta", orders: [line("4500777910", 10468.26, "2026-10-21"), line("4800321874", 10637.89, "2026-11-17"), line("MEDIÇÃO 2026-12", 10637.89, "2026-12-01")] },
    { id: "rol", name: "Adc - Roletes C&T", quote_number: "10 - Carta", orders: [line("4500777910", 5598.63, "2026-10-21"), line("4800321874", 5689.35, "2026-11-17"), line("MEDIÇÃO 2026-12", 5689.35, "2026-12-01")] },
    { id: "x", name: "FECHAMENTO VAOS", quote_number: "26/540", orders: [line("4500778184", 30000, "2026-11-10")] },
  ];
  const inMonth = (w: MarsWork, ym: string) => (w.orders ?? []).filter((o) => String(o.date).startsWith(ym));

  it("separa a linha cheia, os itens e o que não é do contrato", () => {
    const rows = parseMarsSheet(dez);
    expect(rows.filter((r) => r.contractItem).map((r) => r.description)).toEqual(["CONTRATO SANITATION", "Adc - Ciclofiltro MT", "Adc - Ciclofiltro MA/MT", "Adc - Roletes C&T"]);
    expect(rows[0]!.contract).toBe(true);
    expect(rows[0]!.contractItem).toBe(false);
    // Racks ("Contrato"), Inbound (fora do bloco) e o item com Nº Orç. não são itens do contrato.
    expect(rows.filter((r) => /RACKS|Inbound|DOMINGO/.test(r.description)).some((r) => r.contractItem)).toBe(false);
    // Nenhum item do contrato segue para a criação de serviço.
    expect(rowsToSync(rows, false).map((r) => r.quote)).toEqual(["Contrato", "26/540", "Medição"]);
    expect(contractSheetOrder(rows.filter((r) => r.contractItem))).toBe("4800322233");
  });

  it("bloco sem a linha cheia: o item CONTRATO SANITATION abre o bloco", () => {
    const rows = parseMarsSheet([dez[0]!, dez[1]!, dez[3]!, dez[4]!, dez[8]!]);
    expect(rows.map((r) => r.contractItem)).toEqual([true, true, false]);
    expect(rows[0]!.contract).toBe(false);
  });

  it("cada item vai para o serviço que já existe, mesmo com o nome quase igual", () => {
    const works = mk();
    const ids = contractWorkIds(works);
    expect([...ids].sort()).toEqual(["mamt", "mt", "rol", "s"]);
    const { items, unmatched } = matchContractItems(parseMarsSheet(dez).filter((r) => r.contractItem), works, new Map(), ids);
    expect(unmatched).toHaveLength(0);
    expect(Object.fromEntries(items.map((i) => [i.workId, i.value]))).toEqual({ s: 81713.12, mt: 14720.92, mamt: 10468.26, rol: 5598.63 });
    // Item novo sem serviço não cria nada: fica de fora e é avisado.
    const extra = parseMarsSheet([dez[0]!, dez[1]!, dez[2]!, ["Medição", "", "", 4800322233, "B", "Adc - Serviço Novo", 100, "", "", "", ""]]).filter((r) => r.contractItem);
    expect(matchContractItems(extra, works, new Map(), ids).unmatched.map((r) => r.description)).toEqual(["Adc - Serviço Novo"]);
    // Vínculo gravado vale antes do nome.
    expect(matchContractItems(extra, works, new Map([["ADC SERVICO NOVO", "rol"]]), ids).items[0]!.workId).toBe("rol");
  });

  it("troca a linha provisória do mês pelo valor da planilha e o pedido, sem criar a segunda", () => {
    const works = mk();
    const ids = contractWorkIds(works);
    const { items } = matchContractItems(parseMarsSheet(dez).filter((r) => r.contractItem), works, new Map(), ids);
    const plan = planContractMonth(works, "2026-12", items, "4800322233", "2026-12-01");
    expect(plan.size).toBe(4);
    for (const [id, orders] of plan) works.find((w) => w.id === id)!.orders = orders;
    const dec = works.flatMap((w) => inMonth(w, "2026-12"));
    expect(dec).toHaveLength(4);
    expect(dec.every((o) => o.number === "4800322233")).toBe(true);
    expect(dec.reduce((a, o) => a + Number(o.value), 0)).toBeCloseTo(112500.93, 2);
    // Outubro e novembro não mudam.
    expect(works[0]!.orders!.slice(0, 2).map((o) => o.value)).toEqual([81713.12, 83037.27]);
    // Reler não muda nada.
    expect(planContractMonth(works, "2026-12", items, "4800322233", "2026-12-01").size).toBe(0);
  });

  it("começo do mês: linha sem número com o valor do mês anterior; o pedido entra depois na mesma linha", () => {
    const works = mk();
    const ids = contractWorkIds(works);
    const isNum = (n: string) => n === "4500777910" || n === "4800321874" || n.startsWith("MEDIÇÃO") || !n;
    const carried = carryContract(works, "2027-01", ids, isNum);
    expect(Object.fromEntries(carried.map((i) => [i.workId, i.value]))).toEqual({ s: 83037.27, mt: 14959.47, mamt: 10637.89, rol: 5689.35 });
    for (const [id, orders] of planContractMonth(works, "2027-01", carried, "", "2027-01-01")) works.find((w) => w.id === id)!.orders = orders;
    expect(works.map((w) => contractMonthLines(w, "2027-01").length)).toEqual([1, 1, 1, 1, 0]);
    expect(inMonth(works[0]!, "2027-01")).toEqual([{ number: "", value: 83037.27, date: "2027-01-01" }]);
    // O pedido chega: mesma linha, agora com número; reler de novo não muda.
    for (const [id, orders] of planContractMonth(works, "2027-01", carried, "4800323000", "2027-01-01")) works.find((w) => w.id === id)!.orders = orders;
    expect(inMonth(works[0]!, "2027-01")).toEqual([{ number: "4800323000", value: 83037.27, date: "2027-01-01" }]);
    expect(planContractMonth(works, "2027-01", carried, "4800323000", "2027-01-01").size).toBe(0);
    // Quem saiu do contrato perde a linha do mês.
    const drop = planContractMonth(works, "2027-01", carried.filter((i) => i.workId !== "rol"), "4800323000", "2027-01-01", ["rol"]);
    expect(drop.get("rol")!.some((o) => String(o.date).startsWith("2027-01"))).toBe(false);
  });
});

describe("pedido que chega depois num serviço que já existe", () => {
  it("entra na linha sem número do mesmo valor, sem dobrar o valor do serviço", () => {
    expect(attachOrder([{ number: "", value: 3457.91, date: "2026-11-20" }], "4500782895", 3457.91, "2026-12-02")).toEqual([{ number: "4500782895", value: 3457.91, date: "2026-11-20" }]);
    expect(attachOrder([{ number: "4500782895", value: 3457.91 }], "4500782895", 3457.91, "2026-12-02")).toBeNull();
    expect(attachOrder([{ number: "SEM", value: 10 }], null, 10, "2026-12-02")).toBeNull();
    // Sem linha em branco do mesmo valor (ex.: medição mensal do Inbound): linha nova.
    expect(attachOrder([{ number: "4800321760", value: 1456.07 }], "4800322000", 1454.92, "2026-12-02")).toHaveLength(2);
  });
});

describe("sameDescription", () => {
  it("ignora a revisão do orçamento", async () => {
    const { sameDescription, descDiff } = await import("./mars-sync");
    expect(sameDescription("ANDAIME DE ACESSO PARA MANUTENÇÃO DE TANQUES - HRCI WET REV1", "Andaime de acesso para manutenção de tanques - HRCI WET")).toBe(true);
    expect(sameDescription("MDO MANUT. PREDIAL E UTILIDADES REV5", "MDO MANUT. PREDIAL E UTILIDADES REV 6")).toBe(true);
    expect(sameDescription("ANDAIME PRÉ CONDICIONADOR EXTRUSORA DRY - PARADA 26 REV2", "ANDAIME PRÉ CONDICIONADOR EXTRUSORA DRY - PARADA 26")).toBe(true);
    expect(sameDescription("LIMPEZA DO SECADOR L1", "LIMPEZA DO SECADOR L4")).toBe(false);
    expect(descDiff("ANDAIME E PAU DE CARGA PARA IÇAMENTO DE MOTORES - ROSCA", "ANDAIME E PAU DE CARGA PARA IÇAMENTO DE MOTORES NA ROSCA")[1]).toContain("NA ROSCA");
  });
});
