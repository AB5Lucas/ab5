import { lazy, Suspense, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Lock, Search, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Big, HoverBars, OverviewCard } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { useAlmRequests, useWarehouses } from "@/components/almoxarifado/use-alm";
import { useLocations, useMaintenance, useMovements, useStock, useStockReader, useToolboxes } from "@/components/almoxarifado/use-stock";
import { useAlmItems } from "@/components/epi/use-epi";
import { todayISO } from "@/components/compras/sc-shared";
import { brl, consumption, fmtQty, isBelowMin, KIND_LABEL, lastMonths, matches, patrimonySplit, quantitySummary, type ItemKind, type ItemRow, type Loc, type StockRow } from "@/lib/almoxarifado-stock";
import { deadlineState, requestStatus } from "@/lib/almoxarifado";
import { cn } from "@/lib/utils";
import { CD_LEVEL_LABEL, CD_ZONES } from "@/lib/almoxarifado-cd-zones";

const CdModel3D = lazy(() => import("@/components/almoxarifado/cd-model-3d"));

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
    <PageHeader title="Almoxarifado" description="Estoque central e das obras, com custo médio por item e maquete 3D do CD."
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
  const [q, setQ] = useState(""); const [zone, setZone] = useState<string | null>(null);
  const locCode = useMemo(() => new Map(locs.filter((l) => l.warehouse_id === whId).map((l) => [l.id, l.code])), [locs, whId]);
  const rows = useMemo(() => stock.filter((s) => s.warehouse_id === whId && Number(s.qty) > 0), [stock, whId]);
  const term = q.trim();
  const zones = term ? CD_ZONES.filter((z) => matches(`${z.name} ${z.txt}`, term)) : CD_ZONES;
  const found = term ? rows.filter((s) => { const it = itemMap.get(s.item_id); return it && matches(`${it.code ?? ""} ${it.name} ${locCode.get(s.location_id ?? "") ?? ""}`, term); }).slice(0, 60) : [];
  const sel = CD_ZONES.find((z) => z.id === zone);
  const search = (v: string) => { setQ(v); const t = v.trim(); const first = t.length >= 3 ? CD_ZONES.find((z) => matches(`${z.name} ${z.txt}`, t)) : undefined; if (first) setZone(first.id); };
  const groups = [...new Set(zones.map((z) => z.g))];

  return <section className="grid flex-1 gap-3 rounded-2xl border border-border bg-card p-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]" aria-label="Maquete 3D do CD">
    <div className="relative min-h-[28rem]"><div className="absolute inset-0">
      <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Carregando a maquete 3D…</div>}>
        <CdModel3D selected={zone} onSelect={setZone} />
      </Suspense></div>
      <p className="pointer-events-none absolute left-2 top-2 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur">
        <span className="font-medium text-foreground">{whName}</span> · 16 × 12 m · arraste para girar, clique num setor</p>
    </div>
    <aside className="flex min-h-0 flex-col gap-2">
      <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => search(e.target.value)} placeholder="Buscar item ou setor" className="pl-8" aria-label="Buscar item ou setor do CD" /></div>
      {sel && <div className="rounded-lg border border-border p-2.5">
        <p className="flex items-start justify-between gap-2 text-sm font-semibold">{sel.name}
          <button type="button" aria-label="Limpar setor" className="text-muted-foreground hover:text-foreground" onClick={() => setZone(null)}><X className="h-4 w-4" /></button></p>
        <p className="mt-1 text-xs text-muted-foreground">{sel.txt}</p>
        <span className="mt-1.5 inline-block rounded-full border border-border px-2 text-[10px] text-muted-foreground">{CD_LEVEL_LABEL[sel.lvl]}</span>
      </div>}
      <div className="min-h-0 flex-1 overflow-y-auto text-sm">
        {groups.map((g) => <div key={g}>
          <p className="px-1 pb-1 pt-2 text-[11px] text-muted-foreground">{g}</p>
          {zones.filter((z) => z.g === g).map((z) => <button key={z.id} type="button" aria-pressed={zone === z.id} onClick={() => setZone(zone === z.id ? null : z.id)}
            className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left", zone === z.id ? "bg-foreground text-background" : "hover:bg-muted")}>
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current text-[10px] opacity-70">{CD_ZONES.indexOf(z) + 1}</span>
            <span className="truncate">{z.name}</span></button>)}
        </div>)}
        {term && <>
          <p className="px-1 pb-1 pt-3 text-[11px] text-muted-foreground">Itens no estoque do {whName}</p>
          <ul className="space-y-1">{found.map((s) => { const it = itemMap.get(s.item_id)!; const loc = locCode.get(s.location_id ?? "");
            return <li key={s.item_id} className={cn("rounded-md border border-border px-2 py-1.5", isBelowMin(s, it) && "border-amber-500/60")}>
              <span className="block truncate font-medium">{it.name}</span>
              <span className="flex justify-between text-xs text-muted-foreground"><span>{it.code ?? KIND_LABEL[it.kind]}</span><span>{fmtQty(s.qty)} {it.unit} · {loc ?? "sem posição"}</span></span>
            </li>; })}</ul>
          {!found.length && <p className="px-1 py-2 text-xs text-muted-foreground">Nenhum item com saldo encontrado.</p>}
          {!zones.length && !found.length && <p className="px-1 text-xs text-muted-foreground">Nenhum setor encontrado.</p>}
        </>}
      </div>
    </aside>
  </section>;
}
