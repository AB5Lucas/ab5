import { describe, expect, it } from "vitest";
import { mergePendingClients, serviceDistribution, recentRange, isTresCoracoes, isWeekend, type DistributionWork } from "./service-distribution";

const works: DistributionWork[] = [
  { id: "a1", client_id: "a", active: true },
  { id: "a2", client_id: "a", active: true },
  { id: "a3", client_id: "a", active: false },
  { id: "b1", client_id: "b", active: true },
  { id: "b2", client_id: "b", active: false },
  { id: "c1", client_id: "c", active: true },
  { id: "c2", client_id: "c", active: true },
];
const allocation = (work_id: string, service_assigned: boolean, collaborator_id = "person") => ({ work_id, service_assigned, collaborator_id });

describe("indicadores de Serviços", () => {
  it("conta cada cliente não distribuído uma única vez", () => {
    expect(serviceDistribution(works, [allocation("a1", false), allocation("a2", false, "other"), allocation("c1", false)]).pendingClients).toBe(2);
  });
  it("serviço concluído que segue na escala não conta como ativo", () => {
    const ws: DistributionWork[] = [{ id: "t1", client_id: "t", active: true, status: "active" }, { id: "t2", client_id: "t", active: true, status: "completed" }];
    expect(serviceDistribution(ws, [allocation("t2", false)]).pendingClients).toBe(0);
  });
  it("considera apenas clientes com mais de um serviço ativo", () => {
    expect(serviceDistribution(works, [allocation("b1", false)]).pendingClients).toBe(0);
  });
  it("não conta clientes sem efetivo ou totalmente distribuídos", () => {
    expect(serviceDistribution(works, [allocation("a1", true)]).pendingClients).toBe(0);
  });
  it("sinaliza somente clientes com efetivo ainda não distribuído", () => {
    expect(serviceDistribution(works, [allocation("a1", false), allocation("a2", true)]).pendingClientIds).toEqual(["a"]);
  });
  it("não sinaliza serviços vazios quando todo o efetivo do cliente está distribuído", () => {
    expect(serviceDistribution(works, [allocation("a1", true)]).pendingClientIds).toEqual([]);
  });
  it("ignora pessoas indisponíveis, como os quadros de Serviços", () => {
    const result = serviceDistribution(works, [allocation("a1", false), allocation("a2", true)], new Set(["person"]));
    expect(result.pendingClients).toBe(0);
    expect(result.pendingClientIds).toEqual([]);
  });
});
describe("indicador recente de Serviços", () => {
  it("cobre ontem até 7 dias atrás, excluindo hoje", () => {
    expect(recentRange("2026-10-30")).toEqual({ start: "2026-10-23", end: "2026-10-29" });
    expect(recentRange("2026-11-04")).toEqual({ start: "2026-10-28", end: "2026-11-03" });
  });
  it("Três Corações só conta no fim de semana", () => {
    expect(isTresCoracoes("TRÊS CORAÇÕES")).toBe(true);
    expect(isWeekend("2026-10-30")).toBe(false);
    expect(isWeekend("2026-10-31")).toBe(true);
  });
  it("cliente pendente em vários dias conta só uma vez", () => {
    expect(mergePendingClients([{ pendingClientIds: ["ind"] }, { pendingClientIds: ["ind", "x"] }]).pendingClients).toBe(2);
  });
});
