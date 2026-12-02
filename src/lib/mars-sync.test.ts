import { describe, expect, it } from "vitest";
import { contractMeasured, findBoilerWork, findScaffoldWork, isBoilerRow, isScaffoldRow, marsFile, marsSheetName, matchWork, parseMarsSheet, rowsToSync, splitContract, type MarsWork } from "./mars-sync";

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
  it("divide a medição do contrato na proporção do mês anterior, somando o total", () => {
    const works: MarsWork[] = [
      { id: "s", name: "Contrato Sanitation", quote_number: null, orders: [{ number: "4500777910", value: 80000, date: "2026-10-21" }] },
      { id: "a", name: "Adc - X", quote_number: null, orders: [{ number: "4500777910", value: 20000, date: "2026-10-21" }, { number: "999", value: 50, date: "2026-10-21" }] },
      { id: "o", name: "Outro", quote_number: null, orders: [{ number: "4500777910", value: 5, date: "2026-09-21" }] },
    ];
    const split = splitContract(works, "2026-11", 188131.05);
    expect(split.map((s) => s.id)).toEqual(["s", "a"]);
    expect(split.reduce((a, s) => a + s.value, 0)).toBeCloseTo(188131.05, 2);
    expect(split[0]!.value).toBeCloseTo(150504.84, 2);
    expect(contractMeasured(works, "2026-10")).toBe(true);
    expect(contractMeasured(works, "2026-11")).toBe(false);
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
