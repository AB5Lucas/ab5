import { describe, expect, it } from "vitest";
import { parseValidaBalance, parseValidaMoves, validaQty, type ValidaRawMove } from "./valida-epi";

const raw = (o: Partial<ValidaRawMove>): ValidaRawMove => ({ id: "1", data_movimentacao: "2026-12-03 11:35:10", operacao: "1", epi: "LUVA", quantidade: "60.000", motivo: "DISTRIBUIÇÃO", centrodecusto: "INDUSTRIA",
  departamento: null, usuario: "FULANO", nro_documento: null, observacao: null, ...o });

describe("valida-epi", () => {
  it("lê quantidades com vírgula de milhar e três casas", () => {
    expect(validaQty("1,171")).toBe(1171); expect(validaQty("- 1.000")).toBe(-1); expect(validaQty(-7)).toBe(-7); expect(() => validaQty("abc")).toThrow();
  });
  it("saldo: só o estoque principal do centro de custo", () => {
    expect(parseValidaBalance([["Centro de Custo: INDUSTRIA "], ["ID EPI", "EPI / Material"], [1, "LUVA", "EP1", "1,064"], ["Subtotal", null, null, 1064],
      ["Centro de Custo: INDUSTRIA  - PATIO"], [1, "LUVA", "EP1", 5], ["Centro de Custo: MARS"], [1, "LUVA", "EP1", null]]))
      .toEqual([{ cc: "INDUSTRIA", code: "EP1", name: "LUVA", qty: 1064 }, { cc: "MARS", code: "EP1", name: "LUVA", qty: 0 }]);
  });
  it("movimentações: inventário pela observação, sem departamento", () => {
    const m = parseValidaMoves([raw({ observacao: "Gerado a partir do inventário de estoque #108" }), raw({ id: "2", operacao: "2", quantidade: "1.000" }), raw({ id: "3", departamento: "PATIO" })], new Map([["LUVA", "EP1"]]));
    expect(m.map((x) => [x.id, x.op, x.qty, x.inv])).toEqual([[1, 1, 60, true], [2, 2, 1, false]]);
    expect(m[0]!.note).toBe("Valida EPI 03/12/2026 11:35 · DISTRIBUIÇÃO · Gerado a partir do inventário de estoque #108 · FULANO");
  });
});
