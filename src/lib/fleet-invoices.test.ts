import { describe, expect, it } from "vitest";
import { STATION_APOLLO, STATION_GUACU, invoiceFortnight, invoiceNumber, invoiceStation, parseInvoiceTexts, pdfTexts } from "./fleet-invoices";

// Trecho como o PDF da fatura do posto (PowerPdf, texto em claro).
const PDF = `%PDF-1.2
5 0 obj
<<
/Length 999
/Filter []
>>
stream
BT
311 821.2 Td
(NÚMERO FATURA) Tj
ET
BT
316 809.2 Td
(00001105629-00) Tj
ET
BT
(16/09/2026) Tj
ET
BT
(01/10/2026) Tj
ET
BT
(17.870,29) Tj
ET
BT
(001) Tj
ET
BT
(PERÍODO FATURADO : DE 01/09/2026 À 15/09/2026) Tj
ET
BT
(3526 0909 4292 6900 0162) Tj
(5500) Tj
(2000 0452 4211 0228 8161) Tj
ET
BT
(\\(09.429.269/0001-62\\)) Tj
ET
endstream
endobj
`;
const bytes = Uint8Array.from(PDF, (c) => c.charCodeAt(0) & 0xff);

describe("fatura do posto (PDF)", () => {
  it("lê número, emissão, vencimento, valor, período e cupons", async () => {
    const texts = await pdfTexts(bytes);
    expect(texts).toContain("(09.429.269/0001-62)");
    const f = parseInvoiceTexts(texts)!;
    expect(f).toEqual({
      number: "1105629", issued_on: "2026-09-16", due_on: "2026-10-01", total: 17870.29,
      period_from: "2026-09-01", period_to: "2026-09-15", coupon_keys: ["35260909429269000162550020000452421102288161"],
    });
    expect(invoiceNumber(f.number)).toBe("001105629");
  });
  it("lê texto em fonte Identity-H pela tabela ToUnicode de cada página (PDF do iLovePDF)", async () => {
    const pdf = `%PDF-1.4
1 0 obj
<< /Type /Page /Resources << /Font << /F1 2 0 R >> >> /Contents 4 0 R >>
endobj
2 0 obj
<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /ToUnicode 3 0 R >>
endobj
3 0 obj
<< /Length 120 >>
stream
1 beginbfchar
<0028> <0045>
endbfchar
1 beginbfrange
<0024> <0026> <0041>
endbfrange
endstream
endobj
4 0 obj
<< /Length 40 >>
stream
BT /F1 9 Tf <0028002400250026> Tj ET
endstream
endobj
`;
    const b = Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 0xff);
    expect(await pdfTexts(b)).toEqual(["EABC"]);
  });
  it("lê a fatura do Posto Apollo (extrato a prazo + boleto)", () => {
    const texts = ["EXTRATO DE NOTAS A PRAZO EM ABERTO (DETALHADO)", "COMERCIAL DE COMBUSTIVEIS APOLLO ANHANGUERA LTDA", "Período de 02/11/2026 à 15/11/2026",
      "(=) R$ 217,13", "TOTAL A PAGAR", "Emitido em 16/11/2026 às 13:27:19", "Vencimento", "25/11/2026", "Data do documento", "17/11/2026",
      "Núm. do documento", "22497", "Espécie Doc.", "(=) Valor do Documento", "217,13"];
    expect(parseInvoiceTexts(texts, "22497.pdf")).toEqual({
      number: "22497", issued_on: "2026-11-17", due_on: "2026-11-25", total: 217.13, period_from: "2026-11-02", period_to: "2026-11-15", coupon_keys: [],
    });
    expect(invoiceFortnight("2026-11-02", "2026-11-17")).toEqual({ month: 11, year: 2026, fortnight: 1 });
  });
  it("posto da fatura: CNPJ da chave do cupom; sem cupons, pelo formato do número", () => {
    expect(invoiceStation({ number: "1105629", coupon_keys: ["35260909429269000162550020000452421102288161"] })).toBe(STATION_GUACU);
    expect(invoiceStation({ number: "1103612", coupon_keys: [] })).toBe(STATION_GUACU);
    expect(invoiceStation({ number: "22497", coupon_keys: [] })).toBe(STATION_APOLLO);
    expect(invoiceStation({ number: "000022577", coupon_keys: [] })).toBe(STATION_APOLLO);
  });
  it("mês e quinzena da cobrança", () => {
    expect(invoiceFortnight("2026-09-01", "2026-09-16")).toEqual({ month: 9, year: 2026, fortnight: 1 });
    expect(invoiceFortnight("2026-09-16", "2026-10-01")).toEqual({ month: 9, year: 2026, fortnight: 2 });
    expect(invoiceFortnight(null, "2026-01-02")).toEqual({ month: 12, year: 2025, fortnight: 2 });
    expect(invoiceFortnight(null, "2026-01-16")).toEqual({ month: 1, year: 2026, fortnight: 1 });
    // A emissão manda: dia 1 a 5 = 2ª do mês anterior; 16 a 20 = 1ª do mesmo mês (mesmo com outro período no PDF).
    expect(invoiceFortnight("2026-01-01", "2026-02-03")).toEqual({ month: 1, year: 2026, fortnight: 2 });
    expect(invoiceFortnight("2026-02-16", "2026-03-18")).toEqual({ month: 3, year: 2026, fortnight: 1 });
    expect(invoiceFortnight("2026-03-16", "2026-04-10")).toEqual({ month: 3, year: 2026, fortnight: 2 });
  });
});
