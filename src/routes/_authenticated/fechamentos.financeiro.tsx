import { marginPercent, meanMarginPercent } from "@/lib/result-labor";
import { useWorkScope } from "@/hooks/use-work-scope";
import { MarginPercent } from "@/components/margin-percent";
import { Fragment, Suspense, lazy, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { MultiFilter } from "@/components/multi-filter";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadResultShared } from "@/lib/results-engine";
import { FIN_TAX, buildFinanceGroupsAsync, financeBatches, financeList, financeUntil, isHistLine, loadFinanceActive, loadFinanceBackfill, loadFinanceRaws, loadPayrollMonths, PAYROLL_GROUP, type FinanceLine } from "@/lib/finance-data";
import { FinanceNotesList, LineDetailDialog } from "@/components/finance-notes";
import { FIN_TIP, FIN_LINE_TIP } from "@/lib/finance-glossary";

export const Route = createFileRoute("/_authenticated/fechamentos/financeiro")({
  head: () => ({
    meta: [
      { title: "Fechamento Financeiro | AB5 Hub" },
      { name: "description", content: "Relatório financeiro gerencial por cliente e serviço, a partir de Resultados." },
      { property: "og:title", content: "Fechamento Financeiro | AB5 Hub" },
      { property: "og:description", content: "Faturamento, impostos, custos e margens por período." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceiroPage,
});

const NO_DATES_FC: string[] = [];
const NO_WORKS_FC: any[] = [];
const EMPTY_RAWS = new Map<string, any>();
// Detalhe (tela Resultados) só é baixado quando o usuário abre um serviço
const ResultadoPage = lazy(() => import("@/components/resultado-page").then((m) => ({ default: m.ResultadoPage })));
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${(Number.isFinite(v) ? v : 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

type Line = FinanceLine;

function FinanceiroPage() {
  const now = new Date();
  const [year, setYear] = useState(String(now.getFullYear()));
  const [months, setMonths] = useState<number[]>([now.getMonth() + 1]);
  const [detail, setDetail] = useState<Line | null>(null);
  const [payDetail, setPayDetail] = useState<Line | null>(null);
  // Clientes ocultos (salvos no navegador); padrão: todos visíveis
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    try { setHidden(JSON.parse(localStorage.getItem("fin-hidden-clients") ?? "[]")); } catch { /* ignore */ }
  }, []);
  const saveHidden = (h: string[]) => { setHidden(h); localStorage.setItem("fin-hidden-clients", JSON.stringify(h)); };
  const yms = useMemo(() => [...months].sort((a, b) => a - b).map((m) => `${year}-${String(m).padStart(2, "0")}`), [year, months]);

  const works = useQuery({
    queryKey: ["fin-works"],
    queryFn: async () => (await supabase.from("works").select("*, clients(name)").order("name")).data ?? [],
  });
  const holidays = useQuery({
    queryKey: ["holidays-dates"],
    queryFn: async () => ((await supabase.from("holidays").select("date")).data ?? []).map((h) => h.date as string),
  });
  // Lê o ano inteiro, como o Financeiro (o motor separa os meses): a regra do "dia sem divisão" depende dos dias já divididos
  // do ano; cortando a leitura em setembro, a equipe inteira de INDUSTRIA e MARS MM caía num serviço, por cima do histórico.
  const yStart = `${year}-01-01`, yEnd = `${year}-12-31`;
  const active = useQuery({
    queryKey: ["fin-active", yStart, yEnd],
    queryFn: () => loadFinanceActive(yStart, yEnd),
  });
  // Qualquer serviço (inclusive concluído/inativo) com movimento ou pedido datado no período
  // Só os clientes/serviços liberados para a pessoa (coordenador: clientes vinculados; encarregado/cliente: obras vinculadas).
  const scope = useWorkScope();
  const list = useMemo(() => financeList(works.data ?? [], active.data, yStart, yEnd).filter((w: any) => scope.allowWork(w)), [works.data, active.data, yStart, yEnd, scope.allowWork]); // eslint-disable-line react-hooks/exhaustive-deps
  // Histórico do ano antes do sistema (finance_backfill; só admin lê).
  const hist = useQuery({ queryKey: ["fin-backfill", year], staleTime: 30 * 60_000, queryFn: () => loadFinanceBackfill(year) });
  // Folha real importada (só admin lê): linha "Folha" com o que a folha custou além da MO dos serviços.
  const payroll = useQuery({ queryKey: ["fin-payroll", year], staleTime: 30 * 60_000, queryFn: () => loadPayrollMonths(year) });
  const shared = useQuery({ queryKey: ["fin-shared"], staleTime: 60_000, queryFn: loadResultShared });
  const qc = useQueryClient();
  const clientBatches = useMemo(() => financeBatches(list), [list]);
  // Um carregamento em lote para todos os clientes do período (antes: ~17 consultas por cliente)
  const batchKey = useMemo(() => clientBatches.map((b) => `${b.key}:${b.ids.join(",")}`).sort().join("|"), [clientBatches]);
  const raws = useQuery({
    queryKey: ["fin-client-raw", batchKey, financeUntil(year)],
    staleTime: 60_000,
    // Não espera fin-shared: o lote começa já e só a montagem final aguarda (mesma consulta, deduplicada).
    enabled: !!active.data,
    queryFn: () => loadFinanceRaws(clientBatches, shared.data ?? qc.fetchQuery({ queryKey: ["fin-shared"], staleTime: 60_000, queryFn: loadResultShared }), { until: financeUntil(year) }),
  });
  const rawByWork = raws.data ?? EMPTY_RAWS;
  const loading = !scope.ready || works.isLoading || active.isLoading || shared.isLoading || (list.length > 0 && raws.isPending);

  // Conta em pedaços para não travar a tela; mantém o resultado anterior enquanto refaz.
  const [groups, setGroups] = useState<NonNullable<Awaited<ReturnType<typeof buildFinanceGroupsAsync>>>>([]);
  const hol = holidays.data, wk = works.data, hd = hist.data, pd = payroll.data;
  useEffect(() => {
    let cancelled = false;
    void buildFinanceGroupsAsync(list, rawByWork, yms, year, hol ?? NO_DATES_FC, wk ?? NO_WORKS_FC, () => cancelled, hd, pd).then((g) => { if (!cancelled && g) setGroups(g); });
    return () => { cancelled = true; };
  }, [list, rawByWork, yms, year, hol, wk, hd, pd]);

  const allGroups = useMemo(() => [...groups].sort((a, b) => Number(a.key === PAYROLL_GROUP) - Number(b.key === PAYROLL_GROUP)), [groups]);
  const shown = useMemo(() => allGroups.filter((g) => !hidden.includes(g.key)), [allGroups, hidden]);
  const sum = (f: (l: Line) => number) => shown.reduce((a, g) => a + g.lines.reduce((b, l) => b + f(l), 0), 0);
  const tBilled = sum((l) => l.billed);
  const tRealized = sum((l) => l.realized ?? 0);
  const tMargin = sum((l) => l.margin);
  const toggle = (m: number) => setMonths((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]));
  const years = Array.from({ length: 5 }, (_, i) => String(now.getFullYear() - 3 + i));

  return (
    <div className="space-y-6">
      <PageHeader title="Fechamento" description="Entradas e saídas por cliente e serviço, com base em Resultados. Margem pela receita realizada (pedido × andamento). Impostos: PIS 1,65% + COFINS 7,6% + ISS das notas de cada serviço." />
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label>Ano</Label>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>{years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label>Meses</Label>
          <div className="flex flex-wrap gap-1">
            {MONTHS.map((m, i) => (
              <Button key={m} size="sm" variant={months.includes(i + 1) ? "default" : "outline"} onClick={() => toggle(i + 1)}>{m}</Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setMonths(months.length === 12 ? [] : MONTHS.map((_, i) => i + 1))}>
              {months.length === 12 ? "Limpar" : "Todos"}
            </Button>
          </div>
        </div>
        <MultiFilter
          title="Clientes"
          mode="show"
          applyOnClose
          hint="Marque os clientes exibidos."
          options={allGroups.map((g) => ({ value: g.key, label: g.name }))}
          values={allGroups.filter((g) => !hidden.includes(g.key)).map((g) => g.key)}
          onChange={(vis) => saveHidden([...hidden.filter((k) => !allGroups.some((g) => g.key === k)), ...allGroups.filter((g) => !vis.includes(g.key)).map((g) => g.key)])}
        />
      </div>

      <div className="panel max-h-[calc(100vh-13rem)] overflow-auto">
        <table className="w-full caption-bottom text-sm">
          <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
            <TableRow>
              <TableHead>Serviço</TableHead>
              <TableHead className="text-right" title={FIN_TIP.faturado}>Valor faturado</TableHead>
              <TableHead className="text-right" title={FIN_TIP.realizado}>Realizado</TableHead>
              <TableHead className="text-right" title={FIN_TIP.impostos}>Impostos</TableHead>
              <TableHead className="text-right" title={FIN_TIP.mo}>Mão de obra</TableHead>
              <TableHead className="text-right" title={FIN_TIP.transporte}>Transporte</TableHead>
              <TableHead className="text-right" title={FIN_TIP.materiais}>Materiais</TableHead>
              <TableHead className="text-right" title={FIN_TIP.margem}>Margem de contribuição</TableHead>
              <TableHead className="text-right" title={FIN_TIP.andamento}>% Andamento</TableHead>
              <TableHead className="text-right" title={FIN_TIP.margemMes}>Margem do mês</TableHead>
              <TableHead className="text-right" title={FIN_TIP.margemTotal}>Margem total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!months.length && <TableRow><TableCell colSpan={11} className="text-muted-foreground">Selecione ao menos um mês.</TableCell></TableRow>}
            {months.length > 0 && loading && <TableRow><TableCell colSpan={11}>Carregando...</TableCell></TableRow>}
            {months.length > 0 && !loading && !groups.length && <TableRow><TableCell colSpan={11} className="text-muted-foreground">Nenhuma movimentação no período.</TableCell></TableRow>}
            {months.length > 0 && shown.map((g) => (
              <Fragment key={g.name}>
                <TableRow className="bg-muted/40">
                  <TableCell colSpan={11} className="font-display font-semibold">{g.name}</TableCell>
                </TableRow>
                {g.lines.map((l) => (
                  <TableRow key={l.work.id} className="cursor-pointer hover:bg-muted/30" onClick={() => (l.work?.payroll ? setPayDetail(l) : !isHistLine(l) && setDetail(l))}>
                    <TableCell className="pl-6 underline-offset-2 hover:underline" title={FIN_LINE_TIP[l.work.name]}>{l.work.name}</TableCell>
                    <TableCell className="text-right">{brl(l.billed)}</TableCell>
                    <TableCell className="text-right">{brl(l.realized ?? 0)}</TableCell>
                    <TableCell className="text-right">{brl(l.tax)}</TableCell>
                    <TableCell className="text-right">{brl(l.mo)}</TableCell>
                    <TableCell className="text-right">{brl(l.transport)}</TableCell>
                    <TableCell className="text-right">{brl(l.materials)}</TableCell>
                    <TableCell className={`text-right font-medium ${l.margin < 0 ? "text-destructive" : ""}`}>{brl(l.margin)}</TableCell>
                    <TableCell className="text-right">{pct(l.progress)}</TableCell>
                    <TableCell className="text-right"><MarginPercent value={l.monthPct} margin={l.margin} /></TableCell>
                    <TableCell className={`text-right ${l.total.margin < 0 ? "text-destructive" : ""}`}><MarginPercent value={l.total.pct} margin={l.total.margin} /> <span className="text-xs text-muted-foreground">({brl(l.total.margin)})</span></TableCell>
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
          {shown.length > 0 && months.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="text-right">{brl(tBilled)}</TableCell>
                <TableCell className="text-right">{brl(tRealized)}</TableCell>
                <TableCell className="text-right">{brl(sum((l) => l.tax))}</TableCell>
                <TableCell className="text-right">{brl(sum((l) => l.mo))}</TableCell>
                <TableCell className="text-right">{brl(sum((l) => l.transport))}</TableCell>
                <TableCell className="text-right">{brl(sum((l) => l.materials))}</TableCell>
                <TableCell className="text-right">{brl(tMargin)}</TableCell>
                <TableCell />
                <TableCell className="text-right">{<MarginPercent value={marginPercent(tMargin, tRealized)} margin={tMargin} />}</TableCell>
                <TableCell className="text-right">
                  {(() => {
                    const ls = shown.flatMap((g) => g.lines);
                    const n = ls.length || 1;
                    const m = ls.reduce((a, l) => a + l.total.margin, 0) / n;
                    const p = meanMarginPercent(ls.map((l) => l.total.pct), m);
                    return <MarginPercent value={p} margin={m} />;
                  })()}
                </TableCell>
              </TableRow>
            </TableFooter>
          )}
        </table>
        {months.length > 0 && <FinanceNotesList groups={shown.filter((g) => g.key !== PAYROLL_GROUP)} className="px-4 py-5" />}
      </div>
      <DetailDialog line={detail} months={yms} onClose={() => setDetail(null)} />
      <LineDetailDialog line={payDetail} period={yms.map((y) => `${y.slice(5)}/${y.slice(0, 4)}`).join(", ")} onClose={() => setPayDetail(null)} />
    </div>
  );
}

function DetailDialog({ line, months, onClose }: { line: Line | null; months: string[]; onClose: () => void }) {
  return (
    <Dialog open={!!line} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[98vw] w-[98vw] h-[96vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{line?.work.clients?.name ?? line?.work.client} — {line?.work.name}</DialogTitle></DialogHeader>
        {line && <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Carregando...</div>}><ResultadoPage embedded key={`${line.work.id}:${months.join(",")}`} initialWorkId={line.work.id} initialMonths={months} /></Suspense>}
      </DialogContent>
    </Dialog>
  );
}
