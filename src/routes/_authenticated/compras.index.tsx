import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useAccess } from "@/hooks/use-access";
import { useCurrentUser } from "@/hooks/use-auth";
import { useWorkScope } from "@/hooks/use-work-scope";
import { MoneyGuard } from "@/components/money-guard";
import { MENU_GROUPS } from "@/lib/menu";
import { FitScreen } from "@/components/overview/fit-screen";
import { Big, HoverBars, LineArea, OverviewCard } from "@/components/overview/charts";
import { DeadlineGauge, DONUT_FILLS, GAUGE_FILLS, LinkTreemap, ParetoColumns, PartsDonut, PurchaseBelt } from "@/components/overview/purchase-charts";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { recommendation, type Criterion, type QuoteItemLite, type QuoteLite, type ScItemLite } from "@/lib/purchase-quotes";
import {
  boughtItems, bucketSum, budgetSummary, categoryCounts, deadlineSummary, leadTimes, monthLong, purchasePeriod, purchaseStages, reportMonths,
  PURCHASE_PERIODS, type OvItem, type OvSc, type PurchasePeriod,
} from "@/lib/purchase-overview";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/compras/")({
  pendingComponent: DashboardSkeleton,
  head: () => ({ meta: [{ title: "Compras | AB5 Hub" }, { name: "description", content: "Visão geral de compras: esteira das SCs por etapa, valor comprado, prazos, verba e lançamentos por cliente." }, { property: "og:title", content: "Compras | AB5 Hub" }, { property: "og:description", content: "Visão geral de compras: esteira das SCs por etapa, valor comprado, prazos, verba e lançamentos por cliente." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ComprasOverview,
});

const todayIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlK = (v: number) => Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1e4 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v);
const days = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

/** Visão geral do módulo Compras (05/12): esteira das SCs no quadro principal + quadros das abas. */
function ComprasOverview() {
  const { canAccess, loading } = useAccess();
  const { user, canSeeValues } = useCurrentUser();
  // Exceção da Vitória Brasilino (23/12): vê os R$ deste dashboard sem ser coordenadora. Espera a resposta antes de mostrar,
  // porque o MoneyGuard troca os dígitos na tela; se a consulta falhar, segue borrado.
  const vitoria = useQuery({
    queryKey: ["purchase-fa-vitoria"], staleTime: Infinity, enabled: !loading && !canSeeValues,
    queryFn: async () => { const { data, error } = await supabase.rpc("purchase_fa_vitoria" as never); if (error) throw error; return data as unknown as string | null; },
  });
  const nav = useNavigate();
  const allowed = (MENU_GROUPS.find((g) => g.overview === "/compras")?.items ?? []).some((i) => canAccess(i.url));
  useEffect(() => { if (!loading && !allowed) nav({ to: "/dashboard", replace: true }); }, [loading, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading || (!canSeeValues && vitoria.isPending)) return <DashboardSkeleton />;
  if (!allowed) return null;
  return <><MoneyGuard allow={!!user && vitoria.data === user.id} /><Overview reportOk={canAccess("/obras/compras")} /></>;
}

type Sc = OvSc & { rec_criteria: string[] | null };
type Item = OvItem & ScItemLite;

function Overview({ reportOk }: { reportOk: boolean }) {
  const [period, setPeriod] = useState<PurchasePeriod>("mes");
  const today = todayIso();
  const r = purchasePeriod(period, today);

  // SCs, itens e cotações que a pessoa enxerga (a RLS decide), como nas listas de Compras.
  const base = useQuery({
    queryKey: ["compras-overview"],
    staleTime: 60_000,
    queryFn: async () => {
      const [scs, items, quotes, qItems] = await Promise.all([
        fetchAll<Sc>((a, b) => supabase.from("purchase_requests").select("id, request_date, status, status_at, stage, sent_at, due_date, priority, category, fa_state, rec_criteria").order("id").range(a, b) as never),
        fetchAll<Item>((a, b) => supabase.from("purchase_request_items").select("id, request_id, item_no, quantity, unit, description, budget, rec_quote_item_id, status, status_at").order("id").range(a, b) as never),
        fetchAll<QuoteLite & { request_id: string }>((a, b) => supabase.from("purchase_quotes").select("*").order("id").range(a, b) as never),
        fetchAll<QuoteItemLite>((a, b) => supabase.from("purchase_quote_items").select("*").order("id").range(a, b) as never),
      ]);
      // Valor de cada item comprado = melhor escolha da Recomendação da SC (mesma conta das listas).
      const bought = new Set(items.filter((i) => i.status === "COMPRADO" || i.status === "ALMOXARIFADO").map((i) => i.request_id));
      // Agrupados uma vez por SC/cotação (antes cada SC percorria as listas inteiras: SC × linhas, travava a tela).
      const group = <T, K>(xs: T[], key: (x: T) => K) => { const m = new Map<K, T[]>(); for (const x of xs) { const k = key(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); } return m; };
      const itemsBySc = group(items, (i) => i.request_id), quotesOfSc = group(quotes, (q) => q.request_id), qItemsByQuote = group(qItems, (x) => x.quote_id);
      const qOrder = new Map(qItems.map((x, i) => [x, i] as const)); // mantém a ordem original (empates da recomendação)
      const chosen = new Map<string, number>();
      for (const sc of scs) {
        if (!bought.has(sc.id)) continue;
        const its = itemsBySc.get(sc.id) ?? [];
        const qs = quotesOfSc.get(sc.id) ?? [];
        if (!qs.length) continue;
        const rec = recommendation(its, qs, qs.flatMap((q) => qItemsByQuote.get(q.id) ?? []).sort((a, b) => qOrder.get(a)! - qOrder.get(b)!), (sc.rec_criteria ?? ["valor"]) as Criterion[]);
        for (const row of rec.rows) if (row.chosen) chosen.set(row.item.id, row.chosen.total);
      }
      const quotesBySc = new Map<string, number>();
      for (const q of quotes) quotesBySc.set(q.request_id, (quotesBySc.get(q.request_id) ?? 0) + 1);
      return { scs, items, chosen, quotesBySc };
    },
  });

  // Relatório (lançamentos por cliente), com o mesmo escopo de clientes/obras da aba Relatório.
  const scope = useWorkScope();
  const report = useQuery({
    queryKey: ["compras-overview-report", scope.scoped, [...scope.clientIds].join(",")],
    enabled: reportOk && scope.ready,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [lines, works, clients] = await Promise.all([
        fetchAll<{ id: string; ref_month: string; pending_amount: number | null }>((a, b) => supabase.from("purchase_cc_lines").select("id, ref_month, pending_amount").order("id").range(a, b) as never),
        fetchAll<{ id: string; client_id: string | null }>((a, b) => supabase.from("works").select("id, client_id").order("id").range(a, b) as never),
        supabase.from("clients").select("id, name"),
      ]);
      return { lines, works, clients: clients.data ?? [] };
    },
  });
  const months = useMemo(() => reportMonths(period, today, (report.data?.lines ?? []).map((l) => l.ref_month)), [report.data, period, today]);
  const entries = useQuery({
    queryKey: ["compras-overview-entries", months.join(",")],
    enabled: !!report.data && months.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const ids = report.data!.lines.filter((l) => months.includes(l.ref_month)).map((l) => l.id);
      // Blocos de 200 linhas buscados ao mesmo tempo (antes um depois do outro).
      const chunks: string[][] = [];
      for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
      const parts = await Promise.all(chunks.map(async (chunk) => {
        const got: { work_id: string; amount: number }[] = [];
        for (let page = 0; ; page++) {
          const { data, error } = await supabase.from("work_entries").select("work_id, amount").in("purchase_cc_id", chunk).order("id").range(page * 1000, page * 1000 + 999);
          if (error) throw error;
          got.push(...(data ?? []));
          if (!data || data.length < 1000) break;
        }
        return got;
      }));
      return parts.flat();
    },
  });

  const d = useMemo(() => {
    if (!base.data) return null;
    const { scs, items, chosen, quotesBySc } = base.data;
    const bought = boughtItems(items, chosen, r.from, r.to);
    const prevBought = boughtItems(items, chosen, r.prevFrom, r.prevTo);
    const value = bought.reduce((a, i) => a + i.value, 0), prevValue = prevBought.reduce((a, i) => a + i.value, 0);
    const scsBought = new Set(bought.map((i) => i.request_id)).size;
    return {
      value, prevValue, items: bought.length, byBudget: bought.filter((i) => !i.quoted).length, scsBought,
      created: scs.filter((s) => s.request_date >= r.from && s.request_date <= r.to).length,
      bars: bucketSum(bought, r, (i) => i.status_at, (i) => i.value),
      stages: purchaseStages(scs, quotesBySc, r, today),
      deadline: deadlineSummary(scs, today),
      lead: leadTimes(scs, r, today),
      budget: budgetSummary(bought),
      cats: categoryCounts(scs, r),
    };
  }, [base.data, r.from, r.to, r.prevFrom, r.prevTo, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const byClient = useMemo(() => {
    if (!report.data || !entries.data) return null;
    const work = new Map(report.data.works.map((w) => [w.id, w]));
    const name = new Map(report.data.clients.map((c) => [c.id, c.name]));
    const m = new Map<string, number>();
    for (const e of entries.data) {
      const w = work.get(e.work_id);
      if (!scope.allowWork(w ? { id: w.id, client_id: w.client_id } : null)) continue;
      const k = (w?.client_id && name.get(w.client_id)) || "Sem cliente";
      m.set(k, (m.get(k) ?? 0) + Number(e.amount));
    }
    const rows = [...m.entries()].map(([label, value]) => ({ label, value })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    const lines = report.data.lines.filter((l) => months.includes(l.ref_month));
    return { rows, total: rows.reduce((a, x) => a + x.value, 0), pending: lines.reduce((a, l) => a + Number(l.pending_amount ?? 0), 0) };
  }, [report.data, entries.data, months, scope]);

  const delta = d && d.prevValue ? ((d.value - d.prevValue) / d.prevValue) * 100 : null;
  return (
    <FitScreen>
      <div className="flex flex-col gap-3 lg:h-full">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-xl font-semibold tracking-tight">Compras</h1>
            <p className="hidden text-xs text-muted-foreground md:block">Clique em um quadro ou numa etapa da esteira para abrir a aba.</p>
          </div>
          <div className="flex rounded-full border bg-muted/40 p-0.5 text-xs">
            {PURCHASE_PERIODS.map((p) => (
              <button key={p.key} type="button" onClick={() => setPeriod(p.key)}
                className={cn("rounded-full px-3 py-1 transition-colors duration-300", period === p.key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>{p.label}</button>
            ))}
          </div>
        </div>
        {!d ? <DashboardSkeleton /> : (
          <div key={period} className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
            <div className="grid gap-3 md:grid-cols-2 lg:h-[13.25rem] lg:shrink-0 lg:grid-cols-4">
              <OverviewCard dark title={`Comprado ${r.label}`} to="/compras/comprador" linkLabel="Abrir Comprador" className="min-h-0" bodyClassName="flex min-h-0 flex-col"
                hint={`Itens marcados COMPRADO ou ALMOXARIFADO no período (data do status do item), pelo valor da melhor escolha da Recomendação; item sem cotação entra pela verba${d.byBudget ? ` (${d.byBudget} neste período)` : ""}. Comparado com ${r.prevLabel}.`}>
                <Big dark value={brlK(d.value)} delta={delta} />
                <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] text-background/60">
                  <div>SCs abertas<b className="block font-display text-base text-background tabular-nums">{d.created}</b></div>
                  <div>Itens comprados<b className="block font-display text-base text-background tabular-nums">{d.items}</b></div>
                  <div>Ticket médio<b className="block font-display text-base text-background tabular-nums">{d.scsBought ? brlK(d.value / d.scsBought) : "—"}</b></div>
                </div>
                <div className="mt-auto"><HoverBars dark data={d.bars} format={brl} height="h-9" /></div>
              </OverviewCard>

              <OverviewCard title="Controle de prazo" to="/compras/solicitacoes" linkLabel="Abrir Solicitações" className="min-h-0" bodyClassName="flex min-h-0 flex-col"
                hint="SCs enviadas e não encerradas pelo Controle de prazo: prazo de entrega × hoje (mesma coluna da tabela)">
                <DeadlineGauge total={d.deadline.total} parts={[
                  { label: "Dentro do prazo", value: d.deadline.dentro, fill: GAUGE_FILLS.solid },
                  { label: "No limite", value: d.deadline.limite, fill: GAUGE_FILLS.mid },
                  { label: "Fora do prazo", value: d.deadline.fora, fill: "var(--destructive)" },
                  { label: "Sem prazo", value: d.deadline.sem, fill: GAUGE_FILLS.light },
                ]} />
                <div className="flex flex-wrap justify-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-[2px] bg-foreground" />Dentro {d.deadline.dentro}</span>
                  <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-[2px] bg-foreground/40" />No limite {d.deadline.limite}</span>
                  <span className={cn("flex items-center gap-1", d.deadline.fora > 0 && "font-medium text-destructive")}><i className="h-2 w-2 rounded-[2px] bg-destructive" />Fora {d.deadline.fora}</span>
                  <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-[2px] bg-muted" />Sem prazo {d.deadline.sem}</span>
                </div>
              </OverviewCard>

              <OverviewCard title="Tempo até a compra" to="/compras/comprador" linkLabel="Abrir Comprador" className="min-h-0" bodyClassName="flex min-h-0 flex-col"
                hint="Dias da data da SC até a data do status COMPRA EFETIVADA / ALMOXARIFADO: média no período e linha dos últimos 6 meses">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-display text-3xl font-semibold tabular-nums">{days(d.lead.avg)}</span>
                  <span className="text-xs text-muted-foreground">{d.lead.avg == null ? "nenhuma compra no período" : `dia${d.lead.avg === 1 ? "" : "s"} em média · ${d.lead.n} SC${d.lead.n === 1 ? "" : "s"}`}</span>
                  {d.lead.emergency != null && <span className="rounded-full bg-destructive px-1.5 py-0.5 text-[11px] text-white">{days(d.lead.emergency)} dia nas emergências</span>}
                </div>
                <LineArea className="mt-auto" height="h-16" data={d.lead.months.map((m) => ({ label: m.label, a: m.avg ?? 0, tip: `${m.label}: ${m.n} compra${m.n === 1 ? "" : "s"}` }))}
                  format={(x) => `${days(x.a)} dia(s) em média`} />
              </OverviewCard>

              <OverviewCard title="Verba × comprado" to="/compras/aprovacao-compra" linkLabel="Abrir Aprovador" className="min-h-0" bodyClassName="grid min-h-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-4"
                hint="Itens comprados no período pela Situação da verba da Recomendação (valor escolhido × verba do item); itens sem cotação ou sem verba ficam fora da conta">
                <PartsDonut className="h-[clamp(96px,17vh,150px)] w-[clamp(96px,17vh,150px)]" center={d.budget.pct == null ? "—" : `${Math.round(d.budget.pct)}%`} sub="na verba" parts={[
                  { label: "Dentro da verba", value: d.budget.abaixo, fill: DONUT_FILLS.solid },
                  { label: "No limite da verba", value: d.budget.igual, fill: DONUT_FILLS.mid },
                  { label: "Acima da verba", value: d.budget.acima, fill: "var(--destructive)" },
                ]} />
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    <div><p className="text-[11px] text-muted-foreground">Verba</p><p className="truncate font-display text-lg font-semibold leading-tight tabular-nums">{brlK(d.budget.budget)}</p></div>
                    <div><p className="text-[11px] text-muted-foreground">Comprado</p><p className="truncate font-display text-lg font-semibold leading-tight tabular-nums">{brlK(d.budget.spent)}</p></div>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 rounded-lg bg-muted/60 px-2 py-1 text-[11px]">
                    <span className="text-muted-foreground">{d.budget.spent > d.budget.budget ? "Acima da verba" : "Economia"}</span>
                    <b className={cn("tabular-nums", d.budget.spent > d.budget.budget && "text-destructive")}>{brlK(Math.abs(d.budget.budget - d.budget.spent))}</b>
                  </div>
                  <div className="grid gap-0.5 text-[11px]">
                    {[["Dentro da verba", d.budget.abaixo, "bg-foreground"], ["No limite", d.budget.igual, "bg-foreground/40"], ["Acima da verba", d.budget.acima, "bg-destructive"]].map(([l, v, c]) => (
                      <div key={l as string} className={cn("flex items-center gap-1.5", l === "Acima da verba" && Number(v) > 0 && "font-medium text-destructive")}>
                        <i className={cn("h-2 w-2 shrink-0 rounded-[2px]", c as string)} /><span className="flex-1 truncate">{l}</span><span className="tabular-nums">{v} {Number(v) === 1 ? "item" : "itens"}</span>
                      </div>
                    ))}
                    {d.budget.sem > 0 && <p className="text-[11px] text-muted-foreground">{d.budget.sem} sem verba ou cotação (fora da conta)</p>}
                  </div>
                </div>
              </OverviewCard>
            </div>

            {/* Meio: esteira de ponta a ponta; cada etapa abre a aba dela. */}
            <OverviewCard dark arrowOnly title={`Esteira de compras — SCs em cada etapa`} to="/compras/solicitacoes" linkLabel="Abrir Solicitações"
              hint="Solicitação = SCs abertas no período; Validação, Cotação e Aprovação = SCs que estão nessas etapas agora; Compra = SCs compradas no período. Clique numa etapa para abrir a aba."
              className="min-h-[22rem] lg:min-h-0 lg:flex-1" bodyClassName="flex min-h-0 flex-col">
              <PurchaseBelt
                stages={[
                  { label: "Solicitação", value: d.stages.created, sub: `SCs abertas ${r.label}`, chips: d.stages.drafts ? [{ text: `${d.stages.drafts} rascunho${d.stages.drafts > 1 ? "s" : ""}` }] : [], to: "/compras/solicitacoes", linkLabel: "Abrir Solicitações" },
                  { label: "Validação", value: d.stages.validating, sub: "com o validador", chips: d.stages.oldestVal > 0 ? [{ text: `mais antiga há ${d.stages.oldestVal} dia${d.stages.oldestVal > 1 ? "s" : ""}`, hot: true }] : [], to: "/compras/aprovacao", linkLabel: "Abrir Validação" },
                  { label: "Cotação", value: d.stages.quoting, sub: "no comprador", chips: [...(d.stages.quotes ? [{ text: `${d.stages.quotes} cotaç${d.stages.quotes > 1 ? "ões" : "ão"}` }] : []), ...(d.stages.noQuote ? [{ text: `${d.stages.noQuote} sem cotação`, hot: true }] : [])], to: "/compras/comprador", linkLabel: "Abrir Comprador" },
                  { label: "Aprovação", value: d.stages.approving, sub: "no Aprovador", chips: d.stages.approvingDue ? [{ text: `${d.stages.approvingDue} no prazo de hoje`, hot: true }] : [], to: "/compras/aprovacao-compra", linkLabel: "Abrir Aprovador" },
                  { label: "Compra", value: d.stages.bought, sub: `compradas ${r.label}`, chips: [...(d.stages.waitingBuy ? [{ text: `${d.stages.waitingBuy} aprovada${d.stages.waitingBuy > 1 ? "s" : ""} a comprar`, hot: true }] : []), ...(d.stages.partial ? [{ text: `${d.stages.partial} parcia${d.stages.partial > 1 ? "is" : "l"}`, hot: true }] : [])], to: "/compras/comprador", linkLabel: "Abrir Comprador" },
                ]}
                cart={{ label: "No carrinho", value: brlK(d.value), sub: `comprados ${r.label}`, chips: d.budget.pct != null ? [{ text: `${Math.round(d.budget.pct)}% na verba` }] : [], to: reportOk ? "/obras/compras" : "/compras/comprador", linkLabel: reportOk ? "Abrir Relatório" : "Abrir Comprador" }}
              />
            </OverviewCard>

            {/* Embaixo: dois quadros de meia largura. */}
            <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-2">
              <OverviewCard arrowOnly title="SCs por categoria" to="/compras/solicitacoes" linkLabel="Abrir Solicitações" className="min-h-[18rem] lg:min-h-0" bodyClassName="min-h-0"
                hint="SCs abertas no período por categoria: a área de cada bloco é o número de SCs. Clique num bloco para abrir Solicitações.">
                {d.cats.length ? (
                  <LinkTreemap rows={d.cats} to="/compras/solicitacoes" unit={["SC", "SCs"]}
                    footer={<><b className="text-foreground tabular-nums">{d.created}</b> SCs {r.label} · {d.cats[0]!.label} é a maior categoria · passe o mouse num bloco</>} />
                ) : <p className="py-6 text-center text-xs text-muted-foreground">Nenhuma SC aberta no período.</p>}
              </OverviewCard>

              <OverviewCard title={`Compras lançadas por cliente${months.length === 1 ? ` — ${monthLong(months[0]!)}` : period === "ano" ? ` — ${today.slice(0, 4)}` : ""}`} to={reportOk ? "/obras/compras" : "/compras/comprador"} linkLabel="Abrir Relatório"
                className="min-h-[18rem] lg:min-h-0" bodyClassName="flex min-h-0 flex-col"
                hint="Custos do relatório de compras (TOTVS) lançados nos serviços, somados pelo cliente do serviço, no mês do período (sem relatório no mês, o último mês com relatório). Colunas da maior para a menor; a linha tracejada é o acumulado em %.">
                {!reportOk ? <p className="py-6 text-center text-xs text-muted-foreground">Sem acesso ao Relatório de compras.</p>
                  : !byClient ? <p className="py-6 text-center text-xs text-muted-foreground">Carregando…</p>
                  : byClient.rows.length ? (
                    <ParetoColumns rows={byClient.rows} format={brlK}
                      footer={<><b className="tabular-nums text-foreground">{brlK(byClient.total)}</b> lançados em {byClient.rows.length} cliente{byClient.rows.length > 1 ? "s" : ""}{byClient.pending > 0 && <> · <span className="text-destructive">{brlK(byClient.pending)} pendentes de decisão</span></>} · linha = acumulado</>} />
                  ) : <p className="py-6 text-center text-xs text-muted-foreground">Nenhum lançamento do relatório no período.</p>}
              </OverviewCard>
            </div>
          </div>
        )}
      </div>
    </FitScreen>
  );
}
