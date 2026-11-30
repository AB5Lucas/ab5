import { describe, expect, it } from "vitest";
import { defaultAllowed, CONFIG_ROLES } from "./use-access";

describe("Acesso inicial ao novo módulo Almoxarifado", () => {
  it("não concede automaticamente as páginas novas aos perfis não administradores", () => {
    for (const role of CONFIG_ROLES.filter((r) => r !== "admin")) {
      expect(defaultAllowed(role, "/almoxarifado/requisicoes")).toBe(false);
      expect(defaultAllowed(role, "/almoxarifado/cadastros")).toBe(false);
    }
  });
  it("permite ao administrador ver as páginas para configurar os acessos individuais", () => {
    expect(defaultAllowed("admin", "/almoxarifado/requisicoes")).toBe(true);
    expect(defaultAllowed("admin", "/almoxarifado/cadastros")).toBe(true);
  });
});