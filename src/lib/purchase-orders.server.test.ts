import { beforeEach, describe, expect, it, vi } from "vitest";

class MissingFile extends Error {}
let calls = 0;
let answer: () => unknown = () => ({ value: [] });
vi.mock("./industry-sync.server", () => ({ DRIVE: "/drive", graph: async () => { calls++; return answer(); }, MissingFile }));
const { findPurchaseOrderFile } = await import("./purchase-orders.server");
const c = { lovableKey: "", excelKey: "" };
const file = (name: string) => ({ id: name, name, webUrl: `u/${name}`, file: {} });

describe("procura do pedido de compras na pasta", () => {
  beforeEach(() => { calls = 0; });
  it("lê a pasta uma vez só para vários pedidos", async () => {
    answer = () => ({ value: [file("36272 luitex.pdf"), file("36270 cofema rev.pdf")] });
    const cache = new Map();
    const r = await Promise.all(["36272", "036270", "36272"].map((n) => findPurchaseOrderFile(n, 2026, c, cache)));
    expect(r.map((x) => x?.name)).toEqual(["36272 luitex.pdf", "36270 cofema rev.pdf", "36272 luitex.pdf"]);
    expect(calls).toBe(1);
  });
  it("pasta que não existe = não encontrado; falha do SharePoint = erro", async () => {
    answer = () => { throw new MissingFile(); };
    expect(await findPurchaseOrderFile("36272", 2026, c)).toBeNull();
    answer = () => { throw new Error("429"); };
    const err = await findPurchaseOrderFile("36272", 2026, c).catch((e: Error) => e.message);
    expect(err).toContain("SharePoint");
  });
});
