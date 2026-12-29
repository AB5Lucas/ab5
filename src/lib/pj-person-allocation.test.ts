import { describe, expect, it } from "vitest";
import { pjPersonAllocation, purchaseItemEntries, type PWork } from "./purchases";

const works = [{ id: "iso", client_id: "suz" }, { id: "band", client_id: "suz" }, { id: "cald", client_id: "mars" }] as PWork[];
describe("nota do PJ segue as horas do próprio PJ", () => {
  it("fica só nos serviços do cliente em que ele trabalhou", () => {
    const r = pjPersonAllocation([{ work_id: "iso" }, { work_id: "band" }], new Map([["iso", 53], ["cald", 35]]), works)!;
    const rows = purchaseItemEntries([{ code: "SPI0017", desc: "SERVICOS", qty: 1, amount: 100 } as never], 100, r.allocation, r.hours, new Set(), "2026-11-01");
    expect(rows.map((x) => [x.work_id, x.amount])).toEqual([["iso", 100]]);
  });
  it("sem horas dele no cliente, mantém o rateio de sempre", () => {
    expect(pjPersonAllocation([{ work_id: "band" }], new Map([["cald", 35]]), works)).toBeNull();
  });
});
