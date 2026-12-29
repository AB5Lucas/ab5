import { describe, expect, it } from "vitest";
import { moveColumn, sanitizeColumns } from "./sc-columns";
import { dueBucket } from "./purchase-requests";

describe("colunas da tabela do Comprador", () => {
  it("padrão na ordem pedida", () => expect(sanitizeColumns(null)).toEqual({ order: ["deadline", "due", "category", "priority", "nature", "client", "delivery", "buyer", "order", "requester", "stage"], hidden: [] }));
  it("guarda a ordem, ignora chave desconhecida e não esconde número, status e ações", () => {
    const p = sanitizeColumns({ order: ["stage", "x", "due"], hidden: ["number", "actions", "date", "x"] });
    expect(p.order.slice(0, 3)).toEqual(["stage", "due", "deadline"]);
    expect(p.order).toHaveLength(11);
    expect(p.hidden).toEqual(["date"]);
  });
  it("move sem passar das pontas", () => expect([moveColumn(["a", "b"], "b", -1), moveColumn(["a", "b"], "a", -1)]).toEqual([["b", "a"], ["a", "b"]]));
});

describe("prazo das SCs em aberto", () => {
  it("atrasada, vence em até 3 dias (hoje incluso) e dentro do prazo, passando pela virada do ano", () => {
    expect(["2026-12-29", "2026-12-30", "2027-01-02", "2027-01-03", null].map((d) => dueBucket(d, "2026-12-30"))).toEqual(["late", "soon", "soon", "ok", null]);
  });
});
