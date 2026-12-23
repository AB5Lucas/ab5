import { describe, expect, it } from "vitest";
import { MENU_GROUPS } from "./menu";

const titles = (label: string) => MENU_GROUPS.find((g) => g.label === label)!.items.map((i) => i.title);

describe("ordem das páginas no menu", () => {
  it("Compras segue a ordem pedida", () =>
    expect(titles("Compras")).toEqual(["Solicitações", "Validação", "Comprador", "Aprovador", "Emergencial", "Relatório"]));
  it("os demais módulos ficam em ordem alfabética", () => {
    for (const g of MENU_GROUPS.filter((x) => !x.fixedOrder)) expect(titles(g.label)).toEqual([...titles(g.label)].sort((a, b) => a.localeCompare(b, "pt-BR")));
  });
});
