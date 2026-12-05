import { lazy, Suspense, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Box, Lock, MapPin, Search } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Big, HoverBars, OverviewCard, RankBars } from "@/components/overview/charts";
import { useAlmRequests, useWarehouses } from "@/components/almoxarifado/use-alm";
import { useLocations, useLosses, useMaintenance, useMovements, useStock, useStockReader, useToolboxes } from "@/components/almoxarifado/use-stock";
import type { SlotState } from "@/components/almoxarifado/warehouse-3d";
import { useAlmItems } from "@/components/epi/use-epi";
import { useClientsList, todayISO } from "@/components/compras/sc-shared";
import { brl, consumption, fmtQty, isBelowMin, KIND_LABEL, lastMonths, matches, stockValue, type ItemRow, type Loc, type StockRow } from "@/lib/almoxarifado-stock";
import { deadlineState, requestStatus } from "@/lib/almoxarifado";
import { cn } from "@/lib/utils";

const Warehouse3D = lazy(() => import("@/components/almoxarifado/warehouse-3d"));

export const Route = createFileRoute("/_authenticated/almoxarifado/")({
  head: () => ({ meta: [{ title: "Almoxarifado | AB5 Hub" }, { name: "description", content: "Visão geral do almoxarifado: valor em estoque, itens abaixo do mínimo, requisições, consumo por cliente e modelo 3D com busca de itens." }] }),
  component: Page,
});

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
  const moves = useMovements(`${months[0]}-01`); const reqs = useAlmRequests(); const clients = useClientsList();
  const boxes = useToolboxes(); const maint = useMaintenance(); const losses = useLosses();
  const [wh, setWh] = useState<string>("all");

  const itemMap = useMemo(() => new Map<string, ItemRow>((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const st = (stock.data ?? []).filter((s) => wh === "all" || s.warehouse_id === wh);
  const value = stockValue(st, itemMap);
  const low = st.filter((s) => isBelowMin(s, itemMap.get(s.item_id)));
  const mv = (moves.data ?? []).filter((m) => wh === "all" || m.warehouse_id === wh);
  const cons = consumption(mv, `${today.slice(0, 7)}-01`);
  const monthBars = months.map((m) => ({ label: MONTHS[Number(m.slice(5)) - 1]!, value: cons.months.get(m) ?? 0, tip: `${MONTHS[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}: ${brl(cons.months.get(m) ?? 0)}` }));
  const monthOut = cons.months.get(today.slice(0, 7)) ?? 0;
  const prevOut = cons.months.get(months[4]!) ?? 0;
  const cName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));

  const reqRows = (reqs.data?.requests ?? []).filter((r) => wh === "all" || r.warehouse_id === wh).map((r) => {
    const its = (reqs.data?.items ?? []).filter((i) => i.request_id === r.id);
    const status = requestStatus(its, r.cancelled);
    return { status, dl: deadlineState(r.warehouse_due, today, !r.cancelled && its.some((i) => i.status === "REQUISIÇÃO ENVIADA")) };
  });
  const openReq = reqRows.filter((r) => !["ATENDIDA", "CANCELADA"].includes(r.status)).length;
  const lateReq = reqRows.filter((r) => r.dl === "Atrasada").length;

  const activeBoxes = (boxes.data?.boxes ?? []).filter((b) => b.active && (wh === "all" || b.warehouse_id === wh)).length;
  const openMaint = (maint.data ?? []).filter((m) => m.status === "aberta" && (wh === "all" || m.warehouse_id === wh));
  const monthLoss = (losses.data ?? []).filter((l) => l.occurred_on >= `${today.slice(0, 7)}-01` && (wh === "all" || l.warehouse_id === wh)).reduce((s, l) => s + Number(l.total), 0);

  const withLocs = (whs.data ?? []).filter((w) => (locs.data ?? []).some((l) => l.warehouse_id === w.id));
  const mapWh = wh !== "all" ? wh : withLocs[0]?.id ?? "";

  return <div className="space-y-4">
    <PageHeader title="Almoxarifado" description="Estoque central e das obras, com custo médio por item, consumo por cliente e mapa 3D."
      actions={<Select value={wh} onValueChange={setWh}><SelectTrigger className="w-56" aria-label="Almoxarifado"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">Todos os almoxarifados</SelectItem>{(whs.data ?? []).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent></Select>} />

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <OverviewCard dark title="Valor em estoque" to="/almoxarifado/estoque" linkLabel="Abrir estoque" hint="Saldo × custo médio ponderado de cada item">
        <Big dark value={brl(value)} /><p className="mt-1 text-xs text-background/70">{st.filter((s) => Number(s.qty) > 0).length} itens com saldo</p>
      </OverviewCard>
      <OverviewCard title="Abaixo do mínimo" to="/almoxarifado/estoque" linkLabel="Ver saldos" hint="Saldo menor que o mínimo do almoxarifado (ou o padrão do item)">
        <Big value={low.length} />
        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{low.slice(0, 3).map((s) => <li key={s.warehouse_id + s.item_id} className="truncate">{itemMap.get(s.item_id)?.name} · {fmtQty(s.qty)}</li>)}</ul>
      </OverviewCard>
      <OverviewCard title="Requisições abertas" to="/almoxarifado/requisicoes" linkLabel="Abrir requisições">
        <Big value={openReq} />
        <p className={cn("mt-1 text-xs", lateReq ? "font-medium text-destructive" : "text-muted-foreground")}>{lateReq ? `${lateReq} atrasada(s) para o almoxarifado` : "Nenhuma atrasada"}</p>
      </OverviewCard>
      <OverviewCard title="Saídas do mês" to="/almoxarifado/estoque" linkLabel="Ver movimentações" hint="Consumo: saídas para clientes, requisições, EPIs e perdas, ao custo médio">
        <Big value={brl(monthOut)} delta={prevOut ? ((monthOut - prevOut) / prevOut) * 100 : null} />
        <HoverBars data={monthBars} format={brl} height="h-10" />
      </OverviewCard>
    </div>

    <MapView key={mapWh} whId={mapWh} whName={(whs.data ?? []).find((w) => w.id === mapWh)?.name ?? ""} withLocs={withLocs} onPickWarehouse={setWh}
      itemMap={itemMap} locs={locs.data ?? []} stock={stock.data ?? []} />

    <div className="grid gap-3 lg:grid-cols-3">
      <OverviewCard className="lg:col-span-2" title="Consumo do mês por cliente" to="/almoxarifado/estoque" linkLabel="Ver movimentações">
        {cons.byClient.length ? <RankBars rows={cons.byClient.slice(0, 8).map(([k, v]) => ({ label: k ? cName.get(k) ?? "—" : "Sem cliente (perdas)", value: v }))} format={brl} />
          : <p className="text-sm text-muted-foreground">Nenhuma saída neste mês.</p>}
      </OverviewCard>
      <OverviewCard title="Ferramentas" to="/almoxarifado/ferramentas" linkLabel="Abrir ferramentas">
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div><dt className="text-xs text-muted-foreground">Caixas ativas</dt><dd className="font-display text-2xl font-semibold">{activeBoxes}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Em manutenção</dt><dd className="font-display text-2xl font-semibold">{openMaint.length}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Perdas no mês</dt><dd className="font-display text-lg font-semibold">{brl(monthLoss)}</dd></div>
        </dl>
        {openMaint.some((m) => m.expected_at && m.expected_at < today) && <p className="mt-2 text-xs font-medium text-destructive">{openMaint.filter((m) => m.expected_at && m.expected_at < today).length} manutenção(ões) com retorno atrasado</p>}
      </OverviewCard>
    </div>
  </div>;
}

function MapView({ whId, whName, withLocs, onPickWarehouse, itemMap, locs, stock }: {
  whId: string; whName: string; withLocs: { id: string; name: string }[]; onPickWarehouse: (v: string) => void; itemMap: Map<string, ItemRow>; locs: Loc[]; stock: StockRow[];
}) {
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

  return <section className="grid gap-3 rounded-2xl border border-border bg-card p-3 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-label="Mapa 3D do almoxarifado">
    <div className="relative h-[26rem]">
      {whId && wl.length ? <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Carregando modelo 3D…</div>}>
        <Warehouse3D locations={wl} slots={slots} highlight={highlight} onPick={(id) => { setPicked(id); setQ(""); }} />
      </Suspense> : <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground"><Box className="h-8 w-8" />
        {whId ? "Este almoxarifado ainda não tem localizações." : "Nenhum almoxarifado com localizações."}
        <Link to="/almoxarifado/estoque" search={{ tab: "locais" } as never} className="font-medium text-primary underline">Gerar ruas, estantes e níveis</Link></div>}
      <div className="pointer-events-none absolute left-2 top-2 flex gap-3 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur">
        <span className="font-medium text-foreground">{whName}</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-slate-500" />com saldo</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-amber-500" />abaixo do mínimo</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-red-600" />busca</span></div>
    </div>
    <aside className="flex min-h-0 flex-col gap-2">
      {withLocs.length > 1 && <Select value={whId} onValueChange={onPickWarehouse}><SelectTrigger aria-label="Almoxarifado do mapa"><SelectValue /></SelectTrigger>
        <SelectContent>{withLocs.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent></Select>}
      <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }} placeholder="Buscar item, código ou posição" className="pl-8" aria-label="Buscar item no almoxarifado" /></div>
      {picked && <p className="flex items-center justify-between text-xs"><span className="flex items-center gap-1 font-medium"><MapPin className="h-3.5 w-3.5" />Posição {locCode.get(picked)}</span>
        <button type="button" className="text-muted-foreground underline" onClick={() => setPicked(null)}>limpar</button></p>}
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto text-sm">
        {list.map((s) => { const it = itemMap.get(s.item_id)!; const loc = locCode.get(s.location_id ?? "");
          return <li key={s.item_id}><button type="button" disabled={!loc} onClick={() => { if (s.location_id) { setPicked(s.location_id); } }}
            className={cn("w-full rounded-md border border-border px-2 py-1.5 text-left hover:bg-muted", isBelowMin(s, it) && "border-amber-500/60")}>
            <span className="block truncate font-medium">{it.name}</span>
            <span className="flex justify-between text-xs text-muted-foreground"><span>{it.code ?? KIND_LABEL[it.kind]}</span><span>{fmtQty(s.qty)} {it.unit} · {loc ?? "sem posição"}</span></span>
          </button></li>; })}
        {!list.length && <li className="px-1 py-6 text-center text-xs text-muted-foreground">{q || picked ? "Nada encontrado neste almoxarifado." : "Digite para localizar um item no mapa, ou clique numa caixa."}</li>}
      </ul>
    </aside>
  </section>;
}
