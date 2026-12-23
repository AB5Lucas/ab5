import { describe, expect, it } from "vitest";
import { deadlineState, dueError, pendingForSc, requestStatus } from "./almoxarifado";

const it_ = (status: string, restock = false, purchase_item_id: string | null = null) => ({ status, restock, purchase_item_id });
describe("Almoxarifado fase 1", () => {
  it("prazo dos itens não pode ser antes do prazo do almoxarifado, nem este antes de hoje", () => {
    expect(dueError("2026-11-29", "2026-12-05", "2026-11-30")).toMatch(/antes de hoje/);
    expect(dueError("2026-12-05", "2026-12-04", "2026-11-30")).toMatch(/itens/);
    expect(dueError("2026-11-30", "2026-11-30", "2026-11-30")).toBeNull();
  });
  it("SC leva itens a comprar e reposições ainda sem SC", () => {
    const items = [it_("COMPRAR"), it_("ALMOXARIFADO", true), it_("ALMOXARIFADO"), it_("COMPRAR", false, "x"), it_("CANCELADO")];
    expect(pendingForSc(items)).toHaveLength(2);
  });
  it("situação da requisição", () => {
    expect(requestStatus([it_("REQUISIÇÃO ENVIADA")], false)).toBe("REQUISIÇÃO ENVIADA");
    expect(requestStatus([it_("ALMOXARIFADO"), it_("REQUISIÇÃO ENVIADA")], false)).toBe("EM ATENDIMENTO");
    expect(requestStatus([it_("COMPRAR")], false)).toBe("AGUARDANDO SC");
    expect(requestStatus([it_("SC GERADA", false, "x")], false)).toBe("SC GERADA");
    expect(requestStatus([it_("ALMOXARIFADO")], false)).toBe("ATENDIDA");
    expect(requestStatus([it_("ALMOXARIFADO")], true)).toBe("CANCELADA");
    expect(requestStatus([], false, false)).toBe("EM PREPARAÇÃO");
  });
  it("prazo do almoxarifado só conta com item sem resposta", () => {
    expect(deadlineState("2026-11-29", "2026-11-30", true)).toBe("Atrasada");
    expect(deadlineState("2026-12-01", "2026-11-30", true)).toBe("Vence amanhã");
    expect(deadlineState("2026-11-29", "2026-11-30", false)).toBe("Respondida");
  });
});
