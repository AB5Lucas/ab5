import { useEffect, useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useAccess } from "@/hooks/use-access";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAndamScope } from "@/hooks/use-andam-scope";
import { MoneyGuard } from "@/components/money-guard";
import { MENU_GROUPS } from "@/lib/menu";
import { FitScreen } from "@/components/overview/fit-screen";
import { OverviewCard } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { ScaffoldBuild } from "@/components/overview/scaffold-build";
import { depreciation, inspectionState } from "@/lib/andaimes";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/andaimes/")({
  pendingComponent: DashboardSkeleton,
  head: () => ({ meta: [{ title: "Andaimes | AB5 Hub" }, { name: "description", content: "Visão geral dos andaimes: estruturas em obra, estoque, solicitações, inventário, vistorias e patrimônio." }, { property: "og:title", content: "Andaimes | AB5 Hub" }, { property: "og:description", content: "Visão geral dos andaimes: estruturas em obra, estoque, solicitações, inventário, vistorias e patrimônio." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: AndaimesOverview,
});

const STATIC = 5 * 60_000;
const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const fmt = (n: number) => Math.round(n).toLocaleString("pt-BR");
const brlK = (v: number) => Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1e4 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil` : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ACTIVE_STRUCT = ["montagem", "liberado", "aguardando_desmontagem", "desmontagem"];
const CLOSED_REQ = ["atendida", "cancelada", "recebida"];
const LOC_PARTS = [
  { key: "central", label: "Pátio (estoque central)", cls: "bg-foreground" },
  { key: "obra", label: "Em obras", cls: "bg-foreground/60" },
  { key: "transito", label: "Em trânsito", cls: "bg-foreground/35" },
  { key: "retorno", label: "Pendente de retorno", cls: "bg-foreground/20" },
  { key: "manutencao", label: "Manutenção", cls: "bg-foreground/10" },
  { key: "danificado", label: "Danificadas", cls: "cost-hatch" },
] as const;
const FUNNEL = [
  { label: "Abertas / análise", st: ["aberta", "em_analise"] },
  { label: "Em separação", st: ["aguardando_separacao", "em_separacao", "parcialmente_separada"] },
  { label: "Separadas", st: ["separada"] },
  { label: "Compra", st: ["compra_necessaria", "compra_realizada"] },
  { label: "Em trânsito", st: ["em_transito"] },
];

/** Visão geral do módulo Andaimes (03/12): andaime sendo montado no quadro principal + quadros das abas. */
function AndaimesOverview() {
  const { canAccess, loading } = useAccess();
  const nav = useNavigate();
  const allowed = (MENU_GROUPS.find((g) => g.overview === "/andaimes")?.items ?? []).some((i) => canAccess(i.url));
  useEffect(() => { if (!loading && !allowed) nav({ to: "/dashboard", replace: true }); }, [loading, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <DashboardSkeleton />;
  if (!allowed) return null;
  return <><MoneyGuard /><Overview /></>;
}

function Overview() {
  const today = todayIso();
  const ym = today.slice(0, 7);
  const monthStart = `${ym}-01`;
  const lastDay = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
  const { role } = useCurrentUser();
  const scope = useAndamScope();
  // Coordenador e encarregado: só os clientes atribuídos (mesma regra das abas); pátio é de todos.
  const scoped = role === "coordenador" || role === "encarregado";
  const okClient = useMemo(() => {
    const ids = new Set(scope.clients.map((c: any) => c.id));
    return (id: string | null | undefined) => !scoped || !id || ids.has(id);
  }, [scope.clients, scoped]);

  const itemsQ = useQuery({ queryKey: ["andam-ov", "items"], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_items").select("id, name, min_stock, active").order("id").range(a, b)) });
  const stockQ = useQuery({ queryKey: ["andam-ov", "stock"], staleTime: 60_000, queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_stock").select("item_id, location, client_id, quantity, clients(name)").order("id").range(a, b)) });
  const structQ = useQuery({ queryKey: ["andam-ov", "structures"], staleTime: 60_000, queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_structures").select("id, status, client_id, inspection_valid_until").order("id").range(a, b)) });
  const reqQ = useQuery({ queryKey: ["andam-ov", "requests"], staleTime: 60_000, queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_requests").select("id, status, priority, client_id").order("id").range(a, b)) });
  const romQ = useQuery({ queryKey: ["andam-ov", "romaneios"], staleTime: 60_000, queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_romaneios").select("id, status, client_id").eq("status", "em_transito").order("id").range(a, b)) });
  const invQ = useQuery({
    queryKey: ["andam-ov", "inventory"], staleTime: 60_000,
    queryFn: async () => {
      const list = await fetchAll<any>((a, b) => supabase.from("andam_inventory").select("id, status, location, inventory_date, finalized_at, client_id, clients(name)").order("id").range(a, b));
      const last = list.filter((x) => x.status === "finalizado").sort((a, b) => String(b.finalized_at ?? b.inventory_date).localeCompare(String(a.finalized_at ?? a.inventory_date)))[0] ?? null;
      const items = last ? await fetchAll<any>((a, b) => supabase.from("andam_inventory_items").select("counted_qty, system_qty").eq("inventory_id", last.id).order("id").range(a, b)) : [];
      return { list, last, items };
    },
  });
  const movQ = useQuery({
    queryKey: ["andam-ov", "moves", ym], staleTime: 60_000,
    queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_movements").select("created_at, from_location, to_location, quantity, from_client_id, to_client_id").gte("created_at", `${monthStart}T03:00:00Z`).order("id").range(a, b)),
  });
  const assetQ = useQuery({ queryKey: ["andam-ov", "assets"], staleTime: STATIC, queryFn: () => fetchAll<any>((a, b) => supabase.from("andam_asset_values").select("item_id, acquisition_value, useful_life_months, acquired_at").order("item_id").range(a, b)) });

  const ready = itemsQ.data && stockQ.data && structQ.data && reqQ.data && romQ.data && invQ.data && movQ.data && assetQ.data;

  const d = useMemo(() => {
    if (!ready) return null;
    const stock = stockQ.data!.filter((s) => okClient(s.client_id));
    const qty = (f: (s: any) => boolean) => stock.reduce((a, s) => a + (f(s) ? Number(s.quantity) || 0 : 0), 0);
    const byLoc = LOC_PARTS.map((p) => ({ ...p, value: qty((s) => s.location === p.key) }));
    const totalPieces = byLoc.reduce((a, p) => a + p.value, 0);
    const inWork = byLoc.find((p) => p.key === "obra")!.value;

    const structs = structQ.data!.filter((s) => okClient(s.client_id));
    const active = structs.filter((s) => ACTIVE_STRUCT.includes(s.status));
    const st = (k: string) => active.filter((s) => s.status === k).length;
    const insp = active.map((s) => inspectionState(s.inspection_valid_until, today));
    const expiring = insp.filter((x) => x === "expiring").length, expired = insp.filter((x) => x === "expired").length;
    const clientsWith = new Set([...stock.filter((s) => s.location === "obra" && Number(s.quantity) > 0).map((s) => s.client_id), ...active.map((s) => s.client_id)].filter(Boolean)).size;

    // Vistorias: ontem/hoje + 28 dias; vencidas antes de hoje caem no 1º quadradinho.
    const calFrom = addDays(today, -2);
    const cal = Array.from({ length: 30 }, (_, i) => {
      const day = addDays(calFrom, i);
      const n = active.filter((s) => s.inspection_valid_until && (i === 0 ? s.inspection_valid_until <= day : s.inspection_valid_until === day)).length;
      return { day, n, late: day < today && n > 0, today: day === today };
    });

    const reqs = reqQ.data!.filter((r) => okClient(r.client_id) && !CLOSED_REQ.includes(r.status));
    const funnel = FUNNEL.map((f) => ({ label: f.label, n: reqs.filter((r) => f.st.includes(r.status)).length }));
    const urgent = reqs.filter((r) => r.priority === "urgente").length;
    const buy = reqs.filter((r) => r.status === "compra_necessaria").length;

    const inv = invQ.data!;
    const counted = inv.items.filter((x: any) => x.counted_qty != null);
    const match = counted.filter((x: any) => Number(x.counted_qty) === Number(x.system_qty)).length;
    const missing = counted.reduce((a: number, x: any) => a + Math.max(0, Number(x.system_qty) - Number(x.counted_qty)), 0);
    const extra = counted.reduce((a: number, x: any) => a + Math.max(0, Number(x.counted_qty) - Number(x.system_qty)), 0);
    const open = inv.list.filter((x: any) => x.status === "em_andamento" && okClient(x.client_id));

    const days = Array.from({ length: lastDay }, (_, i) => ({ out: 0, back: 0, day: i + 1 }));
    for (const m of movQ.data!) {
      if (!okClient(m.from_client_id) && !okClient(m.to_client_id)) continue;
      const day = Number(new Date(Date.parse(m.created_at) - 3 * 3600_000).toISOString().slice(8, 10));
      const row = days[day - 1]; if (!row) continue;
      if (m.from_location === "central" && m.to_location && m.to_location !== "central") row.out += Number(m.quantity) || 0;
      else if (m.to_location === "central" && m.from_location && m.from_location !== "central") row.back += Number(m.quantity) || 0;
    }

    const central = new Map<string, number>();
    for (const s of stock) if (s.location === "central") central.set(s.item_id, (central.get(s.item_id) ?? 0) + (Number(s.quantity) || 0));
    const below = itemsQ.data!.filter((i) => i.active && Number(i.min_stock) > 0 && (central.get(i.id) ?? 0) < Number(i.min_stock))
      .map((i) => ({ name: i.name as string, v: central.get(i.id) ?? 0, min: Number(i.min_stock) }))
      .sort((a, b) => a.v / a.min - b.v / b.min);

    const perClient = new Map<string, { name: string; obra: number; ret: number }>();
    for (const s of stock) {
      if (!s.client_id || (s.location !== "obra" && s.location !== "retorno")) continue;
      const e = perClient.get(s.client_id) ?? { name: s.clients?.name ?? "Sem cliente", obra: 0, ret: 0 };
      if (s.location === "obra") e.obra += Number(s.quantity) || 0; else e.ret += Number(s.quantity) || 0;
      perClient.set(s.client_id, e);
    }
    const clients = [...perClient.values()].filter((c) => c.obra + c.ret > 0).sort((a, b) => b.obra + b.ret - (a.obra + a.ret));
    const pendRet = byLoc.find((p) => p.key === "retorno")!.value;

    // Patrimônio: mesma conta da aba (todo o estoque × valor de aquisição, menos a depreciação linear).
    const totalByItem = new Map<string, number>();
    for (const s of stockQ.data!) totalByItem.set(s.item_id, (totalByItem.get(s.item_id) ?? 0) + (Number(s.quantity) || 0));
    let gross = 0, dep = 0;
    for (const v of assetQ.data!) {
      const q = totalByItem.get(v.item_id) ?? 0, acq = Number(v.acquisition_value) || 0;
      gross += q * acq; dep += q * depreciation(acq, Number(v.useful_life_months ?? 60), v.acquired_at, today);
    }

    return {
      byLoc, totalPieces, inWork, active: active.length, released: st("liberado"), building: st("montagem"), dismantling: st("desmontagem") + st("aguardando_desmontagem"),
      expiring, expired, clientsWith, cal, reqs: reqs.length, funnel, urgent, buy,
      inv: { last: inv.last, acc: counted.length ? (match / counted.length) * 100 : null, missing, extra, open },
      days, below, clients, pendRet, transit: romQ.data!.filter((r) => okClient(r.client_id)).length, gross, dep,
    };
  }, [ready, okClient, today, lastDay]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthLabel = MONTHS[Number(ym.slice(5, 7)) - 1];
  return (
    <FitScreen>
      <div className="flex flex-col gap-3 lg:h-full">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-xl font-semibold tracking-tight">Andaimes</h1>
            <p className="hidden text-xs text-muted-foreground md:block">Clique em um quadro para abrir a página.</p>
          </div>
        </div>
        {!d ? <DashboardSkeleton /> : (
          <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-2 lg:grid-cols-4 lg:grid-rows-[13.25rem_minmax(0,1fr)_minmax(0,1fr)]">
            <OverviewCard dark title={`Andaimes em obra — ${monthLabel}`} to="/andaimes/acompanhamento" linkLabel="Abrir Acompanhamento"
              hint="Estruturas da aba Acompanhamento (montagem, liberadas, aguardando desmontagem e em desmontagem) e peças com saldo em obra na aba Estoque"
              className="min-h-[36rem] md:col-span-2 lg:col-span-1 lg:row-span-3 lg:min-h-0" bodyClassName="flex min-h-0 flex-col">
              <div className="flex items-end gap-5">
                <div><span className="font-display text-5xl font-semibold tabular-nums"><CountUp value={d.active} duration={3000} /></span><p className="text-xs text-background/65">estruturas montadas</p></div>
                <div><span className="font-display text-3xl font-semibold tabular-nums"><CountUp value={d.inWork} duration={3000} /></span><p className="text-xs text-background/65">peças em obra</p></div>
              </div>
              <ScaffoldBuild levels={[
                { value: fmt(d.inWork), label: "peças em obra" },
                { value: fmt(d.clientsWith), label: "clientes com andaime" },
                { value: fmt(d.released), label: "liberadas com vistoria" },
                { value: fmt(d.building), label: `em montagem · ${d.dismantling} desmont.` },
                { value: fmt(d.expiring + d.expired), label: d.expired ? `vistorias: ${d.expired} vencidas` : "vistorias vencem em 7 dias" },
              ]} />
            </OverviewCard>

            <OverviewCard title="Peças por local" to="/andaimes/estoque" linkLabel="Abrir Estoque" hint="Saldo de peças por local (aba Estoque)" bodyClassName="flex min-h-0 flex-col gap-2">
              <div className="flex items-baseline gap-1.5"><span className="font-display text-3xl font-semibold tabular-nums"><CountUp value={d.totalPieces} /></span><span className="text-xs text-muted-foreground">peças no total</span></div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                {d.byLoc.map((p, i) => <span key={p.key} className={cn("ov-widen h-full", p.cls)} style={{ width: `${(p.value / Math.max(1, d.totalPieces)) * 100}%`, animationDelay: `${i * 120}ms` }} />)}
              </div>
              <div className="grid min-h-0 gap-0.5 overflow-y-auto text-[11px]">
                {d.byLoc.filter((p) => p.value > 0 || p.key === "central" || p.key === "obra").map((p) => (
                  <div key={p.key} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5"><span className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px] border border-border", p.cls)} /><span className="truncate">{p.label}</span></span>
                    <span className="tabular-nums">{fmt(p.value)}</span>
                  </div>
                ))}
              </div>
            </OverviewCard>

            <OverviewCard title="Solicitações abertas" to="/andaimes/solicitacoes" linkLabel="Abrir Solicitações" hint="Solicitações das obras ainda não atendidas, por etapa (aba Solicitações)" bodyClassName="flex min-h-0 flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-display text-3xl font-semibold tabular-nums"><CountUp value={d.reqs} /></span>
                {d.urgent > 0 && <span className="rounded-full bg-foreground px-2 py-0.5 text-[11px] text-background">{d.urgent} urgente{d.urgent > 1 ? "s" : ""}</span>}
                {d.buy > 0 && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{d.buy} compra necessária</span>}
              </div>
              <div className="grid gap-1 text-[11px]">
                {d.funnel.map((f, i) => {
                  const max = Math.max(1, ...d.funnel.map((x) => x.n));
                  return (
                    <div key={f.label} className="grid grid-cols-[7rem_1fr_1.5rem] items-center gap-2">
                      <span className="truncate text-muted-foreground">{f.label}</span>
                      <span className="h-3 rounded-[4px] bg-muted"><span className="ov-widen block h-full rounded-[4px] bg-foreground" style={{ width: `${(f.n / max) * 100}%`, opacity: 1 - i * 0.15, animationDelay: `${i * 80}ms` }} /></span>
                      <span className="text-right tabular-nums">{f.n}</span>
                    </div>
                  );
                })}
              </div>
            </OverviewCard>

            <OverviewCard title="Inventário — acuracidade" to="/andaimes/inventario" linkLabel="Abrir Inventário" hint="Último inventário finalizado: itens em que o contado bateu com o sistema (aba Inventário)" bodyClassName="flex min-h-0 items-center gap-4">
              <InvRing pct={d.inv.acc} />
              <div className="grid min-w-0 gap-1.5 text-xs">
                <div><p className="text-[11px] text-muted-foreground">Último inventário</p><p className="truncate">{d.inv.last ? `${d.inv.last.clients?.name ?? (d.inv.last.location === "central" ? "Pátio" : "Obra")} · ${String(d.inv.last.finalized_at ?? d.inv.last.inventory_date).slice(8, 10)}/${String(d.inv.last.finalized_at ?? d.inv.last.inventory_date).slice(5, 7)}` : "Nenhum finalizado"}</p></div>
                <div><p className="text-[11px] text-muted-foreground">Divergências</p><p className="tabular-nums"><b>−{fmt(d.inv.missing)}</b> faltando · <b>+{fmt(d.inv.extra)}</b> sobrando</p></div>
                <div><p className="text-[11px] text-muted-foreground">Em andamento</p><p>{d.inv.open.length ? `${d.inv.open.length} contage${d.inv.open.length > 1 ? "ns" : "m"}` : "Nenhuma contagem"}</p></div>
              </div>
            </OverviewCard>

            <OverviewCard title={`Saídas × retornos por dia — ${monthLabel}`} to="/andaimes/estoque" linkLabel="Abrir Estoque" hint="Peças que saíram do pátio (barras) e que voltaram ao pátio (linha tracejada) em cada dia do mês (movimentações do Estoque)" className="lg:min-h-0" bodyClassName="flex min-h-0 flex-col">
              <div className="mb-1 flex gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px] bg-foreground" />Saídas {fmt(d.days.reduce((a, x) => a + x.out, 0))}</span>
                <span className="flex items-center gap-1"><span className="w-3 border-t border-dashed border-muted-foreground" />Retornos {fmt(d.days.reduce((a, x) => a + x.back, 0))}</span>
              </div>
              <MovesChart days={d.days} today={Number(today.slice(8, 10))} />
            </OverviewCard>

            <OverviewCard title="Abaixo do mínimo no pátio" to="/andaimes/estoque" linkLabel="Abrir Estoque" hint="Itens com saldo no pátio menor que o estoque mínimo cadastrado (aba Estoque)" className="lg:min-h-0" bodyClassName="flex min-h-0 flex-col gap-2">
              <p className="text-[11px] text-muted-foreground"><b className="text-foreground">{d.below.length} {d.below.length === 1 ? "item" : "itens"}</b> · saldo / mínimo</p>
              {d.below.length ? (
                <div className="grid min-h-0 content-start gap-2 overflow-y-auto pr-1 text-[11px]">
                  {d.below.map((r) => (
                    <div key={r.name} title={`${r.name}: ${fmt(r.v)} no pátio, mínimo ${fmt(r.min)}`}>
                      <div className="flex justify-between gap-2"><span className="truncate">{r.name}</span><span className="shrink-0 tabular-nums text-muted-foreground"><b className="text-foreground">{fmt(r.v)}</b> / {fmt(r.min)}</span></div>
                      <div className="mt-0.5 h-1.5 rounded-full bg-muted"><span className="ov-widen block h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, (r.v / r.min) * 100)}%` }} /></div>
                    </div>
                  ))}
                </div>
              ) : <p className="py-6 text-center text-xs text-muted-foreground">Todos os itens estão acima do mínimo.</p>}
            </OverviewCard>

            <OverviewCard title="Vistorias — próximos 30 dias" to="/andaimes/acompanhamento" linkLabel="Abrir Acompanhamento" hint="Estruturas montadas com vistoria vencendo em cada dia; o 1º quadrado soma as já vencidas (aba Acompanhamento)" className="lg:min-h-0" bodyClassName="flex min-h-0 flex-col gap-2">
              <div className="flex flex-wrap gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px] border-[1.5px] border-foreground" />Vencida</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px] bg-foreground/35" />1 vence</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[2px] bg-foreground" />2 ou mais</span>
              </div>
              <div className="grid min-h-0 flex-1 grid-cols-10 content-center gap-1">
                {d.cal.map((c) => (
                  <span key={c.day} title={`${c.day.slice(8, 10)}/${c.day.slice(5, 7)}${c.n ? ` · ${c.n} estrutura${c.n > 1 ? "s" : ""}${c.late ? " vencida" + (c.n > 1 ? "s" : "") : ""}` : ""}`}
                    className={cn("flex aspect-square items-center justify-center rounded-[4px] text-[10px] tabular-nums",
                      c.late ? "border-[1.5px] border-foreground font-semibold" : c.n >= 2 ? "bg-foreground text-background" : c.n === 1 ? "bg-foreground/35 text-background" : "bg-muted text-muted-foreground",
                      c.today && "outline-dashed outline-1 outline-offset-1 outline-muted-foreground")}>
                    {Number(c.day.slice(8, 10))}
                  </span>
                ))}
              </div>
            </OverviewCard>

            <OverviewCard title="Peças em obra por cliente" to="/andaimes/acompanhamento" linkLabel="Abrir Acompanhamento" hint="Saldo de peças em obra por cliente; a parte tracejada são peças pendentes de retorno ao pátio (aba Estoque)" className="lg:col-span-2 lg:min-h-0" bodyClassName="flex min-h-0 flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="font-display text-3xl font-semibold tabular-nums"><CountUp value={d.pendRet} /></span>
                <span className="text-xs text-muted-foreground">peças pendentes de retorno · {d.transit} romaneio{d.transit === 1 ? "" : "s"} em trânsito · {d.dismantling} estrutura{d.dismantling === 1 ? "" : "s"} para desmontar</span>
              </div>
              {d.clients.length ? (
                <div className="grid min-h-0 content-start gap-x-6 gap-y-2 overflow-y-auto pr-1 text-[11px] sm:grid-cols-2">
                  {d.clients.map((c) => {
                    const max = Math.max(1, d.clients[0]!.obra + d.clients[0]!.ret);
                    return (
                      <div key={c.name} title={`${c.name}: ${fmt(c.obra)} em obra${c.ret ? ` · ${fmt(c.ret)} pendentes de retorno` : ""}`}>
                        <div className="flex justify-between gap-2"><span className="truncate">{c.name}</span><span className="shrink-0 tabular-nums">{fmt(c.obra + c.ret)}</span></div>
                        <div className="mt-0.5 flex h-1.5 overflow-hidden rounded-full bg-muted">
                          <span className="ov-widen h-full bg-foreground" style={{ width: `${(c.obra / max) * 100}%` }} />
                          <span className="ov-widen cost-hatch h-full" style={{ width: `${(c.ret / max) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : <p className="py-6 text-center text-xs text-muted-foreground">Nenhuma peça em obra.</p>}
            </OverviewCard>

            <OverviewCard title="Patrimônio" to="/andaimes/patrimonio" linkLabel="Abrir Patrimônio" hint="Todo o estoque × valor de aquisição, menos a depreciação linear (aba Patrimônio). Valores só para coordenador." className="lg:min-h-0" bodyClassName="flex min-h-0 flex-col gap-2">
              <div className="flex items-baseline gap-1.5"><span className="font-display text-3xl font-semibold tabular-nums">{brlK(d.gross - d.dep)}</span><span className="text-xs text-muted-foreground">valor atual</span></div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                <span className="ov-widen h-full bg-foreground" style={{ width: `${d.gross ? ((d.gross - d.dep) / d.gross) * 100 : 0}%` }} />
                <span className="ov-widen cost-hatch h-full" style={{ width: `${d.gross ? (d.dep / d.gross) * 100 : 0}%` }} />
              </div>
              <div className="grid gap-0.5 text-[11px]">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-foreground" />Valor atual {brlK(d.gross - d.dep)}</span>
                <span className="flex items-center gap-1.5"><span className="cost-hatch h-2.5 w-2.5 rounded-[2px]" />Depreciado {brlK(d.dep)}</span>
                <span className="text-muted-foreground">Aquisição {brlK(d.gross)}</span>
              </div>
            </OverviewCard>
          </div>
        )}
      </div>
    </FitScreen>
  );
}

function InvRing({ pct }: { pct: number | null }) {
  const p = pct ?? 0;
  return (
    <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0" aria-label={pct == null ? "Sem inventário finalizado" : `${p.toFixed(1)}% conferem`}>
      <circle cx="60" cy="60" r="48" fill="none" className="stroke-muted" strokeWidth="12" />
      {pct != null && <circle cx="60" cy="60" r="48" fill="none" className="andam-draw stroke-foreground" strokeWidth="12" strokeLinecap="round" pathLength={100}
        strokeDasharray={`${p} 100`} transform="rotate(-90 60 60)" style={{ ["--len" as string]: 100, ["--d" as string]: "1.2s" }} />}
      <text x="60" y="60" textAnchor="middle" className="fill-foreground font-display" fontSize="22" fontWeight={600}>{pct == null ? "—" : `${p.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</text>
      <text x="60" y="77" textAnchor="middle" className="fill-muted-foreground" fontSize="10">conferem</text>
    </svg>
  );
}

function MovesChart({ days, today }: { days: { out: number; back: number; day: number }[]; today: number }) {
  const W = 300, H = 100;
  const max = Math.max(1, ...days.flatMap((x) => [x.out, x.back]));
  const bw = W / days.length;
  const pts = days.filter((x) => x.day <= today).map((x) => `${(x.day - 1) * bw + bw / 2},${H - (x.back / max) * H}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="min-h-0 w-full flex-1">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={H - f * H} y2={H - f * H} className="stroke-border" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />)}
      {days.map((x) => (
        <rect key={x.day} x={(x.day - 1) * bw + bw * 0.18} width={bw * 0.64} y={x.out ? H - (x.out / max) * H : H - 1} height={x.out ? (x.out / max) * H : 1} rx={1}
          className={x.day > today ? "fill-muted" : "fill-foreground"}>
          <title>{`${pad(x.day)}: ${fmt(x.out)} saíram · ${fmt(x.back)} voltaram`}</title>
        </rect>
      ))}
      {pts && <polyline points={pts} fill="none" className="stroke-muted-foreground" strokeWidth={1.4} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
