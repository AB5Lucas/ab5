import { expect, it } from "vitest";
const nums = [0, -0, 1234.567, -9876543.21, 1e12, 0.005, NaN, Infinity];
const nOpts: any[] = [undefined, {}, { style: "currency", currency: "BRL" }, { style: "currency", currency: "BRL", maximumFractionDigits: 0 }, { maximumFractionDigits: 2 }, { minimumFractionDigits: 1, maximumFractionDigits: 1 }];
const dates = [new Date("2026-12-22T13:05:09Z"), new Date("2026-01-01T02:00:00Z"), new Date(NaN)];
const dOpts: any[] = [undefined, {}, { day: "2-digit", month: "2-digit" }, { month: "long", year: "numeric" }, { hour: "2-digit", minute: "2-digit" }, { timeZone: "America/Sao_Paulo" }, { dateStyle: "short" }, { weekday: "short", timeZone: "UTC" }, { day: "2-digit", hour: "2-digit", timeZone: "America/Sao_Paulo" }];
const M = ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"] as const;
const all = () => [...nums.flatMap((n) => nOpts.map((o) => n.toLocaleString("pt-BR", o))), nums.map((n) => n.toLocaleString()), ...dates.flatMap((d) => dOpts.flatMap((o) => M.map((m) => { try { return d[m]("pt-BR", o); } catch (e) { return `erro ${(e as Error).name}`; } })))];
it("mesmo texto do formatador original, na 1ª e nas próximas chamadas", async () => {
  const before = all();
  await import("./fast-locale");
  expect(all()).toEqual(before);
  expect(all()).toEqual(before);
});
