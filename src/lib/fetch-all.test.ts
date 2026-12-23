import { describe, expect, it } from "vitest";
import { fetchAll } from "./fetch-all";

/** Tabela de mentira com `total` linhas numeradas; anota cada página pedida. */
function table(total: number, failAt?: number) {
  const asked: number[] = [];
  const build = (from: number, to: number) => {
    asked.push(from / 1000);
    if (failAt === from / 1000) return Promise.resolve({ data: null, error: new Error("falhou") });
    const data = Array.from({ length: Math.max(0, Math.min(total, to + 1) - from) }, (_, i) => from + i);
    return Promise.resolve({ data, error: null });
  };
  return { asked, build };
}

describe("fetchAll", () => {
  it.each([0, 1, 999, 1000, 1001, 2500, 3999, 4000, 4001, 8999, 12132, 20000])("devolve as %i linhas na ordem", async (total) => {
    const t = table(total);
    const rows = await fetchAll<number>(t.build);
    expect(rows).toEqual(Array.from({ length: total }, (_, i) => i));
  });

  it("menos de mil linhas: uma leitura só", async () => {
    const t = table(999);
    await fetchAll<number>(t.build);
    expect(t.asked).toEqual([0]);
  });

  it("de mil a 4 mil linhas: a primeira página e mais três, em duas esperas", async () => {
    for (const total of [1000, 1600, 2999, 3999]) {
      const t = table(total);
      await fetchAll<number>(t.build);
      expect(t.asked).toEqual([0, 1, 2, 3]);
    }
  });

  it("leitura grande: depois das três, de oito em oito", async () => {
    const t = table(12132);
    await fetchAll<number>(t.build);
    expect(t.asked).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it("erro em qualquer página é lançado", async () => {
    await expect(fetchAll<number>(table(500, 0).build)).rejects.toThrow("falhou");
    await expect(fetchAll<number>(table(2500, 2).build)).rejects.toThrow("falhou");
    await expect(fetchAll<number>(table(9000, 6).build)).rejects.toThrow("falhou");
  });

  it("resposta sem dados conta como página vazia", async () => {
    const rows = await fetchAll<number>(() => Promise.resolve({ data: null, error: null }));
    expect(rows).toEqual([]);
  });
});
