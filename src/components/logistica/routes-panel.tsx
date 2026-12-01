/**
 * Logística › Fretes do dia (01/12, a pedido): junta numa lista os fretes dos caminhões/pickups programados na aba
 * Transporte (vehicle_schedules) e as demandas da Logística do dia (nossas e de clientes/terceiros), com distância,
 * tempo estimado (ida e volta + carga/descarga) e horário previsto; à direita, o mapa com as rotas a partir da base.
 * Fretes novos e de terceiros entram pelo "Nova demanda" (mesma página). Trajeto do mapa = rota pelas ruas do OSRM público
 * (gratuito, sem chave) quando responde; senão linha reta e km do cadastro (ou reta × 1,25). Fundo do mapa = OpenStreetMap.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Truck } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CARRIER_LABEL, isOwn } from "@/lib/logistics";
import { addDays, todayISO } from "./agenda";
import { LOG_KEY, useLogData } from "./use-log-data";
import { useSavePlaceAddress } from "./industry-places";

const SPEED_KMH = 55, STOP_MIN = 45, DEFAULT_START = 7 * 60;
const COLORS = ["#111827", "#2563eb", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#4b5563"];
type Pt = { lat: number; lon: number };
type Stop = { name: string; pt: Pt | null; km: number | null; clientId?: string | null; placeId?: string | null };
type Route = { key: string; source: "transporte" | "logistica"; label: string; sub: string; driver: string | null; start: number; stops: Stop[]; color: string; external?: boolean; origin: Pt | null; originName: string };

const hav = (a: Pt, b: Pt) => {
  const r = (x: number) => (x * Math.PI) / 180, R = 6371;
  const d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(d));
};
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
const toMin = (t: string | null | undefined) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };

/** Distância de ida até a última parada (soma dos trechos) e tempo total ida + volta + paradas. */
export function routePlan(base: Pt | null, stops: Stop[]) {
  let km = 0, prev: Pt | null = base;
  for (const s of stops) {
    if (s.km != null && s.km > 0 && prev === base) km += s.km;
    else if (prev && s.pt) km += hav(prev, s.pt) * 1.25;
    else if (s.km != null) km += s.km;
    if (s.pt) prev = s.pt;
  }
  const back = prev && base && prev !== base ? hav(prev, base) * 1.25 : km;
  const total = km + (stops.length ? back : 0);
  const minutes = (total / SPEED_KMH) * 60 + stops.length * STOP_MIN;
  return { km: Math.round(km), totalKm: Math.round(total), minutes: Math.round(minutes) };
}

function useDayRoutes(date: string) {
  const { base, demands } = useLogData();
  const sched = useQuery({
    queryKey: [...LOG_KEY, "routes", date],
    queryFn: async () => {
      const [rows, cl, ind] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("vehicle_schedules").select("id, vehicle_id, client_id, extra_client_ids, external_place, extra_places, adm_place, km, extra_km, driver_id, is_maintenance, vehicles(plate, model, type, assign_by_work, base_client_id)")
          .eq("schedule_date", date).order("id").range(a, b)),
        supabase.from("clients").select("id, name, lat, lon, distance_km"),
        supabase.from("industry_customers").select("*"),
      ]);
      return { rows, clients: cl.data ?? [], industry: ind.data ?? [] };
    },
  });
  return useMemo(() => {
    const s = sched.data, b = base.data;
    if (!s || !b) return { routes: [] as Route[], base: null as Pt | null, loading: true };
    const clients = new Map(s.clients.map((c: any) => [c.id, c]));
    const adm = s.clients.find((c: any) => /^adm$/i.test(String(c.name).trim()) && c.lat != null) ?? s.clients.find((c: any) => /industria/i.test(String(c.name)) && c.lat != null);
    const basePt: Pt | null = adm ? { lat: Number(adm.lat), lon: Number(adm.lon) } : null;
    const indBy = new Map(s.industry.map((x: any) => [String(x.name).toUpperCase(), x]));
    // Local onde o veículo fica (vehicles.base_client_id); sem ele, a base (ADM).
    const originOf = (baseClientId: string | null | undefined) => {
      const c: any = baseClientId ? clients.get(baseClientId) : null;
      return c?.lat != null ? { pt: { lat: Number(c.lat), lon: Number(c.lon) } as Pt, name: c.name as string, id: c.id as string } : { pt: basePt, name: "AB5 (base)", id: adm?.id ?? null };
    };
    const drivers = new Map((b.drivers ?? []).map((d) => [d.id, d.full_name]));
    const clientStop = (id: string | null | undefined, place?: string | null, km?: number | null): Stop | null => {
      const c: any = id ? clients.get(id) : null;
      if (!c && !place) return null;
      const ind: any = place ? indBy.get(place.toUpperCase()) : null;
      const name = place ? place : c?.name ?? "—";
      const pt = ind ? (ind.lat != null ? { lat: Number(ind.lat), lon: Number(ind.lon) } : null) : !place && c?.lat != null ? { lat: Number(c.lat), lon: Number(c.lon) } : null;
      const k = km ?? (ind ? Number(ind.km_one_way) || null : place ? null : c?.distance_km != null ? Number(c.distance_km) : null);
      return { name, pt, km: k, clientId: place ? null : c?.id ?? null, placeId: ind?.id ?? null };
    };
    const sameSpot = (x: Stop, o: { pt: Pt | null; id: string | null }) =>
      (!!x.clientId && x.clientId === o.id) || (!!x.pt && !!o.pt && Math.abs(x.pt.lat - o.pt.lat) < 1e-4 && Math.abs(x.pt.lon - o.pt.lon) < 1e-4);
    const routes: Route[] = [];
    let ci = 0;
    for (const r of s.rows) {
      const v = r.vehicles;
      const truck = v?.assign_by_work || /caminh|pickup/i.test(String(v?.type ?? ""));
      if (!truck || r.is_maintenance) continue;
      const stops: Stop[] = [];
      const first = clientStop(r.client_id, r.external_place ?? r.adm_place, r.km != null ? Number(r.km) : null);
      if (first) stops.push(first);
      (r.extra_client_ids ?? []).forEach((id: string, i: number) => {
        const x = clientStop(id, r.extra_places?.[i] ?? null, null); if (x) stops.push(x);
      });
      const o = originOf(v?.base_client_id);
      const away = stops.filter((x) => !sameSpot(x, o));
      if (!away.length) continue; // frete no próprio local do veículo: não entra na Logística
      routes.push({ key: `t:${r.id}`, source: "transporte", label: `${v?.model ?? v?.type ?? "Caminhão"} · ${v?.plate ?? ""}`, sub: "Transporte",
        driver: r.driver_id ? drivers.get(r.driver_id) ?? null : null, start: DEFAULT_START, stops: away, color: COLORS[ci++ % COLORS.length]!, origin: o.pt, originName: o.name });
    }
    const addr = new Map((b.addresses ?? []).map((a) => [a.id, a]));
    const addrStop = (id: string | null, clientId: string | null): Stop | null => {
      const a: any = id ? addr.get(id) : null;
      if (a) return clientStop(a.client_id ?? clientId, a.client_id ? null : `${a.name}${a.city ? ` (${a.city})` : ""}`, null) ?? { name: a.name, pt: null, km: null };
      return clientStop(clientId, null, null);
    };
    for (const d of (demands.data ?? []).filter((x) => x.scheduled_date === date && x.status !== "cancelada")) {
      const own = isOwn(d);
      const veh = own ? (b.vehicles ?? []).find((v) => v.id === d.vehicle_id) : null;
      const o = own ? originOf((veh as any)?.base_client_id) : { pt: basePt, name: "AB5 (base)", id: adm?.id ?? null };
      const stops = [addrStop(d.origin_id, null), addrStop(d.dest_id, d.client_id)].filter((x): x is Stop => !!x && (!!x.pt || x.km != null || !!x.name)).filter((x) => !sameSpot(x, o));
      if (!stops.length) continue; // demanda no mesmo local onde o veículo fica: não aparece
      routes.push({ origin: o.pt, originName: o.name, key: `d:${d.id}`, source: "logistica", label: d.title, external: !own,
        sub: own ? `Logística · ${veh?.plate ?? "sem veículo"}` : `${CARRIER_LABEL[d.carrier ?? "cliente"]}${d.carrier_plate ? ` · ${d.carrier_plate}` : ""}`,
        driver: own ? (d.driver_id ? drivers.get(d.driver_id) ?? null : null) : d.carrier_driver || d.carrier_name || null,
        start: toMin(d.departure_time) ?? DEFAULT_START, stops, color: own ? COLORS[ci++ % COLORS.length]! : "#7c3aed" });
    }
    return { routes, base: basePt, loading: false };
  }, [sched.data, base.data, demands.data, date]);
}

/** Trajeto pelas ruas no OSRM público (gratuito, sem chave): base → paradas → base. Guardado por sessão. */
type RoadRoute = { coords: [number, number][]; km: number; minutes: number };
const roadCache = new Map<string, RoadRoute | null>();
async function fetchRoad(points: Pt[]): Promise<RoadRoute | null> {
  if (points.length < 2) return null;
  const key = points.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
  if (roadCache.has(key)) return roadCache.get(key)!;
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${key}?overview=full&geometries=geojson`);
    const j = await res.json();
    const r = j?.routes?.[0];
    const out: RoadRoute | null = r ? { coords: r.geometry.coordinates.map(([lon, lat]: [number, number]) => [lat, lon]), km: r.distance / 1000, minutes: r.duration / 60 } : null;
    roadCache.set(key, out);
    return out;
  } catch { roadCache.set(key, null); return null; }
}
/** Pontos da rota no mapa: base → paradas com coordenada → base. */
const routePoints = (_base: Pt | null, r: Route) => {
  const pts = r.stops.map((s) => s.pt).filter((x): x is Pt => !!x);
  return r.origin && pts.length ? [r.origin, ...pts, r.origin] : pts;
};
function useRoads(base: Pt | null, routes: Route[]) {
  const [roads, setRoads] = useState<Record<string, RoadRoute | null>>({});
  useEffect(() => {
    let alive = true;
    void (async () => {
      for (const r of routes) {
        const pts = routePoints(base, r);
        if (pts.length < 2) continue;
        const road = await fetchRoad(pts);
        if (!alive) return;
        setRoads((m) => ({ ...m, [r.key]: road }));
      }
    })();
    return () => { alive = false; };
  }, [base, routes]);
  return roads;
}

function RoutesMap({ base, routes, focus, roads }: { base: Pt | null; routes: Route[]; focus: string | null; roads: Record<string, RoadRoute | null> }) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void import("leaflet").then((mod) => {
      const L = (mod as any).default ?? mod;
      if (!alive || !el.current || mapRef.current) return;
      const map = L.map(el.current, { zoomControl: true, attributionControl: false }).setView(base ? [base.lat, base.lon] : [-22.3, -46.97], 8);
      // OpenStreetMap: gratuito, sem chave (crédito obrigatório no canto).
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      L.control.attribution({ prefix: false }).addAttribution("© OpenStreetMap · rotas OSRM").addTo(map);
      mapRef.current = { L, map };
      layerRef.current = L.layerGroup().addTo(map);
      setReady(true);
    });
    return () => { alive = false; mapRef.current?.map.remove(); mapRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const { L, map } = mapRef.current;
    const g = layerRef.current; g.clearLayers();
    const bounds: [number, number][] = [];
    if (base) {
      L.circleMarker([base.lat, base.lon], { radius: 8, color: "#111827", weight: 3, fillColor: "#fff", fillOpacity: 1 }).bindTooltip("AB5 (base)").addTo(g);
      bounds.push([base.lat, base.lon]);
    }
    for (const r of routes) {
      const pts = r.stops.filter((s) => s.pt).map((s) => [s.pt!.lat, s.pt!.lon] as [number, number]);
      if (!pts.length) continue;
      const dim = focus && focus !== r.key;
      const road = roads[r.key];
      const line = road?.coords?.length ? road.coords : r.origin ? [[r.origin.lat, r.origin.lon], ...pts] : pts;
      if (r.origin && (!base || r.origin.lat !== base.lat || r.origin.lon !== base.lon)) L.circleMarker([r.origin.lat, r.origin.lon], { radius: 7, color: r.color, weight: 3, fillColor: "#fff", fillOpacity: 1 }).bindTooltip(`${r.originName} (saída)`).addTo(g);
      L.polyline(line, { color: r.color, weight: focus === r.key ? 5 : 3, opacity: dim ? 0.15 : 0.85, dashArray: r.external ? "6 6" : undefined }).addTo(g);
      r.stops.forEach((s) => s.pt && L.circleMarker([s.pt.lat, s.pt.lon], { radius: 6, color: r.color, weight: 2, fillColor: r.color, fillOpacity: dim ? 0.15 : 0.9 }).bindTooltip(`${s.name} · ${r.label}`).addTo(g));
      if (!dim) bounds.push(...(road?.coords?.length ? road.coords : pts));
    }
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 11 });
    else if (bounds.length === 1) map.setView(bounds[0], 9);
  }, [ready, routes, base, focus, roads]);
  return <div ref={el} className="h-[calc(100dvh-13rem)] min-h-[22rem] w-full rounded-lg border border-border" />;
}

export function RoutesPanel() {
  const [date, setDate] = useState(todayISO);
  const [focus, setFocus] = useState<string | null>(null);
  const { routes, base, loading } = useDayRoutes(date);
  const roads = useRoads(base, routes);
  // Com o trajeto pelas ruas, km e tempo vêm dele (ida e volta + paradas); senão, a estimativa.
  const plans = routes.map((r) => {
    const est = routePlan(r.origin, r.stops);
    const road = roads[r.key];
    if (!road) return { r, p: est, road: false };
    const minutes = Math.round(road.minutes + r.stops.length * STOP_MIN);
    return { r, p: { km: Math.round(road.km / 2), totalKm: Math.round(road.km), minutes }, road: true };
  });
  const totalKm = plans.reduce((a, x) => a + (x.r.external ? 0 : x.p.totalKm), 0);
  return (
    <div className="panel space-y-3 p-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Truck className="h-4 w-4" /> Fretes do dia</h2>
          <p className="text-xs text-muted-foreground">Caminhões e pickups da Transporte + demandas da Logística (nossas, de clientes e de terceiros). Km e tempo pelo trajeto nas ruas (OSRM) quando disponível, senão estimados a {SPEED_KMH} km/h; + {STOP_MIN} min por parada; saída às 07:00 quando não informada.</p>
        </div>
        <div className="flex items-end gap-1">
          <Button variant="outline" size="icon" aria-label="Dia anterior" onClick={() => setDate(addDays(date, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <div className="space-y-1"><p className="text-xs font-medium">Dia</p><Input type="date" className="w-40" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
          <Button variant="outline" size="icon" aria-label="Próximo dia" onClick={() => setDate(addDays(date, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="max-h-[calc(100dvh-13rem)] space-y-2 overflow-y-auto pr-1">
          {loading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {!loading && !routes.length && <p className="text-sm text-muted-foreground">Nenhum frete neste dia. Inclua pela Nova demanda ou programe o caminhão na Transporte.</p>}
          {!loading && routes.length > 0 && <p className="text-xs text-muted-foreground">{routes.length} frete(s) · {totalKm.toLocaleString("pt-BR")} km nossos (ida e volta)</p>}
          {plans.map(({ r, p, road }) => (
            <div key={r.key} role="button" tabIndex={0} onClick={() => setFocus(focus === r.key ? null : r.key)}
              onKeyDown={(e) => { if (e.key === "Enter") setFocus(focus === r.key ? null : r.key); }}
              className={cn("w-full cursor-pointer rounded-lg border p-2.5 text-left text-xs transition-colors", focus === r.key ? "border-foreground bg-muted" : "border-border hover:bg-muted/50")}>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{r.sub}</span>
              </div>
              <p className="mt-1 truncate text-muted-foreground">{[r.originName, ...r.stops.map((s) => s.name)].join(" → ")}{r.driver ? ` · ${r.driver.split(" ").slice(0, 2).join(" ")}` : ""}</p>
              <p className="mt-1 tabular-nums">
                {p.km ? `${p.km} km de ida${road ? " (pelas ruas)" : " (estimado)"}` : "km não informado"} · saída {hhmm(r.start)} · chega ~{hhmm(r.start + (p.minutes - r.stops.length * STOP_MIN) / 2)} · volta ~{hhmm(r.start + p.minutes)}
              </p>
              {r.stops.filter((x) => x.placeId && !x.pt).map((x) => <PlaceAddress key={x.placeId!} id={x.placeId!} name={x.name} />)}
            </div>
          ))}
        </div>
        <RoutesMap base={base} routes={routes} focus={focus} roads={roads} />
      </div>
    </div>
  );
}

/** Parada da Indústria sem endereço: campo para informar e localizar (OpenStreetMap), direto no frete. */
function PlaceAddress({ id, name }: { id: string; name: string }) {
  const save = useSavePlaceAddress();
  const [v, setV] = useState("");
  return (
    <div className="mt-2 flex gap-1" onClick={(e) => e.stopPropagation()}>
      <Input className="h-7 text-xs" placeholder={`Endereço de ${name} (rua, nº, cidade)`} value={v} onChange={(e) => setV(e.target.value)} />
      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!v.trim() || save.isPending} onClick={() => save.mutate({ id, address: v.trim() })}>{save.isPending ? "Localizando…" : "Localizar"}</Button>
    </div>
  );
}
