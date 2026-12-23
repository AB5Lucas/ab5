import { describe, expect, it } from "vitest";
import { matchesWords } from "./word-search";

describe("busca por palavras", () => {
  const t = "Personal (Loja oficial) · Papel Higiênico Vip Folha Dupla · R$ 14,90 (no item 17)";
  it("ignora acento, maiúscula e ordem", () => expect([matchesWords(t, "HIGIENICO papel"), matchesWords(t, "14,90"), matchesWords(t, "item 17"), matchesWords(t, " ")]).toEqual([true, true, true, true]));
  it("exige todas as palavras", () => expect([matchesWords(t, "papel toalha"), matchesWords(t, "ppl")]).toEqual([false, false]));
});
