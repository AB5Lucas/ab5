import { describe, expect, it } from "vitest";
import { integIndexOf, integShare, positionFamily, type IntegHour } from "./results-engine";

const fam: Record<string, string> = { mont: "Montador de Andaime N2", lider: "Lider de Montagem de Andaime N4", cald: "Caldeireiro N2", novoMont: "Montador de Andaime N4", novoPintor: "Pintor N3" };
const famOf = (id: string) => positionFamily(fam[id]);
const rows: IntegHour[] = [["andaime", "2026-12", 90, "mont"], ["andaime", "2026-12", 10, "lider"], ["isolamento", "2026-12", 100, "cald"]];
const ix = integIndexOf(rows, famOf);
const share = (id: string, w: string) => integShare(ix, id, famOf(id), "2026-12", new Set([w]));

describe("rateio da integração pela mão de obra do serviço", () => {
  it("família do cargo ignora o nível e junta andaime", () => {
    expect(positionFamily("Montador de Andaime N2")).toBe("andaime");
    expect(positionFamily("Encarregado de Montagem de Andaime N1")).toBe("andaime");
    expect(positionFamily("Caldeireiro N2")).toBe("caldeireiro");
  });
  it("vai só para os serviços em que a pessoa trabalhou no mês", () => {
    expect(share("cald", "isolamento")).toBe(1);
    expect(share("cald", "andaime")).toBe(0);
    expect(share("mont", "isolamento")).toBe(0);
  });
  it("sem horas da pessoa, vai para quem usou a mesma função", () => {
    expect(share("novoMont", "andaime")).toBe(1);
    expect(share("novoMont", "isolamento")).toBe(0);
  });
  it("sem a função em nenhum serviço, divide entre todos pelas horas", () => {
    expect(share("novoPintor", "andaime")).toBe(0.5);
    expect(share("novoPintor", "isolamento")).toBe(0.5);
  });
});
