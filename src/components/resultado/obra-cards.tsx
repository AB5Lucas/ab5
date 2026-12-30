/**
 * Quadros da obra no dashboard dos Resultados (01/12, a pedido): RDOs preenchidos com prévia das fotos,
 * despesas lançadas e pedidos com valores. Leem só o que mostram (RDOs/fotos e lançamentos dos serviços
 * escolhidos no período); os números do resultado continuam vindo do results-engine.
 */
import { FIN_TIP } from "@/lib/finance-glossary";
import { useGrow } from "@/hooks/use-grow";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { CountUp } from "@/components/count-up";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brlK } from "@/components/overview/finance-top-cards";
import { cn } from "@/lib/utils";

const fmtDate = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const chunks = <T,>(a: T[], n = 150) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

type Rdo = { id: string; report_date: string; status: string | null; number: number | null; work_id: string | null };
type Photo = { id: string; url: string; date: string; description: string | null; number: number | null };

/** RDOs dos serviços no período e as fotos mais recentes (até 12). */
export function useObraRdos(workIds: string[], from?: string, to?: string) {
  const ids = useMemo(() => [...new Set(workIds)].sort(), [workIds]);
  return useQuery({
    queryKey: ["result-obra-rdos", ids.join(","), from ?? "", to ?? ""],
    enabled: ids.length > 0,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const lists = await Promise.all(chunks(ids).map((c) => fetchAll<Rdo>((a, b) => {
        let q = supabase.from("rdos").select("id, report_date, status, number, work_id").in("work_id", c);
        if (from) q = q.gte("report_date", from);
        if (to) q = q.lte("report_date", to);
        return q.order("id").range(a, b) as never;
      })));
      const rdos = lists.flat().filter((r) => r.report_date).sort((a, b) => b.report_date.localeCompare(a.report_date));
      // Fotos: dos RDOs mais recentes primeiro (até 80 RDOs), 12 no máximo.
      const recent = rdos.slice(0, 80);
      const byId = new Map(recent.map((r) => [r.id, r]));
      let media: { id: string; rdo_id: string; storage_path: string; description: string | null; created_at: string }[] = [];
      if (recent.length) {
        const { data } = await supabase.from("rdo_media").select("id, rdo_id, storage_path, description, created_at")
          .in("rdo_id", recent.map((r) => r.id)).eq("kind", "photo").order("created_at", { ascending: false }).limit(60);
        media = (data ?? []) as typeof media;
      }
      media.sort((a, b) => (byId.get(b.rdo_id)?.report_date ?? "").localeCompare(byId.get(a.rdo_id)?.report_date ?? "") || b.created_at.localeCompare(a.created_at));
      const top = media.slice(0, 12);
      const urls = top.length ? (await supabase.storage.from("rdo-media").createSignedUrls(top.map((m) => m.storage_path), 300)).data ?? [] : [];
      const photos: Photo[] = top.map((m, i) => ({ id: m.id, url: urls[i]?.signedUrl ?? "", date: byId.get(m.rdo_id)?.report_date ?? m.created_at.slice(0, 10), description: m.description, number: byId.get(m.rdo_id)?.number ?? null }))
        .filter((p) => p.url);
      return { rdos, photos };
    },
  });
}

/**
 * RDOs preenchidos (finalizados × rascunho), quadradinhos por dia (escuro = finalizado, médio = rascunho,
 * tracejado = dia com equipe sem RDO) e a prévia das fotos; clicar numa foto abre maior.
 */
export function RdoPhotosBody({ data, loading, teamDays, from, to }: {
  data?: { rdos: Rdo[]; photos: Photo[] } | undefined; loading?: boolean; teamDays: Set<string>; from?: string | undefined; to?: string | undefined;
}) {
  const [view, setView] = useState<Photo | null>(null);
  const rdos = data?.rdos ?? [];
  const fin = rdos.filter((r) => r.status && r.status !== "draft").length;
  const draft = rdos.length - fin;
  const byDay = new Map<string, "fin" | "draft">();
  for (const r of rdos) { const d = r.report_date.slice(0, 10); if (byDay.get(d) !== "fin") byDay.set(d, r.status && r.status !== "draft" ? "fin" : "draft"); }
  const today = new Date().toISOString().slice(0, 10);
  const end = [to, today].filter(Boolean).sort()[0]!;
  const start = from ?? [...teamDays, ...byDay.keys()].sort()[0] ?? end;
  const days: string[] = [];
  for (let t = Date.parse(`${end}T12:00:00Z`); days.length < 42 && new Date(t).toISOString().slice(0, 10) >= start; t -= 86_400_000) days.unshift(new Date(t).toISOString().slice(0, 10));
  const missing = days.filter((d) => teamDays.has(d) && !byDay.has(d)).length;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-display text-3xl font-semibold tabular-nums">{loading ? "…" : <CountUp value={rdos.length} />}</p>
          <p className="text-[11px] text-muted-foreground">RDOs no período</p>
        </div>
        <div className="text-right text-[11px] leading-tight">
          <p><b className="tabular-nums">{fin}</b> <span className="text-muted-foreground">finalizados</span></p>
          <p><b className="tabular-nums">{draft}</b> <span className="text-muted-foreground">em rascunho</span></p>
          <p className={cn(missing && "text-destructive")}><b className="tabular-nums">{missing}</b> <span className={cn(!missing && "text-muted-foreground")}>dia(s) com equipe sem RDO</span></p>
        </div>
      </div>
      {days.length > 0 && (
        <div className="mt-2 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-[3px]" title="Últimos dias do período: escuro = RDO finalizado, médio = rascunho, tracejado = equipe sem RDO">
          {days.map((d, i) => {
            const s = byDay.get(d);
            const team = teamDays.has(d);
            return <span key={d} title={`${fmtDate(d)}: ${s === "fin" ? "RDO finalizado" : s === "draft" ? "RDO em rascunho" : team ? "equipe sem RDO" : "sem equipe"}`}
              className={cn("ov-grow aspect-square rounded-[3px]", s === "fin" ? "bg-foreground" : s === "draft" ? "bg-foreground/45" : team ? "border border-dashed border-destructive/60" : "bg-muted/50")}
              style={{ animationDelay: `${i * 12}ms` }} />;
          })}
        </div>
      )}
      <p className="mb-1.5 mt-3 text-[10px] text-muted-foreground">Fotos recentes</p>
      <div className="min-h-0 flex-1 overflow-hidden">
        {loading ? <div className="grid grid-cols-3 gap-1.5">{Array.from({ length: 6 }, (_, i) => <span key={i} className="aspect-square animate-pulse rounded-lg bg-muted" />)}</div>
          : data?.photos.length ? (
            <div className="grid grid-cols-3 gap-1.5">
              {data.photos.map((p, i) => (
                <button key={p.id} type="button" onClick={(e) => { e.stopPropagation(); setView(p); }} title={`${fmtDate(p.date)}${p.number ? ` · RDO ${p.number}` : ""}${p.description ? ` · ${p.description}` : ""}`}
                  className="ov-fade group/ph relative aspect-square overflow-hidden rounded-lg bg-muted" style={{ animationDelay: `${Math.min(i, 15) * 50}ms` }}>
                  <img src={p.url} alt={p.description ?? "Foto do RDO"} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover/ph:scale-105" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-1 pb-0.5 pt-3 text-left text-[9px] font-medium text-white">{fmtDate(p.date).slice(0, 5)}</span>
                </button>
              ))}
            </div>
          ) : <p className="flex items-center gap-1.5 pt-2 text-[11px] text-muted-foreground"><ImageOff className="h-3.5 w-3.5" />Nenhuma foto anexada nos RDOs.</p>}
      </div>
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-3xl" onClick={(e) => e.stopPropagation()}>
          <DialogHeader><DialogTitle>{view ? `${fmtDate(view.date)}${view.number ? ` · RDO ${view.number}` : ""}` : ""}</DialogTitle></DialogHeader>
          {view && <img src={view.url} alt={view.description ?? "Foto do RDO"} className="max-h-[75vh] w-full rounded-lg object-contain" />}
          {view?.description && <p className="text-sm text-muted-foreground">{view.description}</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Entry = { id: string; entry_date: string; category: string; description: string | null; amount: number; work_id: string | null };

/** Lançamentos de custo (tudo menos faturamento) dos serviços no período. */
export function useObraExpenses(workIds: string[], from?: string, to?: string) {
  const ids = useMemo(() => [...new Set(workIds)].sort(), [workIds]);
  return useQuery({
    queryKey: ["result-obra-expenses", ids.join(","), from ?? "", to ?? ""],
    enabled: ids.length > 0,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const lists = await Promise.all(chunks(ids).map((c) => fetchAll<Entry>((a, b) => {
        let q = supabase.from("work_entries").select("id, entry_date, category, description, amount, work_id").in("work_id", c).eq("sync_cancelled", false).neq("category", "faturamento");
        if (from) q = q.gte("entry_date", from);
        if (to) q = q.lte("entry_date", to);
        return q.order("id").range(a, b) as never;
      })));
      return lists.flat().sort((a, b) => b.entry_date.localeCompare(a.entry_date) || Number(b.amount) - Number(a.amount));
    },
  });
}

/** Categorias na barra das despesas (as maiores) e os cinzas das que não são mão de obra nem materiais. */
const MAX_CATS = 5;
const GRAYS = ["bg-foreground/55", "bg-foreground/35", "bg-foreground/20", "bg-foreground/10"];

/** Despesas lançadas: total, soma por categoria e a lista dos lançamentos (mais recentes primeiro). */
export function ExpensesBody({ entries, loading, catLabel, workName }: {
  entries?: Entry[] | undefined; loading?: boolean; catLabel: (c: string) => string; workName?: ((id: string | null) => string | undefined) | undefined;
}) {
  const list = entries ?? [];
  const grow = useGrow(list.length);
  const total = list.reduce((a, e) => a + Number(e.amount || 0), 0);
  const cats = [...list.reduce((m, e) => m.set(e.category, (m.get(e.category) ?? 0) + Number(e.amount || 0)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  // Cor pela categoria, não pela posição: mão de obra em preto, materiais em vermelho e o restante em tons de cinza
  // (do mais escuro para o mais claro, na ordem do valor).
  const shown = cats.slice(0, MAX_CATS);
  let gray = 0;
  const tone = new Map(shown.map(([c]) => [c, c === "mao_obra" ? "bg-foreground" : c === "materiais" ? "bg-destructive" : GRAYS[Math.min(gray++, GRAYS.length - 1)]!]));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-display text-2xl font-semibold tabular-nums" title={brl(total)}>{loading ? "…" : <CountUp value={brlK(total)} />}</p>
          <p className="text-[11px] text-muted-foreground">{list.length} lançamento{list.length === 1 ? "" : "s"} no período</p>
        </div>
      </div>
      {total > 0 && (
        <>
          <div className="mt-2 flex h-2 gap-px overflow-hidden rounded-full bg-muted">
            {shown.map(([c, v], i) => <div key={c} className={cn("ov-widen h-full", tone.get(c))} style={{ width: `${(v / total) * 100}%`, animationDelay: `${i * 90}ms` }} title={`${catLabel(c)}: ${brl(v)}`} />)}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px]">
            {shown.map(([c, v]) => (
              <div key={c} className="flex min-w-0 items-center justify-between gap-1.5">
                <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><span className={cn("h-2 w-2 shrink-0 rounded-full", tone.get(c))} /><span className="truncate">{catLabel(c)}</span></span>
                <span className="shrink-0 tabular-nums">{brlK(v)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="mt-2 min-h-0 flex-1 overflow-auto border-t pt-1">
        {loading ? <div className="space-y-1.5 pt-1">{Array.from({ length: 6 }, (_, i) => <span key={i} className="block h-6 animate-pulse rounded bg-muted" />)}</div>
          : list.length ? <>{list.slice(0, grow.count).map((e, i) => (
            <div key={e.id} className="ov-fade flex items-start justify-between gap-2 border-b border-border/50 py-1.5 text-[11px] last:border-0" style={{ animationDelay: `${Math.min(i, 15) * 30}ms` }}>
              <div className="min-w-0">
                <p className="truncate font-medium" title={e.description ?? ""}>{e.description || catLabel(e.category)}</p>
                <p className="truncate text-[10px] text-muted-foreground">{fmtDate(e.entry_date)} · {catLabel(e.category)}{workName?.(e.work_id) ? ` · ${workName(e.work_id)}` : ""}</p>
              </div>
              <span className="shrink-0 tabular-nums" title={brl(Number(e.amount))}>{brlK(Number(e.amount))}</span>
            </div>
          ))}{grow.more && <div ref={grow.ref} className="h-8" />}</> : <p className="pt-2 text-[11px] text-muted-foreground">Nenhuma despesa lançada no período.</p>}
      </div>
    </div>
  );
}

type LaborRow = { id: string; name: string; hours: number; cost: number; days: number; rate: number; cycles?: string[] };
const num1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Custo de MO por colaborador: total e a lista (maior custo primeiro) com horas, valor médio da hora e custo; os dias vão embaixo do nome. */
export function LaborBody({ rows, total, loading, onRate, extra = 0 }: {
  rows: LaborRow[]; total: number; loading?: boolean;
  /** Horas extras do período. As normais são o resto das horas da lista, para a barra fechar com o total mostrado. */
  extra?: number;
  /** Ação do valor da hora (abre o que entra nele), quando a pessoa tem folha no período. */
  onRate?: ((l: LaborRow) => (() => void) | undefined) | undefined;
}) {
  const grow = useGrow(rows.length);
  const hours = rows.reduce((a, l) => a + l.hours, 0);
  const extraH = Math.min(hours, Math.max(0, extra));
  const split = [
    { label: "Horas normais", v: hours - extraH, tone: "bg-foreground" },
    { label: "Horas extras", v: extraH, tone: "bg-destructive" },
  ];
  const cols = "grid grid-cols-[minmax(0,1fr)_2.5rem_3rem_3.25rem] items-center gap-x-1.5";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-display text-2xl font-semibold tabular-nums" title={brl(total)}>{loading ? "…" : <CountUp value={brlK(total)} />}</p>
          <p className="text-[11px] text-muted-foreground">{rows.length} colaborador{rows.length === 1 ? "" : "es"} no período</p>
        </div>
        {!loading && rows.length > 0 && (
          <div className="text-right text-[11px] leading-tight">
            <p><b className="tabular-nums">{num1(hours)}</b> <span className="text-muted-foreground">horas</span></p>
            <p><b className="tabular-nums">{hours > 0 ? brl(total / hours) : "—"}</b> <span className="text-muted-foreground">por hora</span></p>
          </div>
        )}
      </div>
      {/* Horas normais (preto) × extras (vermelho): mesma barra e legenda das Despesas lançadas. */}
      {!loading && hours > 0 && (
        <>
          <div className="mt-2 flex h-2 gap-px overflow-hidden rounded-full bg-muted">
            {split.filter((p) => p.v > 0).map((p, i) => <div key={p.label} className={cn("ov-widen h-full", p.tone)} style={{ width: `${(p.v / hours) * 100}%`, animationDelay: `${i * 90}ms` }} title={`${p.label}: ${num1(p.v)} h`} />)}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px]">
            {split.map((p) => (
              <div key={p.label} className="flex min-w-0 items-center justify-between gap-1.5">
                <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><span className={cn("h-2 w-2 shrink-0 rounded-full", p.tone)} /><span className="truncate">{p.label}</span></span>
                <span className="shrink-0 tabular-nums">{num1(p.v)} h · {Math.round((p.v / hours) * 100)}%</span>
              </div>
            ))}
          </div>
        </>
      )}
      {/* Cabeçalho dentro da rolagem (fixo no topo): fica alinhado com as linhas mesmo com a barra de rolagem. */}
      <div className="mt-2 min-h-0 flex-1 overflow-auto border-t">
        {loading ? <div className="space-y-1.5 pt-2">{Array.from({ length: 8 }, (_, i) => <span key={i} className="block h-6 animate-pulse rounded bg-muted" />)}</div>
          : rows.length ? <>
            <div className={cn(cols, "sticky top-0 z-10 border-b bg-card py-1.5 text-[10.5px] text-muted-foreground")}>
              <span>Colaborador</span><span className="text-right">Horas</span><span className="text-right">R$/h</span><span className="text-right">Custo</span>
            </div>
            {rows.slice(0, grow.count).map((l, i) => {
              const rate = l.hours > 0 ? l.cost / l.hours : l.rate;
              const open = onRate?.(l);
              const rateText = brl(rate).replace(/^R\$\s*/, "");
              return (
                <div key={l.id} className={cn(cols, "ov-fade border-b border-border/50 py-1.5 text-[11px] tabular-nums last:border-0")} style={{ animationDelay: `${Math.min(i, 15) * 30}ms` }}>
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={l.name}>{l.name}</p>
                    <p className="text-[10px] text-muted-foreground">{num1(l.days)} dia{l.days <= 1 ? "" : "s"}</p>
                  </div>
                  <span className="text-right">{num1(l.hours)}</span>
                  {open ? <button type="button" className="text-right underline decoration-dotted underline-offset-2" title="Custo médio por hora no período. Clique para ver o que entra no valor da hora." onClick={(e) => { e.stopPropagation(); open(); }}>{rateText}</button>
                    : <span className="text-right">{rateText}</span>}
                  <span className="text-right font-medium" title={brl(l.cost)}>{Math.round(l.cost).toLocaleString("pt-BR")}</span>
                </div>
              );
            })}
            {grow.more && <div ref={grow.ref} className="h-8" />}
          </> : <p className="pt-2 text-[11px] text-muted-foreground">Sem mão de obra no período.</p>}
      </div>
    </div>
  );
}

type Order = { number?: unknown; value?: unknown; date?: unknown; workName?: string };

/** Pedidos e valores: total, faturado × saldo e a lista dos pedidos (maior primeiro). */
export function OrdersBody({ orders, billed, emptyHint, dark }: { orders: Order[]; billed: number; emptyHint: string; dark?: boolean }) {
  const list = orders.map((o) => ({ ...o, v: Number(o.value) || 0 })).sort((a, b) => b.v - a.v);
  const grow = useGrow(list.length);
  const total = list.reduce((a, o) => a + o.v, 0);
  const max = Math.max(1, ...list.map((o) => o.v));
  return (
    <div className={cn("flex h-full min-h-0 flex-col", dark && "invert-scope")}>
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-display text-2xl font-semibold tabular-nums" title={`Total dos pedidos lançados no serviço: ${brl(total)}`}><CountUp value={brlK(total)} /></p>
          <p className="text-[11px] text-muted-foreground">{list.length} pedido{list.length === 1 ? "" : "s"}</p>
        </div>
        <div className="flex gap-4 text-right">
          <div title={`${FIN_TIP.faturado} Valor: ${brl(billed)}`}>
            <p className="text-xs text-muted-foreground">Faturado</p>
            <p className="font-display text-lg font-semibold leading-tight tabular-nums">{brlK(billed)}</p>
          </div>
          <div title={`A faturar: total dos pedidos − notas já emitidas. Valor: ${brl(Math.max(0, total - billed))}`}>
            <p className="text-xs text-muted-foreground">A faturar</p>
            <p className="font-display text-lg font-semibold leading-tight tabular-nums">{brlK(Math.max(0, total - billed))}</p>
          </div>
        </div>
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted"><div className="ov-widen h-full bg-foreground" style={{ width: `${total ? Math.min(100, (billed / total) * 100) : 0}%` }} /></div>
      <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-auto">
        {list.length ? <>{list.slice(0, grow.count).map((o, i) => (
          <div key={i} className="ov-fade text-[11px]" style={{ animationDelay: `${Math.min(i, 15) * 50}ms` }} title={`${String(o.number || "Sem número")}${o.workName ? ` · ${o.workName}` : ""}: ${brl(o.v)}`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate">{String(o.number || "Sem número")}{o.date ? <span className="text-muted-foreground"> · {fmtDate(String(o.date))}</span> : null}</span>
              <span className="shrink-0 font-medium tabular-nums">{brlK(o.v)}</span>
            </div>
            {o.workName && <p className="truncate text-[10px] text-muted-foreground">{o.workName}</p>}
            <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-muted"><div className="ov-widen h-full bg-foreground/60" style={{ width: `${(o.v / max) * 100}%`, animationDelay: `${Math.min(i, 15) * 50}ms` }} /></div>
          </div>
        ))}{grow.more && <div ref={grow.ref} className="h-8" />}</> : <p className="text-[11px] text-muted-foreground">{emptyHint}</p>}
      </div>
    </div>
  );
}
