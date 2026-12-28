import { describe, expect, it } from "vitest";
import { rdoParams, rdoTemplateBody, reportParams, templateBody } from "./whatsapp-pdf.server";

const fill = (t: string, p: string[]) => t.replace(/\{\{(\d)\}\}/g, (_, i) => p[Number(i) - 1]!);
describe("mensagem do Relatório de Obra", () => {
  it("semanal com link segue o texto pedido", () => {
    const p = reportParams({ kind: "semanal", name: "Lucas", client: "Suzano", what: "21/12 a 27/12" }, "https://x/y.pdf");
    expect(fill(templateBody("semanal", "link"), p)).toBe("Bom dia Lucas!\n\nSegue o Relatório de Obra da Suzano referente à semana de 21/12 a 27/12.\n\nAbrir o PDF: https://x/y.pdf\n\nO link vale por 7 dias.");
  });
  it("cobrança de RDO lista os serviços do cliente", () => {
    const p = rdoParams("Isac", "RDO pendente: YARA", "Serviços com equipe escalada e sem RDO:\nEstufa (23/12)\nPorta (22/12, 23/12)");
    expect(fill(rdoTemplateBody("rdo_pendente"), p)).toBe("Bom dia Isac!\n\nO RDO da YARA está pendente nos seguintes serviços com equipe escalada: Estufa (23/12); Porta (22/12, 23/12).\n\nPreencha no AB5 Hub, no menu Relatório Diário.");
  });
  it("cada modelo tem tantas variáveis quanto valores enviados", () => {
    for (const kind of ["semanal", "entrega"] as const) for (const mode of ["pdf", "link"] as const)
      expect(templateBody(kind, mode).match(/\{\{\d\}\}/g)).toHaveLength(reportParams({ kind, name: "a", client: "b", what: "c" }, mode === "link" ? "u" : undefined).length);
  });
});
