import { describe, expect, it } from "vitest";
import { buildReportDoc, jpegSize, reportFileName, parseReportText, periodLabel, pickPhotos, previousWeek, reportPrompt, reportStats, type ReportData, type ReportRdo } from "./work-report";
import { buildReportPdf } from "./rdo-report-pdf";

const rdo = (n: number, date: string, photos: number, x: Partial<ReportRdo> = {}): ReportRdo =>
  ({ id: `r${n}`, number: n, date, service: "Pintura", activities: `Atividade ${n}`, notes: "", people: ["a", "b"], hours: 18, photos: Array.from({ length: photos }, (_, i) => `r${n}/${i}.jpg`), ...x });
const data: ReportData = {
  kind: "semanal", from: "2026-12-07", to: "2026-12-13", client: "MAHLE", city: "Mogi Guaçu", services: ["Pintura"], order: "45", quote: "26/1", manager: "Gestor",
  progress: { percent: 50, date: "2026-11-30" }, rdos: [rdo(1, "2026-12-08", 3), rdo(2, "2026-12-09", 0, { people: ["a", "b", "c"] }), rdo(3, "2026-12-09", 5, { people: ["a"], hours: 8.5 })],
};
const json = JSON.stringify({ resumo: "Texto", etapas: [{ periodo: "08/12", titulo: "", texto: "Feito" }], quantidades: { titulo: "", colunas: [], linhas: [] }, parado: [], analise: [{ titulo: "Ritmo", texto: "Bom" }], legendas: { "1": "Pintura" }, conferir: ["Dado repetido"] });

describe("relatórios de obra", () => {
  it("semana anterior de segunda a domingo", () => {
    expect(previousWeek("2026-12-28")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(previousWeek("2027-01-03")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(periodLabel("2026-12-07", "2026-12-13")).toBe("07 a 13/12/2026");
    expect(periodLabel("2026-10-19", "2026-11-23")).toBe("19/10 a 23/11/2026");
  });
  it("mesma pessoa em dois RDOs do dia conta uma vez", () => {
    expect(reportStats(data)).toEqual({ days: 2, people: "2 a 3", hours: 44.5 });
  });
  it("fotos: uma por RDO antes de repetir, com o primeiro e o último dia", () => {
    const picks = pickPhotos(data.rdos, { legendas: { "1": "Pintura" } }, 4);
    expect(picks.map((p) => p.rdo)).toEqual(["r1", "r1", "r3", "r3"]);
    expect(new Set(picks.map((p) => p.path)).size).toBe(4);
    expect(picks[0]!.caption).toBe("08/12 · RDO 1 · Pintura");
    const many = Array.from({ length: 20 }, (_, i) => rdo(i, `2026-11-${String(i + 1).padStart(2, "0")}`, 2));
    const p = pickPhotos(many, { legendas: {} }, 6);
    expect(p).toHaveLength(6);
    expect([p[0]!.rdo, p[5]!.rdo]).toEqual(["r0", "r19"]);
    expect(pickPhotos(data.rdos, { legendas: {} }, 50)).toHaveLength(8);
  });
  it("mede o JPEG e monta o nome do arquivo sem acento", () => {
    expect(jpegSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x04, 0x1a, 0x05, 0x78, 3, 0, 0]))).toEqual({ w: 1400, h: 1050 });
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(reportFileName({ ...data, services: ["Revitalização da calçada"] })).toBe("Relatorio_semanal_MAHLE_Revitalizacao_da_calcada_2026-12-13.pdf");
  });
  it("o aviso interno não entra no PDF e o prompt não leva nome de colaborador", () => {
    const t = parseReportText("```json\n" + json + "\n```");
    expect(t.quantidades).toBeNull();
    expect(t.conferir).toEqual(["Dado repetido"]);
    const doc = buildReportDoc(data, t, [], null);
    expect(JSON.stringify(doc)).not.toContain("Dado repetido");
    expect(reportPrompt(data)).toContain("RDO 1 · 08/12");
    expect(buildReportPdf(doc).getNumberOfPages()).toBe(1);
    expect(() => parseReportText("não consegui")).toThrow(/Gere de novo/);
  });
});
