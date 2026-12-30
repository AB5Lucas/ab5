/**
 * Página Resultados (rota /obras/resultado e detalhe do Financeiro). Fica fora da rota para o carregamento sob demanda funcionar.
 * Modelo novo (01/12): dashboard no padrão dos módulos; o modelo anterior está em components/resultado-classic e volta pelo
 * botão "Modelo anterior" (lembrado no navegador, chave resultado-modelo). Os cálculos são os mesmos (results-engine).
 */
import { HourCostDialog } from "@/components/hour-cost-detail";
import { PAYROLL_FROM } from "@/lib/payroll-cost";
import { marginPercent, meanMarginPercent } from "@/lib/result-labor";
import { CountUp } from "@/components/count-up";
import { MarginPercent } from "@/components/margin-percent";
import { ResultSupport } from "@/components/result-support";
import { ResultRecurrences } from "@/components/result-recurrences";
import { billedUntil, contractValueFraction } from "@/lib/contract";
import { resultWorksForRole } from "@/lib/result-work-access";
import { monthlyByOrders, monthlyByHH, isResultMonth } from "@/lib/result-period";
import { financeNotes } from "@/lib/finance-notes";
import { DateRangePicker, type DayRange } from "@/components/date-range-picker";
import { displayedBudgetItems } from "@/lib/result-budget";
import { serviceView, periodSummary, buildAggregateAsync, aggFromJSON, aggToJSON, type AggResult } from "@/lib/result-aggregate";
import { loadFinanceActive, financeList, financeUntil, financeBatches, loadFinanceRaws } from "@/lib/finance-data";
import { useWorkScope } from "@/hooks/use-work-scope";
import { filterPurchaseEntries } from "@/lib/purchase-policy";
import { sumCashShift } from "@/lib/cash-shift";
import { loadWorkData, loadResultShared, sliceResultRaw, noOrder, buildBase as engineBuildBase, fetchAll, totalMargin, taxRateOf, KM_RATE, ITEMS, entryItem, monthLabel, monthEnd, monthShare, bdiBudget, BDI_RATE, type ItemKey } from "@/lib/results-engine";
import { resplitClient, splitDesc } from "@/lib/resplit";
import { Switch } from "@/components/ui/switch";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { workedHours, positionLabel } from "@/lib/rdo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Trash2, Plus, Pencil, Check, X, CalendarDays, Download, Repeat2, History, LayoutDashboard, ArrowUpRight } from "lucide-react";
import { Gauge, HoverBars, MarginGauge, MarginMonths, MiniBars, RankBars, StackBar } from "@/components/overview/charts";
import { DayMoneyTiles } from "@/components/overview/remuneracao-charts";
import { FitScreen } from "@/components/overview/fit-screen";
import { CashFlowBody, ResultBody, StatusBody } from "@/components/overview/finance-top-cards";
import { ExpensesBody, LaborBody, OrdersBody, useObraExpenses, useObraRdos } from "@/components/resultado/obra-cards";
import { TeamCalendarBody, TeamMonthPager, useTeamCalendar, type TeamDay } from "@/components/resultado/team-calendar";
import { MonthWheel } from "@/components/month-wheel";
import { Pie3D } from "@/components/overview/pie-3d";
import { MARGIN_GOAL } from "@/lib/director-overview";
import { cn } from "@/lib/utils";
import { resultSharedPromise, workResultKey } from "@/lib/result-prefetch";
import { supabase } from "@/integrations/supabase/client";

import { MoneyGuard } from "@/components/money-guard";
import { useCurrentUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { ServiceDaysCalendar } from "@/components/service-days-calendar";
import { buildDistanceLookup } from "@/lib/city-distance";


/** Multiplicador de encargos sobre o valor hora do colaborador. */
import { laborCost, plannedHours, ENCARGOS } from "@/lib/labor-cost";

const CATEGORIES = [
  { key: "mao_obra", label: "Mão de obra" },
  { key: "materiais", label: "Materiais" },
  { key: "ferramentas", label: "Ferramentas" },
  { key: "andaimes", label: "Andaimes" },
  { key: "terceiros", label: "Transporte de terceiros" },
  { key: "faturamento", label: "Faturamento" },
] as const;
// Cliente Indústria chama Andaimes de Insumos (só rótulo; cálculos iguais)
let INDUSTRIA_LABELS = false;
const isIndustria = (name?: string | null) => (name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase() === "INDUSTRIA";
const relabel = (k: string, label: string) =>
  INDUSTRIA_LABELS && k === "andaimes" ? "Insumos" : label;
const catLabel = (k: string) => relabel(k, CATEGORIES.find((c) => c.key === k)?.label ?? k);


// recharts só carrega quando o gráfico aparece (chunk próprio).
const MonthBarsChart = lazy(() => import("@/components/resultado-charts").then((m) => ({ default: m.MonthBarsChart })));
const ResultadoPageClassic = lazy(() => import("@/components/resultado-classic/resultado-page").then((m) => ({ default: m.ResultadoPageClassic })));
const brlK = (v: number) => Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1e4 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil` : brl(v);
const hrs = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} h`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${(Number.isFinite(v) ? v : 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const num = (s: string) => {
  const t = String(s).replace(/[^\d,.-]/g, "");
  // "1.234,56" → 1234.56 ; "12.5" (sem vírgula) → 12.5
  const n = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return Number(n) || 0;
};
const fmtDate = (iso: string) => iso.split("-").reverse().join("/");


type ResultadoProps = { initialWorkId?: string; initialMonths?: string[]; /** abre o Geral do cliente desse serviço */ initialClientAll?: boolean };
const MODEL_KEY = "resultado-modelo";
const ALL_CLIENTS = "__todos_clientes__";

/** Escolhe o modelo (novo ou anterior), lembrado por navegador. */
export function ResultadoPage({ embedded, ...props }: ResultadoProps & { embedded?: boolean } = {}) {
  const [model, setModel] = useState<"novo" | "anterior">(() => {
    try { return typeof window !== "undefined" && window.localStorage.getItem(MODEL_KEY) === "anterior" ? "anterior" : "novo"; } catch { return "novo"; }
  });
  const choose = (m: "novo" | "anterior") => {
    setModel(m);
    try { window.localStorage.setItem(MODEL_KEY, m); } catch { /* sem armazenamento: vale só nesta visita */ }
  };
  if (model === "anterior") {
    return (
      <div className="space-y-2">
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => choose("novo")} title="Abrir o dashboard novo dos Resultados">
            <LayoutDashboard className="h-4 w-4" /> Modelo novo
          </Button>
        </div>
        {!embedded && <MoneyGuard />}
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Carregando...</div>}><ResultadoPageClassic {...props} /></Suspense>
      </div>
    );
  }
  // Valores em R$ só para coordenador; os demais veem os quadros com os valores borrados.
  return <>{!embedded && <MoneyGuard />}<ResultadoDashboard {...props} embedded={!!embedded} onClassic={() => choose("anterior")} /></>;
}

/** Soma de todos os serviços já calculada, por lote lido (some junto com o lote) e período. */
const AGG_MEMO = new WeakMap<Map<string, any>, Map<string, { deps: readonly unknown[]; data: AggResult }>>();
/** embedded: dentro de um popup (Fechamento, Financeiro, Clientes › Serviços): FitScreen pela altura do popup, sem anotar esqueleto. */
function ResultadoDashboard({ initialWorkId, initialMonths = [], initialClientAll, onClassic, embedded = false }: ResultadoProps & { onClassic?: () => void; embedded?: boolean }) {
  const { canWrite, role, user, loading: userLoading } = useCurrentUser();
  const qc = useQueryClient();
  const [workId, setWorkId] = useState<string>("");
  const [clientKey, setClientKey] = useState<string>("");
  const [selectedMonths, setSelectedMonths] = useState<string[]>(() => [...initialMonths].sort());
  // Período por dias (calendário). Do Financeiro chegam meses: do dia 1 do primeiro ao último dia do último.
  // Custos pelos dias exatos; faturamento, andamento e pedidos de mês parcial proporcionais aos dias (monthShare).
  const [range, setRange] = useState<DayRange | null>(() => {
    const ms = [...initialMonths].sort();
    return ms.length ? { from: `${ms[0]}-01`, to: monthEnd(ms[ms.length - 1]!) } : null;
  });
  const fromMonth = range?.from.slice(0, 7) ?? "";
  const toMonth = range?.to.slice(0, 7) ?? "";
  const fromDate = range?.from;
  const toDate = range?.to;
  // Cálculos consideram tudo até o fim do período escolhido
  const untilMonth = toMonth;
  const hasPeriod = !!range;
  // Sem período: desde o começo da obra
  const periodStart = range?.from ?? "1900-01-01";
  const periodEnd = range?.to ?? "9999-12-31";
  const share = (ym: string) => monthShare(ym, fromDate, toDate);
  const activeIds = useQuery({
    queryKey: ["works-active-period", periodStart, periodEnd],
    enabled: hasPeriod,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      // Tudo em paralelo (antes: dias → blocos de escala um a um → RDO/lançamentos).
      const allocWorks = fetchAll<any>((a, b) =>
        supabase.from("daily_schedules").select("id").gte("schedule_date", periodStart).lte("schedule_date", periodEnd).order("id").range(a, b))
        .then((scheds) => {
          const ids = scheds.map((x) => x.id);
          const chunks: string[][] = [];
          for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
          return Promise.all(chunks.map((chunk) => fetchAll<any>((a, b) =>
            supabase.from("daily_allocations").select("work_id").in("schedule_id", chunk).order("id").range(a, b))));
        });
      const out = new Set<string>();
      const [allocLists, rdoRows, entryRows] = await Promise.all([
        allocWorks,
        fetchAll<any>((a, b) => supabase.from("rdos").select("work_id").gte("report_date", periodStart).lte("report_date", periodEnd).order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("work_entries").select("work_id").eq("sync_cancelled", false).gte("entry_date", periodStart).lte("entry_date", periodEnd).order("id").range(a, b)),
      ]);
      allocLists.forEach((rows) => rows.forEach((r: any) => out.add(r.work_id)));
      rdoRows.forEach((r) => r.work_id && out.add(r.work_id));
      entryRows.forEach((r) => r.work_id && out.add(r.work_id));
      return out;
    },
  });

  const works = useQuery({
    queryKey: ["works-result", role, user?.id, "client-scope"],
    // Espera o perfil: antes buscava a lista inteira com o perfil provisório "viewer" e de novo com o perfil real.
    enabled: !!user?.id && !userLoading,
    queryFn: async () => {
      const { data, error } = await supabase.from("works").select("*, clients(name)").order("name");
      if (error) throw error;
      // Coordenadores herdam todos os serviços dos clientes atribuídos, inclusive novos.
      if (role === "coordenador" || role === "encarregado") {
        if (!user?.id) return [];
        const { data: mine, error: scopeError } = await supabase.from("foreman_works").select("work_id, works(client_id)").eq("user_id", user.id);
        if (scopeError) throw scopeError;
        return resultWorksForRole(data, role, mine ?? []);
      }
      return data;
    },
  });
  // Com período: enquanto carrega, não mostra nada (evita listar todas as obras por engano)
  const visibleWorks = useMemo(
    () => (hasPeriod ? (activeIds.data ? (works.data ?? []).filter((w) => activeIds.data!.has(w.id)) : []) : works.data ?? []),
    [works.data, activeIds.data, hasPeriod],
  );
  const ALL = "__all__";
  const isAll = workId === ALL;
  const groupKey = (x: any) => x.client_id ?? `n:${x.client ?? "Sem cliente"}`;
  const work = useMemo(() => {
    const list = visibleWorks;
    // Um serviço só: enquanto a lista do período carrega, já abre pelo cadastro (o cálculo não depende dessa lista).
    if (!isAll) return list.find((w) => w.id === workId) ?? (hasPeriod && !activeIds.data ? (works.data ?? []).find((w) => w.id === workId) : undefined);
    const g = list.filter((x) => groupKey(x) === clientKey);
    if (!g.length) return undefined;
    const bi: Record<string, number> = {};
    g.forEach((x: any) => Object.entries(x.budget_items ?? {}).forEach(([k, v]) => (bi[k] = (bi[k] ?? 0) + Number(v ?? 0))));
    return {
      ...g[0]!,
      id: ALL,
      name: "Todos os serviços (resultado geral)",
      order_number: g.map((x) => x.order_number).filter(Boolean).join(", "),
      quote_number: g.map((x) => x.quote_number).filter(Boolean).join(", "),
      order_value: g.reduce((a, x) => a + Number(x.order_value ?? 0), 0),
      budget_cost: g.reduce((a, x) => a + Number(x.budget_cost ?? 0), 0),
      budget_items: bi,
      orders: g.flatMap((x: any) => (Array.isArray(x.orders) ? x.orders : [])),
      _ids: g.map((x) => x.id),
      _orders: Object.fromEntries(g.map((x) => [x.id, Number(x.order_value ?? 0)])),
    } as any;
  }, [visibleWorks, workId, clientKey, isAll, hasPeriod, activeIds.data, works.data]);
  const workIds: string[] = work ? ((work as any)._ids ?? [work.id]) : [];
  INDUSTRIA_LABELS = isIndustria((work as any)?.clients?.name ?? (work as any)?.client);
  // Demonstrativo do valor da hora (payroll_hour_detail): administradores e coordenadores.
  const canHour = role === "admin" || role === "coordenador";
  const [hour, setHour] = useState<{ id: string; name: string; yms: string[] } | null>(null);
  const canEdit = canWrite && !isAll;

  // Dados comuns (colaboradores, folgas, férias, regras…) vêm do cache compartilhado entre serviços (result-prefetch).
  const data = useQuery({
    queryKey: workResultKey(workId, workIds),
    enabled: !!work,
    staleTime: 60_000,
    queryFn: async () => {
      return loadWorkData(work!, workIds, canWrite, resultSharedPromise(qc));
    },
  });

  const holidaysQ = useQuery({
    queryKey: ["holidays-dates"],
    staleTime: 10 * 60_000,
    queryFn: async () => ((await supabase.from("holidays").select("date")).data ?? []).map((h) => h.date as string),
  });
  // ---------- Cálculos ----------
  const buildBase = (fromMonth: string, untilMonth: string) =>
    engineBuildBase(work, data.data, fromMonth, untilMonth, { isAll, workIds, holidays: (holidaysQ.data ?? []) as string[], allWorks: works.data ?? [], selectedMonths, fromDate, toDate });
  const calcBase = useMemo(() => buildBase(fromMonth, untilMonth), [work, data.data, untilMonth, fromMonth, fromDate, toDate, selectedMonths, isAll, holidaysQ.data, works.data]);
  // Margem realizada total da obra (sem filtro), para o card discreto
  const totalReal = useMemo(() => {
    const w: any = work;
    // Geral do cliente com serviços mensais: média simples da margem total dos serviços mensais que têm pedido
    if (isAll && data.data) {
      const svcs = (works.data ?? []).filter((x: any) => workIds.includes(x.id));
      const mensais = svcs.filter((x: any) => monthlyByOrders(x));
      if (mensais.length) {
        const raw: any = data.data;
        const res = mensais.map((s: any) => {
          const sub = {
            ...raw,
            allocs: (raw.allocs ?? []).filter((a: any) => a.work_id === s.id),
            rdoWf: (raw.rdoWf ?? []).filter((r: any) => r.work_id === s.id),
            workTravelRows: (raw.workTravelRows ?? []).filter((r: any) => r.work_id === s.id),
            entries: (raw.entries ?? []).filter((e: any) => e.work_id === s.id),
            progress: (raw.progress ?? []).filter((p: any) => p.work_id === s.id),
          };
          const b = engineBuildBase(s, sub, "", untilMonth, { isAll: false, workIds: [s.id], holidays: (holidaysQ.data ?? []) as string[], allWorks: works.data ?? [], accumulated: true, toDate });
          return b?.last ? totalMargin(s, b) : null;
        }).filter(Boolean) as { margin: number; pct: number | null }[];
        if (res.length) return {
          margin: res.reduce((a, r) => a + r.margin, 0),
          pct: meanMarginPercent(res.map((r) => r.pct), res.reduce((a, r) => a + r.margin, 0)),
        };
      }
    }
    const mensal = !isAll && monthlyByOrders(w);
    if (!hasPeriod && !mensal) return null;
    const b = engineBuildBase(work, data.data, "", untilMonth, { isAll, workIds, holidays: (holidaysQ.data ?? []) as string[], allWorks: works.data ?? [], accumulated: true, toDate });
    if (!b?.last) return null;
    if (!isAll && monthlyByOrders(w)) {
      return totalMargin(w, b);
    }
    const margin = b.last.revenue * (1 - taxRateOf(work as any)) - b.last.cost;
    return { margin, pct: marginPercent(margin, b.last.revenue) };
  }, [work, data.data, hasPeriod, isAll, holidaysQ.data, works.data, workIds, fromMonth, untilMonth, toDate, selectedMonths]);

  // ---------- Edição ----------
  const [orderList, setOrderList] = useState<{ number: string; value: string; date?: string }[]>([]);
  // HH: valor do pedido = horas dos RDOs × valor cobrado por hora da função
  const [hhOn, setHhOn] = useState(false);
  const [hhRates, setHhRates] = useState<Record<string, string>>({});
  const [hhDlg, setHhDlg] = useState(false);
  const [expDlg, setExpDlg] = useState(false);
  const [expSep, setExpSep] = useState<Record<string, boolean>>({});
  const hhRaw = useQuery({
    queryKey: ["hh-hours-raw", workId],
    enabled: !!workId && workId !== "__all__" && hhOn,
    queryFn: async () => {
      // Paginado: a leitura simples parava em 1.000 linhas (a maior obra já tem ~1.450 presenças).
      const [wf, { data: pos }] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("rdo_workforce").select("report_date, collaborator_id, position_id, entry_time, exit_time, break_minutes, worked_hours, present, collaborators(position_id)").eq("work_id", workId).eq("present", true).order("id").range(a, b)),
        supabase.from("positions").select("id, name").order("name"),
      ]);
      const rows = (wf ?? []).map((w) => ({
        date: w.report_date as string,
        cid: (w as any).collaborator_id as string,
        pid: (w.position_id ?? (w as any).collaborators?.position_id ?? "none") as string,
        h: w.worked_hours != null ? Number(w.worked_hours) : workedHours(w.entry_time, w.exit_time, w.break_minutes ?? 60),
      }));
      return { rows, names: new Map((pos ?? []).map((p) => [p.id, p.name])) };
    },
  });
  const aggHH = (from: string, to: string) => {
    if (!hhRaw.data || !Array.isArray(hhRaw.data.rows)) return undefined;
    const hours = new Map<string, number>();
    for (const r of hhRaw.data.rows) if (r.date >= from && r.date <= to) hours.set(r.pid, (hours.get(r.pid) ?? 0) + r.h);
    return [...hours.entries()]
      .map(([id, h]) => ({ id, name: id === "none" ? "Sem função" : hhRaw.data!.names.get(id) ?? "—", hours: h }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  };
  // Tabela de horas por função (serve ao diálogo de valores e ao relatório exportado)
  const hhData = { data: useMemo(() => aggHH("0000-01-01", "9999-12-31"), [hhRaw.data]), isLoading: hhRaw.isLoading };
  // Valor HH por função, sem o nível: "Pedreiro" vale para Pedreiro N1..N4 (gravado em todos os ids da função).
  const hhFns = useMemo(() => {
    if (!hhData.data || !hhRaw.data) return [] as { key: string; name: string; hours: number; ids: string[] }[];
    const labelOf = (id: string) => (id === "none" ? "Sem função" : positionLabel(hhRaw.data!.names.get(id)) ?? "—");
    const byLabel = new Map<string, { key: string; name: string; hours: number; ids: string[] }>();
    for (const r of hhData.data) {
      const name = labelOf(r.id);
      const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      const g = byLabel.get(key) ?? { key, name, hours: 0, ids: [] };
      g.hours += r.hours;
      byLabel.set(key, g);
    }
    // Todos os níveis cadastrados da função (inclusive os que ainda não apareceram no RDO)
    for (const [id] of hhRaw.data.names) {
      const k = labelOf(id).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      byLabel.get(k)?.ids.push(id);
    }
    for (const g of byLabel.values()) if (g.name === "Sem função") g.ids.push("none");
    return [...byLabel.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [hhData.data, hhRaw.data]);
  const fnRate = (g: { ids: string[] }) => g.ids.map((id) => hhRates[id]).find((v) => v != null && v !== "") ?? "";
  const hhValue = hhFns.reduce((a, g) => a + g.hours * num(fnRate(g)), 0);
  const hhSavedWork = works.data?.find((x) => x.id === workId) as any;

  // HH: custo orçado de MO e transporte proporcional às horas/dias dos RDOs
  const hhRefs = useQuery({
    queryKey: ["hh-budget-refs-v2", hhSavedWork?.client_id ?? null],
    enabled: !!hhSavedWork?.hh_enabled,
    queryFn: async () => {
      const [pos, col, veh, dbr, cli] = await Promise.all([
        supabase.from("positions").select("id, name"),
        supabase.from("collaborators").select("position_id, salary").eq("status", "active"),
        supabase.from("vehicles").select("passenger_capacity, km_rate, status"),
        supabase.from("driver_bonus_rules").select("*").eq("active", true),
        hhSavedWork?.client_id
          ? supabase.from("clients").select("distance_km, has_toll, toll_amount").eq("id", hhSavedWork.client_id).maybeSingle()
          : Promise.resolve({ data: null as any }),
      ]);
      return { pos: pos.data ?? [], col: col.data ?? [], veh: veh.data ?? [], dbr: dbr.data ?? [], cli: cli.data };
    },
  });
  const hhBudget = useMemo(() => {
    if (!hhSavedWork?.hh_enabled || !hhRaw.data || !Array.isArray(hhRaw.data.rows) || !hhRefs.data) return null;
    const { pos, col, veh, dbr, cli } = hhRefs.data;
    const base = (n: string) => positionLabel(n)?.toLowerCase() ?? n.toLowerCase();
    const level = (n: string) => Number(/n\s*\.?\s*([1-4])\s*$/i.exec(n)?.[1] ?? 0);
    const maxSal = new Map<string, number>();
    for (const c of col ?? []) if (c.position_id) maxSal.set(c.position_id, Math.max(maxSal.get(c.position_id) ?? 0, Number(c.salary ?? 0)));
    // Valor hora orçado = maior salário do nível mais alto (com salário) da mesma função
    const rateFor = new Map<string, number>();
    const posName = new Map((pos ?? []).map((p) => [p.id, p.name]));
    const rateOf = (pid: string) => {
      if (rateFor.has(pid)) return rateFor.get(pid)!;
      const n = posName.get(pid);
      let r = 0;
      if (n) {
        const fam = (pos ?? []).filter((p) => base(p.name) === base(n) && (maxSal.get(p.id) ?? 0) > 0);
        fam.sort((a, b) => level(b.name) - level(a.name) || (maxSal.get(b.id) ?? 0) - (maxSal.get(a.id) ?? 0));
        r = fam[0] ? maxSal.get(fam[0].id)! : maxSal.get(pid) ?? 0;
      }
      rateFor.set(pid, r);
      return r;
    };
    // Mesmo corte do realizado: até o fim do período e até o dia do último andamento apontado
    let cut = periodEnd;
    const lastProgDay = ((data.data?.progress ?? []) as any[])
      .map((p) => String(p.month).slice(0, 10))
      .filter((d) => !untilMonth || d <= monthEnd(untilMonth))
      .sort()
      .pop();
    if (lastProgDay && lastProgDay < cut) cut = lastProgDay;
    const rows = hhRaw.data.rows.filter((r) => r.date >= periodStart && r.date <= cut);
    const hol = new Set<string>((holidaysQ.data ?? []) as string[]);
    // MO orçada = horas × maior salário do topo da função cobrada no HH × 2,6 (encargos)
    const charged = (hhSavedWork.hh_rates ?? {}) as Record<string, number>;
    let mo = 0;
    const perDay = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!Number(charged[r.pid] ?? 0)) continue;
      mo += r.h * rateOf(r.pid) * ENCARGOS;
      if (!perDay.has(r.date)) perDay.set(r.date, new Set());
      perDay.get(r.date)!.add(r.cid);
    }
    void hol;
    const caps = (veh ?? []).filter((v) => v.status !== "inactive" && Number(v.passenger_capacity) > 0).map((v) => Number(v.passenger_capacity)).sort((a, b) => a - b);
    const cap = caps.length ? caps[Math.floor(caps.length / 2)]! : 7;
    const km = Number(cli?.distance_km ?? 0);
    const toll = cli?.has_toll ? Number(cli.toll_amount ?? 0) : 0;
    // ida e volta + pedágio + prêmio motorista (regras por distância)
    const bonus = ((dbr ?? []) as any[]).filter((r) => r.calculation_type !== "fixed_monthly" && km >= Number(r.minimum_distance ?? 0) && km <= (r.maximum_distance === null ? Infinity : Number(r.maximum_distance))).reduce((s, r) => s + Number(r.amount), 0);
    const carDay = km * 2 * 1.35 + toll * 2 + bonus;
    let transporte = 0;
    for (const n of perDay.values()) transporte += Math.ceil(n.size / cap) * carDay;
    return { mo, transporte };
  }, [hhSavedWork, hhRaw.data, hhRefs.data, periodStart, periodEnd, holidaysQ.data, data.data, untilMonth]);
  // HH segue o mesmo orçamento dos demais serviços (Custos BDI ou manual)
  void hhBudget;
  // Contrato e mensal: mesmos ajustes de antes, agora em lib/result-aggregate.ts (serviceView) para valer também na soma de todos os serviços.
  const view = useMemo(
    () => serviceView(hhSavedWork, calcBase, isAll, { hasPeriod, fromMonth, untilMonth, selectedMonths, fromDate, toDate }),
    [calcBase, hhSavedWork, isAll, hasPeriod, fromMonth, untilMonth, selectedMonths, fromDate, toDate],
  );
  const monthlyInfo = view.monthlyInfo;
  const calc = view.calc;

  // ---------- Todos os serviços (01/12): aba aberta sem cliente escolhido ----------
  // Mesma leitura em lote do Fechamento (fin-active, fin-shared, fin-client-raw: as chaves são as dele, o cache vale
  // para as duas telas) e o mesmo motor por serviço; a soma fica em lib/result-aggregate.ts. Sem período = mês atual.
  const scope = useWorkScope();
  const navigate = useNavigate();
  const aggMode = !initialWorkId && !clientKey && !workId;
  const [wheelYear, setWheelYear] = useState(() => Number((range?.from ?? String(new Date().getFullYear())).slice(0, 4)));
  const nowYm = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })();
  const aggFrom = range?.from ?? `${nowYm}-01`;
  const aggTo = range?.to ?? monthEnd(nowYm);
  const aggActive = useQuery({ queryKey: ["fin-active", aggFrom, aggTo], enabled: aggMode, staleTime: 5 * 60_000, meta: { background: true }, queryFn: () => loadFinanceActive(aggFrom, aggTo) });
  const aggList = useMemo(
    () => (aggMode && scope.ready && aggActive.data ? financeList(works.data ?? [], aggActive.data, aggFrom, aggTo).filter((x: any) => scope.allowWork(x)) : []),
    [aggMode, scope.ready, scope.allowWork, aggActive.data, works.data, aggFrom, aggTo],
  );
  const aggShared = useQuery({ queryKey: ["fin-shared"], enabled: aggMode, staleTime: 10 * 60_000, meta: { background: true }, queryFn: loadResultShared });
  // Leitura do ano inteiro (21/12, como o Financeiro): os dados brutos são lidos uma vez para os anos do período, com os
  // serviços ativos no ano, e reaproveitados ao trocar de período dentro deles (antes cada troca relia todo o histórico
  // de todas as obras, cortado na data final). O motor corta pelas datas do período (cut/okDate em results-engine).
  const aggYStart = `${aggFrom.slice(0, 4)}-01-01`, aggYEnd = `${aggTo.slice(0, 4)}-12-31`;
  const aggActiveYear = useQuery({ queryKey: ["fin-active", aggYStart, aggYEnd], enabled: aggMode, staleTime: 10 * 60_000, meta: { background: true }, queryFn: () => loadFinanceActive(aggYStart, aggYEnd) });
  const aggYearList = useMemo(() => {
    if (!aggMode || !scope.ready || !aggActiveYear.data) return [];
    const year = financeList(works.data ?? [], aggActiveYear.data, aggYStart, aggYEnd).filter((x: any) => scope.allowWork(x));
    // Garantia: todo serviço do período está no lote (o ano já os contém; isto só cobre exceções).
    const ids = new Set(year.map((x: any) => x.id));
    return [...year, ...aggList.filter((x: any) => !ids.has(x.id))];
  }, [aggMode, scope.ready, scope.allowWork, aggActiveYear.data, works.data, aggYStart, aggYEnd, aggList]);
  const aggBatches = useMemo(() => financeBatches(aggYearList), [aggYearList]);
  const aggBatchKey = useMemo(() => aggBatches.map((b) => `${b.key}:${b.ids.join(",")}`).sort().join("|"), [aggBatches]);
  const aggRaws = useQuery({
    queryKey: ["fin-client-raw", aggBatchKey, financeUntil(aggTo.slice(0, 4))],
    // Não espera fin-shared: o lote começa já e só a montagem final aguarda (mesma consulta, deduplicada).
    enabled: aggMode && aggYearList.length > 0,
    staleTime: 10 * 60_000,
    meta: { background: true },
    queryFn: () => loadFinanceRaws(aggBatches, aggShared.data ?? qc.fetchQuery({ queryKey: ["fin-shared"], staleTime: 10 * 60_000, queryFn: loadResultShared }), { until: financeUntil(aggTo.slice(0, 4)) }),
  });
  // Último resultado guardado no navegador (por pessoa, perfil e período): aparece na hora e é atualizado por trás.
  const aggStoreKey = `resultados-todos:v7:${user?.id ?? ""}:${role ?? ""}:${aggFrom}:${aggTo}`; // v2 (17/12): imposto 18,5%; v3 (28/12): ajuste do fluxo de caixa; v4: horas padrão sem RDO
  // Lido já no primeiro desenho (antes entrava um quadro depois, com o esqueleto na frente).
  const [agg, setAgg] = useState<{ key: string; data: AggResult; fresh: boolean } | null>(() => {
    if (!aggMode || !user?.id) return null;
    try { const t = window.localStorage.getItem(aggStoreKey); const d = t ? aggFromJSON(t) : null; return d ? { key: aggStoreKey, data: d, fresh: false } : null; } catch { return null; }
  });
  // Mesmo processo do Financeiro (21/12): o último cálculo também fica no banco (finance_dash_cache, por pessoa, chave
  // "res:…"), então abre na hora em qualquer computador, mesmo sem nada no navegador; o recálculo roda por trás
  // (as consultas do lote têm meta.background e não seguram as animações).
  const aggDbKey = `res:${aggStoreKey}`;
  const aggDb = useQuery({
    queryKey: ["res-dash-cache", aggDbKey], enabled: aggMode && !!user?.id, staleTime: Infinity, meta: { background: true },
    queryFn: async () => {
      const { data } = await supabase.from("finance_dash_cache" as never).select("data").eq("key", aggDbKey).maybeSingle();
      const t = (data as { data?: { s?: string } } | null)?.data?.s;
      return t ? aggFromJSON(t) : null;
    },
  });
  useEffect(() => {
    if (!aggMode || !user?.id) return;
    let stored: AggResult | null = null;
    try { const t = window.localStorage.getItem(aggStoreKey); stored = t ? aggFromJSON(t) : null; } catch { stored = null; }
    stored ??= aggDb.data ?? null;
    setAgg((cur) => (cur?.key === aggStoreKey ? cur : stored ? { key: aggStoreKey, data: stored, fresh: false } : null));
  }, [aggMode, aggStoreKey, user?.id, aggDb.data]);
  useEffect(() => {
    if (!aggMode || !aggActive.data || !scope.ready || !holidaysQ.data || !works.data) return;
    if (aggList.length && (!aggRaws.data || aggList.some((x: any) => !aggRaws.data!.has(x.id)))) return;
    // Voltou à tela (ou ao período) com os mesmos dados: usa a soma já feita, sem recalcular nem regravar.
    const memoDeps = [aggList.map((x: any) => x.id).join(","), holidaysQ.data, works.data, aggShared.data?.people] as const;
    const memo = aggRaws.data ? AGG_MEMO.get(aggRaws.data)?.get(aggStoreKey) : undefined;
    if (memo && memo.deps.every((d, i) => d === memoDeps[i])) { setAgg((cur) => (cur?.data === memo.data && cur.fresh ? cur : { key: aggStoreKey, data: memo.data, fresh: true })); return; }
    let cancelled = false;
    const opts = { hasPeriod: true, fromMonth: aggFrom.slice(0, 7), untilMonth: aggTo.slice(0, 7), selectedMonths: [] as string[], fromDate: aggFrom, toDate: aggTo };
    void buildAggregateAsync(aggList, aggRaws.data ?? new Map(), opts, holidaysQ.data as string[], works.data, aggShared.data?.people ?? [], () => cancelled, aggYearList).then((r) => {
      if (cancelled || !r) return;
      if (aggRaws.data) { const m = AGG_MEMO.get(aggRaws.data) ?? new Map(); m.set(aggStoreKey, { deps: memoDeps, data: r }); AGG_MEMO.set(aggRaws.data, m); }
      setAgg({ key: aggStoreKey, data: r, fresh: true });
      const json = aggToJSON(r);
      try { window.localStorage.setItem(aggStoreKey, json); } catch { /* sem espaço: só não guarda */ }
      void supabase.from("finance_dash_cache" as never).upsert({ key: `res:${aggStoreKey}`, data: { s: json }, computed_at: new Date().toISOString() } as never, { onConflict: "user_id,key" }).then(() => undefined);
    });
    return () => { cancelled = true; };
  }, [aggMode, aggList, aggRaws.data, aggActive.data, scope.ready, holidaysQ.data, works.data, aggShared.data, aggFrom, aggTo, aggStoreKey]);
  const aggData = aggMode && agg?.key === aggStoreKey ? agg.data : null;
  const aggUpdating = aggMode && !(agg?.key === aggStoreKey && agg.fresh);
  // Ajuste do fluxo de caixa no serviço e no geral do cliente (gasto depois dos 100%; lib/cash-shift.ts).
  // "Geral" do cliente com período (30/12): a soma dos serviços dele, cada um calculado como no Financeiro (o mesmo processo
  // de "Todos os serviços"). Antes era uma conta única do cliente inteiro, que não fechava com a soma das linhas do Financeiro.
  const [clientAgg, setClientAgg] = useState<{ key: string; data: AggResult } | null>(null);
  const clientAggKey = isAll && hasPeriod ? `${workIds.join(",")}|${fromDate}|${toDate}|${selectedMonths.join(",")}` : "";
  useEffect(() => {
    const raw = data.data;
    if (!clientAggKey || !raw || !holidaysQ.data || !works.data) return;
    let cancelled = false;
    const list = (works.data as any[]).filter((x) => workIds.includes(x.id));
    void buildAggregateAsync(list, new Map(list.map((x) => [x.id as string, sliceResultRaw(raw, x.id)])), { hasPeriod, fromMonth, untilMonth, selectedMonths, fromDate, toDate }, holidaysQ.data as string[], works.data, raw.people ?? [], () => cancelled)
      .then((r) => { if (!cancelled && r) setClientAgg({ key: clientAggKey, data: r }); });
    return () => { cancelled = true; };
  }, [clientAggKey, data.data, holidaysQ.data, works.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const clientSum = clientAggKey && clientAgg?.key === clientAggKey ? clientAgg.data : null;
  const [ownShift, setOwnShift] = useState(0);
  useEffect(() => {
    setOwnShift(0);
    const raw = data.data;
    if (aggMode || !work || !hasPeriod || !raw || !holidaysQ.data || !works.data) return;
    let cancelled = false;
    const list = (works.data as any[]).filter((x) => workIds.includes(x.id));
    void sumCashShift(list, new Map(list.map((x) => [x.id as string, sliceResultRaw(raw, x.id)])), { hasPeriod, fromMonth, untilMonth, selectedMonths, fromDate, toDate }, holidaysQ.data as string[], works.data, () => cancelled)
      .then((v) => { if (!cancelled && v != null) setOwnShift(v); });
    return () => { cancelled = true; };
  }, [aggMode, work, data.data, holidaysQ.data, works.data, hasPeriod, fromMonth, untilMonth, selectedMonths, fromDate, toDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ctOn, setCtOn] = useState(false);
  const [moOn, setMoOn] = useState(false);
  const [hhFrom, setHhFrom] = useState("");
  const [hhTo, setHhTo] = useState("");
  const [ctMonths, setCtMonths] = useState("12");
  const ordersSum = orderList.reduce((a, o) => a + num(o.value), 0);
  const [quoteNo, setQuoteNo] = useState("");
  const [itemStrs, setItemStrs] = useState<Record<string, string>>({});
  const [bdiOn, setBdiOn] = useState(false);
  const [weightStrs, setWeightStrs] = useState<Record<string, string>>({});
  const weightsObj = () => {
    const w = Object.fromEntries(ITEMS.map((it) => [it.key, num(weightStrs[it.key] ?? "")]));
    return Object.values(w).some((v) => v > 0) ? w : undefined;
  };
  const itemsSum = ITEMS.reduce((a, it) => a + num(itemStrs[it.key] ?? ""), 0);
  /** Custos BDI: preenche os campos agora; com o BDI ativo, o orçado é recalculado sozinho a cada pedido. */
  const applyBdi = () => {
    const order = ordersSum || Number((work as any)?.order_value ?? 0);
    if (!order) { toast.error("Informe o valor do pedido antes de usar Custos BDI"); return; }
    const real = Object.fromEntries((calc?.items ?? []).map((i) => [i.key, i.real]));
    setItemStrs((cur) => {
      const saved = Object.fromEntries(Object.entries(cur).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, num(v)]));
      const b = bdiBudget(order, real, { ...saved, weights: weightsObj() });
      return Object.fromEntries(ITEMS.map((it) => [it.key, Number(b[it.key] ?? 0).toFixed(2).replace(".", ",")]));
    });
  };
  // Com BDI ativo, os campos acompanham o valor dos pedidos enquanto edita
  useEffect(() => {
    if (bdiOn && ordersSum) applyBdi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bdiOn, ordersSum]);
  const [progDate, setProgDate] = useState(new Date().toISOString().slice(0, 10));
  const [progPct, setProgPct] = useState("");
  const [entry, setEntry] = useState({ date: new Date().toISOString().slice(0, 10), category: "materiais", description: "", amount: "", competence: "" });
  const [compOpen, setCompOpen] = useState(false);
  const [recurrenceSeed, setRecurrenceSeed] = useState<any>(null);
  // Serviços fora do rateio no resultado geral (por padrão todos participam)
  const [splitOff, setSplitOff] = useState<string[]>([]);
  const [dlg, setDlg] = useState<null | "cliente" | "orcamento" | "andamento" | "lancamentos" | "faturamentos">(null);
  const [detail, setDetail] = useState<ItemKey | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["work-result"] });
    qc.invalidateQueries({ queryKey: ["works-result"] });
  };

  const saveValues = useMutation({
    mutationFn: async () => {
      const list = orderList.filter((o) => o.number.trim() || num(o.value));
      const { error } = await supabase
        .from("works")
        .update({
          orders: list.map((o) => ({ number: o.number.trim(), value: num(o.value), ...(moOn && o.date ? { date: o.date } : {}) })),
          order_value: ordersSum,
          hh_enabled: hhOn,
          contract_enabled: ctOn,
          rental_enabled: false,
          monthly_enabled: moOn,
          contract_months: Math.max(1, parseInt(ctMonths) || 12),
          hh_rates: Object.fromEntries(Object.entries(hhRates).map(([k, v]) => [k, num(v)]).filter(([, v]) => v)),
          order_number: list.map((o) => o.number.trim()).filter(Boolean).join(" / ") || null,
          quote_number: quoteNo.trim() || null,
          budget_cost: bdiOn ? Math.round(ordersSum * BDI_RATE * 100) / 100 : itemsSum,
          budget_items: { ...Object.fromEntries(ITEMS.map((it) => [it.key, num(itemStrs[it.key] ?? "")])), bdi: bdiOn ? 1 : 0, ...(weightsObj() ? { weights: weightsObj() } : {}) },
        } as any)
        .eq("id", workId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Valores salvos");
      setDlg(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveProgress = useMutation({
    mutationFn: async () => {
      const p = num(progPct);
      if (p < 0 || p > 100) throw new Error("Informe um percentual entre 0 e 100");
      const { error } = await supabase
        .from("work_progress")
        .upsert({ work_id: workId, month: progDate, percent: p }, { onConflict: "work_id,month" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Andamento salvo");
      setProgPct("");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delProgress = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("work_progress").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const saveEntry = useMutation({
    mutationFn: async () => {
      const amount = num(entry.amount);
      // Faturamento pode ser 0 (ex.: mês de contrato sem cobrança); demais lançamentos exigem valor
      if (String(entry.amount ?? "").trim() === "" || (!amount && entry.category !== "faturamento")) throw new Error("Informe o valor");
      if (editingId) {
        const { error } = await supabase.from("work_entries").update({
          entry_date: entry.date,
          category: entry.category,
          description: entry.description.trim() || null,
          amount,
          competence_month: entry.category === "faturamento" && entry.competence && entry.competence !== entry.date.slice(0, 7) ? entry.competence : null,
        } as any).eq("id", editingId);
        if (error) throw error;
        return;
      }
      if (isAll) {
        // Rateio proporcional às horas trabalhadas em cada serviço
        const raw = data.data;
        if (!raw) throw new Error("Aguarde o carregamento dos dados");
        const targets = workIds.filter((id) => !splitOff.includes(id));
        if (!targets.length) throw new Error("Selecione ao menos um serviço para o rateio");
        const hours = new Map<string, number>(targets.map((id) => [id, 0]));
        const rdo = new Map<string, any>(raw.rdoWf.map((r: any) => [`${r.collaborator_id}|${r.report_date}|${r.work_id}`, r]));
        const seen = new Set<string>();
        for (const a of raw.allocs) {
          const dt = a.daily_schedules?.schedule_date;
          if (!dt) continue;
          const k = `${a.collaborator_id}|${dt}|${a.work_id}`;
          seen.add(k);
          const r = rdo.get(k);
          const h = r ? (r.present ? Number(r.worked_hours ?? plannedHours(dt)) : 0) : plannedHours(dt);
          if (hours.has(a.work_id)) hours.set(a.work_id, hours.get(a.work_id)! + h);
        }
        for (const r of raw.rdoWf) {
          const k = `${r.collaborator_id}|${r.report_date}|${r.work_id}`;
          if (seen.has(k) || !r.present || !hours.has(r.work_id)) continue;
          hours.set(r.work_id, (hours.get(r.work_id) ?? 0) + Number(r.worked_hours ?? 0));
        }
        const total = [...hours.values()].reduce((a, b) => a + b, 0);
        if (!total) throw new Error("Nenhuma hora trabalhada nos serviços para ratear");
        const parts = [...hours.entries()].filter(([, h]) => h > 0);
        let rest = Math.round(amount * 100);
        const gid = crypto.randomUUID();
        const desc = entry.description.trim();
        const rows = parts.map(([id, h], i) => {
          const cents = i === parts.length - 1 ? rest : Math.round((amount * 100 * h) / total);
          rest -= cents;
          return {
            work_id: id,
            entry_date: entry.date,
            category: entry.category,
            description: splitDesc(desc, (h / total) * 100, h),
            amount: cents / 100,
            split_group: gid,
            split_total: amount,
            split_note: desc || null,
          };
        });
        const { error } = await supabase.from("work_entries").insert(rows);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from("work_entries").insert({
        work_id: workId,
        entry_date: entry.date,
        category: entry.category,
        description: entry.description.trim() || null,
        amount,
        competence_month: entry.category === "faturamento" && entry.competence && entry.competence !== entry.date.slice(0, 7) ? entry.competence : null,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(editingId ? "Lançamento atualizado" : "Lançamento salvo");
      setEditingId(null);
      setEntry((e) => ({ ...e, description: "", amount: "", competence: "" }));
      setCompOpen(false);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delEntry = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("work_entries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const selectWork = (id: string) => {
    setWorkId(id);
    const w = works.data?.find((x) => x.id === id) as any;
    const f = (v: unknown) => (Number(v ?? 0) ? Number(v).toFixed(2).replace(".", ",") : "");
    const ol = Array.isArray(w?.orders) ? (w.orders as any[]) : [];
    setOrderList(ol.length ? ol.map((o) => ({ number: String(o.number ?? ""), value: f(o.value), date: o.date ? String(o.date) : "" })) : [{ number: "", value: "" }]);
    setQuoteNo(w?.quote_number ?? "");
    setHhOn(!!w?.hh_enabled);
    setCtOn(!!w?.contract_enabled);
    setMoOn(!!w?.monthly_enabled);
    setCtMonths(String(w?.contract_months ?? 12));
    setHhRates(Object.fromEntries(Object.entries((w?.hh_rates ?? {}) as Record<string, number>).map(([k, v]) => [k, f(v)])));
    setHhFrom("");
    setHhTo("");
    const bi = (w?.budget_items ?? {}) as Record<string, number>;
    setBdiOn(Number(bi["bdi"] ?? 0) === 1);
    setItemStrs(Object.fromEntries(ITEMS.map((it) => [it.key, f(bi[it.key])])));
    const wt = ((bi as any).weights ?? {}) as Record<string, number>;
    setWeightStrs(Object.fromEntries(ITEMS.map((it) => [it.key, wt[it.key] != null ? String(wt[it.key]) : ""])));
  };

  useEffect(() => {
    if (!initialWorkId || workId || !works.data?.length) return;
    const w0 = works.data.find((x: any) => x.id === initialWorkId) as any;
    if (!w0) return;
    setClientKey(groupKey(w0));
    if (initialClientAll) setWorkId(ALL);
    else selectWork(initialWorkId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialWorkId, works.data]);

  const last = calc?.last;
  const billed = last?.billing ?? 0;
  // Geral: serviços mensais somam os pedidos do período; os demais usam o valor do pedido
  const allOrder = (() => {
    if (!isAll) return null;
    const inP = (ym: string) => !hasPeriod || isResultMonth(ym, fromMonth, untilMonth, selectedMonths);
    const svcs = (works.data ?? []).filter((x: any) => workIds.includes(x.id));
    if (!svcs.some((s: any) => monthlyByOrders(s))) return null;
    return svcs.reduce((a: number, s: any) => a + (monthlyByOrders(s)
      ? ((Array.isArray(s.orders) ? s.orders : []) as any[]).filter((o) => o?.date && inP(String(o.date).slice(0, 7))).reduce((b, o) => b + Number(o.value ?? 0) * share(String(o.date).slice(0, 7)), 0)
      : Number(s.order_value ?? 0)), 0);
  })();
  const order = monthlyInfo ? monthlyInfo.order : allOrder ?? calc?.order ?? 0;
  const shownOrder = order;

  const expRange = () => {
    const from = hhFrom || hhTo ? hhFrom || "0000-01-01" : periodStart;
    const to = hhFrom || hhTo ? hhTo || "9999-12-31" : periodEnd;
    return (hhRaw.data?.rows ?? []).filter((r) => r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  };
  const fnName = (pid: string) => (pid === "none" ? "Sem função" : hhRaw.data?.names.get(pid) ?? "—");
  const expFns = useMemo(() => {
    if (!expDlg) return [] as string[];
    return [...new Set(expRange().map((r) => r.pid))].sort((a, b) => fnName(a).localeCompare(fnName(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expDlg, hhRaw.data, hhFrom, hhTo, periodStart, periodEnd]);
  const openExport = () => {
    if (!hhRaw.data) { toast.error("Horas dos RDOs ainda carregando"); return; }
    if (!expRange().length) { toast.error("Nenhuma hora apontada nos dias selecionados"); return; }
    setExpDlg(true);
  };

  const exportHH = async () => {
    if (!hhRaw.data) return;
    const rates = (hhSavedWork?.hh_enabled ? hhSavedWork.hh_rates ?? {} : Object.fromEntries(Object.entries(hhRates).map(([k, v]) => [k, num(v)]))) as Record<string, number>;
    const rows = expRange();
    if (!rows.length) return;
    const ids = [...new Set(rows.map((r) => r.cid))];
    const { data: cols } = await supabase.from("collaborators").select("id, full_name, cpf").in("id", ids);
    const cm = new Map((cols ?? []).map((c) => [c.id, c]));
    const fmt = (d: string) => d.split("-").reverse().join("/");
    const XLSX = await import("xlsx");
    const CUR = '"R$" #,##0.00';
    const sheet = (list: typeof rows) => {
      const aoa: (string | number)[][] = [["Data", "Nome", "CPF", "Função", "Horas trabalhadas", "Valor hora da função", "Valor total do dia"]];
      let total = 0;
      for (const r of list) {
        const rate = Number(rates[r.pid] ?? 0);
        const v = Math.round(r.h * rate * 100) / 100;
        total += v;
        const c = cm.get(r.cid);
        aoa.push([fmt(r.date), c?.full_name ?? "—", c?.cpf ?? "", positionLabel(fnName(r.pid)) ?? fnName(r.pid), Math.round(r.h * 100) / 100, rate, v]);
      }
      aoa.push([]);
      aoa.push(["Total do fechamento no período", "", "", "", "", "", Math.round(total * 100) / 100]);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      for (let i = 1; i < aoa.length; i++) for (const col of ["F", "G"]) {
        const cell = ws[`${col}${i + 1}`];
        if (cell && typeof cell.v === "number") cell.z = CUR;
      }
      ws["!cols"] = [{ wch: 14 }, { wch: 36 }, { wch: 16 }, { wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 18 }];
      return ws;
    };
    const wb = XLSX.utils.book_new();
    const used = new Set<string>();
    const sheetName = (n: string) => {
      let base = n.replace(/[\\/?*[\]:]/g, "").slice(0, 28) || "Aba";
      let k = base, i = 2;
      while (used.has(k)) k = `${base.slice(0, 26)} ${i++}`;
      used.add(k);
      return k;
    };
    const main = rows.filter((r) => !expSep[r.pid]);
    if (main.length) XLSX.utils.book_append_sheet(wb, sheet(main), sheetName("HH"));
    for (const pid of [...new Set(rows.map((r) => r.pid))].filter((p) => expSep[p])) {
      XLSX.utils.book_append_sheet(wb, sheet(rows.filter((r) => r.pid === pid)), sheetName(positionLabel(fnName(pid)) ?? fnName(pid)));
    }
    const name = `HH - ${w?.client ?? ""} - ${w?.name ?? ""} - ${fmt(rows[0]!.date).replace(/\//g, "-")} a ${fmt(rows[rows.length - 1]!.date).replace(/\//g, "-")}.xlsx`.replace(/[\\/:*?"<>|]/g, "");
    XLSX.writeFile(wb, name);
    setExpDlg(false);
  };
  const budgetMargin = order - order * taxRateOf(work as any) - (calc?.budget ?? 0);
  const realMargin = (last?.revenue ?? 0) * (1 - taxRateOf(work as any)) - (last?.cost ?? 0);
  // Margens fixas (independentes do filtro de período)
  const fullOrder = monthlyInfo
    ? ((Array.isArray((work as any)?.orders) ? (work as any).orders : []) as any[]).reduce((a, o) => a + Number(o.value ?? 0), 0)
    : monthlyByHH(work as any) && !isAll ? order : Number((work as any)?.order_value ?? 0) || order;
  // Geral do cliente com serviços mensais: orçado só dos serviços com pedido, com BDI (pedidos × (1 − imposto − BDI))
  const allMonthlyOrders = (() => {
    if (!isAll) return null;
    const inP = (ym: string) => isResultMonth(ym, fromMonth, untilMonth, selectedMonths);
    const svcs = (works.data ?? []).filter((x: any) => workIds.includes(x.id) && monthlyByOrders(x));
    const tot = svcs.reduce((a: number, s: any) => a + ((Array.isArray(s.orders) ? s.orders : []) as any[]).filter((o) => o?.date && inP(String(o.date).slice(0, 7))).reduce((b, o) => b + Number(o.value ?? 0) * share(String(o.date).slice(0, 7)), 0), 0);
    return tot > 0 ? tot : null;
  })();
  const fixedBudgetPct = allMonthlyOrders != null ? (1 - taxRateOf(work as any) - BDI_RATE) * 100 : calc?.budgetMarginPct ?? 0;
  const fixedBudget = { margin: (allMonthlyOrders ?? fullOrder) * (fixedBudgetPct / 100), pct: fixedBudgetPct };
  const fixedReal = totalReal ?? { margin: realMargin, pct: last?.marginPct ?? null };
  const totReal = calc?.items.reduce((a, i) => a + i.real, 0) ?? 0;
  const progFrac = (() => {
    const ob = Number(calc?.order ?? 0);
    return ob ? Math.min(1, Math.max(0, Number(last?.revenue ?? 0) / ob)) : 1;
  })();
  const monthlyBudgetOrder = monthlyInfo?.order ?? allMonthlyOrders;
  const monthlyBudget = monthlyBudgetOrder != null
    ? bdiBudget(monthlyBudgetOrder, Object.fromEntries((calc?.items ?? []).map((i) => [i.key, i.real])), { weights: (hhSavedWork as any)?.budget_items?.weights })
    : undefined;
  const scaledItems = displayedBudgetItems(calc?.items ?? [], progFrac, monthlyBudget);
  const totBudget = scaledItems.reduce((sum, item) => sum + item.budget, 0);
  const barItems = barItemsOf(scaledItems);
  const open = (k: NonNullable<typeof dlg>) => canEdit && setDlg(k);
  const [pickOrders, setPickOrders] = useState(false);
  const isBilling = dlg === "faturamentos";
  const [entryFilters, setEntryFilters] = useState({ from: "", to: "", category: "", description: "" });
  const filteredEntries = filterPurchaseEntries((data.data?.entries ?? []).filter((e: any) => (e.category === "faturamento") === isBilling), entryFilters);
  const openEntries = (k: "lancamentos" | "faturamentos") => {
    setEntry((e) => ({ ...e, category: k === "faturamentos" ? "faturamento" : "materiais" }));
    setEditingId(null);
    setEntryFilters({ from: fromMonth ? `${fromMonth}-01` : "", to: toMonth ? monthEnd(toMonth) : "", category: "", description: "" });
    setDlg(k);
  };
  const clickable = canEdit ? "cursor-pointer rounded-md transition-colors hover:bg-muted/60" : "";
  const w = work as any;

  // ---------- Modelo novo (01/12): dashboard no padrão dos módulos ----------
  // Sem cliente escolhido: os mesmos quadros com a soma de todos os serviços (aggData); com cliente, o serviço/geral.
  const A = aggMode ? aggData : clientSum;
  const vCalc: any = aggMode ? A : clientSum ?? calc;
  const vLast: any = A ? { revenue: A.revenue, cost: A.cost, billing: A.billed, progress: A.progress, marginPct: A.marginPct } : aggMode ? undefined : last;
  const vBilled = A ? A.billed : billed;
  // Imposto pelo Lucro Real: do serviço aberto ou a média dos serviços somados (pela receita).
  const vTax = A ? A.taxRate : taxRateOf(work as any);
  const vBilledRevenue = Number(A ? A.billedRevenue : vLast?.billedRevenue ?? 0) || 0;
  const vShownOrder = A ? A.order : shownOrder;
  const vFixedReal = A ? { margin: A.margin, pct: A.marginPct } : fixedReal;
  const vFixedBudget = A ? { margin: A.budgetMargin, pct: A.budgetMarginPct } : fixedBudget;
  const vScaledItems = A ? A.items : scaledItems;
  const vTotReal = A ? A.items.reduce((s2, i) => s2 + i.real, 0) : totReal;
  const vTotBudget = A ? A.items.reduce((s2, i) => s2 + i.budget, 0) : totBudget;
  const vBarItems = A ? barItemsOf(A.items) : barItems;
  const vRealMargin = A ? A.margin : realMargin;
  const vMonthlyInfo = aggMode ? null : monthlyInfo;
  const vPeople: any[] = (A ? A.people : data.data?.people) ?? [];
  const loading = aggMode || clientAggKey ? !A : !!work && (data.isLoading || !vCalc);
  const keyOf = groupKey;
  const clientMap = new Map<string, string>();
  visibleWorks.forEach((x: any) => clientMap.set(keyOf(x), x.clients?.name ?? x.client ?? "Sem cliente"));
  const currentWork = (visibleWorks.find((x) => x.id === workId) ?? (work && !isAll ? work : undefined)) as any;
  const ck0 = clientKey || (currentWork ? keyOf(currentWork) : "");
  const ck = clientMap.has(ck0) ? ck0 : currentWork && keyOf(currentWork) === ck0 ? ck0 : "";
  if (ck && !clientMap.has(ck) && currentWork) clientMap.set(ck, currentWork.clients?.name ?? currentWork.client ?? "Sem cliente");
  const services = visibleWorks.filter((x) => keyOf(x) === ck);
  if (currentWork && !isAll && !services.some((x) => x.id === currentWork.id)) services.push(currentWork);
  type Lbl2 = { text: string; tip?: string };
  const orderLabel: Lbl2 = (() => {
    if (!w) return { text: "—" };
    const all = (Array.isArray(w.orders) ? w.orders : []) as any[];
    const list = hasPeriod ? all.filter((o) => o?.date && isResultMonth(String(o.date).slice(0, 7), fromMonth, untilMonth, selectedMonths)) : all;
    const n = list.length;
    if (n > 1) return { text: `${n} pedidos`, tip: list.map((o) => o.number).filter(Boolean).join(", ") };
    if (n === 1) return { text: String(list[0]?.number ?? "—") };
    return { text: String(hasPeriod && all.length ? "—" : w.order_number || "—") };
  })();
  const quoteLabel: Lbl2 = (() => {
    // Igual ao Nº Pedido: vários orçamentos viram "N orçamentos"; a lista (sem repetir) aparece ao passar o mouse.
    const qs = [...new Set(String(w?.quote_number ?? "").split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean))];
    return qs.length > 1 ? { text: `${qs.length} orçamentos`, tip: qs.join(", ") } : { text: qs[0] ?? "—" };
  })();
  const allMonthlyGroup = isAll && (() => { const g = (works.data ?? []).filter((x: any) => workIds.includes(x.id)); return g.length > 0 && g.every((x: any) => x.monthly_enabled); })();
  const progressPct = vMonthlyInfo || (!aggMode && (allMonthlyGroup || (!isAll && !!work && (w?.monthly_enabled || noOrder(work))))) ? 100 : vLast?.progress ?? 0;
  const pedido = loading ? (aggMode ? 0 : Number(w?.order_value ?? 0)) : vShownOrder;
  const periodLabel = range ? `${fmtDate(aggFrom)} a ${fmtDate(aggTo)}` : `mês atual (${monthLabel(nowYm)})`;
  const goal = Math.max(0, Math.min(50, Math.round(vFixedBudget.pct)));
  const partialPeriod = hasPeriod && (fromDate!.slice(8) !== "01" || toDate !== monthEnd(toMonth));
  const clearPeriod = () => { setSelectedMonths([]); setRange(null); };
  const modes = [w?.hh_enabled && "HH", w?.monthly_enabled && "Mensal", w?.contract_enabled && "Faturamento parcial", Number(w?.budget_items?.bdi ?? 0) === 1 && "Custos BDI"].filter(Boolean) as string[];
  const ordersList = ((Array.isArray(w?.orders) ? w.orders : []) as any[]).filter((o) => o && (o.number || Number(o.value)));

  // Horas e equipe (só exibição; vêm do mesmo cálculo da MO)
  const hourDays = (vCalc?.laborHoursDay ?? new Map()) as Map<string, { normal: number; he60: number; he100: number; people: Set<string> }>;
  const hoursSum = [...hourDays.values()].reduce((a, h) => ({ n: a.n + h.normal, e60: a.e60 + h.he60, e100: a.e100 + h.he100 }), { n: 0, e60: 0, e100: 0 });
  const hoursAll = hoursSum.n + hoursSum.e60 + hoursSum.e100;
  const spanFrom = range?.from ?? vCalc?.first;
  const spanTo = range?.to ?? vCalc?.lastDay;
  const spanDays = spanFrom && spanTo ? Math.round((Date.parse(`${spanTo}T12:00:00Z`) - Date.parse(`${spanFrom}T12:00:00Z`)) / 86_400_000) + 1 : 0;
  const byDay = spanDays > 0 && spanDays <= 45;
  const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const hourTiles = (() => {
    if (byDay) {
      const out: { date: string; label: string; vt: number; prize: number; people: number }[] = [];
      for (let t = Date.parse(`${spanFrom}T12:00:00Z`), i = 0; i < spanDays; i++, t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        const h = hourDays.get(d);
        out.push({ date: d, label: `${WD[new Date(t).getUTCDay()]} ${fmtDate(d).slice(0, 5)}`, vt: h?.normal ?? 0, prize: (h?.he60 ?? 0) + (h?.he100 ?? 0), people: h?.people.size ?? 0 });
      }
      return out;
    }
    const m = new Map<string, { vt: number; prize: number; people: Set<string> }>();
    for (const [d, h] of hourDays) {
      const ym = d.slice(0, 7);
      const x = m.get(ym) ?? { vt: 0, prize: 0, people: new Set<string>() };
      x.vt += h.normal; x.prize += h.he60 + h.he100; h.people.forEach((p) => x.people.add(p));
      m.set(ym, x);
    }
    // date = AAAA-MM-MM: o rótulo embaixo da coluna (dia) vira o número do mês
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([ym, x]) => ({ date: `${ym}-${ym.slice(5, 7)}`, label: monthLabel(ym), vt: x.vt, prize: x.prize, people: x.people.size }));
  })();
  const topFns = (() => {
    const pos = new Map<string, string>(((vPeople ?? []) as any[]).map((p) => [p.id, positionLabel(p.positions?.name) ?? "Sem função"]));
    const g = new Map<string, number>();
    for (const l of vCalc?.laborRows ?? []) { const k = pos.get(l.id) ?? "Sem função"; g.set(k, (g.get(k) ?? 0) + l.hours); }
    return [...g.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([label, value]) => ({ label, value }));
  })();

  // Mês a mês (faturado, margem do mês, andamento)
  const monthRows = (vCalc?.rows ?? []) as any[];
  const billedMonths = monthRows.map((r) => ({ label: r.label, value: Number(r.monthBilling ?? 0), tip: `Faturado em ${r.label}` }));
  const marginMonths = monthRows.map((r, i) => {
    const rev = Number(r.revenue ?? 0) - Number(monthRows[i - 1]?.revenue ?? 0);
    const m = rev * (1 - vTax) - Number(r.monthCost ?? 0);
    const fromBill = Number(r.billedRevenue ?? 0) - Number(monthRows[i - 1]?.billedRevenue ?? 0);
    return { label: r.label, pct: rev > 0 ? marginPercent(m, rev) : null, tip: `Margem de ${r.label}`, extra: `Receita ${brlK(rev)} · custos ${brlK(Number(r.monthCost ?? 0))}${fromBill > 0.5 ? ` · receita pelo faturado (sem andamento lançado): ${brlK(fromBill)}` : ""}` };
  });
  const progressMonths = monthRows.map((r) => Number(r.progress ?? 0));

  // Custos realizados e transporte
  const costParts = [
    { label: "Mão de obra", value: vScaledItems.find((i) => i.key === "mo")?.real ?? 0, className: "bg-foreground" },
    { label: "Transporte", value: vScaledItems.find((i) => i.key === "transporte")?.real ?? 0, className: "bg-foreground/60" },
    { label: INDUSTRIA_LABELS ? "Materiais, ferramentas e insumos" : "Materiais, ferramentas e andaimes", value: vScaledItems.filter((i) => i.key === "materiais" || i.key === "ferramentas" || i.key === "andaimes").reduce((a, i) => a + i.real, 0), className: "bg-foreground/30" },
  ];
  const transpReal = vScaledItems.find((i) => i.key === "transporte")?.real ?? 0;
  const vehicles = vCalc ? vCalc.tot.transport - vCalc.vtTotal - vCalc.driverTotal - vCalc.travelTotal : 0;
  const transpParts = [
    { label: "Veículos (km e pedágio)", value: Math.max(0, vehicles), className: "bg-foreground" },
    { label: "Vale transporte", value: vCalc?.vtTotal ?? 0, className: "bg-foreground/65" },
    { label: "Prêmio motorista", value: vCalc?.driverTotal ?? 0, className: "bg-foreground/45" },
    { label: "Prêmio viagem", value: vCalc?.travelTotal ?? 0, className: "bg-foreground/30" },
    { label: "Terceiros (lançados)", value: Math.max(0, transpReal - (vCalc?.tot.transport ?? 0)), className: "bg-foreground/15" },
  ].filter((p) => p.value > 0.005);
  const freightDays = new Set(((vCalc?.transportRows ?? []) as { date: string }[]).map((t) => t.date)).size;
  const vtPeopleDays = ((vCalc?.vtRows ?? []) as { people: number }[]).reduce((a, r) => a + r.people, 0);

  // 1ª linha igual ao Financeiro (01/12): receita, imposto, custos e margem do período.
  const top = (() => {
    // Mesma conta da linha do serviço no Financeiro (periodSummary, conferida em finance-mirror.test.ts).
    const t = periodSummary({ last: vLast, items: (vScaledItems ?? []) as { key: string; real: number }[] }, work, vTax);
    const ms = marginMonths.filter((m) => m.pct != null);
    return { rev: t.realized, cost: t.cost, tax: t.tax, margin: t.margin, pct: t.pct, mo: t.mo, transport: t.transport, materials: t.materials,
      monthsN: ms.length, monthsBelow: ms.filter((m) => (m.pct ?? 0) < MARGIN_GOAL).length };
  })();
  const cashShift = A ? A.cashShift ?? 0 : ownShift;
  // Observações do período (as mesmas do Financeiro): só com um serviço aberto e período escolhido.
  const periodNotes = !aggMode && !isAll && work && hasPeriod && data.data && !loading
    ? financeNotes(work, data.data, { realized: top.rev, billed: Number(vBilled) || 0, mo: top.mo, transport: top.transport, materials: top.materials, margin: top.margin, pct: top.pct, billedRevenue: vBilledRevenue },
        (ym) => isResultMonth(ym, fromMonth, untilMonth, selectedMonths), new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()))
    : [];
  const cashValue = top.margin - cashShift;
  // Roda de meses: escolhe o período (meses inteiros do ano do centro).
  const p2 = (m: number) => String(m).padStart(2, "0");
  const wheelMonths = Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => {
    const ym = `${wheelYear}-${p2(m)}`;
    if (!range) return aggMode && ym === nowYm;
    return range.from <= `${ym}-01` && range.to >= monthEnd(ym);
  });
  const wheel = (
    <MonthWheel className="h-full max-h-full w-auto max-w-full" year={wheelYear} onYear={setWheelYear} months={wheelMonths}
      onMonths={(m) => { if (!m.length) return; setSelectedMonths([]); setRange({ from: `${wheelYear}-${p2(Math.min(...m))}-01`, to: monthEnd(`${wheelYear}-${p2(Math.max(...m))}`) }); }}
      below={range ? (
        <button type="button" onClick={clearPeriod} className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" title="Tirar o período">{aggMode ? "Mês atual" : "Obra toda"}</button>
      ) : <span className="text-[11px] text-muted-foreground">{aggMode ? "mês atual" : "obra toda"}</span>} />
  );
  // RDOs, fotos, despesas e pedidos dos serviços mostrados.
  const obraIds = aggMode ? aggList.map((x: any) => x.id as string) : workIds.filter((id) => id !== ALL);
  const obraFrom = range?.from ?? (aggMode ? aggFrom : undefined);
  const obraTo = range?.to ?? (aggMode ? aggTo : undefined);
  const rdoQ = useObraRdos(obraIds, obraFrom, obraTo);
  const expQ = useObraExpenses(obraIds, obraFrom, obraTo);
  const teamDays = new Set([...hourDays.entries()].filter(([, h]) => h.people.size > 0).map(([d]) => d));
  const workNames = new Map(((works.data ?? []) as any[]).map((x) => [x.id as string, `${x.clients?.name ?? x.client ?? ""} · ${x.name}`]));
  const todayIso = new Date().toISOString().slice(0, 10);
  // Pizza dos RDOs: finalizados, em rascunho e dias com equipe sem nenhum RDO (até hoje).
  const rdoPie = (() => {
    const rdos = rdoQ.data?.rdos ?? [];
    const isFin = (r: { status: string | null }) => !!r.status && r.status !== "draft";
    const name = (r: { number: number | null; report_date: string; work_id: string | null }) =>
      `${r.number ? `Nº ${r.number} · ` : ""}${fmtDate(r.report_date.slice(0, 10))}${obraIds.length > 1 && r.work_id ? ` · ${workNames.get(r.work_id) ?? ""}` : ""}`;
    const fin = rdos.filter(isFin), draft = rdos.filter((r) => !isFin(r));
    const rdoDays = new Set(rdos.map((r) => r.report_date.slice(0, 10)));
    const missing = [...teamDays].filter((d) => d <= todayIso && !rdoDays.has(d)).sort().reverse();
    const parts = [
      { key: "fin", label: "Finalizados", n: fin.length, names: fin.map(name) },
      { key: "draft", label: "Em rascunho", n: draft.length, names: draft.map(name) },
      { key: "missing", label: "Dias com equipe sem RDO", n: missing.length, names: missing.map((d) => fmtDate(d)) },
    ];
    const teamUntilToday = [...teamDays].filter((d) => d <= todayIso).length;
    const covered = [...teamDays].filter((d) => d <= todayIso && rdoDays.has(d)).length;
    return { parts, total: rdos.length, fin: fin.length, last: rdos[0]?.report_date.slice(0, 10) ?? null, coverage: teamUntilToday ? covered / teamUntilToday : null, missing: missing.length };
  })();
  const obraOrders = (() => {
    // Com período, só os pedidos com data nos meses do período (pedido sem data continua aparecendo), como o cálculo do faturado.
    const inPer = (o: any) => !hasPeriod || !o?.date || isResultMonth(String(o.date).slice(0, 7), fromMonth, untilMonth, selectedMonths);
    if (!aggMode && !isAll) return ordersList.filter(inPer);
    const src = aggMode ? (aggList as any[]) : ((works.data ?? []) as any[]).filter((x) => workIds.includes(x.id));
    const inP = (o: any) => !obraFrom || !o?.date || (String(o.date).slice(0, 10) >= obraFrom && String(o.date).slice(0, 10) <= (obraTo ?? "9999"));
    return src.flatMap((x) => ((Array.isArray(x.orders) ? x.orders : []) as any[]).filter((o) => o && (o.number || Number(o.value)) && (aggMode ? inP(o) : inPer(o))).map((o) => ({ ...o, workName: workNames.get(x.id) })));
  })();

  // Ações (as mesmas caixas/botões do modelo anterior)
  const canEntries = !!work && canWrite && !aggMode;
  // Cliente com "Todos os serviços": o clique pede o serviço (os pedidos são de um serviço) e já abre os pedidos dele.
  const clientServices = isAll ? visibleWorks.filter((x) => groupKey(x) === clientKey) : [];
  const goOrders = canEdit && !aggMode ? () => open("cliente") : canWrite && isAll && clientServices.length ? () => setPickOrders(true) : undefined;
  // Na soma de todos os serviços, faturamento e custos levam às telas do Financeiro (sem diálogos de um serviço).
  const goBilling = aggMode ? () => void navigate({ to: "/financeiro" }) : canEntries && !isAll ? () => openEntries("faturamentos") : undefined;
  const goProgress = canEdit && !aggMode ? () => open("andamento") : undefined;
  // Andamento no Status gerais: lançado à mão só nos serviços sem modalidade automática (mensal, HH, faturamento parcial).
  const progressAuto = isAll ? null : w?.monthly_enabled ? "mensal" : w?.hh_enabled ? "automático (HH)" : w?.contract_enabled ? "pelo faturado" : null;
  const editProgress = !isAll && !progressAuto ? goProgress : undefined;
  const goCosts = aggMode ? () => void navigate({ to: "/fechamentos/financeiro" }) : canEntries ? () => openEntries("lancamentos") : undefined;
  const goBudget = canEdit && !aggMode ? () => open("orcamento") : undefined;
  const goHH = canEdit && !aggMode && w?.hh_enabled ? () => { open("cliente"); setHhDlg(true); } : undefined;
  // Embutido (popup de 96vh do Fechamento, Financeiro e Clientes › Serviços): em tela larga o painel inteiro cabe no
  // popup sem rolar (altura = 96vh menos margens e título do popup) e as 2 linhas de baixo dividem o que sobra.
  const fitCls = embedded ? "xl:min-h-0" : "lg:min-h-0";
  // Fora da tela inteira (painel embutido, tela estreita) a grade não tem altura fixa: o quadro vai no máximo até o fim da tela e a lista rola dentro dele.
  const tall = cn("min-h-[17rem]", fitCls, embedded ? "max-xl:max-h-[calc(100dvh-7rem)]" : "max-lg:max-h-[calc(100dvh-7rem)]");

  const body = (
    <div className={cn("flex flex-col gap-3", embedded ? "xl:h-full" : "lg:h-full")}>
      {/* Topo: título, filtros e ações (títulos sempre em cima dos campos) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-xl font-semibold tracking-tight">Resultados</h1>
            <p className="hidden text-xs text-muted-foreground md:block">Atualização {fmtDate(new Date().toISOString().slice(0, 10))} · imposto {pct(vTax * 100)} (PIS, COFINS e ISS)</p>
          </div>
          {aggMode && (
            <p className="mt-0.5 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              <span className="truncate"><span className="font-medium text-foreground">Todos os clientes</span> · {A ? `${A.services} serviço${A.services === 1 ? "" : "s"} de ${A.clients} cliente${A.clients === 1 ? "" : "s"}` : "carregando serviços…"} · {periodLabel}</span>
              {aggUpdating && A && <span className="shrink-0 animate-pulse rounded-full border px-2 py-0.5 text-[11px]">Atualizando…</span>}
            </p>
          )}
          {w && !aggMode && (
            <p className="mt-0.5 flex min-w-0 items-center gap-2 text-sm text-muted-foreground" title={`${w.clients?.name ?? w.client ?? ""} — ${w.name}`}>
              <span className="truncate"><span className="font-medium text-foreground">{w.clients?.name ?? w.client ?? "—"}</span> · <span className="">{w.name}</span></span>
              {modes.map((m) => <span key={m} className="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium">{m}</span>)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-56 space-y-1">
            <Label className="block text-[11px]">Cliente</Label>
            <Select
              value={aggMode ? ALL_CLIENTS : ck}
              onValueChange={(v) => {
                if (v === ALL_CLIENTS) { setClientKey(""); setWorkId(""); return; }
                setClientKey(v);
                const list = visibleWorks.filter((x) => keyOf(x) === v);
                if (list.length === 1) selectWork(list[0]!.id);
                else setWorkId(ALL);
              }}
            >
              <SelectTrigger className="h-9"><SelectValue placeholder="Selecione o cliente" /></SelectTrigger>
              <SelectContent>
                {!initialWorkId && <SelectItem value={ALL_CLIENTS}>Todos os clientes</SelectItem>}
                {[...clientMap.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")).map(([k, n]) => <SelectItem key={k} value={k}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="w-64 space-y-1">
            <Label className="block text-[11px]">Serviço</Label>
            <Select value={workId} onValueChange={selectWork} disabled={!ck}>
              <SelectTrigger className="h-9"><SelectValue placeholder="Selecione o serviço" /></SelectTrigger>
              <SelectContent>
                {services.length > 1 && <SelectItem value={ALL}>Todos os serviços (geral)</SelectItem>}
                {services.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-1 text-sm" title={hasPeriod ? (activeIds.isLoading ? "Buscando obras do período…" : `${visibleWorks.length} serviço(s) com programação no período`) : "Sem período: mostrando todas as obras"}>
            <DateRangePicker id="result-range" value={range} emptyLabel="Desde o início"
              onChange={(r) => { setSelectedMonths([]); setRange(r); }} onClear={clearPeriod} />
            {hasPeriod && <Button variant="ghost" size="sm" onClick={clearPeriod}>Limpar</Button>}
          </div>
          {ck && (
            <ServiceDaysCalendar
              workIds={workId && workId !== ALL ? [workId] : services.map((x) => x.id)}
              names={Object.fromEntries(services.map((x) => [x.id, x.name]))}
              multi={!workId || workId === ALL}
            />
          )}
          {work && canWrite && (
            <>
              <Button variant="outline" size="sm" className="h-9" onClick={() => openEntries("lancamentos")} title={isAll ? "Valor rateado entre os serviços pelas horas trabalhadas" : undefined}>Lançamentos</Button>
              {!isAll && <Button variant="outline" size="sm" className="h-9" onClick={() => openEntries("faturamentos")}>Faturamentos</Button>}
            </>
          )}
          {onClassic && (
            <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={onClassic} title="Volta ao relatório financeiro de antes (fica lembrado neste navegador)">
              <History className="h-4 w-4" /> Modelo anterior
            </Button>
          )}
        </div>
      </div>
      {partialPeriod && (
        <p className="-mt-1 text-xs text-muted-foreground">Custos pelos dias escolhidos; faturamento, andamento e pedidos do mês parcial entram proporcionais aos dias.</p>
      )}

      {!work && !aggMode && (
        <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {works.isLoading || (hasPeriod && activeIds.isLoading) ? "Carregando serviços…" : "Selecione um serviço para ver o resultado."}
        </div>
      )}

      {periodNotes.length > 0 && (
        <details open className="panel shrink-0 px-4 py-2.5 text-[13px]">
          <summary className="cursor-pointer select-none font-medium">Observações <span className="font-normal text-muted-foreground">· {periodNotes.length} sobre os números deste período</span></summary>
          <ul className="mt-1.5 max-h-28 list-disc space-y-0.5 overflow-y-auto pl-5 leading-relaxed text-muted-foreground">
            {periodNotes.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </details>
      )}
      {(work || aggMode) && (
        <div key={`${workId}|${clientKey}`} className={cn("grid gap-3 md:grid-cols-2",
          embedded ? "xl:min-h-0 xl:flex-1 xl:grid-cols-4 xl:grid-rows-[13.25rem_minmax(0,1fr)_minmax(0,1fr)]" : "lg:min-h-0 lg:flex-1 lg:grid-cols-4 lg:grid-rows-[13.25rem_minmax(0,1fr)_minmax(0,1fr)]")}>

          {/* ---------- 1ª linha: Pedidos e valores, Resultado do período, Margem e Status gerais ---------- */}
          {/* Pedidos e valores → Dados do cliente / pedidos */}
          <ResCard dark title="Pedidos e valores" hint={goOrders ? "Clique para adicionar ou editar os pedidos, Nº Orç., HH e modalidade" : "Pedidos e valores"} onClick={goOrders} className={fitCls} bodyClassName="flex min-h-0 flex-col"
            extra={goHH ? <Button type="button" variant="outline" size="sm" className="h-7 border-background/25 bg-transparent px-2 text-[11px] text-background hover:bg-background/10 hover:text-background" onClick={(e) => { e.stopPropagation(); goHH(); }}>Valor hora (HH)</Button> : undefined}>
            <OrdersBody dark orders={obraOrders} billed={loading ? 0 : vBilled} emptyHint={goOrders ? "Nenhum pedido lançado — clique para adicionar." : "Nenhum pedido lançado."} />
          </ResCard>

          <ResCard dark title="Resultado do período" hint="Realizado (valor do pedido conforme o andamento), todas as despesas e a margem; os % são sobre o realizado. Passe o mouse em cada termo para ver a conta. Clique para abrir os faturamentos" onClick={goBilling} className={fitCls}>
            {loading ? <Skel dark className="h-24 w-full" /> : <ResultBody billed={top.rev} spent={top.tax + top.cost} margin={top.margin} tax={top.tax} mo={top.mo} transport={top.transport} materials={top.materials} />}
          </ResCard>

          <ResCard title="Resultado Real" hint={`HH: dia escalado sem RDO conta as horas padrão, provisório até o RDO entrar. Gasto de serviço que já estava em 100% e não teve receita no mês volta para o último mês com receita (linha Ajuste). Receita realizada no período (pedido × avanço do andamento; mensal, contrato e serviço sem andamento lançado = o faturado) × (1 − imposto) − despesas; % sobre o realizado; margem orçada ${pct(vFixedBudget.pct)}`} className={fitCls} bodyClassName="flex min-h-0">
            {loading ? <Skel className="h-28 w-full" /> : <CashFlowBody dark={false} pct={top.rev > 0 ? marginPercent(cashValue, top.rev) : null} cash={cashValue} realized={top.rev} billed={vBilled} shift={cashShift} note={`${top.monthsN ? `${top.monthsBelow} de ${top.monthsN} meses abaixo da meta · orçada ${pct(vFixedBudget.pct)}` : `margem orçada ${pct(vFixedBudget.pct)}`}${vBilledRevenue > 0.5 ? ` · ${brlK(vBilledRevenue)} da receita pelo faturado (sem andamento lançado)` : ""}`} />}
          </ResCard>

          <ResCard title="Status gerais" hint={`Pedidos × o que já foi faturado e o andamento do serviço${editProgress ? " (clique no quadro para alterar o andamento)" : ""}. A roda escolhe os meses do período (clique = só aquele mês; segure e arraste para pegar vários) e o ano fica no centro.`} onClick={editProgress ?? goOrders ?? goBilling} className={fitCls} bodyClassName="flex min-h-0 items-center">
            <StatusBody ordered={loading ? 0 : vShownOrder} billedToDate={loading ? 0 : vBilled} orderedNote={hasPeriod ? "em pedidos no período" : aggMode ? "em pedidos no mês" : "em pedidos da obra"} wheel={wheel}
              progress={aggMode || loading ? undefined : progressPct} progressNote={progressAuto ?? undefined} />
          </ResCard>

          {/* ---------- 2ª e 3ª linhas ---------- */}
          {/* Orçado × realizado (comprido) → Custos orçados */}
          <ResCard title="Custos orçados × realizado" hint={goBudget ? "Clique para editar o orçado; clique no valor realizado para o detalhe" : "Clique no valor realizado para o detalhe"} onClick={goBudget} className={cn("md:col-span-2", tall)} bodyClassName="flex min-h-0 flex-col overflow-auto">
            {loading ? <Skel className="h-40 w-full" /> : (
              <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="flex min-w-0 flex-col">
                  <div className="mb-3 flex items-end justify-between gap-2">
                    <div>
                      <p className="font-display text-2xl font-semibold tabular-nums" title={brl(vTotReal)}><CountUp value={brlK(vTotReal)} /></p>
                      <p className={cn("text-[11px] tabular-nums", vTotBudget && vTotReal > vTotBudget ? "text-destructive" : "text-muted-foreground")}>{vTotBudget ? `${Math.round((vTotReal / vTotBudget) * 100)}% de ${brlK(vTotBudget)} orçado` : "sem orçado"}</p>
                    </div>
                  </div>
                  {vBarItems.length > 0 ? <div className="min-h-0 flex-1"><ItemBars fill items={vBarItems} /></div> : <p className="text-[11px] text-muted-foreground">Sem custos no período.</p>}
                </div>
                <table className="h-full w-full text-[12px]">
                  <thead>
                    <tr className="border-b text-[11px] text-muted-foreground">
                      <th className="py-1 text-left font-normal">Tipo</th>
                      <th className="text-right font-normal">Orçado</th>
                      <th className="text-right font-normal">Realizado</th>
                      <th className="text-right font-normal">Saldo</th>
                      <th className="w-10 text-right font-normal">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vScaledItems.map((i) => (
                      <tr key={i.key} className="border-b border-border/50">
                        <td className="py-1">{relabel(i.key, i.label)}</td>
                        <td className="text-right tabular-nums text-muted-foreground">{brlK(i.budget)}</td>
                        <td className="text-right tabular-nums">
                          {aggMode ? <span title={brl(i.real)}>{brlK(i.real)}</span> : (
                            <button type="button" className="underline-offset-2 hover:underline" title={`${brl(i.real)} · ver detalhes`}
                              onClick={(e) => { e.stopPropagation(); setDetail(i.key as ItemKey); }}>{brlK(i.real)}</button>
                          )}
                        </td>
                        <td className={cn("text-right tabular-nums", i.budget - i.real < 0 ? "text-destructive" : "text-muted-foreground")}>{brlK(i.budget - i.real)}</td>
                        <td className={cn("text-right tabular-nums", i.used > 100 && "text-destructive")}>{Math.round(i.used)}%</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td className="py-1">Total</td>
                      <td className="text-right tabular-nums">{brlK(vTotBudget)}</td>
                      <td className="text-right tabular-nums">{brlK(vTotReal)}</td>
                      <td className={cn("text-right tabular-nums", vTotBudget - vTotReal < 0 && "text-destructive")}>{brlK(vTotBudget - vTotReal)}</td>
                      <td className="text-right tabular-nums">{vTotBudget ? Math.round((vTotReal / vTotBudget) * 100) : 0}%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </ResCard>

          {/* Custo de MO por colaborador (comprido na vertical) → detalhe da mão de obra */}
          <ResCard title="Custo de MO por colaborador" hint={`Horas, valor médio da hora e custo de cada pessoa no período, do maior custo para o menor. A barra mostra as horas normais (preto) e as extras (vermelho): normais vão até a jornada do dia (9 h de segunda a quinta, 8 h na sexta); extras são o que passa disso e todo sábado, domingo e feriado.${aggMode ? "" : " Clique no quadro para o detalhe com dias e apoio rateado."}`}
            onClick={aggMode ? undefined : () => setDetail("mo")} className={cn("lg:row-span-2", tall)} bodyClassName="flex min-h-0 flex-col">
            <LaborBody rows={vCalc?.laborRows ?? []} total={vCalc?.tot.labor ?? 0} loading={loading} extra={hoursSum.e60 + hoursSum.e100}
              onRate={canHour ? (l) => { const yms = (l.cycles ?? []).filter((c) => c >= PAYROLL_FROM); return yms.length ? () => setHour({ id: l.id, name: l.name, yms }) : undefined; } : undefined} />
          </ResCard>

          {/* Despesas lançadas (comprido na vertical) → Lançamentos */}
          <ResCard title="Despesas lançadas" hint={aggMode ? "Lançamentos de custo de todos os serviços no período; clique para abrir o Fechamento" : goCosts ? "Lançamentos de custo do período (compras, MO lançada, ferramentas…); clique para abrir os lançamentos" : "Lançamentos de custo do período"}
            onClick={goCosts} className={cn("lg:row-span-2", tall)} bodyClassName="flex min-h-0 flex-col">
            <ExpensesBody entries={expQ.data} loading={expQ.isLoading} catLabel={catLabel} workName={obraIds.length > 1 ? (id) => workNames.get(id ?? "") : undefined} />
          </ResCard>

          {/* Equipe por dia em calendário (embaixo dos Custos orçados × realizado, ao lado dos RDOs). As horas normais ×
              extras do período ficam na barra do Custo de MO por colaborador. */}
          <TeamCard hint={`Quantas pessoas trabalharam no serviço em cada dia do período (RDO; escalado sem RDO conta 8 h). Quanto mais escuro o dia, mais gente. A barra vermelha mostra a parte das horas do dia que foi extra (o que passa da jornada do dia e todo sábado, domingo e feriado). Passe o mouse num dia para ver os números. Com mais de um mês no período, as setas ao lado do título passam pelos meses.${aggMode ? "" : " Clique para ver por pessoa."}`}
            onClick={aggMode ? undefined : () => setDetail("mo")} className={tall} loading={loading}
            days={hourDays} from={spanFrom} to={spanTo} resetKey={obraIds.join(",")}
            emptyNote={(vCalc?.laborRows?.length ?? 0) > 0 ? "A mão de obra do quadro ao lado vem de rateio (apoio ou integração) ou de dias de ASO e treinamento, sem dia de escala aqui." : undefined} />

          {/* RDOs em pizza: finalizados, rascunho e dias com equipe sem RDO → Relatório Diário */}
          <ResCard title="RDOs preenchidos" hint="RDOs do período: finalizados, em rascunho e dias com equipe escalada sem nenhum RDO (até hoje). Clique numa fatia para ver a lista; a seta abre o Relatório Diário."
            arrowOnly onClick={() => void navigate({ to: "/externo/relatorio-diario" })} className={tall} bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="font-display text-3xl font-semibold tabular-nums">{rdoQ.isLoading || loading ? "…" : <CountUp value={rdoPie.total} />}</p>
                <p className="text-[11px] text-muted-foreground">RDOs no período</p>
              </div>
              <div className="text-right text-[11px] leading-tight">
                <p><b className="tabular-nums">{rdoPie.total ? Math.round((rdoPie.fin / rdoPie.total) * 100) : 0}%</b> <span className="text-muted-foreground">finalizados</span></p>
                <p><b className="tabular-nums">{rdoPie.coverage == null ? "—" : `${Math.round(rdoPie.coverage * 100)}%`}</b> <span className="text-muted-foreground">dias com equipe cobertos</span></p>
                <p><b className="tabular-nums">{rdoPie.last ? fmtDate(rdoPie.last).slice(0, 5) : "—"}</b> <span className="text-muted-foreground">último RDO</span></p>
              </div>
            </div>
            <div className="mt-2 min-h-0 flex-1" onClick={(e) => e.stopPropagation()} title="Clique numa fatia ou numa linha para ver os RDOs (ou os dias sem RDO)">
              {rdoQ.isLoading || loading ? <Skel className="h-full w-full" /> : rdoPie.total + rdoPie.missing ? (
                <Pie3D total={rdoPie.total} totalLabel="RDOs" parts={rdoPie.parts} unit={["item", "itens"]} badge={(n) => n.startsWith("Nº") ? n.slice(3).split(" ")[0]! : n.slice(0, 2)} compact listSide bare />
              ) : <p className="text-[11px] text-muted-foreground">Nenhum RDO nem equipe no período.</p>}
            </div>
          </ResCard>
        </div>
      )}
    </div>
  );

  return (
    <div>
      {/* Embutido (popup): o painel inteiro é desenhado no tamanho da tela de referência e reduzido por igual até caber no
          popup, como os dashboards de tela cheia. Todos os quadros mantêm a proporção; só letras e gráficos mudam de tamanho. */}
      {/* min-w-0: dentro do popup (grid), a largura é a do popup, nunca a do painel de dentro. */}
      {embedded ? <div className="min-w-0 xl:h-[calc(96vh-5.5rem)]"><FitScreen fill minWindow={1280} noSave>{body}</FitScreen></div> : <FitScreen>{body}</FitScreen>}

      {/* Diálogos */}
      {hour && <HourCostDialog id={hour.id} name={hour.name} yms={hour.yms} onClose={() => setHour(null)} />}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Custo realizado — {catLabel(detail ?? "")}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-auto text-sm">
            {detail === "mo" && <ResultSupport clientId={work?.client_id ?? undefined} canWrite={canWrite} />}
            {detail === "mo" && !!calc?.missingRdo.length && <div className="my-3 border-l-2 border-destructive pl-3 text-destructive"><p className="font-semibold">Escalado sem RDO</p>{calc.missingRdo.map((r) => <p key={`${r.id}:${r.workId}:${r.date}`}>{r.name} · {fmtDate(r.date)} · 0h</p>)}</div>}
            {detail === "mo" && !!calc?.supportNoActivity.length && <p className="my-3 text-destructive">Apoio sem base de horas: mantido no serviço escalado em {calc.supportNoActivity.map((r) => fmtDate(r.date)).join(", ")}.</p>}
            {detail === "mo" && calc && (
              <>
                <Table>
                  <TableBody>
                    <TableRow className="font-semibold">
                      <TableCell>Colaborador</TableCell>
                      <TableCell className="text-right">Dias</TableCell>
                      <TableCell className="text-right">Horas</TableCell>
                      <TableCell className="text-right">Valor hora</TableCell>
                      <TableCell className="text-right">Custo</TableCell>
                    </TableRow>
                    {calc.laborRows.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>{l.name}</TableCell>
                        <TableCell className="text-right">{l.days.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</TableCell>
                        <TableCell className="text-right">{l.hours.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</TableCell>
                        <TableCell className="text-right">
                          {canHour && l.cycles.some((c: string) => c >= PAYROLL_FROM) ? <button type="button" className="underline decoration-dotted underline-offset-2" title="Custo médio por hora no período. Clique para ver o que entra no valor da hora." onClick={() => setHour({ id: l.id, name: l.name, yms: l.cycles.filter((c: string) => c >= PAYROLL_FROM) })}>{brl(l.hours > 0 ? l.cost / l.hours : l.rate)}</button> : brl(l.rate)}
                        </TableCell>
                        <TableCell className="text-right">{brl(l.cost)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={4}>Total calculado</TableCell>
                      <TableCell className="text-right">{brl(calc.tot.labor)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </>
            )}
            {detail === "transporte" && calc && (
              <>
                <p className="mb-2 text-xs text-muted-foreground">
                  (KM ida × 2 × viagens × R$ {KM_RATE.toFixed(2).replace(".", ",")}) + (pedágio × 2 × viagens), rateado entre os {calc.siblingCount} serviço(s) do mesmo cliente proporcional aos colaboradores escalados no dia (serviço sem efetivo no dia não recebe custo). Veículos com valor de KM próprio (ex.: Mercedes L1218 a R$ 5,00) escalados direto no serviço entram 100% neste serviço. Transporte de terceiros vem dos lançamentos.
                </p>
                <Table>
                  <TableBody>
                    <TableRow className="font-semibold">
                      <TableCell>Data</TableCell>
                      <TableCell className="text-right">KM ida</TableCell>
                      <TableCell className="text-right">Viagens</TableCell>
                      <TableCell className="text-right">KM</TableCell>
                      <TableCell className="text-right">Pedágio</TableCell>
                      <TableCell className="text-right">Custo dia</TableCell>
                      <TableCell className="text-right">Colab. (serviço/cliente)</TableCell>
                      <TableCell className="text-right">Rateado</TableCell>
                    </TableRow>
                    {calc.transportRows.map((t, i) => (
                      <TableRow key={i}>
                        <TableCell>{fmtDate(t.date)}</TableCell>
                        <TableCell className="text-right">{t.km}</TableCell>
                        <TableCell className="text-right">{t.trips}</TableCell>
                        <TableCell className="text-right">{brl(t.kmCost)}</TableCell>
                        <TableCell className="text-right">{brl(t.toll)}</TableCell>
                        <TableCell className="text-right">{brl(t.kmCost + t.toll)}</TableCell>
                        <TableCell className="text-right">{t.direct ? "Direto" : t.total > 0 ? (t.byHours ? `${Math.round(t.mine * 10) / 10} h/${Math.round(t.total * 10) / 10} h` : `${t.mine}/${t.total}`) : "—"}</TableCell>
                        <TableCell className="text-right">{brl(t.share)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={7}>Total veículos</TableCell>
                      <TableCell className="text-right">{brl(calc.tot.transport - calc.vtTotal - calc.driverTotal - calc.travelTotal)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <p className="mb-2 mt-4 text-xs text-muted-foreground">
                  Vale Transporte dos colaboradores escalados neste serviço (regras de VT diárias/ida e volta; sem VT em falta, atestado, licença, abono etc.).
                </p>
                <Table>
                  <TableBody>
                    <TableRow className="font-semibold">
                      <TableCell>Data</TableCell>
                      <TableCell className="text-right">Colaboradores com VT</TableCell>
                      <TableCell className="text-right">Custo VT</TableCell>
                    </TableRow>
                    {calc.vtRows.map((r) => (
                      <TableRow key={r.date}>
                        <TableCell>{fmtDate(r.date)}</TableCell>
                        <TableCell className="text-right">{r.people}</TableCell>
                        <TableCell className="text-right">{brl(r.cost)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={2}>Total VT</TableCell>
                      <TableCell className="text-right">{brl(calc.vtTotal)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <p className="mb-2 mt-4 text-xs text-muted-foreground">
                  Prêmio Motorista dos carros com prêmio marcado no Transporte (faixas da aba Prêmio de Motorista), rateado como o veículo.
                </p>
                <Table>
                  <TableBody>
                    <TableRow className="font-semibold">
                      <TableCell>Data</TableCell>
                      <TableCell>Motorista</TableCell>
                      <TableCell>Veículo</TableCell>
                      <TableCell className="text-right">KM</TableCell>
                      <TableCell className="text-right">Prêmio</TableCell>
                      <TableCell className="text-right">Rateado</TableCell>
                    </TableRow>
                    {calc.driverRows.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell>{fmtDate(r.date)}</TableCell>
                        <TableCell>{r.driver}</TableCell>
                        <TableCell>{r.plate}</TableCell>
                        <TableCell className="text-right">{r.km}</TableCell>
                        <TableCell className="text-right">{brl(r.amount)}</TableCell>
                        <TableCell className="text-right">{brl(r.share)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={5}>Total Prêmio Motorista</TableCell>
                      <TableCell className="text-right">{brl(calc.driverTotal)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <p className="mb-2 mt-4 text-xs text-muted-foreground">
                  Prêmio Viagem dos colaboradores escalados neste serviço (distância da cidade do colaborador até a obra, faixas da aba Prêmio de Viagem).
                </p>
                <Table>
                  <TableBody>
                    <TableRow className="font-semibold">
                      <TableCell>Data</TableCell>
                      <TableCell className="text-right">Colaboradores com prêmio</TableCell>
                      <TableCell className="text-right">Custo</TableCell>
                    </TableRow>
                    {calc.travelRows.map((r) => (
                      <TableRow key={r.date}>
                        <TableCell>{fmtDate(r.date)}</TableCell>
                        <TableCell className="text-right">{r.people}</TableCell>
                        <TableCell className="text-right">{brl(r.cost)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={2}>Total Prêmio Viagem</TableCell>
                      <TableCell className="text-right">{brl(calc.travelTotal)}</TableCell>
                    </TableRow>
                    <TableRow className="font-semibold">
                      <TableCell colSpan={2}>Total transporte (veículos + VT + prêmios)</TableCell>
                      <TableCell className="text-right">{brl(calc.tot.transport)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </>
            )}
            {detail && (
              <EntryList entries={(calc?.entries ?? []).filter((e: any) => entryItem(e.category) === detail)} />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={pickOrders} onOpenChange={setPickOrders}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Pedidos de qual serviço?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Os pedidos são lançados por serviço. Escolha o serviço para ver e editar os pedidos dele.</p>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {clientServices.map((s: any) => (
              <Button key={s.id} type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal py-2 text-left"
                onClick={() => { setPickOrders(false); selectWork(s.id); setDlg("cliente"); }}>
                <span className="font-medium">{s.name}</span>
                {s.order_number ? <span className="ml-2 text-xs text-muted-foreground">Pedido {s.order_number}</span> : null}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={dlg === "cliente"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dados do cliente</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label="Nº Orç. AB5" value={quoteNo} onChange={setQuoteNo} />
            <div className="flex items-center justify-between gap-2 rounded-md border p-2">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch checked={hhOn} onCheckedChange={setHhOn} /> HH
                </label>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch checked={ctOn} onCheckedChange={setCtOn} /> Faturamento Parcial
                </label>
                {ctOn && (
                  <div className="flex items-center gap-1 text-sm">
                    <Input className="h-8 w-16" inputMode="numeric" value={ctMonths} onChange={(e) => setCtMonths(e.target.value.replace(/\D/g, ""))} aria-label="Meses do faturamento parcial" />
                    meses
                  </div>
                )}
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch checked={moOn} onCheckedChange={setMoOn} /> Mensal
                </label>
              </div>
              {hhOn && (
                <Button type="button" size="sm" variant="outline" onClick={() => setHhDlg(true)}>Valores</Button>
              )}
            </div>
            {hhOn && (
              <div className="flex flex-wrap items-end gap-2 rounded-md border p-2">
                <div className="space-y-1">
                  <Label className="text-xs">Início</Label>
                  <Input type="date" className="h-8 w-40" value={hhFrom} onChange={(e) => setHhFrom(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Fim</Label>
                  <Input type="date" className="h-8 w-40" value={hhTo} onChange={(e) => setHhTo(e.target.value)} />
                </div>
                {(hhFrom || hhTo) && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setHhFrom(""); setHhTo(""); }}>Limpar</Button>
                )}
                <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={openExport}>
                  <Download className="h-4 w-4" /> Exportar Relatório
                </Button>
                <Dialog open={expDlg} onOpenChange={setExpDlg}>
                  <DialogContent>
                    <DialogHeader><DialogTitle>Exportar relatório HH</DialogTitle></DialogHeader>
                    <p className="text-sm text-muted-foreground">Marque as funções que devem ir para uma aba separada. As demais ficam juntas na aba HH.</p>
                    <div className="max-h-80 space-y-2 overflow-auto">
                      {expFns.map((pid) => (
                        <label key={pid} className="flex items-center justify-between gap-3 rounded-md border p-2 text-sm">
                          <span>{fnName(pid)}</span>
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            {expSep[pid] ? "Aba separada" : "Aba HH"}
                            <Switch checked={!!expSep[pid]} onCheckedChange={(v) => setExpSep((p) => ({ ...p, [pid]: v }))} />
                          </span>
                        </label>
                      ))}
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setExpDlg(false)}>Cancelar</Button>
                      <Button onClick={() => void exportHH()}><Download className="h-4 w-4" /> Baixar</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                <p className="w-full text-xs text-muted-foreground">Os dias filtram apenas o relatório HH exportado. O valor do pedido vem dos pedidos lançados acima.</p>
              </div>
            )}
            <div className="flex items-center justify-between">
              <Label>Pedidos</Label>
              <Button type="button" size="sm" variant="outline" onClick={() => setOrderList((l) => [...l, { number: "", value: "" }])}>
                <Plus className="h-4 w-4" /> Adicionar pedido
              </Button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {orderList.map((o, i) => {
              const inPer = !moOn || hhOn || !hasPeriod || !o.date || isResultMonth(String(o.date).slice(0, 7), fromMonth, untilMonth, selectedMonths);
              if (!inPer) return null;
              return (
              <div key={i} className="flex items-center gap-2">
                <Input placeholder="Nº Pedido" value={o.number} onChange={(e) => setOrderList((l) => l.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))} />
                {moOn && !hhOn && (
                  <Input className="w-40" type="date" aria-label="Data do pedido" value={o.date ?? ""} onChange={(e) => setOrderList((l) => l.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} />
                )}
                <Input className="w-40" placeholder="Valor (R$)" value={o.value} onChange={(e) => setOrderList((l) => l.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remover" onClick={() => setOrderList((l) => l.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
              );
            })}
            </div>
            <p className="text-sm text-muted-foreground">
              Valor do pedido (soma{moOn && !hhOn && hasPeriod ? " do período" : ""}):{" "}
              <span className="font-semibold text-foreground">
                {brl(moOn && !hhOn && hasPeriod
                  ? orderList.filter((o) => !o.date || isResultMonth(String(o.date).slice(0, 7), fromMonth, untilMonth, selectedMonths)).reduce((a, o) => a + num(o.value), 0)
                  : ordersSum)}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">O valor faturado vem do botão Faturamentos.</p>
          </div>
          <Dialog open={hhDlg} onOpenChange={setHhDlg}>
            <DialogContent>
              <DialogHeader><DialogTitle>Valor cobrado por hora (HH)</DialogTitle></DialogHeader>
              {hhData.isLoading && <p className="text-sm text-muted-foreground">Carregando horas dos RDOs...</p>}
              {!hhData.isLoading && !(hhData.data ?? []).length && <p className="text-sm text-muted-foreground">Nenhuma hora apontada em RDO neste serviço.</p>}
              <div className="max-h-[60vh] space-y-2 overflow-y-auto">
                <p className="text-xs text-muted-foreground">Valor por função, sem o nível: vale para todos os níveis (N1 a N4).</p>
                {hhFns.map((g) => (
                  <div key={g.key} className="grid grid-cols-[1fr_70px_110px_110px] items-center gap-2 text-sm">
                    <span>{g.name}</span>
                    <span className="text-right text-muted-foreground">{g.hours.toFixed(1).replace(".", ",")}h</span>
                    <Input placeholder="R$/h" value={fnRate(g)} onChange={(e) => { const v = e.target.value; setHhRates((m) => ({ ...m, ...Object.fromEntries(g.ids.map((id) => [id, v])) })); }} />
                    <span className="text-right">{brl(g.hours * num(fnRate(g)))}</span>
                  </div>
                ))}
              </div>
              <p className="text-sm">Total: <span className="font-semibold">{brl(hhValue)}</span></p>
              <DialogFooter><Button onClick={() => setHhDlg(false)}>OK</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <DialogFooter>
            <Button onClick={() => saveValues.mutate()} disabled={saveValues.isPending}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "orcamento"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Custos orçados</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {ITEMS.map((it) => (
              <Field
                key={it.key}
                label={`${relabel(it.key, it.label)} (R$)`}
                value={itemStrs[it.key] ?? ""}
                onChange={(v) => setItemStrs((s) => ({ ...s, [it.key]: v }))}
              />
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={bdiOn} onCheckedChange={(v) => { setBdiOn(v); if (v) applyBdi(); }} />
            Custos BDI (pedido × 0,5885) — recalculado automaticamente a cada novo pedido
          </label>
          {bdiOn && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Pesos desta obra (%) — ponto de partida; 75% da divisão acompanha o gasto real. Vazio = padrão 40/20/10/30.</p>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 md:grid-cols-5">
                {ITEMS.map((it) => (
                  <div key={it.key} className="min-w-0 space-y-1">
                    <Label className="block whitespace-nowrap text-xs leading-5">{relabel(it.key, it.label)} %</Label>
                    <Input aria-label={`${relabel(it.key, it.label)} %`} value={weightStrs[it.key] ?? ""} onChange={(e) => setWeightStrs((s) => ({ ...s, [it.key]: e.target.value }))} />
                  </div>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={applyBdi}>Recalcular com os pesos</Button>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Total orçado: <span className="font-semibold text-foreground">{brl(itemsSum)}</span>
          </p>
          <DialogFooter>
            <Button onClick={() => saveValues.mutate()} disabled={saveValues.isPending}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "andamento"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Andamento da obra</DialogTitle>
          </DialogHeader>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label>Dia</Label>
              <Input type="date" value={progDate} onChange={(e) => setProgDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>% acumulado</Label>
              <Input className="w-28" value={progPct} onChange={(e) => setProgPct(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveProgress.mutate()} />
            </div>
            <Button onClick={() => saveProgress.mutate()} disabled={saveProgress.isPending} aria-label="Adicionar andamento">
              {editingId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </Button>
            {editingId && (
              <Button variant="ghost" size="icon" aria-label="Cancelar edição" onClick={() => { setEditingId(null); setEntry((x) => ({ ...x, description: "", amount: "" })); }}>
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <Table>
            <TableBody>
              {[...(data.data?.progress ?? [])].sort((a: any, b: any) => String(a.month).localeCompare(String(b.month))).map((p: any) => (
                <TableRow key={p.id}>
                  <TableCell>{new Date(`${String(p.month).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR")}</TableCell>
                  <TableCell className="text-right">{pct(Number(p.percent))}</TableCell>
                  <TableCell className="w-10">
                    <Button variant="ghost" size="icon" onClick={() => delProgress.mutate(p.id)} aria-label="Excluir">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "lancamentos" || dlg === "faturamentos"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isBilling ? "Faturamentos" : "Lançamentos"}</DialogTitle>
          </DialogHeader>
          {!isBilling && <ResultRecurrences key={recurrenceSeed?.id ?? 'recurrences'} workIds={workIds} seed={recurrenceSeed} clearSeed={() => setRecurrenceSeed(null)} onChanged={invalidate} />}
          {isAll && !isBilling && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">O valor será rateado entre os serviços selecionados, proporcional às horas trabalhadas em cada um.</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-md border border-border p-2">
                {workIds.map((id) => (
                  <label key={id} className="flex items-center gap-2 text-sm">
                    <Switch
                      checked={!splitOff.includes(id)}
                      onCheckedChange={(on) => setSplitOff((s) => (on ? s.filter((x) => x !== id) : [...s, id]))}
                    />
                    {works.data?.find((x) => x.id === id)?.name ?? "—"}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <Input type="date" className="w-40" value={entry.date} onChange={(e) => setEntry({ ...entry, date: e.target.value })} />
            <Select value={entry.category} onValueChange={(v) => setEntry({ ...entry, category: v })} disabled={isBilling}>
              <SelectTrigger className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.filter((c) => (c.key === "faturamento") === isBilling).map((c) => (
                  <SelectItem key={c.key} value={c.key}>{relabel(c.key, c.label)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input className="min-w-40 flex-1" placeholder="Descrição" value={entry.description} onChange={(e) => setEntry({ ...entry, description: e.target.value })} />
            <Input className="w-32" placeholder="Valor" value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveEntry.mutate()} />
            {isBilling && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={`h-8 w-8 ${entry.competence && entry.competence !== entry.date.slice(0, 7) ? "text-primary" : "text-muted-foreground/60"}`}
                title="Mês de competência"
                aria-label="Mês de competência"
                onClick={() => setCompOpen((o) => !o)}
              >
                <CalendarDays className="h-4 w-4" />
              </Button>
            )}
            <Button onClick={() => saveEntry.mutate()} disabled={saveEntry.isPending}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {isBilling && compOpen && (
            <div className="flex items-center gap-2 text-sm">
              <Label className="text-muted-foreground">Mês de competência</Label>
              <Input type="month" className="w-44" value={entry.competence || entry.date.slice(0, 7)} onChange={(e) => setEntry({ ...entry, competence: e.target.value })} />
              <span className="text-xs text-muted-foreground">Padrão: mês do lançamento</span>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
            <div className="space-y-1"><Label htmlFor="entries-from">De</Label><Input id="entries-from" type="date" className="w-40" value={entryFilters.from} onChange={(e) => setEntryFilters({ ...entryFilters, from: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="entries-to">Até</Label><Input id="entries-to" type="date" className="w-40" value={entryFilters.to} onChange={(e) => setEntryFilters({ ...entryFilters, to: e.target.value })} /></div>
            {!isBilling && <div className="space-y-1"><Label>Tipo</Label><Select value={entryFilters.category || "all"} onValueChange={(category) => setEntryFilters({ ...entryFilters, category: category === "all" ? "" : category })}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos</SelectItem>{ITEMS.map((c) => <SelectItem key={c.key} value={c.key}>{relabel(c.key, c.label)}</SelectItem>)}</SelectContent></Select></div>}
            <div className="min-w-40 flex-1 space-y-1"><Label htmlFor="entries-search">Buscar descrição</Label><Input id="entries-search" value={entryFilters.description} onChange={(e) => setEntryFilters({ ...entryFilters, description: e.target.value })} /></div>
          </div>
          <p className="text-sm font-semibold">{filteredEntries.length} lançamentos · Total filtrado: {brl(filteredEntries.reduce((a: number, e: any) => a + Number(e.amount), 0))}</p>
          <div className="max-h-96 overflow-auto">
            <Table>
              <TableBody>
                {filteredEntries.map((e: any) => (
                  <TableRow key={e.id} className={editingId === e.id ? "bg-muted" : undefined}>
                    <TableCell>
                      {fmtDate(e.doc_date ?? e.entry_date)}
                      {e.doc_date && <span className="ml-2 text-xs text-muted-foreground">Comp. {monthLabel(e.competence_month)}</span>}
                    </TableCell>
                    {isAll && <TableCell className="text-xs">{works.data?.find((x) => x.id === e.work_id)?.name ?? "—"}</TableCell>}
                    <TableCell>{catLabel(e.category)}</TableCell>
                    <TableCell>{e.description ?? "—"}</TableCell>
                    <TableCell className="text-right">{brl(Number(e.amount))}</TableCell>
                    <TableCell className="w-20 whitespace-nowrap">
                      {!isBilling && !e.recurrence_id && !e.sync_note_id && !e.purchase_cc_id && !e.industry_order_id && !e.industry_invoice_id && !e.split_group && <Button variant="ghost" size="icon" title="Tornar recorrente" aria-label="Tornar recorrente" onClick={() => setRecurrenceSeed(e)}><Repeat2 className="size-4" /></Button>}
                      {/* Compras e café da folha são refeitos pela sincronização: editar aqui seria desfeito sem aviso. */}
                      {!e.purchase_cc_id && !e.payroll_ym && <><Button variant="ghost" size="icon" aria-label="Editar" onClick={() => {
                        setEditingId(e.id);
                        setCompOpen(!!e.doc_date);
                        setEntry({ date: e.doc_date ?? e.entry_date, category: e.category, description: e.description ?? "", amount: Number(e.amount).toFixed(2).replace(".", ","), competence: e.competence_month ?? "" });
                      }}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => delEntry.mutate(e.id)} aria-label="Excluir">
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button></>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Cartão no padrão dos dashboards (OverviewCard), mas abrindo um diálogo no clique em vez de navegar. */
/** Materiais, ferramentas e andaimes juntos nas barras (como no gráfico do modelo anterior). */
function barItemsOf(src: { key: string; label: string; budget: number; real: number; used: number }[]) {
  const out: { key: string; label: string; budget: number; real: number; used: number }[] = [];
  const mat = { key: "materiais", label: "Materiais", budget: 0, real: 0, used: 0 };
  for (const i of src) {
    const b = i.budget;
    if (i.key === "materiais" || i.key === "ferramentas" || i.key === "andaimes") {
      mat.budget += b;
      mat.real += i.real;
      if (!out.includes(mat)) out.push(mat);
    } else out.push({ ...i, budget: b, used: b ? (i.real / b) * 100 : i.real ? 100 : 0 });
  }
  mat.used = mat.budget ? (mat.real / mat.budget) * 100 : mat.real ? 100 : 0;
  return out.filter((i) => i.budget || i.real);
}

/**
 * Quadro "Equipe por dia". O mês em exibição mora aqui, e não na página, para a troca de mês redesenhar só este quadro;
 * com mais de um mês no período as setas ficam ao lado do título.
 */
function TeamCard({ days, from, to, resetKey, emptyNote, loading, hint, onClick, className }: {
  days: Map<string, TeamDay>; from: string | undefined; to: string | undefined; resetKey: string; emptyNote: string | undefined;
  loading: boolean; hint: string; onClick: (() => void) | undefined; className: string;
}) {
  const cal = useTeamCalendar(days, from, to, resetKey);
  return (
    <ResCard title="Equipe por dia" hint={hint} onClick={onClick} className={className} bodyClassName="flex min-h-0 flex-col"
      extra={loading ? undefined : <TeamMonthPager cal={cal} />}>
      {loading ? <Skel className="h-24 w-full" /> : <TeamCalendarBody cal={cal} emptyNote={emptyNote} />}
    </ResCard>
  );
}

function ResCard({ title, hint, dark, onClick, className, bodyClassName, extra, children, arrowOnly }: {
  title: string; hint?: string; dark?: boolean; onClick?: (() => void) | undefined; className?: string; bodyClassName?: string; extra?: React.ReactNode; children: React.ReactNode;
  /** Só a seta abre (o corpo tem botões próprios, ex.: a roda de meses). */
  arrowOnly?: boolean;
}) {
  if (arrowOnly) return (
    <div title={hint}
      className={cn("ov-card group relative flex min-h-[13.25rem] flex-col rounded-2xl border p-4 transition-colors duration-150",
        dark ? "border-transparent bg-foreground text-background" : "border-border bg-card", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className={cn("text-xs font-medium", dark ? "text-background/70" : "text-muted-foreground")}>{title}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {extra}
          {onClick && (
            <button type="button" onClick={onClick} aria-label={`Abrir ${title}`} className={cn("relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              dark ? "border-background/25" : "border-border")}><ArrowUpRight className="h-3.5 w-3.5" /></button>
          )}
        </div>
      </div>
      <FitBody className={cn("mt-2 min-h-0 flex-1", bodyClassName)}>{children}</FitBody>
    </div>
  );
  return (
    <div title={hint} onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } } : undefined}
      className={cn("ov-card group relative flex min-h-[13.25rem] flex-col rounded-2xl border p-4 transition-colors duration-150",
        onClick && cn("cursor-pointer focus-visible:outline-none", dark ? "hover:border-background/30" : "hover:border-foreground/25"), onClick && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        dark ? "border-transparent bg-foreground text-background" : "border-border bg-card", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className={cn("text-xs font-medium", dark ? "text-background/70" : "text-muted-foreground")}>{title}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {extra}
          {onClick && (
            <span aria-hidden className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-transform duration-300 ",
              dark ? "border-background/25" : "border-border")}><ArrowUpRight className="h-3.5 w-3.5" /></span>
          )}
        </div>
      </div>
      <FitBody className={cn("mt-2 min-h-0 flex-1", bodyClassName)}>{children}</FitBody>
    </div>
  );
}

/**
 * Ajuste fino do corpo do quadro: a proporção vem do FitScreen (painel inteiro reduzido por igual). Se ainda sobrar um
 * pouco de conteúdo para fora, ele encolhe só um pouco (CSS zoom, no mínimo 0,85) para caber, sem desproporcionar o quadro.
 * Corpos com rolagem própria (overflow-auto, ex.: listas) ficam como estão.
 * Telas estreitas (< 1024 px, layout empilhado) não encolhem.
 */
const fitQueue = new Set<HTMLElement>();
let fitRaf = 0;
/** Mede todos os quadros do mesmo instante juntos (limpa todos, lê todos, grava todos): um só cálculo de layout, não um por quadro. */
function queueFit(el: HTMLElement) {
  fitQueue.add(el);
  if (fitRaf) return;
  fitRaf = requestAnimationFrame(() => {
    fitRaf = 0;
    const els = [...fitQueue].filter((e) => e.isConnected);
    fitQueue.clear();
    const old = els.map((e) => e.style.zoom);
    els.forEach((e, i) => { if (old[i]) e.style.zoom = ""; });
    if (window.innerWidth < 1024) return;
    const zs = els.map((e) => Math.max(0.85, Math.min(1, e.clientHeight / Math.max(1, e.scrollHeight), e.clientWidth / Math.max(1, e.scrollWidth))));
    els.forEach((e, i) => { if (zs[i]! < 0.995) e.style.zoom = String(Math.floor(zs[i]! * 100) / 100); });
  });
}
function FitBody({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrolls = /overflow-(y-)?auto/.test(className ?? "");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || scrolls) return;
    let late = 0;
    const fit = () => queueFit(el);
    const ro = new ResizeObserver(fit);
    const watch = () => { ro.observe(el); for (const c of Array.from(el.children)) ro.observe(c); };
    watch();
    const mo = new MutationObserver((list) => {
      // Só texto mudou (CountUp escreve a cada quadro): mede uma vez, quando parar. Antes media o quadro a cada passo do número.
      const el1 = (ns: NodeList) => { for (const n of Array.from(ns)) if (n.nodeType === 1) return true; return false; };
      if (list.some((m) => el1(m.addedNodes) || el1(m.removedNodes))) { watch(); fit(); }
      else { clearTimeout(late); late = window.setTimeout(fit, 150); }
    });
    mo.observe(el, { childList: true, subtree: true });
    fit();
    return () => { ro.disconnect(); mo.disconnect(); clearTimeout(late); fitQueue.delete(el); };
  }, [scrolls]);
  return <div ref={ref} className={className}>{children}</div>;
}

/** Espaço reservado enquanto o cálculo chega (a página aparece na hora com os dados do cadastro). */
function Skel({ className, dark }: { className?: string; dark?: boolean }) {
  return <span className={cn("inline-block animate-pulse rounded-md align-middle", dark ? "bg-background/15" : "bg-muted", className)} />;
}

/** Realizado × orçado por item: trilho claro = orçado, barra cheia = realizado, % usado à direita. */
function ItemBars({ items, fill }: { items: { key: string; label: string; budget: number; real: number; used: number }[]; fill?: boolean }) {
  const max = Math.max(1, ...items.flatMap((i) => [i.budget, i.real]));
  return (
    <div className={fill ? "flex h-full flex-col justify-around gap-2" : "space-y-2"}>
      {items.map((i, n) => (
        <div key={i.key} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-[11px]" title={`${i.label}: realizado ${brl(i.real)} de ${brl(i.budget)} orçado`}>
          <span className="truncate text-muted-foreground">{relabel(i.key, i.label)}</span>
          <div className={cn("relative", fill ? "h-4" : "h-3")}>
            <div className="absolute inset-y-0 left-0 rounded-full bg-muted" style={{ width: `${(i.budget / max) * 100}%` }} />
            <div className="ov-widen absolute inset-y-[3px] left-0 rounded-full bg-foreground"
              style={{ width: `${(i.real / max) * 100}%`, animationDelay: `${n * 70}ms` }} />
          </div>
          <span className={cn("text-right tabular-nums", i.used > 100 ? "text-destructive" : "text-muted-foreground")}>{Math.round(i.used)}%</span>
        </div>
      ))}
      <div className="flex gap-4 pt-0.5 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-muted" /> Orçado</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-foreground" /> Realizado</span>
      </div>
    </div>
  );
}

function EntryList({ entries }: { entries: any[] }) {
  if (!entries.length) return <p className="mt-4 text-xs text-muted-foreground">Nenhum lançamento manual para este item.</p>;
  const total = entries.reduce((a, e) => a + Number(e.amount), 0);
  return (
    <div className="mt-4">
      <p className="mb-1 font-semibold">Lançamentos</p>
      <Table>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={e.id}>
              <TableCell>{fmtDate(e.entry_date)}</TableCell>
              <TableCell>{catLabel(e.category)}</TableCell>
              <TableCell>{e.description ?? "—"}</TableCell>
              <TableCell className="text-right">{brl(Number(e.amount))}</TableCell>
            </TableRow>
          ))}
          <TableRow className="font-semibold">
            <TableCell colSpan={3}>Total</TableCell>
            <TableCell className="text-right">{brl(total)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
