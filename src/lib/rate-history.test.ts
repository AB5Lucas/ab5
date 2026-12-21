import { describe, expect, it } from "vitest";
import { rateOn } from "./rate-history";

describe("rateOn", () => {
  const p = { salary: 16.12, collaborator_rate_history: [{ valid_until: "2026-12-15", salary: 15.39 }] };
  it("usa o valor anterior até a data limite", () => {
    expect(rateOn(p, "2026-12-15")).toBe(15.39);
    expect(rateOn(p, "2026-11-02")).toBe(15.39);
  });
  it("usa o valor atual depois", () => {
    expect(rateOn(p, "2026-12-16")).toBe(16.12);
  });
  it("pega a faixa mais próxima quando há várias", () => {
    const q = { salary: 20, collaborator_rate_history: [{ valid_until: "2026-12-15", salary: 18 }, { valid_until: "2026-06-30", salary: 15 }] };
    expect(rateOn(q, "2026-05-01")).toBe(15);
    expect(rateOn(q, "2026-07-01")).toBe(18);
    expect(rateOn(q, "2027-01-01")).toBe(20);
  });
  it("sem histórico ou sem data usa o salary", () => {
    expect(rateOn({ salary: "12.5" }, "2026-01-01")).toBe(12.5);
    expect(rateOn(p, null)).toBe(16.12);
    expect(rateOn(undefined, "2026-01-01")).toBe(0);
  });
});
