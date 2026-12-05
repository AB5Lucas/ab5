import { lazy, Suspense, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Box, Lock, MapPin, Search } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Big, HoverBars, OverviewCard } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { useAlmRequests, useWarehouses } from "@/components/almoxarifado/use-alm";
import { useLocations, useMaintenance, useMovements, useStock, useStockReader, useToolboxes } from "@/components/almoxarifado/use-stock";
import type { SlotState } from "@/components/almoxarifado/warehouse-3d";
import { useAlmItems } from "@/components/epi/use-epi";
import { todayISO } from "@/components/compras/sc-shared";
import { brl, consumption, fmtQty, isBelowMin, KIND_LABEL, lastMonths, matches, patrimonySplit, quantitySummary, type ItemKind, type ItemRow, type Loc, type StockRow } from "@/lib/almoxarifado-stock";
import { deadlineState, requestStatus } from "@/lib/almoxarifado";
import { cn } from "@/lib/utils";

const Warehouse3D = lazy(() => import("@/components/almoxarifado/warehouse-3d"));

export const Route = createFileRoute("/_authenticated/almoxarifado/")({
  head: () => ({ meta: [{ title: "Almoxarifado | AB5 Hub" }, { name: "description", content: "Visão geral do almoxarifado: valor em estoque, itens abaixo do mínimo, requisições, consumo por cliente e modelo 3D com busca de itens." }] }),
  component: Page,
});

const KIND_PLURAL: [ItemKind, string][] = [["ferramenta", "Ferramentas"], ["equipamento", "Equipamentos"], ["epi", "EPIs"], ["consumo", "Consumo"]];
const brl0 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function Page() {
  const reader = useStockReader();
  if (reader.isLoading) return null;
  if (!reader.data) return <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Sem acesso ao estoque do almoxarifado. Peça liberação ao gestor do almoxarifado.</div>;
  return <Overview />;
}

function Overview() {
  const today = todayISO(); const months = lastMonths(today, 6);
  const whs = useWarehouses(); const items = useAlmItems(); const stock = useStock(); const locs = useLocations();
  const moves = useMovements(`${months[0]}-01`); const reqs = useAlmRequests(); const boxes = useToolboxes(); const maint = useMaintenance();
  const [wh, setWh] = useState<string>("all");

  const itemMap = useMemo(() => new Map<string, ItemRow>((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const st = (stock.data ?? []).filter((s) => wh === "all" || s.warehouse_id === wh);
  const low = st.filter((s) => isBelowMin(s, itemMap.get(s.item_id)));
  const mv = (moves.data ?? []).filter((m) => wh === "all" || m.warehouse_id === wh);
  const cons = consumption(mv, `${today.slice(0, 7)}-01`);
  const monthBars = months.map((m) => ({ label: MONTHS[Number(m.slice(5)) - 1]!, value: cons.months.get(m) ?? 0, tip: `${MONTHS[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}: ${brl(cons.months.get(m) ?? 0)}` }));
  const monthOut = cons.months.get(today.slice(0, 7)) ?? 0;
  const prevOut = cons.months.get(months[4]!) ?? 0;

  const reqRows = (reqs.data?.requests ?? []).filter((r) => wh === "all" || r.warehouse_id === wh).map((r) => {
    const its = (reqs.data?.items ?? []).filter((i) => i.request_id === r.id);
    const status = requestStatus(its, r.cancelled);
    return { status, dl: deadlineState(r.warehouse_due, today, !r.cancelled && its.some((i) => i.status === "REQUISIÇÃO ENVIADA")) };
  });
  const openReq = reqRows.filter((r) => !["ATENDIDA", "CANCELADA"].includes(r.status)).length;
  const lateReq = reqRows.filter((r) => r.dl === "Atrasada").length;


  // Mapa 3D só do CD principal (os almoxarifados das obras não têm modelo).
  const cd = (whs.data ?? []).find((w) => w.name.trim().toUpperCase() === "CD") ?? (whs.data ?? []).find((w) => w.kind === "central");
  const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name] as const));

  // Patrimônio: CD × Externo (almoxarifados das obras); com um almoxarifado escolhido, só ele.
  const allStock = stock.data ?? [];
  const isCd = (id: string) => !!cd && id === cd.id;
  const patSides = wh === "all"
    ? [{ label: "CD", sub: "central", ...patrimonySplit(allStock.filter((s) => isCd(s.warehouse_id)), itemMap) },
       { label: "Externo", sub: "obras", ...patrimonySplit(allStock.filter((s) => !isCd(s.warehouse_id)), itemMap) }]
    : [{ label: whName.get(wh) ?? "Almoxarifado", sub: isCd(wh) ? "central" : "obra", ...patrimonySplit(st, itemMap) }];
  const patTotal = patSides.reduce((a, p) => a + p.total, 0);

  // Resumo em quantidade: dentro = saldo do CD (ou do almoxarifado escolhido); fora = saldo dos outros, caixas de ferramentas e manutenção aberta.
  const boxOf = new Map(((boxes.data?.boxes ?? []) as { id: string; warehouse_id: string; active: boolean }[]).map((b) => [b.id, b] as const));
  const inBoxes = (boxes.data?.items ?? []).filter((i) => boxOf.get(i.toolbox_id)?.active && (wh === "all" || boxOf.get(i.toolbox_id)?.warehouse_id === wh));
  const inMaint = ((maint.data ?? []) as { warehouse_id: string; item_id: string; qty: number; status: string }[])
    .filter((m) => m.status === "aberta" && (wh === "all" || m.warehouse_id === wh)).map((m) => ({ item_id: m.item_id, qty: Number(m.qty) }));
  const baseId = wh === "all" ? cd?.id ?? "" : wh;
  const summary = quantitySummary(allStock.filter((s) => s.warehouse_id === baseId),
    [...(wh === "all" ? allStock.filter((s) => s.warehouse_id !== baseId) : []), ...inBoxes, ...inMaint], itemMap);
  const baseLabel = wh === "all" ? "No CD" : "No almox.";

  return <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-4">
    <PageHeader title="Almoxarifado" description="Estoque central e das obras, com custo médio por item e mapa 3D do CD."
      actions={<Select value={wh} onValueChange={setWh}><SelectTrigger className="w-56" aria-label="Almoxarifado"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Todos os almoxarifados</SelectItem>{(whs.data ?? []).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent></Select>} />

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <OverviewCard dark title="Patrimônio — peças e EPIs" to="/almoxarifado/estoque" linkLabel="Abrir estoque" bodyClassName="flex flex-col gap-2"
        hint="Saldo × custo médio ponderado de cada item. CD = almoxarifado central; Externo = almoxarifados das obras. EPIs = itens do tipo EPI; Peças = consumo, ferramentas e equipamentos.">
        <p className="text-[11px] text-background/65"><b className="tabular-nums text-background">{brl0(patTotal)}</b> no total · {st.filter((s) => Number(s.qty) > 0).length} itens com saldo</p>
        <div className={cn("grid flex-1 gap-3", patSides.length > 1 && "grid-cols-2")}>
          {patSides.map((p, k) => (
            <div key={p.label} className={cn("flex min-w-0 flex-col gap-1", k > 0 && "border-l border-background/15 pl-3")}>
              <p className="truncate text-[11px] font-semibold">{p.label} <span className="font-normal text-background/65">· {p.sub}</span></p>
              <span className="truncate font-display text-2xl font-semibold tabular-nums"><CountUp value={brl0(p.total)} /></span>
              <div className="flex h-1.5 overflow-hidden rounded-full bg-background/15">
                <span className="ov-widen h-full bg-background" style={{ width: `${p.total ? (p.pecas / p.total) * 100 : 0}%`, animationDelay: `${k * 200}ms` }} />
                <span className="ov-widen cost-hatch-light h-full" style={{ width: `${p.total ? (p.epis / p.total) * 100 : 0}%`, animationDelay: `${k * 200 + 150}ms` }} />
              </div>
              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-1.5 text-[11px]">
                <span className="h-2 w-2 rounded-[2px] bg-background" /><span>Peças</span><span className="text-right tabular-nums">{brl0(p.pecas)}</span>
                <span className="cost-hatch-light h-2 w-2 rounded-[2px] outline outline-1 outline-background/40" /><span>EPIs</span><span className="text-right tabular-nums">{brl0(p.epis)}</span>
              </div>
            </div>
          ))}
        </div>
      </OverviewCard>
      <OverviewCard dark title="Saídas do mês" to="/almoxarifado/estoque" linkLabel="Ver movimentações" hint="Consumo: saídas para clientes, requisições, EPIs e perdas, ao custo médio">
        <Big dark value={brl(monthOut)} delta={prevOut ? ((monthOut - prevOut) / prevOut) * 100 : null} />
        <HoverBars dark data={monthBars} format={brl} height="h-10" />
      </OverviewCard>
      <OverviewCard title="Resumo de itens" to="/almoxarifado/estoque" linkLabel="Ver saldos" bodyClassName="flex flex-col gap-1.5"
        hint={`Quantidade por tipo de item (não valor). ${baseLabel} = saldo ${wh === "all" ? "do CD" : "do almoxarifado escolhido"}; Fora = ${wh === "all" ? "saldo dos almoxarifados das obras, " : ""}ferramentas em caixas e itens em manutenção.`}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 gap-y-1 text-xs">
          <span /><span className="text-right text-[10px] text-muted-foreground">{baseLabel}</span><span className="text-right text-[10px] text-muted-foreground">Fora</span>
          {KIND_PLURAL.map(([k, label]) => { const r = summary.get(k)!; return (
            <div key={k} className="contents">
              <span className="truncate">{label}</span>
              <span className="text-right font-display text-base font-semibold leading-tight tabular-nums">{fmtQty(r.dentro)}</span>
              <span className="text-right font-display text-base font-semibold leading-tight tabular-nums text-muted-foreground">{fmtQty(r.fora)}</span>
            </div>
          ); })}
        </div>
        <p className={cn("mt-auto text-[11px]", low.length ? "font-medium text-destructive" : "text-muted-foreground")}>
          {low.length ? `${low.length} ${low.length === 1 ? "item abaixo" : "itens abaixo"} do mínimo` : "Nenhum item abaixo do mínimo"}
        </p>
      </OverviewCard>
      <OverviewCard title="Requisições abertas" to="/almoxarifado/requisicoes" linkLabel="Abrir requisições">
        <Big value={openReq} />
        <p className={cn("mt-1 text-xs", lateReq ? "font-medium text-destructive" : "text-muted-foreground")}>{lateReq ? `${lateReq} atrasada(s) para o almoxarifado` : "Nenhuma atrasada"}</p>
      </OverviewCard>
    </div>

    <MapView whId={cd?.id ?? ""} whName={cd?.name ?? "CD"} itemMap={itemMap} locs={locs.data ?? []} stock={stock.data ?? []} />

  </div>;
}

function MapView({ whId, whName, itemMap, locs, stock }: { whId: string; whName: string; itemMap: Map<string, ItemRow>; locs: Loc[]; stock: StockRow[] }) {
  const [q, setQ] = useState(""); const [picked, setPicked] = useState<string | null>(null);
  const wl = useMemo(() => locs.filter((l) => l.warehouse_id === whId), [locs, whId]);
  const locCode = new Map(wl.map((l) => [l.id, l.code]));
  const rows = useMemo(() => stock.filter((s) => s.warehouse_id === whId && Number(s.qty) > 0), [stock, whId]);
  const slots = useMemo(() => {
    const m = new Map<string, SlotState>();
    for (const s of rows) if (s.location_id) m.set(s.location_id, m.get(s.location_id) === "low" || isBelowMin(s, itemMap.get(s.item_id)) ? "low" : "ok");
    return m;
  }, [rows.length, whId]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = q.trim() ? rows.filter((s) => { const it = itemMap.get(s.item_id); return it && matches(`${it.code ?? ""} ${it.name} ${locCode.get(s.location_id ?? "") ?? ""}`, q); }) : [];
  const atPicked = picked ? rows.filter((s) => s.location_id === picked) : [];
  const highlight = useMemo(() => picked ? [picked] : [...new Set(found.map((s) => s.location_id).filter(Boolean) as string[])].slice(0, 20), [picked, q, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = picked ? atPicked : found;

  return <section className="grid flex-1 gap-3 rounded-2xl border border-border bg-card p-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]" aria-label="Mapa 3D do CD">
    <div className="relative min-h-[26rem]"><div className="absolute inset-0">
      {whId && wl.length ? <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Carregando modelo 3D…</div>}>
        <Warehouse3D locations={wl} slots={slots} highlight={highlight} onPick={(id) => { setPicked(id); setQ(""); }} />
      </Suspense> : <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground"><Box className="h-8 w-8" />
        <span>O modelo 3D do CD ainda não foi montado.</span><span className="text-xs">Ele será feito a partir da planta baixa do CD; depois as caixas com os itens são alocadas nele.</span></div>}
      </div>
      <div className="pointer-events-none absolute left-2 top-2 flex gap-3 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur">
        <span className="font-medium text-foreground">{whName}</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-slate-500" />com saldo</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-amber-500" />abaixo do mínimo</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-red-600" />busca</span></div>
    </div>
    <aside className="flex min-h-0 flex-col gap-2">
      <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }} placeholder="Buscar item, código ou posição no CD" className="pl-8" aria-label="Buscar item no CD" /></div>
      {picked && <p className="flex items-center justify-between text-xs"><span className="flex items-center gap-1 font-medium"><MapPin className="h-3.5 w-3.5" />Posição {locCode.get(picked)}</span>
        <button type="button" className="text-muted-foreground underline" onClick={() => setPicked(null)}>limpar</button></p>}
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto text-sm">
        {list.map((s) => { const it = itemMap.get(s.item_id)!; const loc = locCode.get(s.location_id ?? "");
          return <li key={s.item_id}><button type="button" disabled={!loc} onClick={() => { if (s.location_id) { setPicked(s.location_id); } }}
            className={cn("w-full rounded-md border border-border px-2 py-1.5 text-left hover:bg-muted", isBelowMin(s, it) && "border-amber-500/60")}>
            <span className="block truncate font-medium">{it.name}</span>
            <span className="flex justify-between text-xs text-muted-foreground"><span>{it.code ?? KIND_LABEL[it.kind]}</span><span>{fmtQty(s.qty)} {it.unit} · {loc ?? "sem posição"}</span></span>
          </button></li>; })}
        {!list.length && <li className="px-1 py-6 text-center text-xs text-muted-foreground">{q || picked ? "Nada encontrado no CD." : "Digite para localizar um item no mapa, ou clique numa caixa."}</li>}
      </ul>
    </aside>
  </section>;
}
