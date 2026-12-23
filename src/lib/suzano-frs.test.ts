import { describe, expect, it } from "vitest";
import { buildEml, buildFrsEmail, parseFrsPdfText, sendDateFor } from "./suzano-frs";

// Texto como o pdfjs devolve a FR 1001004983 (ordem das linhas diferente da impressa).
const TEXT = `Ativ. Serviço Código Tarifa Fiscal Qtde. Preço Unit. Valor Bruto
2 3000164 EXECUCAO OBRAS CONSTRUCAO CIVIL C/ M.O 7.02
678.702,66
0 LE
1,00 678.702,66
SubTotal R$
678.702,66
Formulário de Medição de Serviço Prestado
Fornecedor: 241311 - AB5 INDUSTRIA E COMERCIO LTDA
CNPJ/CPF: 03.102.481/0001-34 CEP: 13849-212 UF:SP
Dados para emissão de Nota Fiscal de Serviço
Empresa: Suzano Papel e Celulose S.A
Data de Vencimento: 60DL - 60 dias da data Líquida
E39-ENGENHARIA 3 - SUZ
Pedido de Compra Descrição do Item
4502503659/00002 Locação, entrega e montagem andaime PG27
Observações:
Folha de registro Data Criação Data Aprovação Período da Prestação Serviço
1001004983 11.12.2026 11.12.2026
Valores Totais da Nota Fiscal R$ 678.702,66
A retenção de impostos ocorrerão de acordo com a legislação vigente`;

describe("parseFrsPdfText", () => {
  it("lê número, valor, prazo, pedido/item e descrição", () => {
    expect(parseFrsPdfText(TEXT)).toEqual({ frsNumber: "1001004983", amount: 678702.66, paymentTerm: "60DL", poNumber: "4502503659", poItem: "00002",
      description: "Locação, entrega e montagem andaime PG27", createdOn: "2026-12-11", approvedOn: "2026-12-11" });
  });
  it("sem os campos devolve null", () => {
    const d = parseFrsPdfText("nada aqui");
    expect(d.amount).toBeNull(); expect(d.frsNumber).toBeNull();
  });
});

describe("buildFrsEmail", () => {
  it("segue o modelo do administrativo", () => {
    const e = buildFrsEmail({ frsNumber: "1001004983", poNumber: "4502503659", amount: 678702.66, paymentTerm: "60DL", description: "Locação, entrega e montagem andaime PG27", hour: 14 });
    expect(e.subject).toBe("Faturamento SUZANO FR 1001004983");
    expect(e.text).toBe("Boa tarde Laura!\n\nPor gentileza, seguir com o faturamento abaixo:\n\nPC: 4502503659\nFR: 1001004983\nValor: R$ 678.702,66\nPrazo: 60DL\nServiço: Locação, entrega e montagem andaime PG27\n\nObrigado!");
    expect(buildFrsEmail({ frsNumber: "1", poNumber: "2", amount: 1, paymentTerm: "60DL", description: "x", hour: 9 }).text.startsWith("Bom dia Laura!")).toBe(true);
    expect(e.html).toContain("Valor: R$ 678.702,66");
  });
});

describe("sendDateFor", () => {
  it("até o dia 20 envia na hora; depois, dia 1 do mês seguinte", () => {
    expect(sendDateFor("2026-12-20")).toEqual({ now: true, sendOn: "2026-12-20" });
    expect(sendDateFor("2026-12-21")).toEqual({ now: false, sendOn: "2027-01-01" });
    expect(sendDateFor("2026-11-30")).toEqual({ now: false, sendOn: "2026-12-01" });
  });
});

describe("buildEml", () => {
  it("monta o .eml com X-Unsent, destinatários, assunto, texto e o PDF anexado com o nome da FR", () => {
    const eml = buildEml({ to: ["a@ab5.com.br", "b@ab5.com.br"], cc: ["c@ab5.com.br"], subject: "Faturamento SUZANO FR 1001004983", text: "Boa tarde Laura!\nFR: 1001004983", html: "<p>x</p>", attachmentName: "1001004983.pdf", pdfBase64: btoa("%PDF-1.4 teste") });
    expect(eml.startsWith("X-Unsent: 1\r\n")).toBe(true);
    expect(eml).toContain("To: a@ab5.com.br, b@ab5.com.br\r\n");
    expect(eml).toContain("Cc: c@ab5.com.br\r\n");
    expect(eml).toContain(`Subject: =?UTF-8?B?${btoa("Faturamento SUZANO FR 1001004983")}?=`);
    expect(eml).toContain('Content-Disposition: attachment; filename="1001004983.pdf"');
    expect(eml).toContain(btoa("%PDF-1.4 teste"));
    expect(eml).toContain(btoa(unescape(encodeURIComponent("Boa tarde Laura!\nFR: 1001004983"))));
  });
});
