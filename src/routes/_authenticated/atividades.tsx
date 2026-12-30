import { plannedHours } from "@/lib/labor-cost";
import { FitScreen } from "@/components/overview/fit-screen";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { laborSplit } from "@/lib/hub-labor";
import { FIN_TAX } from "@/lib/finance-data";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { countsAsPatio, fetchPatioExclusions } from "@/lib/patio-busy";
import { useAccess } from "@/hooks/use-access";
import { MoneyGuard } from "@/components/money-guard";
import { MENU_GROUPS } from "@/lib/menu";
import { useWorkScope } from "@/hooks/use-work-scope";
import { Big, Donut, HoverBars, LineArea, MultiLine, OverviewCard, type LineSeries } from "@/components/overview/charts";
import { RdoTiles, type TileCol } from "@/components/overview/rdo-tiles";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/count-up";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { isInternalClient } from "@/lib/fleet-budget";
import { KM_RATE } from "@/lib/results-engine";
import { RATE_HISTORY_EMBED, rateOn } from "@/lib/rate-history";

// Mapa (Leaflet/animação) carregado à parte: os outros quadros não esperam por ele.
const ClientsMap = lazy(() => import("@/components/overview/clients-map").then((m) => ({ default: m.ClientsMap })));

/** Cadastros que não mudam com o filtro: lidos uma vez e guardados (trocar o período não relê). */
const STATIC = 5 * 60_000;
type PeriodData = { allocs: any[]; wf: any[]; rdos: any[]; costs: any[]; km: Map<string, number> };
/** Dados do período numa só chamada (função overview_period_data, migração 0188), no formato que a tela já usava. */
async function loadPeriod(from: string, to: string): Promise<PeriodData> {
  const { data, error } = await (supabase.rpc as any)("overview_period_data", { _from: from, _to: to });
  if (error) throw error;
  const r = (data ?? {}) as { allocs?: any[]; wf?: any[]; rdos?: any[]; costs?: any[]; km?: any[] };
  return {
    allocs: (r.allocs ?? []).map(([dt, work_id, collaborator_id]) => ({ work_id, collaborator_id, daily_schedules: { schedule_date: dt } })),
    wf: (r.wf ?? []).map(([collaborator_id, work_id, report_date, worked_hours]) => ({ collaborator_id, work_id, report_date, worked_hours })),
    rdos: (r.rdos ?? []).map(([report_date, work_id, client_id, fin]) => ({ report_date, work_id, client_id, status: fin ? "finalized" : "draft" })),
    costs: (r.costs ?? []).map(([entry_date, work_id, category, amount]) => ({ entry_date, work_id, category, amount })),
    km: new Map((r.km ?? []).map(([dt, km]) => [String(dt), Number(km) || 0])),
  };
}
const periodKey = (from: string, to: string) => ["overview", "atividades-period", from, to];
const EXP_SERIES: LineSeries[] = [
  { key: "mo", label: "Mão de obra", stroke: "stroke-foreground", width: 2, area: true },
  { key: "tr", label: "Transporte", stroke: "stroke-muted-foreground", dash: "3 2" },
  { key: "mat", label: "Materiais + ferramentas", stroke: "stroke-destructive", width: 1.5 },
];

export const Route = createFileRoute("/_authenticated/atividades")({
  pendingComponent: DashboardSkeleton,
  head: () => ({
    meta: [
      { title: "Atividades | AB5 Hub" },
      { name: "description", content: "Visão geral de faturamento, margem, RDOs e clientes no mapa." },
      { property: "og:title", content: "Atividades | AB5 Hub" },
      { property: "og:description", content: "Visão geral de faturamento, margem, RDOs e clientes no mapa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AtividadesOverview,
});

/** Último mês lido do histórico (planilha de antes do sistema); daí em diante valem os lançamentos do sistema. */
const HIST_END = "2026-08";
type HistRow = { ym: string; client: string; fat: number; mo: number; mat: number; andaimes: number; ferr: number; transp: number };
const normName = (s: string) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
type Period = "mes" | "anterior" | "ano" | "ano_anterior";
const PERIODS: { key: Period; label: string }[] = [
  { key: "mes", label: "Mês atual" }, { key: "anterior", label: "Mês anterior" }, { key: "ano", label: "Este ano" }, { key: "ano_anterior", label: "Ano anterior" },
];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const pad = (n: number) => String(n).padStart(2, "0");
const ymOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const isoOf = (d: Date) => `${ymOf(d)}-${pad(d.getDate())}`;
const monthLabel = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]!;

/** Período do filtro: dias (mês) ou meses (ano), mais o período anterior equivalente para comparação. */
function periodOf(p: Period, today: Date) {
  const y = today.getFullYear(), m = today.getMonth();
  const todayIso = isoOf(today);
  if (p === "mes" || p === "anterior") {
    const first = p === "mes" ? new Date(y, m, 1) : new Date(y, m - 1, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const end = isoOf(last) < todayIso ? isoOf(last) : todayIso;
    const days: string[] = [];
    for (let d = 1; d <= last.getDate(); d++) { const iso = `${ymOf(first)}-${pad(d)}`; if (iso <= end) days.push(iso); }
    const pf = new Date(first.getFullYear(), first.getMonth() - 1, 1);
    return { unit: "day" as const, from: isoOf(first), to: end, buckets: days, yms: [ymOf(first)], prevFrom: isoOf(pf), prevTo: isoOf(new Date(pf.getFullYear(), pf.getMonth(), Math.min(today.getDate(), 31))) };
  }
  const yy = p === "ano" ? y : y - 1;
  const lastM = p === "ano" ? m : 11;
  const yms = Array.from({ length: lastM + 1 }, (_, i) => `${yy}-${pad(i + 1)}`);
  const to = p === "ano" ? todayIso : `${yy}-12-31`;
  return { unit: "month" as const, from: `${yy}-01-01`, to, buckets: yms, yms, prevFrom: `${yy - 1}-01-01`, prevTo: `${yy - 1}${to.slice(4)}` };
}

/** Visão geral do módulo Atividades: cada cartão resume uma página e leva até ela. */
function AtividadesOverview() {
  const { canAccess, loading } = useAccess();
  const nav = useNavigate();
  // Todos do módulo Atividades veem o dashboard inteiro; valores em R$ só para coordenador (MoneyGuard).
  const allowed = (MENU_GROUPS.find((g) => g.overview === "/atividades")?.items ?? []).some((i) => canAccess(i.url));
  useEffect(() => { if (!loading && !allowed) nav({ to: "/dashboard", replace: true }); }, [loading, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <DashboardSkeleton />;
  if (!allowed) return null;
  return <><MoneyGuard /><HubOverview /></>;
}

function HubOverview() {
  const scope = useWorkScope();
  const [period, setPeriod] = useState<Period>("mes");
  const today = new Date();
  const P = useMemo(() => periodOf(period, today), [period, isoOf(today)]); // eslint-disable-line react-hooks/exhaustive-deps

  const qc = useQueryClient();
  // Serviços com andamento lançado em 100% (30/12): contam como concluídos no quadro "Clientes atendidos".
  const doneQ = useQuery({ queryKey: ["overview", "works-100"], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("work_progress").select("work_id, month").gte("percent", 100).order("id").range(a, b)) });
  const worksQ = useQuery({ queryKey: ["overview", "works"], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("works").select("id, name, client_id, status, active, order_value, orders, clients(name)").order("id").range(a, b)) });
  const billingQ = useQuery({ queryKey: ["overview", "billing"], staleTime: 2 * 60_000, queryFn: () => fetchAll<any>((a, b) => supabase.from("work_entries").select("work_id, entry_date, amount").eq("category", "faturamento").eq("sync_cancelled", false).order("id").range(a, b)) });
  const peopleQ = useQuery({ queryKey: ["overview", "people-rates"], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("collaborators").select(`id, salary, contract_type, ${RATE_HISTORY_EMBED}`).order("id").range(a, b)) });
  const holQ = useQuery({ queryKey: ["overview", "holidays"], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("holidays").select("id, date").order("id").range(a, b)) });
  const periodQ = useQuery({
    queryKey: periodKey(P.from, P.to), placeholderData: keepPreviousData,
    staleTime: 2 * 60_000, refetchInterval: 5 * 60_000,
    queryFn: () => loadPeriod(P.from, P.to),
  });
  // Os outros filtros já ficam carregados (em segundo plano, depois do atual) para a troca ser imediata.
  const prefetch = (p: Period) => { const x = periodOf(p, today); void qc.prefetchQuery({ queryKey: periodKey(x.from, x.to), queryFn: () => loadPeriod(x.from, x.to), staleTime: 2 * 60_000 }); };
  useEffect(() => {
    if (!periodQ.data || periodQ.isPlaceholderData) return;
    const t = window.setTimeout(() => PERIODS.forEach((p) => p.key !== period && prefetch(p.key)), 600);
    return () => window.clearTimeout(t);
  }, [!!periodQ.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Integração/treinamento no dia: não conta como Pátio.
  const patioExQ = useQuery({ queryKey: ["overview", "patio-ex", P.from, P.to], staleTime: 60_000, placeholderData: keepPreviousData, queryFn: () => fetchPatioExclusions(P.from, P.to) });
  const q = { data: worksQ.data && billingQ.data && peopleQ.data && holQ.data && periodQ.data
    ? { works: worksQ.data, billing: billingQ.data, people: peopleQ.data, hol: holQ.data, ...periodQ.data } : undefined };

  // Histórico de antes do sistema (planilha DADOS FINANCEIRO SERVIÇOS, só consulta): faturado e despesas por mês e cliente.
  const histQ = useQuery({ queryKey: ["overview", "finance-history"], staleTime: STATIC, queryFn: async () => (await supabase.from("finance_history" as never).select("ym, client, fat, mo, mat, andaimes, ferr, transp")).data as unknown as HistRow[] ?? [] });
  const clientsQ = useQuery({ queryKey: ["overview", "clients"], staleTime: STATIC, queryFn: async () => (await supabase.from("clients").select("id, name").eq("active", true)).data ?? [] });
  // Notas de abastecimento (Frota): custo real de transporte por dia. Desde 11/2026 cada nota vem rateada por cliente (allocation.parts).
  // Quem não vê as notas (sem acesso a Frota) recebe lista vazia, e o transporte volta à estimativa km × R$ 1,35.
  const fuelQ = useQuery({ queryKey: ["overview", "fuel-notes", P.prevFrom.slice(0, 4)], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("fleet_fuel_notes").select("issued_at, issued_on_fix, total, parts:allocation->parts").gte("issued_at", `${Number(P.prevFrom.slice(0, 4)) - 1}-12-01`).order("id").range(a, b)) });
  const mapQ = useQuery({ queryKey: ["clients-map"], staleTime: 10 * 60_000, queryFn: async () => (await supabase.from("clients").select("id, name, city, lat, lon").not("lat", "is", null)).data ?? [] });

  // Cliente escolhido no mapa: todos os quadros passam a contar só ele (o mapa continua com todos).
  const [selClient, setSelClient] = useState<string | null>(null);
  const build = (sel: string | null) => {
    if (!q.data || !scope.ready) return null;
    const works = q.data.works.filter((w) => scope.allowWork(w) && (!sel || w.client_id === sel));
    const workBy = new Map(works.map((w) => [w.id, w]));
    const billing = q.data.billing.filter((e) => workBy.has(e.work_id));
    const keyOf = (iso: string) => (P.unit === "day" ? iso.slice(0, 10) : iso.slice(0, 7));
    // Faturado no período e no período anterior equivalente
    // Serviços atendidos no período: com faturamento, escalação ou RDO (internos fora no quadro).
    const servedWorks = new Set<string>();
    let cur = 0, prev = 0;
    const byBucket = new Map(P.buckets.map((b) => [b, 0]));
    const byClient = new Map<string, number>(), byClientId = new Map<string, number>();
    // Meses até HIST_END vêm só do histórico (os lançamentos manuais desses meses repetiriam a planilha).
    const clientIdByName = new Map((clientsQ.data ?? []).map((c: any) => [normName(c.name), c.id as string]));
    const hist = (histQ.data ?? []).filter((h) => {
      if (!scope.scoped && !sel) return true;
      const id = clientIdByName.get(normName(h.client));
      if (sel) return id === sel;
      return !!id && scope.allowClient(id);
    });
    for (const h of hist) {
      if (h.ym > HIST_END) continue;
      const dt = `${h.ym}-01`, v = Number(h.fat) || 0;
      if (!v) continue;
      if (dt >= P.from.slice(0, 7) + "-01" && dt <= P.to) {
        cur += v;
        const k = P.unit === "day" ? dt : h.ym; if (byBucket.has(k)) byBucket.set(k, byBucket.get(k)! + v);
        byClient.set(h.client, (byClient.get(h.client) ?? 0) + v);
        const cid = clientIdByName.get(normName(h.client)); if (cid) byClientId.set(cid, (byClientId.get(cid) ?? 0) + v);
      } else if (dt >= P.prevFrom.slice(0, 7) + "-01" && dt <= P.prevTo) prev += v;
    }
    for (const e of billing) {
      const dt = String(e.entry_date).slice(0, 10), v = Number(e.amount ?? 0);
      if (dt.slice(0, 7) <= HIST_END) continue;
      if (dt >= P.from && dt <= P.to) {
        cur += v; servedWorks.add(e.work_id);
        const k = keyOf(dt); if (byBucket.has(k)) byBucket.set(k, byBucket.get(k)! + v);
        const w = workBy.get(e.work_id);
        const n = w?.clients?.name ?? "—"; byClient.set(n, (byClient.get(n) ?? 0) + v);
        if (w?.client_id) byClientId.set(w.client_id, (byClientId.get(w.client_id) ?? 0) + v);
      } else if (dt >= P.prevFrom && dt <= P.prevTo) prev += v;
    }
    // Saldo a faturar no fim do período: pedidos com data até o fim do período (sem data = sempre) menos o faturado até essa data.
    const active = works.filter((w) => w.active && w.status !== "cancelled" && w.status !== "completed");
    const billedUntil = new Map<string, number>();
    for (const e of billing) if (String(e.entry_date).slice(0, 10) <= P.to) billedUntil.set(e.work_id, (billedUntil.get(e.work_id) ?? 0) + Number(e.amount ?? 0));
    const orderedUntil = (w: any) => {
      const list = Array.isArray(w.orders) ? (w.orders as { value?: unknown; date?: unknown }[]) : [];
      if (!list.length) return Number(w.order_value ?? 0);
      return list.reduce((a, o) => a + (!o?.date || String(o.date).slice(0, 10) <= P.to ? Number(o?.value) || 0 : 0), 0);
    };
    let ordered = 0, openBalance = 0;
    for (const w of active) { const o = orderedUntil(w); if (o > 0) { ordered += o; openBalance += Math.max(0, o - (billedUntil.get(w.id) ?? 0)); } }
    const top = [...byClient.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, value]) => ({ label, value }));
    const topTotal = [...byClient.values()].reduce((a, v) => a + v, 0);

    // RDOs: clientes com atividade (MO escalada) no mês = índice máximo; preenchido = clientes com RDO no dia (ou média por dia útil no mês).
    const clientOf = (wid: string) => { const w = workBy.get(wid); return w && w.client_id && !/^(adm|comercial)$/i.test(String(w.clients?.name ?? "").trim()) ? w.client_id as string : null; };
    const activeIds = new Set<string>(byClientId.keys());
    const activeByMonth = new Map<string, Set<string>>(), activeByDay = new Map<string, Set<string>>();
    for (const a of q.data.allocs) {
      const c = clientOf(a.work_id); if (!c) continue;
      const dt = String(a.daily_schedules?.schedule_date ?? "").slice(0, 10); if (!dt) continue;
      const m = dt.slice(0, 7);
      (activeByMonth.get(m) ?? activeByMonth.set(m, new Set()).get(m)!).add(c);
      (activeByDay.get(dt) ?? activeByDay.set(dt, new Set()).get(dt)!).add(c);
      if (dt >= P.from && dt <= P.to) activeIds.add(c);
    }
    // Serviços com alocação e pessoas escaladas por dia (ou mês).
    const svcBy = new Map<string, Set<string>>(P.buckets.map((b) => [b, new Set<string>()]));
    const pplBy = new Map<string, number>(P.buckets.map((b) => [b, 0]));
    const svcAll = new Set<string>(), daysBy = new Map<string, Set<string>>();
    const isPatio = (wid: string) => (workBy.get(wid)?.clients?.name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim() === "PATIO";
    const patioBy = new Map<string, Set<string>>(P.buckets.map((b) => [b, new Set<string>()])), patioAll = new Set<string>();
    for (const a of q.data.allocs) {
      if (a.collaborator_id && workBy.has(a.work_id) && isPatio(a.work_id)) {
        const dt0 = String(a.daily_schedules?.schedule_date ?? "").slice(0, 10), k0 = keyOf(dt0);
        if (patioBy.has(k0) && countsAsPatio(patioExQ.data, dt0, a.collaborator_id)) { patioBy.get(k0)!.add(a.collaborator_id); patioAll.add(a.collaborator_id); }
      }
      if (!workBy.has(a.work_id)) continue;
      const dt = String(a.daily_schedules?.schedule_date ?? "").slice(0, 10); if (!dt) continue;
      const k = keyOf(dt); if (!svcBy.has(k)) continue;
      svcBy.get(k)!.add(a.work_id); svcAll.add(a.work_id); servedWorks.add(a.work_id); pplBy.set(k, pplBy.get(k)! + 1);
      (daysBy.get(k) ?? daysBy.set(k, new Set()).get(k)!).add(dt);
    }
    const bLabel = (b: string) => (P.unit === "day" ? `${b.slice(8, 10)}/${b.slice(5, 7)}` : `${monthLabel(b)}/${b.slice(2, 4)}`);
    const svcSeries = P.buckets.map((b) => ({ label: bLabel(b), value: svcBy.get(b)!.size }));
    const pplSeries = P.buckets.map((b) => ({ label: bLabel(b), tip: P.unit === "day" ? bLabel(b) : `${bLabel(b)} (média por dia)`, value: Math.round(pplBy.get(b)! / Math.max(1, daysBy.get(b)?.size ?? 1)) }));
    const rdoDay = new Map<string, Map<string, boolean>>(); // dia → cliente → finalizado?
    for (const r of q.data.rdos) { const dt0 = String(r.report_date).slice(0, 10); if (r.work_id && workBy.has(r.work_id) && dt0 >= P.from && dt0 <= P.to) servedWorks.add(r.work_id); }
    for (const r of q.data.rdos) {
      const c = clientOf(r.work_id) ?? (r.client_id && scope.allowClient(r.client_id) && (!sel || r.client_id === sel) ? (r.client_id as string) : null);
      if (!c) continue;
      const dt = String(r.report_date).slice(0, 10);
      if (dt >= P.from && dt <= P.to) activeIds.add(c);
      const m = rdoDay.get(dt) ?? new Map<string, boolean>(); m.set(c, (m.get(c) ?? false) || r.status === "finalized"); rdoDay.set(dt, m);
    }
    const cols: TileCol[] = P.buckets.map((b) => {
      if (P.unit === "day") {
        const max = activeByMonth.get(b.slice(0, 7))?.size ?? 0;
        const m = rdoDay.get(b); let fin = 0, draft = 0;
        m?.forEach((f) => (f ? fin++ : draft++));
        return { key: b, label: String(Number(b.slice(8, 10))), title: `${b.slice(8, 10)}/${b.slice(5, 7)}`, max, fin, draft, expected: activeByDay.get(b)?.size ?? 0 };
      }
      const max = activeByMonth.get(b)?.size ?? 0;
      const days = [...activeByDay.keys()].filter((x) => x.startsWith(b));
      let fin = 0, draft = 0, exp = 0;
      for (const x of days) { exp += activeByDay.get(x)!.size; rdoDay.get(x)?.forEach((f) => (f ? fin++ : draft++)); }
      const n = Math.max(1, days.length);
      return { key: b, label: monthLabel(b), title: `${monthLabel(b)}/${b.slice(2, 4)}`, max, fin: Math.round(fin / n), draft: Math.round(draft / n), expected: Math.round(exp / n), totalFin: fin, totalDraft: draft, totalExpected: exp };
    });
    // RDOs por dia: mostra o mês inteiro; os dias depois de hoje entram vazios (tracejados) e não contam como esperados.
    if (P.unit === "day" && P.buckets.length) {
      const ym = P.buckets[0]!.slice(0, 7);
      const lastDay = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
      const max = activeByMonth.get(ym)?.size ?? 0;
      for (let dd = P.buckets.length + 1; dd <= lastDay; dd++) {
        const b = `${ym}-${String(dd).padStart(2, "0")}`;
        cols.push({ key: b, label: String(dd), title: `${b.slice(8, 10)}/${b.slice(5, 7)}`, max, fin: 0, draft: 0, expected: 0 });
      }
    }

    // Despesas por dia (MO das escalações + lançamentos de custo) e MO normal × HE por cliente.
    const hol = new Set<string>((q.data.hol ?? []).map((h: any) => String(h.date)));
    const person = new Map<string, any>((q.data.people ?? []).map((p: any) => [p.id, p]));
    const wfH = new Map<string, number>(), wfDay = new Map<string, number>();
    for (const r of q.data.wf ?? []) { if (r.worked_hours == null) continue; const h = Number(r.worked_hours) || 0; wfH.set(`${r.collaborator_id}|${r.work_id}|${r.report_date}`, h); wfDay.set(`${r.collaborator_id}|${r.report_date}`, (wfDay.get(`${r.collaborator_id}|${r.report_date}`) ?? 0) + h); }
    const costBy = new Map<string, number>(P.buckets.map((b) => [b, 0]));
    const moBy = new Map<string, { normal: number; extra: number }>();
    const laborBy = new Map<string, number>();
    for (const a of q.data.allocs) {
      const w = workBy.get(a.work_id); if (!w || !a.collaborator_id) continue;
      const dt = String(a.daily_schedules?.schedule_date ?? "").slice(0, 10); if (!dt) continue;
      const p = person.get(a.collaborator_id); const rate = rateOn(p, dt); if (!rate) continue;
      const h = wfH.get(`${a.collaborator_id}|${a.work_id}|${dt}`) ?? wfDay.get(`${a.collaborator_id}|${dt}`) ?? plannedHours(dt);
      const sp = laborSplit(h, rate, p?.contract_type === "pj", dt, hol);
      const k = keyOf(dt); if (costBy.has(k)) { costBy.set(k, costBy.get(k)! + sp.normal + sp.extra); laborBy.set(k, (laborBy.get(k) ?? 0) + sp.normal + sp.extra); }
      const cn = w.clients?.name ?? "—"; const m = moBy.get(cn) ?? { normal: 0, extra: 0 }; m.normal += sp.normal; m.extra += sp.extra; moBy.set(cn, m);
    }
    // Lançamentos de custo (compras/materiais, MO lançada, ferramentas…) não têm dia real (vêm no último dia do mês, competência):
    // na visão por dia são rateados igualmente pelos dias do período filtrado daquele mês — viram uma linha contínua.
    const spread = (dt: string): [string, number][] => {
      if (P.unit !== "day") { const k = keyOf(dt); return costBy.has(k) ? [[k, 1]] : []; }
      const days = P.buckets.filter((b) => b.startsWith(dt.slice(0, 7)));
      return days.map((b) => [b, 1 / days.length]);
    };
    // Materiais e ferramentas (relatório de compras, mensal) vão para os dias em que o serviço teve RDO naquele mês; sem RDO,
    // para os dias em que teve escalação; sem nenhum dos dois, rateio igual pelos dias do mês (como antes).
    const workDays = (src: { work_id: string; date: string }[]) => {
      const m = new Map<string, Set<string>>();
      for (const r of src) { if (!r.date || !P.buckets.includes(r.date)) continue; const k = `${r.work_id}|${r.date.slice(0, 7)}`; (m.get(k) ?? m.set(k, new Set()).get(k)!).add(r.date); }
      return m;
    };
    const rdoDays = workDays((q.data.rdos ?? []).map((r: any) => ({ work_id: r.work_id, date: String(r.report_date).slice(0, 10) })));
    const allocDays = workDays(q.data.allocs.map((a: any) => ({ work_id: a.work_id, date: String(a.daily_schedules?.schedule_date ?? "").slice(0, 10) })));
    const spreadCost = (e: any): [string, number][] => {
      const dt = String(e.entry_date).slice(0, 10);
      if (P.unit !== "day" || (e.category !== "materiais" && e.category !== "ferramentas")) return spread(dt);
      const k = `${e.work_id}|${dt.slice(0, 7)}`, days = rdoDays.get(k) ?? allocDays.get(k);
      return days?.size ? [...days].map((b) => [b, 1 / days.size]) : spread(dt);
    };
    for (const e of q.data.costs ?? []) { if (!workBy.has(e.work_id) || String(e.entry_date).slice(0, 7) <= HIST_END) continue; for (const [k, f] of spreadCost(e)) costBy.set(k, costBy.get(k)! + (Number(e.amount) || 0) * f); }
    // Transporte: notas de abastecimento no dia da nota. Com cliente escolhido (ou acesso só a alguns clientes) conta a parte
    // rateada para ele(s), que existe desde 11/2026. Sem acesso às notas: km rodado × R$ 1,35 (só na visão geral), como antes.
    // Pedágio e outras despesas de viagem ainda não têm registro no sistema.
    const expBy = new Map<string, { mo: number; tr: number; mat: number }>(P.buckets.map((b) => [b, { mo: 0, tr: 0, mat: 0 }]));
    const addTr = (k: string, v: number) => { if (!costBy.has(k) || !v) return; costBy.set(k, costBy.get(k)! + v); expBy.get(k)!.tr += v; };
    const fuel = fuelQ.data ?? [];
    if (fuel.length) {
      for (const n of fuel) {
        const dt = String(n.issued_on_fix ?? n.issued_at ?? "").slice(0, 10); if (!dt) continue;
        const parts = Array.isArray(n.parts) ? n.parts as { client_id?: string; value?: number }[] : null;
        const v = !sel && !scope.scoped ? Number(n.total) || 0
          : (parts ?? []).filter((x) => x.client_id && (sel ? x.client_id === sel : scope.allowClient(x.client_id))).reduce((a, x) => a + (Number(x.value) || 0), 0);
        addTr(keyOf(dt), v);
      }
    } else if (!sel) for (const [dt, km] of q.data.km) addTr(keyOf(dt.slice(0, 10)), km * KM_RATE);
    for (const h of hist) {
      if (h.ym > HIST_END || P.unit === "day") continue;
      const x = expBy.get(h.ym); if (!x) continue;
      const mo = Number(h.mo) || 0, tr = Number(h.transp) || 0, mat = (Number(h.mat) || 0) + (Number(h.ferr) || 0);
      x.mo += mo; x.tr += tr; x.mat += mat;
      costBy.set(h.ym, costBy.get(h.ym)! + mo + tr + mat + (Number(h.andaimes) || 0));
    }
    for (const e of q.data.costs ?? []) {
      if (!workBy.has(e.work_id) || String(e.entry_date).slice(0, 7) <= HIST_END) continue;
      for (const [k, f] of spreadCost(e)) {
        const x = expBy.get(k)!; const v = (Number(e.amount) || 0) * f;
        if (e.category === "mao_obra") x.mo += v; else if (e.category === "materiais" || e.category === "ferramentas") x.mat += v;
      }
    }
    // Imposto padrão (PIS/COFINS + ISS de 3%) sobre todo o faturado do dia.
    for (const b of P.buckets) costBy.set(b, costBy.get(b)! + (byBucket.get(b) ?? 0) * FIN_TAX);
    const moRows = [...moBy.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.normal + b.extra - a.normal - a.extra);
    let ind = 0;
    for (const [n, v] of byClient) if (/^industria$/i.test(n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim())) ind += v;
    return {
      expenses: P.buckets.map((b) => { const x = expBy.get(b)!; return { label: bLabel(b), values: { mo: x.mo + (laborBy.get(b) ?? 0), tr: x.tr, mat: x.mat } }; }),
      billedCost: P.buckets.map((b) => ({ label: bLabel(b), a: byBucket.get(b) ?? 0, b: costBy.get(b) ?? 0 })), moRows, ind,
      patioDays: P.buckets.map((b) => ({ key: b, label: P.unit === "day" ? String(Number(b.slice(8, 10))) : monthLabel(b), title: bLabel(b), value: patioBy.get(b)!.size })), patioCount: patioAll.size,
      servedWorks: [...servedWorks].map((id) => workBy.get(id)).filter((w: any) => w && !isInternalClient(w.clients?.name ?? "")),
      byClientId, activeIds, svcSeries, pplSeries, svcCount: svcAll.size, cur, prev, ordered, openBalance, top, topTotal, cols,
      // Barras: o mês inteiro (ou o ano inteiro), mesmo os dias/meses que ainda não chegaram.
      series: (P.unit === "day"
        ? Array.from({ length: new Date(Number(P.from.slice(0, 4)), Number(P.from.slice(5, 7)), 0).getDate() }, (_, i) => `${P.from.slice(0, 7)}-${pad(i + 1)}`)
        : Array.from({ length: 12 }, (_, i) => `${P.from.slice(0, 4)}-${pad(i + 1)}`))
        .map((b) => ({ date: b, label: P.unit === "day" ? `${b.slice(8, 10)}/${b.slice(5, 7)}` : `${monthLabel(b)}/${b.slice(2, 4)}`, a: byBucket.get(b) ?? 0 })),
      activeCount: active.length, clientCount: new Set(active.map((w) => w.client_id)).size,
      statusBars: [["Planejados", "planned"], ["Ativos", "active"], ["Pausados", "paused"], ["Concluídos", "completed"]].map(([l, s]) => ({ label: l!, value: works.filter((w) => w.status === s).length })),
    };
  };
  const deps = [worksQ.data, billingQ.data, peopleQ.data, holQ.data, periodQ.data, histQ.data, clientsQ.data, fuelQ.data, patioExQ.data, scope.ready, P];
  const dAll = useMemo(() => build(null), deps); // eslint-disable-line react-hooks/exhaustive-deps
  const dSel = useMemo(() => (selClient ? build(selClient) : null), [...deps, selClient]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = selClient && dSel ? dSel : dAll;
  const selName = selClient ? (mapQ.data ?? []).find((c: any) => c.id === selClient)?.name ?? null : null;

  // Mapa: clientes com endereço localizado (sem os internos da sede), marcador do tamanho do faturado no período.
  const mapClients = useMemo(() => (mapQ.data ?? [])
    .filter((c: any) => scope.ready && scope.allowClient(c.id) && !isInternalClient(c.name ?? ""))
    .map((c: any) => ({ id: c.id, name: c.name, city: c.city, lat: Number(c.lat), lon: Number(c.lon), billed: dAll?.byClientId.get(c.id) ?? 0, active: dAll?.activeIds.has(c.id) ?? false })),
  [mapQ.data, scope.ready, dAll]); // eslint-disable-line react-hooks/exhaustive-deps

  // Todos os quadros para quem abre o dashboard (03/12); valores borrados pelo MoneyGuard.
  const can = (_u: string) => true;
  const delta = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);
  const pLabel = PERIODS.find((x) => x.key === period)!.label.toLowerCase();

  return (
    <FitScreen>
    <div className={cn("flex flex-col gap-3 transition-opacity duration-300 lg:h-full", periodQ.isPlaceholderData && "opacity-70")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-xl font-semibold tracking-tight">Atividades</h1>
          {selName
            ? <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs text-background">Só {selName}</span>
            : <p className="hidden text-xs text-muted-foreground md:block">Clique em um quadro para abrir a página.</p>}
        </div>
        <div className="flex rounded-full border bg-muted/40 p-0.5 text-xs">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" onClick={() => setPeriod(p.key)} onMouseEnter={() => prefetch(p.key)}
              className={cn("rounded-full px-3 py-1 transition-colors duration-300", period === p.key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!d ? (
        <DashboardSkeleton />
      ) : (
        <>
          <div className="grid shrink-0 gap-3 md:grid-cols-2 lg:grid-cols-4">
            {can("/obras/resultado") && (
              <OverviewCard dark title={`Faturado — ${pLabel}`} to="/obras/resultado" linkLabel="Ver Resultados" hint="Notas lançadas nos serviços no período, comparadas ao período anterior equivalente">
                <Big dark value={brl(d.cur)} delta={delta(d.cur, d.prev)} />
                <div className="mt-3"><HoverBars dark data={d.series.map((s) => ({ date: s.date, label: s.label, value: s.a }))} format={brl} /></div>
              </OverviewCard>
            )}
            {can("/obras/resultado") && (
              <OverviewCard title={`Despesas — ${pLabel}`} to="/obras/resultado" linkLabel="Ver Resultados" hint="Mão de obra (escalações com encargos e HE + lançamentos de MO), transporte (notas de abastecimento, no dia da nota) e materiais + ferramentas (relatório de compras do mês, distribuído pelos dias com RDO do serviço)">
                {(() => {
                  const t = d.expenses.reduce((a, x) => ({ mo: a.mo + x.values.mo, tr: a.tr + x.values.tr, mat: a.mat + x.values.mat }), { mo: 0, tr: 0, mat: 0 });
                  return (
                    <>
                      <Big value={brl(t.mo + t.tr + t.mat)} />
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-foreground" />MO {brl(t.mo)}</span>
                        <span className="flex items-center gap-1"><span className="h-0 w-3 border-t border-dashed border-muted-foreground" />Transporte {brl(t.tr)}</span>
                        <span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-destructive" />Mat. + ferr. {brl(t.mat)}</span>
                      </div>
                      <MultiLine className="mt-1" height="h-16" data={d.expenses} series={EXP_SERIES} format={brl} />
                    </>
                  );
                })()}
              </OverviewCard>
            )}
            {can("/obras/resultado") && (
              <OverviewCard title={`Clientes que mais faturaram — ${pLabel}`} to="/clientes" linkLabel="Ver Clientes" hint="Notas lançadas nos serviços do cliente no período" bodyClassName="flex min-h-0 flex-col">
                <ClientBars rows={d.top} limit={3} total={d.topTotal} />
              </OverviewCard>
            )}
            {can("/obras/resultado") && (
              <OverviewCard title={`Clientes atendidos — ${pLabel}`} to="/clientes" linkLabel="Ver Clientes" hint="Clientes com equipe escalada, RDO ou faturamento no período, em relação a todos os clientes ativos do cadastro (sem ADM, Comercial, Pátio e Indústria)">
                {(() => {
                  const all = (clientsQ.data ?? []).filter((c: any) => scope.allowClient(c.id) && !isInternalClient(c.name ?? "") && (!selClient || c.id === selClient));
                  const served = all.filter((c: any) => d.activeIds.has(c.id)).length;
                  const total = all.length;
                  return (
                    <div className="grid grid-cols-2 items-center gap-3">
                      <div className="min-w-0">
                        <Big value={served} />
                        <p className="text-xs text-muted-foreground">de {total} clientes no cadastro</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">Sem atividade: {Math.max(0, total - served)}</p>
                        {(() => {
                          const full = new Set((doneQ.data ?? []).filter((r: any) => String(r.month).slice(0, 10) <= P.to).map((r: any) => r.work_id as string));
                          const sw = d.servedWorks.length, done = d.servedWorks.filter((w: any) => w.status === "completed" || full.has(w.id)).length;
                          return (
                            <div className="mt-3" title={`${sw} serviços com escalação, RDO ou faturamento no período; ${done} concluídos (andamento em 100% ou marcados como concluídos)`}>
                              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                                <span><span className="font-display text-base font-semibold tabular-nums"><CountUp value={sw} /></span> serviços atendidos</span>
                              </div>
                              <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-muted">
                                <span className="ov-grow h-full bg-destructive" style={{ width: `${sw ? (done / sw) * 100 : 0}%` }} />
                              </div>
                              <p className="mt-1 text-[11px] text-muted-foreground">{done} concluídos · {sw - done} em andamento</p>
                            </div>
                          );
                        })()}
                      </div>
                      <Donut frac={total ? served / total : 0} center={total ? `${Math.round((served / total) * 100)}%` : "—"} sub="atendidos" size="h-36 w-36" />
                    </div>
                  );
                })()}
              </OverviewCard>
            )}
          </div>

          <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-2">
            {can("/obras") && (
              <OverviewCard dark className="lg:min-h-0" bodyClassName="flex min-h-0 flex-col" title="Clientes no mapa" to="/clientes" linkLabel="Ver Clientes" hint="Marcador do tamanho do faturado no período; clique num cliente da lista para aproximar">
                {mapClients.length > 0 ? (
                  <div className="min-h-0 flex-1" onClick={(e) => e.preventDefault()}>
                    <Suspense fallback={<div className="h-[340px] w-full animate-pulse rounded-xl bg-background/10 lg:h-full" />}>
                      <ClientsMap fill onSelect={setSelClient} clients={mapClients} className="h-[340px] w-full rounded-xl lg:h-full" />
                    </Suspense>
                  </div>
                ) : <p className="py-8 text-center text-xs text-background/70">Nenhum cliente com endereço localizado.</p>}
              </OverviewCard>
            )}
            <div className="flex flex-col gap-3 lg:grid lg:min-h-0 lg:grid-rows-2">
              {can("/externo/relatorio-diario") && (
                <OverviewCard className="pb-6 lg:min-h-0" bodyClassName="min-h-0" title={P.unit === "day" ? "RDOs por dia" : "RDOs por mês (média por dia)"} to="/externo/relatorio-diario" linkLabel="Abrir Relatório Diário"
                  hint="Altura = clientes com equipe escalada no mês; cada quadradinho é um cliente com RDO">
                  <div className="h-full min-h-0" onClick={(e) => e.preventDefault()}><RdoTiles fill cols={d.cols} unit={P.unit} /></div>
                </OverviewCard>
              )}
              {can("/obras/resultado") && (
                <OverviewCard className="flex-1 pb-6 lg:min-h-0" bodyClassName="flex min-h-0 flex-col" title={P.unit === "day" ? "Faturado × despesas por dia" : "Faturado × despesas por mês"} to="/obras/resultado" linkLabel="Abrir Resultados" hint="Despesas = imposto de 18,5% do faturado + MO das escalações (com encargos e HE) + transporte (notas de abastecimento) + materiais e ferramentas (pelos dias com RDO), terceiros e andaimes lançados">
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                      <div className="mb-1 flex gap-3 text-[11px] text-muted-foreground"><span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-foreground" />Faturado</span><span className="flex items-center gap-1"><span className="h-0 w-3 border-t border-dashed border-destructive" />Despesas</span></div>
                      <LineArea height="h-40 lg:h-auto lg:min-h-0 lg:flex-1" className="lg:min-h-[90px] lg:flex-1" bStroke="stroke-destructive" data={d.billedCost} format={(p) => `Faturado ${brl(p.a)} · Despesas ${brl(p.b ?? 0)}`} />
                  </div>
                </OverviewCard>
              )}
            </div>
          </div>

        </>
      )}
    </div>
    </FitScreen>
  );
}


/** Clientes que mais faturaram: mesmo desenho do antigo quadro "MO: horas normais × HE" (components/overview/programacao-cards.tsx MoBars). */
function ClientBars({ rows, limit = 99, total }: { rows: { label: string; value: number }[]; limit?: number; total?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  // Número grande = faturado dos clientes mostrados nas barras; ao lado, a parte deles no faturado de todos os
  // clientes do período (30/12, pedido do usuário: o total já está no quadro "Faturado", ao lado).
  const shown = rows.slice(0, limit);
  const tot = shown.reduce((a, r) => a + r.value, 0);
  const all = total ?? rows.reduce((a, r) => a + r.value, 0);
  const part = all > 0 ? (tot / all) * 100 : null;
  if (!rows.length) return <p className="py-8 text-center text-xs text-muted-foreground">Nenhuma nota lançada no período.</p>;
  return (
    <div className="flex flex-1 flex-col">
      {/* Total no mesmo formato dos quadros Faturado e Despesas (número grande), legenda embaixo. */}
      <Big value={brl(tot)} />
      <div className="mt-1 flex gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1" title={`Os ${shown.length} maiores faturaram ${brl(tot)} de ${brl(all)} no período`}><span className="h-2 w-2 rounded-sm bg-destructive" />{shown.length === 1 ? "Maior cliente" : `${shown.length} maiores`}{part != null && ` · ${part.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do faturado`}</span>
      </div>
      {/* Mesmo formato das barras de Agendamentos (Documentos): nome, barra h-1.5 e valor. */}
      <div className="mt-auto space-y-1.5 pt-2">
        {shown.map((r, i) => (
          <div key={r.label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-[11px]" title={`${r.label}: ${brl(r.value)}${all > 0 ? ` · ${((r.value / all) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do faturado` : ""}`}>
            <span className="truncate">{r.label}</span>
            <span className="relative h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="ov-widen absolute inset-y-0 left-0 rounded-full bg-destructive" style={{ width: `${(r.value / max) * 100}%`, animationDelay: `${i * 90}ms` }} />
            </span>
            <span className="text-right tabular-nums text-muted-foreground">{brl(r.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
