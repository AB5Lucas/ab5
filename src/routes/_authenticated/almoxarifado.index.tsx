import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Box, Lock, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useWarehouses } from "@/components/almoxarifado/use-alm";
import { useStock, useStockReader } from "@/components/almoxarifado/use-stock";
import { useAlmItems } from "@/components/almoxarifado/use-catalog";
import { fmtQty, isBelowMin, matches, type ItemRow, type StockRow } from "@/lib/almoxarifado-stock";
import { cn } from "@/lib/utils";
import { cdSpotKey, cdSpotLabel, parseCdSpot, type CdSpot } from "@/lib/almoxarifado-cd-zones";

// Código da maquete (three.js) começa a baixar junto com a página, não depois da checagem de acesso e dos dados.
const loadModel = () => import("@/components/almoxarifado/cd-model-3d");
const CdModel3D = lazy(loadModel);

export const Route = createFileRoute("/_authenticated/almoxarifado/")({
  head: () => ({ meta: [{ title: "Almoxarifado | AB5 Hub" }, { name: "description", content: "Maquete 3D do CD com busca de itens e caixas abaixo do mínimo." }] }),
  component: Page,
});

function Page() {
  const reader = useStockReader();
  // Em paralelo com a checagem de acesso: dados (mesmas chaves do Overview; a RLS decide o que volta) e o código 3D.
  // Antes era em fila: acesso → dados → código da maquete.
  useWarehouses(); useAlmItems(); useStock();
  useEffect(() => { void loadModel(); }, []);
  if (reader.isLoading) return <AlmSkeleton />;
  if (!reader.data) return <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Sem acesso ao estoque do almoxarifado. Peça liberação ao gestor do almoxarifado.</div>;
  return <Overview />;
}

function Overview() {
  const whs = useWarehouses(); const items = useAlmItems(); const stock = useStock();
  const itemMap = useMemo(() => new Map<string, ItemRow>((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  // Mapa 3D só do CD principal (os almoxarifados das obras não têm modelo).
  const cd = (whs.data ?? []).find((w) => w.name.trim().toUpperCase() === "CD") ?? (whs.data ?? []).find((w) => w.kind === "central");

  // V5 (14/12, aprovado): cabeçalho no padrão dos dashboards (título + linha curta), sem o cabeçalho de página com linha.
  return <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-3">
    <DashTitle />
    <MapView whId={cd?.id ?? ""} whName={cd?.name ?? "CD"} itemMap={itemMap} stock={stock.data ?? []} />
  </div>;
}

const HITS_KEY = "alm-cd-busca-v1";
const readHits = (): Record<string, number> => { try { const v = JSON.parse(localStorage.getItem(HITS_KEY) ?? "{}"); return v && typeof v === "object" ? v as Record<string, number> : {}; } catch { return {}; } };

function MapView({ whId, whName, itemMap, stock }: { whId: string; whName: string; itemMap: Map<string, ItemRow>; stock: StockRow[] }) {
  const [q, setQ] = useState(""); const [item, setItem] = useState<string | null>(null); const [box, setBox] = useState<string | null>(null);
  // Mais buscados: cada item aberto pela busca soma 1 (neste navegador); lista do mais buscado para o menos.
  const [hits, setHits] = useState<Record<string, number>>({}); useEffect(() => setHits(readHits()), []);
  const bump = (id: string) => setHits((h) => { const n = { ...h, [id]: (h[id] ?? 0) + 1 }; try { localStorage.setItem(HITS_KEY, JSON.stringify(n)); } catch { /* sem espaço: só não guarda */ } return n; });
  const top = Object.entries(hits).filter(([id]) => itemMap.get(id)?.active).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const openItem = (id: string) => { const on = item !== id; setItem(on ? id : null); setBox(on ? cdSpotKey(spots.get(id) ?? null) : null); };
  const qtyOf = useMemo(() => new Map(stock.filter((s) => s.warehouse_id === whId).map((s) => [s.item_id, s] as const)), [stock, whId]);
  // Item com local marcado no cadastro (alm_items.cd_spot)
  const spots = useMemo(() => { const m = new Map<string, CdSpot>(); for (const it of itemMap.values()) { const s = parseCdSpot(it.cd_spot); if (s && it.active) m.set(it.id, s); } return m; }, [itemMap]);
  // Caixa de cada item: abaixo do mínimo no CD (ou sem saldo com mínimo) pinta a caixa de âmbar.
  const isLow = (it: ItemRow) => { const s = qtyOf.get(it.id); return s ? isBelowMin(s, it) : Number(it.min_qty ?? 0) > 0; };
  const marks = useMemo(() => [...spots].flatMap(([id, sp]) => { const it = itemMap.get(id)!; const key = cdSpotKey(sp); return key ? [{ key, state: isLow(it) ? "low" as const : "ok" as const, label: it.name }] : []; }), [spots, qtyOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const inBox = box ? [...spots].filter(([, sp]) => cdSpotKey(sp) === box).map(([id]) => itemMap.get(id)!) : [];
  const term = q.trim();
  const found = term ? [...itemMap.values()].filter((it) => it.active && matches(`${it.code ?? ""} ${it.name}`, term))
    .sort((a, b) => Number(spots.has(b.id)) - Number(spots.has(a.id)) || a.name.localeCompare(b.name)).slice(0, 60) : [];
  // Busca: caixas dos itens encontrados ficam vermelhas e a maquete aproxima da primeira.
  const foundKeys = [...new Set(found.map((it) => cdSpotKey(spots.get(it.id) ?? null)).filter((k): k is string => !!k))].slice(0, 30);

  return <section className="grid flex-1 gap-3 rounded-2xl border border-border bg-card p-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]" aria-label="Maquete 3D do CD">
    <div className="relative min-h-[28rem]"><div className="absolute inset-0">
      <Suspense fallback={<div role="status" aria-label="Carregando a maquete 3D" className="result-skeleton h-full rounded-xl bg-muted/60" />}>
        <CdModel3D extendTop={198} selectedBox={box} onSelectBox={(k) => { setBox(k); setItem(null); }} found={foundKeys} marks={marks} />
      </Suspense></div>
      <p className="pointer-events-none absolute left-2 top-2 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur">
        <span className="font-medium text-foreground">{whName}</span> · clique numa caixa · <i className="inline-block h-2.5 w-2.5 translate-y-[1px] rounded-sm bg-amber-500" /> abaixo do mínimo</p>
    </div>
    <aside className="flex min-h-0 flex-col gap-2">
      <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => { setQ(e.target.value); setItem(null); setBox(null); }} placeholder="Buscar item" className="pl-8" aria-label="Buscar item do CD" /></div>
      {box && <div className="rounded-lg border border-border p-2.5">
        <p className="flex items-start justify-between gap-2 text-sm font-semibold">{box.startsWith("slot:") ? `Palete ${Number(box.slice(5)) + 1} da área reservada` : "Local selecionado"}
          <button type="button" aria-label="Limpar caixa" className="text-muted-foreground hover:text-foreground" onClick={() => setBox(null)}><X className="h-4 w-4" /></button></p>
        {inBox.length ? <ul className="mt-1 space-y-1 text-xs">{inBox.map((it) => { const s = qtyOf.get(it.id); return <li key={it.id} className="flex justify-between gap-2">
          <span className={cn("truncate", isLow(it) && "font-medium text-amber-600")}>{it.name}</span><span className="shrink-0 text-muted-foreground">{s ? `${fmtQty(s.qty)} ${it.unit}` : "sem saldo"}{isLow(it) ? " · abaixo do mínimo" : ""}</span></li>; })}</ul>
          : <p className="mt-1 text-xs text-muted-foreground">Nenhum item cadastrado neste local. Marque o local no cadastro do item (Itens › editar › Local no CD).</p>}
      </div>}
      <div className="min-h-0 flex-1 overflow-y-auto text-sm">
        {term && <>
          <p className="px-1 pb-1 pt-1 text-[11px] text-muted-foreground">Itens</p>
          <ul className="space-y-1">{found.map((it) => { const s = qtyOf.get(it.id); const spot = spots.get(it.id);
            return <li key={it.id}><button type="button" disabled={!spot} aria-pressed={item === it.id} onClick={() => { if (item !== it.id) bump(it.id); openItem(it.id); }}
              className={cn("w-full rounded-md border border-border px-2 py-1.5 text-left enabled:hover:bg-muted", item === it.id && "border-foreground", s && isBelowMin(s, it) && "border-amber-500/60")}>
              <span className="flex items-center gap-1.5 font-medium"><span className="truncate">{it.name}</span>{spot && <Box className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Com caixa marcada na maquete" />}</span>
              <span className="flex justify-between gap-2 text-xs text-muted-foreground"><span className="truncate">{spot ? cdSpotLabel(spot) : "Local não marcado no cadastro"}</span>
                <span className="shrink-0">{s ? `${fmtQty(s.qty)} ${it.unit}` : "sem saldo"}</span></span>
            </button></li>; })}</ul>
          {!found.length && <p className="px-1 py-2 text-xs text-muted-foreground">Nenhum item encontrado.</p>}
        </>}
        {!term && (top.length ? <>
          <p className="px-1 pb-1 pt-1 text-[11px] text-muted-foreground">Mais buscados</p>
          <ol className="space-y-1">{top.map(([id, n], k) => { const it = itemMap.get(id)!; const spot = spots.get(id);
            return <li key={id}><button type="button" disabled={!spot} aria-pressed={item === id} onClick={() => openItem(id)}
              className={cn("flex w-full items-center gap-2 rounded-md border border-border px-2 py-1.5 text-left enabled:hover:bg-muted", item === id && "border-foreground")}>
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{k + 1}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{it.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{spot ? cdSpotLabel(spot) : "Local não marcado no cadastro"}</span></span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground" title="Vezes que foi aberto pela busca">{n}×</span>
            </button></li>; })}</ol>
        </> : <p className="px-1 py-2 text-xs text-muted-foreground">Busque um item para ver a caixa dele na maquete, ou clique numa caixa para ver o que fica guardado nela. Os itens mais buscados aparecem aqui.</p>)}
      </div>
    </aside>
  </section>;
}

function DashTitle() {
  return <div className="flex items-baseline gap-3">
    <h1 className="font-display text-xl font-semibold tracking-tight">Almoxarifado</h1>
    <p className="hidden text-xs text-muted-foreground md:block">Maquete 3D do CD: busque um item ou clique numa caixa.</p>
  </div>;
}

/** Esqueleto no formato da página (maquete + coluna da busca) enquanto confere o acesso; antes a página ficava em branco. */
function AlmSkeleton() {
  return <div className="flex min-h-[calc(100dvh-7rem)] flex-col gap-3">
    <DashTitle />
    <div role="status" aria-label="Carregando a maquete" className="grid flex-1 gap-3 rounded-2xl border border-border bg-card p-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <span className="sr-only">Carregando a maquete…</span>
      <div className="result-skeleton min-h-[28rem] rounded-xl bg-muted/60" />
      <div className="flex flex-col gap-2"><div className="result-skeleton h-9 rounded-md bg-muted" /><div className="result-skeleton h-3 w-3/4 rounded bg-muted" /><div className="result-skeleton h-3 w-1/2 rounded bg-muted" /></div>
    </div>
  </div>;
}

