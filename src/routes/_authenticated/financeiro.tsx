import { Fragment, Suspense, lazy, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccess } from "@/hooks/use-access";
import { MENU_GROUPS } from "@/lib/menu";
import { MoneyGuard } from "@/components/money-guard";
import { useWorkScope } from "@/hooks/use-work-scope";
import { FitScreen } from "@/components/overview/fit-screen";
import { Donut, OverviewCard, StackBar } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { MultiFilter } from "@/components/multi-filter";
import { MonthWheel } from "@/components/month-wheel";
import { CashFlowBody, HoursBody, ResultBody, StatusBody } from "@/components/overview/finance-top-cards";
import { MarginPercent } from "@/components/margin-percent";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loadResultShared, monthEnd } from "@/lib/results-engine";
import { buildFinanceGroupsAsync, FIN_TAX, financeBatches, financeList, financeUntil, isHistLine, loadFinanceActive, loadFinanceBackfill, loadFinanceRaws, loadPayrollMonths, PAYROLL_GROUP, type FinanceLine } from "@/lib/finance-data";
import { MARGIN_GOAL } from "@/lib/director-overview";
import { marginPercent } from "@/lib/result-labor";
import { cn } from "@/lib/utils";
import { FinanceNotesList, NotesMark, LineDetailDialog } from "@/components/finance-notes";
import { FIN_TIP, FIN_LINE_TIP } from "@/lib/finance-glossary";

export const Route = createFileRoute("/_authenticated/financeiro")({
  pendingComponent: DashboardSkeleton,
  head: () => ({
    meta: [
      { title: "Financeiro | AB5 Hub" },
      { name: "description", content: "Resultado do período para a diretoria: faturamento, despesas, margem, pedidos em aberto e horas." },
      { property: "og:title", content: "Financeiro | AB5 Hub" },
      { property: "og:description", content: "Faturamento, despesas, margem de contribuição e resumo das obras por período." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceiroOverview,
});

const ResultadoPage = lazy(() => import("@/components/resultado-page").then((m) => ({ default: m.ResultadoPage })));
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const NO_DATES: string[] = [];
type Groups = NonNullable<Awaited<ReturnType<typeof buildFinanceGroupsAsync>>>;
/** Último cálculo de uma seleção de meses e as entradas (por identidade) que o geraram. */
type GroupsMemo = { deps: unknown[]; groups: Groups };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlK = (v: number) => Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1e4 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil` : brl(v);
const hrs = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} h`;
const cost = (l: FinanceLine) => l.tax + l.mo + l.transport + l.materials;
/** Pedidos do serviço com data até `end` (sem data = sempre) e quanto deles já foi faturado até essa data. */
function orderOf(l: FinanceLine, end: string) {
  const os = Array.isArray(l.work.orders) ? (l.work.orders as { value?: unknown; date?: unknown }[]) : [];
  const o = os.length ? os.reduce((a, x) => a + (!x?.date || String(x.date).slice(0, 10) <= end ? Number(x?.value) || 0 : 0), 0) : Number(l.work.order_value ?? 0);
  if (o <= 0) return { ordered: 0, billed: 0 };
  const b = (l.raw.entries as any[]).reduce((a, e) => a + (e.category === "faturamento" && String(e.entry_date).slice(0, 10) <= end ? Number(e.amount) || 0 : 0), 0);
  return { ordered: o, billed: Math.min(o, b) };
}
const ordersOf = (ls: FinanceLine[], end: string) => ls.reduce((a, l) => { const o = orderOf(l, end); return { ordered: a.ordered + o.ordered, billed: a.billed + o.billed }; }, { ordered: 0, billed: 0 });
/** Composição das despesas de uma ou mais linhas, para o balão do valor. */
const costTip = (ls: FinanceLine[]) => {
  const t = ls.reduce((a, l) => ({ tax: a.tax + l.tax, mo: a.mo + l.mo, tr: a.tr + l.transport, ma: a.ma + l.materials }), { tax: 0, mo: 0, tr: 0, ma: 0 });
  return `Impostos ${brl(t.tax)} + mão de obra ${brl(t.mo)} + transporte ${brl(t.tr)} + materiais ${brl(t.ma)}`;
};
const COST_PARTS = [
  { key: "tax", label: "Impostos", cls: "bg-foreground/15", tip: FIN_TIP.impostos },
  { key: "mo", label: "Mão de obra", cls: "bg-foreground", tip: FIN_TIP.mo },
  { key: "transport", label: "Transporte", cls: "bg-foreground/50", tip: FIN_TIP.transporte },
  { key: "materials", label: "Materiais", cls: "cost-hatch", tip: FIN_TIP.materiais },
] as const;

/** Dashboard do Financeiro (26/11): para apresentar à diretoria. Acesso = quem abre alguma página do Financeiro; valores só para coordenador. */
function FinanceiroOverview() {
  const { canAccess, loading } = useAccess();
  const nav = useNavigate();
  // Todos do módulo Financeiro veem o dashboard; valores só para coordenador (MoneyGuard).
  const allowed = (MENU_GROUPS.find((g) => g.overview === "/financeiro")?.items ?? []).some((i) => canAccess(i.url));
  useEffect(() => { if (!loading && !allowed) nav({ to: "/dashboard", replace: true }); }, [loading, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <DashboardSkeleton />;
  if (!allowed) return null;
  return <><MoneyGuard /><Overview /></>;
}

function Overview() {
  const qc = useQueryClient();
  const now = new Date();
  const [year, setYear] = useState(String(now.getFullYear()));
  const [months, setMonths] = useState<number[]>([now.getMonth() + 1]);
  const [detail, setDetail] = useState<{ line: FinanceLine; client: boolean } | null>(null);
  const [payDetail, setPayDetail] = useState<FinanceLine | null>(null);
  // Clientes recolhidos (padrão: todos abertos).
  const [closed, setClosed] = useState<Set<string>>(new Set());
  // Mesma lista de clientes ocultos do Fechamento (salva no navegador).
  // Lido já na primeira montagem (a rota não roda no servidor): com clientes ocultos, o painel não monta inteiro para
  // logo remontar filtrado.
  const [hidden, setHidden] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem("fin-hidden-clients") ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } });
  const saveHidden = (h: string[]) => { setHidden(h); localStorage.setItem("fin-hidden-clients", JSON.stringify(h)); };
  const yms = useMemo(() => [...months].sort((a, b) => a - b).map((m) => `${year}-${String(m).padStart(2, "0")}`), [year, months]);
  const start = yms.length ? `${yms[0]}-01` : `${year}-01-01`;
  const end = yms.length ? monthEnd(yms[yms.length - 1]!) : `${year}-12-31`;

  // Mesmas consultas (e chaves) do Fechamento: os números são idênticos e o cache é compartilhado.
  // Último retrato salvo no navegador: abre na hora e as consultas atualizam por trás.
  const works = useQuery({ queryKey: ["fin-works"], staleTime: 10 * 60_000, queryFn: async () => (await supabase.from("works").select("*, clients(name)").order("name")).data ?? [] });
  const holidays = useQuery({ queryKey: ["holidays-dates"], queryFn: async () => ((await supabase.from("holidays").select("date")).data ?? []).map((h) => h.date as string) });
  // O ano inteiro é lido uma vez; trocar meses ou clientes só refaz a conta na tela (instantâneo).
  const yStart = `${year}-01-01`, yEnd = `${year}-12-31`;
  // meta.background: com o último cálculo guardado na tela, estas releituras são de fundo e não seguram as animações
  // (motion-gate); sem nada guardado o esqueleto aparece e segura do mesmo jeito.
  const BG = { background: true };
  const active = useQuery({ queryKey: ["fin-active", yStart, yEnd], meta: BG, staleTime: 10 * 60_000, placeholderData: (prev) => prev, queryFn: () => loadFinanceActive(yStart, yEnd) });
  const scope = useWorkScope();
  const list = useMemo(() => financeList(works.data ?? [], active.data, yStart, yEnd).filter((w: any) => scope.allowLinkedWork(w)), [works.data, active.data, yStart, yEnd, scope.allowLinkedWork]); // eslint-disable-line react-hooks/exhaustive-deps
  // Histórico do ano antes do sistema (finance_backfill; só admin lê): linha "Histórico (planilhas)" por cliente.
  const hist = useQuery({ queryKey: ["fin-backfill", year], meta: BG, staleTime: 30 * 60_000, queryFn: () => loadFinanceBackfill(year) });
  // Folha real importada (payroll_months; só admin lê): linha "Folha" com o que a folha custou além da MO dos serviços.
  const payroll = useQuery({ queryKey: ["fin-payroll", year], meta: BG, staleTime: 30 * 60_000, queryFn: () => loadPayrollMonths(year) });
  const shared = useQuery({ queryKey: ["fin-shared"], meta: BG, staleTime: 10 * 60_000, queryFn: loadResultShared });
  const batches = useMemo(() => financeBatches(list), [list]);
  const batchKey = useMemo(() => batches.map((b) => `${b.key}:${b.ids.join(",")}`).sort().join("|"), [batches]);
  const raws = useQuery({
    queryKey: ["fin-client-raw", batchKey, financeUntil(year)], meta: BG, staleTime: 10 * 60_000, placeholderData: (prev) => prev,
    // Não espera fin-shared: o lote começa já e só a montagem final aguarda (mesma consulta, deduplicada pelo React Query).
    // Espera as obras: sem elas a lista sai vazia, o lote vinha vazio e a tela mostrava um painel zerado por um instante (23/12).
    enabled: !!works.data && !!active.data && !active.isPlaceholderData && !works.isPlaceholderData,
    // As listas comuns vêm sempre por fetchQuery (não de shared.data): se as do cache passaram dos 10 min, a leitura
    // das linhas espera as novas, e uma conta nunca mistura linhas de agora com listas (férias, folgas, regras) antigas.
    queryFn: () => loadFinanceRaws(batches, qc.fetchQuery({ queryKey: ["fin-shared"], staleTime: 10 * 60_000, queryFn: loadResultShared }), { until: financeUntil(year) }),
  });
  // Último cálculo guardado por pessoa e seleção de meses (finance_dash_cache): abre na hora e refaz por trás.
  const cacheKey = `v17:${yms.join(",")}`; // v2 (09/12): realized/compBilled do fluxo de caixa; v3 (16/12): linhas do histórico; v4 e v5 (22/12): folha real; encargos na hora e afastamentos à parte; v6 (28/12): ajuste do fluxo de caixa; v7: horas padrão sem RDO
  // Conta feita em pedaços (sem travar a tela); mantém o resultado anterior enquanto refaz.
  // O último cálculo desta seleção fica na memória (cache do React Query, some ao sair do sistema) com as entradas que o
  // geraram: voltar à tela mostra o resultado completo na hora e, se nada mudou, nem refaz a conta.
  const memoKey = ["fin-groups-memo", cacheKey];
  const [groups, setGroups] = useState<Groups>(() => qc.getQueryData<GroupsMemo>(memoKey)?.groups ?? []);
  const [computing, setComputing] = useState(false);
  const [groupsKey, setGroupsKey] = useState(() => (qc.getQueryData<GroupsMemo>(memoKey) ? cacheKey : ""));
  const cached = useQuery({
    // meta.persist: o retrato também fica no navegador de quem vê os valores (lib/dash-persist.ts) e aparece assim que a
    // tela monta, sem esperar o banco; o cálculo novo o substitui em seguida.
    queryKey: ["fin-dash-cache", cacheKey], staleTime: Infinity, meta: { persist: true },
    queryFn: async () => {
      const { data } = await supabase.from("finance_dash_cache" as never).select("data").eq("key", cacheKey).maybeSingle();
      return ((data as { data?: unknown } | null)?.data ?? null) as typeof groups | null;
    },
  });
  const fromCache = groupsKey !== cacheKey && !!cached.data?.length;
  const groupsShown = fromCache ? cached.data! : groups;
  const listKey = useMemo(() => list.map((w: any) => w.id).join(","), [list]);
  useEffect(() => {
    // Só calcula com tudo do período certo na mão. Com dado provisório (lote do ano anterior enquanto o novo chega, obras
    // ainda carregando) a conta saía errada, aparecia por um instante e era gravada no finance_dash_cache (23/12).
    if (!works.data || !active.data || active.isPlaceholderData || !raws.data || raws.isPlaceholderData || holidays.isLoading || !hist.data || !payroll.data) return;
    const deps: unknown[] = [listKey, raws.data, holidays.data, works.data, hist.data, payroll.data];
    const memo = qc.getQueryData<GroupsMemo>(memoKey);
    if (memo && memo.deps.length === deps.length && memo.deps.every((x, i) => x === deps[i])) {
      setGroups(memo.groups); setGroupsKey(cacheKey); setComputing(false);
      return;
    }
    let cancelled = false;
    setComputing(true);
    void buildFinanceGroupsAsync(list, raws.data, yms, year, holidays.data ?? NO_DATES, works.data, () => cancelled, hist.data, payroll.data).then((g) => {
      if (!cancelled && g) {
        setGroups(g); setGroupsKey(cacheKey); setComputing(false);
        qc.setQueryData<GroupsMemo>(memoKey, { deps, groups: g });
        // Guarda só o que a tela usa (sem o cálculo pesado "full" e só os faturamentos do raw).
        const slim = g.map((gr: any) => ({ ...gr, lines: gr.lines.map((l: any) => ({ ...l, full: null, moPerson: undefined,
          raw: { entries: (l.raw?.entries ?? []).filter((e: any) => e.category === "faturamento").map((e: any) => ({ category: e.category, entry_date: e.entry_date, amount: e.amount })) } })) }));
        // Mesmo retrato na memória: reabrir a tela depois que a memória acima expirou não espera o banco.
        qc.setQueryData(["fin-dash-cache", cacheKey], slim);
        void supabase.from("finance_dash_cache" as never).upsert({ key: cacheKey, data: slim, computed_at: new Date().toISOString() } as never, { onConflict: "user_id,key" }).then(() => undefined);
      }
    });
    return () => { cancelled = true; };
  }, [listKey, raws.data, raws.isPlaceholderData, active.isPlaceholderData, yms, year, holidays.data, holidays.isLoading, works.data, hist.data, payroll.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => groupsShown.filter((g) => !hidden.includes(g.key)), [groupsShown, hidden]);

  const d = useMemo(() => {
    const lines = shown.flatMap((g) => g.lines);
    const s = (f: (l: FinanceLine) => number) => lines.reduce((a, l) => a + f(l), 0);
    const billed = s((l) => l.billed), tax = s((l) => l.tax), mo = s((l) => l.mo), transport = s((l) => l.transport), materials = s((l) => l.materials), margin = s((l) => l.margin);
    // Pedidos até o fim do período (sem data = sempre) × faturado até essa data, por serviço exibido.
    let ordered = 0, billedToDate = 0;
    for (const l of lines) { const o = orderOf(l, end); ordered += o.ordered; billedToDate += o.billed; }
    const hN = s((l) => l.hours.normal), hE = s((l) => l.hours.extra);
    const heByClient = shown.map((g) => ({ name: g.name, n: g.lines.reduce((a, l) => a + l.hours.normal, 0), e: g.lines.reduce((a, l) => a + l.hours.extra, 0) }))
      .filter((x) => x.e > 0).sort((a, b) => b.e - a.e).slice(0, 3);
    const comp = lines.reduce((a, l) => a + (l.monthPct != null && l.margin ? l.margin / (l.monthPct / 100) : 0), 0);
    const pct = marginPercent(margin, comp);
    const below = lines.filter((l) => l.monthPct != null && l.monthPct < MARGIN_GOAL).length;
    // Fluxo de caixa: receita realizada (avanço) × (1 − imposto) − as mesmas despesas da margem.
    const realized = s((l) => l.realized ?? 0), compBilled = s((l) => l.compBilled ?? 0);
    const cashOf = (l: FinanceLine) => l.margin - (l.cashShift ?? 0);
    const cash = s(cashOf);
    const cashPct = realized > 0 ? marginPercent(cash, realized) : null;
    const cashLines = lines.filter((l) => (l.realized ?? 0) > 0.5);
    const cashBelow = cashLines.filter((l) => (marginPercent(cashOf(l), l.realized) ?? 0) < MARGIN_GOAL).length;
    return { lines, billed, tax, mo, transport, materials, margin, spent: tax + mo + transport + materials, ordered, billedToDate, open: ordered - billedToDate, hN, hE, heByClient, pct, below,
      realized, compBilled, cash, cashPct, cashShift: s((l) => l.cashShift ?? 0), cashBelow, cashN: cashLines.length };
  }, [shown, end]);

  const years = Array.from({ length: 5 }, (_, i) => String(now.getFullYear() - 3 + i));
  // Esqueleto só enquanto não há nada para mostrar: nem o cálculo desta seleção, nem o guardado, nem o da seleção anterior
  // (que fica na tela com "atualizando…"). Antes dependia de cada consulta e a tela ia esqueleto → painel vazio → esqueleto.
  const loading = !fromCache && groupsKey !== cacheKey && !groups.length;
  // Os quadros remontam (e refazem a animação de entrada) pela seleção dos números que estão na tela, não pela seleção
  // clicada: ao trocar o mês, os números anteriores ficam parados com "atualizando…" e a animação roda uma vez só, já
  // com os números novos. Antes ela rodava no clique com os números do período anterior e eles trocavam no meio.
  // O quadro "Status gerais" não entra: tem a roda dos meses, que não pode remontar debaixo do mouse.
  const shownKey = `${fromCache ? cacheKey : groupsKey}|${hidden.join(",")}`;
  const stale = !loading && (groupsKey !== cacheKey || raws.isPlaceholderData || active.isPlaceholderData || computing);
  const when = !yms.length ? "Selecione ao menos um mês" : yms.length === 1 ? `${MONTHS[months[0]! - 1]}/${year}` : `${yms.length} meses de ${year}`;
  const maxBilled = Math.max(1, ...shown.map((g) => g.lines.reduce((a, l) => a + (l.realized ?? 0), 0)));

  const clientFilter = (
    <MultiFilter compact applyOnClose noun="clientes" className="-ml-1 gap-1.5 px-1.5 py-1 text-xs [&>svg]:h-3.5 [&>svg]:w-3.5" title="Clientes" mode="show" hint="Marque os clientes considerados nos quadros e na tabela."
      options={groupsShown.map((g) => ({ value: g.key, label: g.name }))}
      values={groupsShown.filter((g) => !hidden.includes(g.key)).map((g) => g.key)}
      onChange={(vis) => saveHidden([...hidden.filter((k) => !groups.some((g) => g.key === k)), ...groups.filter((g) => !vis.includes(g.key)).map((g) => g.key)])} />
  );
  const wheel = (
    <MonthWheel className="h-full max-h-full w-auto max-w-full" year={Number(year)} onYear={(y) => setYear(String(y))} minYear={Number(years[0])} maxYear={Number(years[years.length - 1])}
      months={months} onMonths={(m) => m.length && setMonths(m)}
      // No centro, embaixo do ano: "Ano todo" seleciona os 12 meses do ano escolhido (como em Resultados).
      below={(
        <button type="button" onClick={() => setMonths(Array.from({ length: 12 }, (_, i) => i + 1))} title="Selecionar todos os meses do ano"
          className={cn("text-[11px] font-medium underline-offset-2 hover:text-foreground hover:underline", months.length === 12 ? "text-foreground" : "text-muted-foreground")}>
          Ano todo
        </button>
      )} />
  );

  return (
    <FitScreen>
      {/* V1 (14/12, aprovado): sem apagar o dashboard inteiro enquanto recalcula por trás (ficava ~20 s em 70%);
          só o aviso "atualizando…" ao lado do título. */}
      <div className="flex flex-col gap-3 lg:h-full">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-xl font-medium">Financeiro</h1>
            <p className="hidden text-xs text-muted-foreground md:block">{when} · mesma conta do Fechamento (imposto: PIS 1,65% + COFINS 7,6% + ISS das notas)</p>
            {stale && <span className="text-xs text-muted-foreground" aria-live="polite">atualizando…</span>}
          </div>
        </div>

        {loading || !yms.length ? (yms.length ? <DashboardSkeleton /> : <p className="text-sm text-muted-foreground">Selecione ao menos um mês.</p>) : (
          <div className="grid gap-3 md:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-4 lg:grid-rows-[13.25rem_minmax(0,1fr)]">
            <OverviewCard key={`res|${shownKey}`} quiet dark title="Resultado do período" to="/fechamentos/financeiro" linkLabel="Abrir Fechamento" hint="Realizado (valor do pedido conforme o andamento), todas as despesas e a margem; os % são sobre o realizado. Imposto: PIS 1,65% + COFINS 7,6% + ISS das notas de cada serviço" className="min-h-0">
              <ResultBody billed={d.realized} spent={d.spent} margin={d.margin} tax={d.tax} mo={d.mo} transport={d.transport} materials={d.materials} />
            </OverviewCard>

            <OverviewCard key={`cash|${shownKey}`} quiet dark title="Resultado Real" to="/fechamentos/financeiro" linkLabel="Abrir Fechamento" hint={`HH: dia escalado sem RDO conta as horas padrão, provisório até o RDO entrar. Gasto de serviço que já estava em 100% e não teve receita no mês volta para o último mês com receita (linha Ajuste). Receita realizada no período (pedido × avanço do andamento; mensal, contrato e serviço sem andamento lançado = o faturado) menos imposto (PIS, COFINS e ISS) e despesas; % sobre o realizado; meta ${MARGIN_GOAL}%`} className="min-h-0" bodyClassName="flex min-h-0">
              <CashFlowBody pct={d.cashPct} cash={d.cash} realized={d.realized} billed={d.compBilled} shift={d.cashShift} note={`${d.cashBelow} de ${d.cashN} abaixo da meta`} />
            </OverviewCard>

            <OverviewCard key="status" quiet arrowOnly title="Status gerais" to="/fechamentos/suzano" linkLabel="Abrir Pedidos" hint="Pedidos dos serviços exibidos com data até o fim do período × o que já foi faturado neles até essa data. A roda escolhe os meses (clique = só aquele mês; segure e arraste para pegar vários) e o ano fica no centro." className="min-h-0" bodyClassName="flex min-h-0 items-center">
              <StatusBody ordered={d.ordered} billedToDate={d.billedToDate} wheel={wheel} filter={clientFilter} />
            </OverviewCard>

            <OverviewCard key={`hours|${shownKey}`} quiet title="Horas normais × extras" to="/fechamentos/financeiro" linkLabel="Abrir Fechamento" hint="Horas de MO dos serviços exibidos: normais = até 8 h em dia útil; extras = acima disso, sábado, domingo e feriado" className="min-h-0">
              <HoursBody n={d.hN} e={d.hE} top={d.heByClient} topLabel="Clientes com mais hora extra" />
            </OverviewCard>

            {/* Resumo das obras: colunas com largura fixa, números alinhados à direita, cliente com subtotal (sempre aberto). */}
            <div key={`table|${shownKey}`} className="ov-card flex min-h-0 flex-col rounded-2xl border bg-card md:col-span-2 lg:col-span-4">
              <div className="flex items-center justify-between px-4 pt-3 text-sm">
                <p className="font-medium text-muted-foreground">Resumo das obras · {shown.length} clientes · {d.lines.length} serviços</p>
                <p className="text-muted-foreground">Clique no cliente para o resultado geral, no serviço para o detalhe</p>
              </div>
              {/* Folga no fim da rolagem (30/12): a última linha sobe acima da barra de tarefas ou de barra flutuante. */}
              <div className="min-h-0 flex-1 overflow-auto px-1 pb-16">
                <table className="w-full table-fixed text-sm">
                  <colgroup>
                    {/* As três colunas de barra (Porcentagem faturada, composição das despesas, Andamento) têm sempre a mesma largura. */}
                    <col className="w-[20%]" /><col /><col className="w-[13%]" /><col /><col className="w-[13%]" /><col /><col /><col className="w-[13%]" /><col />
                  </colgroup>
                  <thead className="sticky top-0 z-10 bg-card text-[13px] text-muted-foreground">
                    <tr className="h-10 border-b">
                      <th className="px-3 text-left font-medium">Cliente / serviço</th>
                      <th className="px-3 text-right font-medium" title={`${FIN_TIP.realizado} Passe o mouse no valor para ver o faturado.`}>Realizado</th>
                      <th className="px-3 text-left font-medium" title={FIN_TIP.pctFaturada}>Porcentagem faturada</th>
                      <th className="px-3 text-right font-medium" title={FIN_TIP.despesas}>Despesas</th>
                      <th className="px-3 text-left font-medium">
                        <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px]">{COST_PARTS.map((x) => <span key={x.key} className="flex items-center gap-1" title={x.tip}><span className={cn("h-2.5 w-2.5 rounded-[2px]", x.cls)} />{x.label}</span>)}</div>
                      </th>
                      <th className="px-3 text-right font-medium" title={FIN_TIP.margem}>Margem</th>
                      <th className="px-3 text-center font-medium" title={FIN_TIP.margemPct}>Margem %</th>
                      <th className="px-3 text-left font-medium" title={FIN_TIP.andamento}>Andamento</th>
                      <th className="px-3 text-right font-medium" title={FIN_TIP.margemAcum}>Margem acum.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!shown.length && <tr><td colSpan={9} className="px-3 py-4 text-muted-foreground">Nenhuma movimentação no período.</td></tr>}
                    {[...shown].sort((a, b) => Number(a.key === PAYROLL_GROUP) - Number(b.key === PAYROLL_GROUP) || a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })).map((g) => {
                      const gb = g.lines.reduce((a, l) => a + (l.realized ?? 0), 0), gnf = g.lines.reduce((a, l) => a + l.billed, 0), gm = g.lines.reduce((a, l) => a + l.margin, 0), gc = g.lines.reduce((a, l) => a + cost(l), 0);
                      const gComp = g.lines.reduce((a, l) => a + (l.monthPct != null && l.margin ? l.margin / (l.monthPct / 100) : 0), 0);
                      const isOpen = !closed.has(g.key);
                      const tog = () => setClosed((s) => { const n = new Set(s); n.has(g.key) ? n.delete(g.key) : n.add(g.key); return n; });
                      return (
                        <Fragment key={g.key}>
                          <tr className="h-10 cursor-pointer border-t bg-muted/40 transition-colors hover:bg-muted/70" onClick={() => { const real = g.lines.find((l) => !isHistLine(l)); if (real) setDetail({ line: real, client: true }); }}>
                            <td className="px-3">
                              <span className="flex items-center gap-1.5">
                                <button type="button" aria-label={isOpen ? "Recolher" : "Abrir"} onClick={(e) => { e.stopPropagation(); tog(); }} className="rounded p-0.5 text-muted-foreground/60 hover:text-foreground">
                                  <ChevronDown className={cn("h-4 w-4 transition-transform duration-150", !isOpen && "-rotate-90")} />
                                </button>
                                <span className="truncate font-medium">{g.name}</span>
                                <span className="shrink-0 text-[13px] text-muted-foreground">{g.lines.length} {g.lines.length === 1 ? "serviço" : "serviços"}</span>
                              </span>
                            </td>
                            <td className="px-3 text-right font-medium tabular-nums" title={`Realizado ${brl(gb)} · faturado (notas) ${brl(gnf)} · a faturar ${brl(gb - gnf)}`}>{brl(gb)}</td>
                            <td className="px-3"><OrderBar o={ordersOf(g.lines, end)} /></td>
                            <td className="px-3 text-right tabular-nums text-muted-foreground" title={costTip(g.lines)}>{brl(gc)}</td>
                            <td className="px-3"><CostBar lines={g.lines} total={gc} /></td>
                            <td className={cn("px-3 text-right font-medium tabular-nums", gm < 0 && "text-destructive")} title={`Realizado ${brl(gb)} − despesas ${brl(gc)} = ${brl(gm)}`}>{brl(gm)}</td>
                            <td className="px-3 text-center"><Chip pct={marginPercent(gm, gComp)} margin={gm} /></td>
                            <td /><td />
                          </tr>
                          {isOpen && g.lines.map((l) => (
                            <tr key={l.work.id} className="h-9 cursor-pointer border-t border-border/40 transition-colors hover:bg-muted/30" onClick={() => (l.work?.payroll ? setPayDetail(l) : !isHistLine(l) && setDetail({ line: l, client: false }))}>
                              <td className="truncate pl-9 pr-3 text-muted-foreground hover:text-foreground" title={FIN_LINE_TIP[l.work.name] ?? l.work.name}>{l.work.name}<NotesMark notes={l.notes} /></td>
                              <td className="px-3 text-right tabular-nums" title={`Realizado ${brl(l.realized ?? 0)} · faturado (notas) ${brl(l.billed)} · a faturar ${brl((l.realized ?? 0) - l.billed)}`}>{brl(l.realized ?? 0)}</td>
                              <td className="px-3"><OrderBar o={orderOf(l, end)} /></td>
                              <td className="px-3 text-right tabular-nums text-muted-foreground" title={costTip([l])}>{brl(cost(l))}</td>
                              <td className="px-3"><CostBar lines={[l]} total={cost(l)} /></td>
                              <td className={cn("px-3 text-right tabular-nums", l.margin < 0 && "text-destructive")} title={`Realizado ${brl(l.realized ?? 0)} − despesas ${brl(cost(l))} = ${brl(l.margin)}`}>{brl(l.margin)}</td>
                              <td className="px-3 text-center"><Chip pct={l.monthPct} margin={l.margin} /></td>
                              <td className="px-3"><div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="ov-widen h-full bg-foreground/70" style={{ width: `${Math.min(100, Math.max(0, l.progress))}%` }} /></div><span className="w-11 text-right text-[13px] tabular-nums text-muted-foreground">{Math.round(l.progress)}%</span></div></td>
                              <td className="px-3 text-right tabular-nums" title={`${l.work.monthly_enabled ? "Mensal, margem do período" : "Margem acumulada"}: ${brl(l.total.margin)}`}><MarginPercent value={l.total.pct} margin={l.total.margin} /></td>
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
                <FinanceNotesList groups={shown.filter((g) => g.key !== PAYROLL_GROUP)} className="mt-6 max-w-5xl px-3" />
              </div>
            </div>
          </div>
        )}
      </div>
      <LineDetailDialog line={payDetail} period={yms.map((y) => `${y.slice(5)}/${y.slice(0, 4)}`).join(", ")} onClose={() => setPayDetail(null)} />
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="h-[96vh] w-[98vw] max-w-[98vw] overflow-y-auto">
          <DialogHeader><DialogTitle>{detail?.line.work.clients?.name ?? detail?.line.work.client}{detail && !detail.client ? ` — ${detail.line.work.name}` : " — Geral"}</DialogTitle></DialogHeader>
          {detail && <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Carregando...</div>}><ResultadoPage embedded key={`${detail.client ? "c" : "w"}:${detail.line.work.id}:${yms.join(",")}`} initialWorkId={detail.line.work.id} initialClientAll={detail.client} initialMonths={yms} /></Suspense>}
        </DialogContent>
      </Dialog>
    </FitScreen>
  );
}

/** Margem % em chip: na meta ou acima = cheio; abaixo = contorno; negativa/sem receita = vermelho. */
function Chip({ pct, margin }: { pct: number | null; margin: number }) {
  if (pct == null || margin < 0) return <MarginPercent value={pct} margin={margin} />;
  const ok = pct >= MARGIN_GOAL;
  return <span className={cn("inline-block rounded-full px-2 py-0.5 text-[13px] font-medium tabular-nums", ok ? "bg-foreground text-background" : "border border-border")}>{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>;
}

/** Barra empilhada das despesas da linha (valor total ao lado; cada parte no mouse). */
function CostBar({ lines, total }: { lines: FinanceLine[]; total: number }) {
  const p = COST_PARTS.map((x) => [x.label, lines.reduce((a, l) => a + l[x.key], 0), x.cls] as const);
  return (
    <div className="flex items-center gap-2" title={p.map(([n, v]) => `${n}: ${brl(v)}`).join("\n")}>
      <div className="ov-widen flex h-1.5 flex-1 gap-px overflow-hidden rounded-full bg-muted">{p.map(([n, v, c]) => <div key={n} className={cn("h-full", c)} style={{ width: `${total ? (v / total) * 100 : 0}%` }} />)}</div>
      <span className="w-11" />
    </div>
  );
}

/** Andamento do pedido: barra do quanto já foi faturado (sem pedido = —). */
function OrderBar({ o }: { o: { ordered: number; billed: number } }) {
  if (!o.ordered) return <span className="text-[13px] text-muted-foreground">sem pedido</span>;
  const f = o.billed / o.ordered;
  return (
    <div className="flex items-center gap-2" title={`${brl(o.billed)} faturados de ${brl(o.ordered)} em pedidos`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="ov-widen h-full bg-foreground/70" style={{ width: `${Math.min(100, f * 100)}%` }} /></div>
      <span className="w-11 text-right text-[13px] tabular-nums text-muted-foreground">{Math.round(f * 100)}%</span>
    </div>
  );
}
