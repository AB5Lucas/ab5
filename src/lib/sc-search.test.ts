import { describe, expect, it } from "vitest";
import { activeFilters, EMPTY_FILTERS, filtersError, searchOrders, searchScs, type ScSearchHit } from "./sc-search";

const sc = (id: string, items: (string | [string, string | null, string | null, string | null])[], client = "c1"): ScSearchHit<{ id: string; client_id: string }> => ({
  sc: { id, client_id: client }, own: true,
  items: items.map((x, i) => { const [d, o, w, cc] = Array.isArray(x) ? x : [x, null, null, null]; return { id: `${id}-${i}`, item_no: i + 1, totvs_item: null, description: d, order_number: o, work_id: w, cc_code: cc }; }),
});
const base = [
  sc("a", ["LUVA PU FLEXTACTIL GG", 'PARAFUSO SEXTAVADO 3/8" X 1']),
  sc("b", ["Kit com 30 Mosquetões ø15mm", "CABO DE AÇO 6MM"]),
  sc("c", ["CANO PVC 50MM", "PARAFUSO FRANCES", "CHAPA SEXTAVADO"]),
];
const ids = (q: string, hits = base, f = { works: [] as string[], orders: "" }) => searchScs(hits, q, f, new Map([["2004222", "w1"]])).map((r) => r.sc.id);

describe("pesquisa de itens nas SCs", () => {
  it("ignora acento e maiúscula e acha parte da palavra", () => {
    expect(ids("parafus")).toEqual(["a", "c"]);
    expect(ids("MOSQUETOES")).toEqual(["b"]);
    expect(ids("aço")).toEqual(["b"]);
    expect(ids("o15mm")).toEqual(["b"]);
  });
  it("tolera erro de digitação e plural", () => {
    expect(ids("parafuzo")).toEqual(["a", "c"]);
    expect(ids("mosquetao")).toEqual(["b"]);
    expect(ids("luvas")).toEqual(["a"]);
    expect(ids("lvua")).toEqual(["a"]);
  });
  it("não confunde palavra curta que existe nem medida", () => {
    expect(ids("cabo")).toEqual(["b"]);
    expect(ids("60mm")).toEqual([]);
    expect(ids("xyzw")).toEqual([]);
  });
  it("mais de uma palavra: todas no mesmo item, em qualquer ordem", () => {
    expect(ids("sextavado parafuso")).toEqual(["a"]);
    expect(ids("luva parafuso")).toEqual([]);
  });
  it("destaca o trecho certo no texto original", () => {
    const [r] = searchScs(base, "mosquetoes", { works: [], orders: "" }, new Map());
    const { item, ranges } = r!.items[0]!;
    expect(ranges.map(([a, b]) => item.description.slice(a, b))).toEqual(["Mosquetões"]);
    const [p] = searchScs(base, "sextavado parafuso", { works: [], orders: "" }, new Map());
    expect(p!.items[0]!.ranges.map(([a, b]) => p!.items[0]!.item.description.slice(a, b))).toEqual(["PARAFUSO", "SEXTAVADO"]);
  });
  it("pedido: vários, sem zeros nem espaços, e soma com o texto", () => {
    const h = [sc("a", [["TELA", "035903", null, null]]), sc("b", [["TELA", "36079;36080", null, null]]), sc("c", ["TELA"])];
    expect(searchOrders(" 035903 ; 35 904;;")).toEqual(["35903", "35904"]);
    expect(ids("", h, { works: [], orders: "35903;0036080" })).toEqual(["a", "b"]);
    expect(ids("tela", h, { works: [], orders: "35903" })).toEqual(["a"]);
    expect(ids("lona", h, { works: [], orders: "35903" })).toEqual([]);
    expect(ids("", h, { works: [], orders: ";" })).toEqual([]);
  });
  it("centro de custo: serviço, CC do serviço e rateio do cliente", () => {
    const h = [sc("a", [["X", null, "w1", null]]), sc("b", [["X", null, null, "2004222"]]), sc("c", ["X"]), sc("d", ["X"], "c2"), sc("e", [["X", null, null, "2004999"]]), sc("f", [["X", null, null, "9999123"]])];
    expect(ids("", h, { works: ["w1"], orders: "" })).toEqual(["a", "b"]);
    expect(ids("", h, { works: ["rateio:c1"], orders: "" })).toEqual(["c", "e"]);
  });
  it("sem texto nem filtro devolve tudo, sem itens destacados", () => {
    expect(searchScs(base, " ", { works: [], orders: "" }, new Map()).map((r) => r.items.length)).toEqual([0, 0, 0]);
    expect(ids("--")).toEqual([]);
  });
});

describe("filtros da pesquisa", () => {
  const names = { client: (x: string) => x, work: (x: string) => x, user: (x: string) => x };
  it("valida datas, Mostrar e Todas", () => {
    expect(filtersError(EMPTY_FILTERS)).toBeNull();
    expect(filtersError({ ...EMPTY_FILTERS, from: "2026-12-02", to: "2026-12-01" })).toMatch(/anterior/);
    expect(filtersError({ ...EMPTY_FILTERS, mine: false, copied: false })).toMatch(/pelo menos uma/);
    expect(filtersError({ ...EMPTY_FILTERS, byUsers: true })).toMatch(/usuário/);
    expect(filtersError({ ...EMPTY_FILTERS, mine: false, copied: false, all: true })).toMatch(/cliente/);
    expect(filtersError({ ...EMPTY_FILTERS, mine: false, copied: false, all: true, clients: ["a"] })).toBeNull();
  });
  it("resume os filtros ativos", () => {
    expect(activeFilters(EMPTY_FILTERS, names)).toEqual([]);
    expect(activeFilters({ ...EMPTY_FILTERS, clients: ["Mars", "Suzano"], from: "2026-11-01", to: "2026-12-30", orders: "035903" }, names))
      .toEqual(["Clientes: Mars, Suzano", "01/11 a 30/12", "Pedido: 35903"]);
  });
});
