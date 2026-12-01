import { describe, expect, it, vi } from "vitest";
vi.mock("leaflet/dist/leaflet.css", () => ({}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { routePlan } from "./routes-panel";

describe("routePlan", () => {
  const base = { lat: -22.3, lon: -46.97 };
  it("usa o km cadastrado na primeira parada e volta pelo mesmo caminho", () => {
    const p = routePlan(base, [{ name: "Cliente", pt: null, km: 110 }]);
    expect(p.km).toBe(110);
    expect(p.totalKm).toBe(220);
    expect(p.minutes).toBe(Math.round((220 / 55) * 60 + 45));
  });
  it("sem km usa a reta × 1,25", () => {
    const p = routePlan(base, [{ name: "X", pt: { lat: -22.3, lon: -46.0 }, km: null }]);
    expect(p.km).toBeGreaterThan(100);
    expect(Math.abs(p.totalKm - p.km * 2)).toBeLessThanOrEqual(1);
  });
  it("sem paradas não soma nada", () => expect(routePlan(base, []).totalKm).toBe(0));
});
