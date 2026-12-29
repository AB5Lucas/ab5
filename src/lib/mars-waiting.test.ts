import { describe, it, expect } from "vitest";
import { isWaitingStatus } from "./mars-sync.server";

describe("status da planilha da MARS que deixa o serviço em 0%", () => {
  it("reconhece Aguardando execução, com ou sem acento", () => {
    expect(isWaitingStatus("Aguardando execução")).toBe(true);
    expect(isWaitingStatus("AGUARDANDO EXECUCAO")).toBe(true);
  });
  it("não pega os outros status nem o valor da entrada de saldo", () => {
    for (const s of ["Em execução", "Já realizado", "73330", "", null]) expect(isWaitingStatus(s)).toBe(false);
  });
});
