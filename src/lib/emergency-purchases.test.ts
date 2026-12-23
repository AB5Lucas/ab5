import { describe, expect, it } from "vitest";
import { byPerson, limitStatus, shiftMonth, stateOf, type EmergencyPurchase } from "./emergency-purchases";

const p = (user_id: string, amount: number, counts = true) => ({ user_id, amount, counts }) as EmergencyPurchase;

describe("limite das compras emergenciais", () => {
  it("abate do limite, mostra o que passou e ignora o que não desconta", () => {
    expect(limitStatus([])).toEqual({ spent: 0, left: 300, over: 0, state: "ok" });
    expect(limitStatus([p("a", 100.1), p("a", 50.2), p("a", 500, false)])).toMatchObject({ spent: 150.3, left: 149.7, over: 0 });
    expect(limitStatus([p("a", 250), p("a", 80.5)])).toMatchObject({ spent: 330.5, left: 0, over: 30.5, state: "over" });
  });
  it("classifica", () => expect([stateOf(239.99), stateOf(240), stateOf(300), stateOf(300.01)]).toEqual(["ok", "near", "reached", "over"]));
  it("agrupa por pessoa", () => expect(byPerson([p("a", 10), p("b", 20), p("a", 15, false)]).map((x) => [x.key, x.spent, x.total])).toEqual([["b", 20, 20], ["a", 10, 25]]));
  it("sem usuário no HUB, agrupa pelo nome", () => expect(byPerson([{ ...p("", 10), user_id: null, person_name: "Abraão" }, { ...p("", 5), user_id: null, person_name: "Abraão" }]).map((x) => [x.key, x.spent])).toEqual([["Abraão", 15]]));
  it("vira o ano", () => expect([shiftMonth("2027-01", -1), shiftMonth("2026-12", 1)]).toEqual(["2026-12", "2027-01"]));
});
