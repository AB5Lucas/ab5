import { afterEach, describe, expect, it, vi } from "vitest";
import { deferAuthRefresh, loginRequest } from "./login-request";

afterEach(() => vi.useRealTimers());
describe("entrada sem bloqueio", () => {
  it("devolve o resultado de uma entrada concluída", async () => {
    await expect(loginRequest(Promise.resolve({ session: "ok" }))).resolves.toEqual({ session: "ok" });
  });
  it("propaga falha inesperada para a tela poder liberar o botão", async () => {
    await expect(loginRequest(Promise.reject(new Error("Falha de rede")))).rejects.toThrow("Falha de rede");
  });
  it("encerra a espera por uma entrada que não responde", async () => {
    vi.useFakeTimers();
    const result = loginRequest(new Promise<never>(() => {}));
    const assertion = expect(result).rejects.toThrow("A entrada demorou mais que o esperado");
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("só relê rotas e consultas depois de sair do callback de autenticação", () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    deferAuthRefresh(refresh);
    expect(refresh).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});