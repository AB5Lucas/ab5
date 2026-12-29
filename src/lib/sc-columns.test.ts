import { describe, expect, it } from "vitest";
import { moveColumn, pinnedKeys, SC_COLUMNS, sanitizeColumns } from "./sc-columns";
import { dueBucket } from "./purchase-requests";

describe("colunas da tabela do Comprador", () => {
  it("padrão na ordem pedida", () => expect(sanitizeColumns(null)).toEqual({ order: ["deadline", "due", "category", "priority", "nature", "client", "delivery", "buyer", "order", "requester", "stage"], hidden: [] }));
  it("guarda a ordem, ignora chave desconhecida e não esconde número, status e ações", () => {
    const p = sanitizeColumns({ order: ["stage", "x", "due"], hidden: ["number", "actions", "date", "x"] });
    expect(p.order.slice(0, 3)).toEqual(["stage", "due", "deadline"]);
    expect(p.order).toHaveLength(11);
    expect(p.hidden).toEqual(["date"]);
  });
  it("as outras telas têm a mesma ordem, só com as próprias colunas", () => {
    const buyer = SC_COLUMNS.comprador.map((c) => c.key);
    for (const s of ["solicitacoes", "validacao"] as const) expect(SC_COLUMNS[s].map((c) => c.key)).toEqual(buyer.filter((k) => k !== "order"));
    expect(sanitizeColumns({ order: ["order", "stage"] }, SC_COLUMNS.aprovador).order.slice(0, 4)).toEqual(["stage", "best", "fa", "deadline"]);
  });
  it("Requisições e Almoxarife: ordem própria, Prazo dos itens escondido até a pessoa marcar", () => {
    expect(pinnedKeys(SC_COLUMNS.requisicoes)).toEqual(["date", "number", "warehouse", "status", "status_at", "actions"]);
    expect(sanitizeColumns(null, SC_COLUMNS.almoxarife)).toEqual({ order: ["deadline", "wdue", "category", "priority", "nature", "client", "delivery", "scs", "requester", "due"], hidden: ["due"] });
    expect(sanitizeColumns({ order: [], hidden: [] }, SC_COLUMNS.requisicoes).hidden).toEqual([]);
  });
  it("move sem passar das pontas", () => expect([moveColumn(["a", "b"], "b", -1), moveColumn(["a", "b"], "a", -1)]).toEqual([["b", "a"], ["a", "b"]]));
});

describe("prazo das SCs em aberto", () => {
  it("atrasada, vence em até 3 dias (hoje incluso) e dentro do prazo, passando pela virada do ano", () => {
    expect(["2026-12-29", "2026-12-30", "2027-01-02", "2027-01-03", null].map((d) => dueBucket(d, "2026-12-30"))).toEqual(["late", "soon", "soon", "ok", null]);
  });
});
