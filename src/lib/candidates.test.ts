import { describe, expect, it } from "vitest";
import { candidateFileName, findCandidate, rankCandidate, receivedDate, statusFromObs } from "./candidates";

describe("banco de currículos", () => {
  it("data de recebimento pelo nome ou pelo arquivo", () => {
    expect(receivedDate("10.11.2026 Edson Gonzaga Dos Santos.pdf", null).date).toBe("2026-11-10");
    expect(receivedDate("10.042026 Emerson Roberto Molina.pdf", null).date).toBe("2026-04-10");
    expect(receivedDate("05.03.25 - Joao.pdf", null).date).toBe("2025-03-05");
    expect(receivedDate("Currículo.pdf", "2026-11-19T12:07:09Z").date).toBe("2026-11-19");
  });
  it("nome do arquivo no padrão", () => expect(candidateFileName("2026-11-10", "EDSON GONZAGA DOS SANTOS", "PDF")).toBe("10.11.2026 Edson Gonzaga dos Santos.pdf"));
  it("status pela observação", () => {
    expect(statusFromObs("CONTRATADO - INÍCIO EM 27/10/25")).toBe("contratado");
    expect(statusFromObs("EXCLUÍDO")).toBe("descartado");
    expect(statusFromObs("NÃO COMPARECEU A ENTREVISTA")).toBe("disponivel");
  });
  it("mesmo candidato pelo telefone ou nome com erro", () => {
    const list = [{ id: "1", nome: "Joziel Fogo da Silva", nome_norm: "JOZIEL FOGO DA SILVA", phones: ["94534600"], email: null, data_recebimento: null }];
    expect(findCandidate("Joziel F. Silva", ["94534600"], null, list)?.id).toBe("1");
    expect(findCandidate("Josiel Fogo da Silva", [], null, list)?.id).toBe("1");
  });
  it("ranking exclui contratado e prioriza cidade próxima", () => {
    const base = { id: "a", familias: [], familia_primaria: "Pintor Industrial", familia_secundaria: null, data_recebimento: "2026-11-01", status: "disponivel" };
    const near = rankCandidate({ ...base, cidade: "Mogi Guaçu" }, "Pintor Industrial N2", "2026-12-01")!;
    const far = rankCandidate({ ...base, cidade: "Campinas" }, "Pintor Industrial", "2026-12-01")!;
    expect(near.score).toBeGreaterThan(far.score);
    expect(rankCandidate({ ...base, cidade: null, status: "contratado" }, "Pintor Industrial", "2026-12-01")).toBeNull();
  });
});
