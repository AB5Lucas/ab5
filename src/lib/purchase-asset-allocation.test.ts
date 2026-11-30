import { describe, expect, it } from "vitest";
import { resolvePurchaseAssetAllocation } from "./purchase-asset-allocation";
import { installmentPlan } from "./purchase-policy";

const clients = [{ id: "suzano", prefix: "2030" }];
const works = [
  { id: "a", client_id: "suzano", suffix: "001" },
  { id: "b", client_id: "suzano", suffix: "002" },
  { id: "other", client_id: "other-client", suffix: "001" },
];

describe("parcelas da Kombi sem movimento futuro", () => {
  it("mantém as 12 parcelas desde outubro e rateia pela última competência com horas da Suzano", async () => {
    const plan = installmentPlan(55000, "2026-10", 12, 4583.33);
    const getHours = async (month: string) => new Map(month === "2026-10" ? [["a", 30], ["b", 70]] : [["other", 500]]);
    const resolved = await Promise.all(plan.map((part) => resolvePurchaseAssetAllocation(part.month, part.amount, "2030999", clients, works, {}, getHours)));
    expect(resolved).toHaveLength(12);
    expect(plan[0]).toEqual({ month: "2026-10", amount: 4583.33 });
    expect(plan[11]).toEqual({ month: "2027-09", amount: 4583.37 });
    for (const result of resolved) {
      expect(result.allocation.status).toBe("launched");
      expect(result.allocation.parts.map((part) => part.work_id)).toEqual(["a", "b"]);
      expect(result.hours.get("a")).toBe(30);
      expect(result.hours.get("b")).toBe(70);
    }
    expect(resolved.flatMap((r) => r.allocation.parts).reduce((sum, p) => sum + Math.round(p.amount * 100), 0)).toBe(5500000);
  });
  it("não busca meses anteriores quando nenhum cliente usa o prefixo", async () => {
    const read: string[] = [];
    const result = await resolvePurchaseAssetAllocation("2027-01", 4583.33, "9999999", clients, works, {}, async (m) => { read.push(m); return new Map(); });
    expect(read).toEqual(["2027-01"]);
    expect(result.allocation.reason).toBe("Nenhum cliente com este prefixo");
  });
  it("mantém o serviço escolhido à mão sem procurar outro mês", async () => {
    const read: string[] = [];
    const result = await resolvePurchaseAssetAllocation("2027-01", 4583.33, "2030999", clients, works, { work_id: "a" }, async (m) => { read.push(m); return new Map(); });
    expect(read).toEqual(["2027-01"]);
    expect(result.allocation.parts).toEqual([{ work_id: "a", amount: 4583.33 }]);
  });
});