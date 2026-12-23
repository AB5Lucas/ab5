import { shortPersonName } from "@/lib/short-name";
import { MENU_GROUPS } from "@/lib/menu";
import { FitScreen } from "@/components/overview/fit-screen";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useAccess } from "@/hooks/use-access";
import { MoneyGuard } from "@/components/money-guard";
import { Big, HoverBars, LineArea, OverviewCard, RankBars } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { AllocTreemap, BenefitStrip, RadialRank, SegmentRing } from "@/components/overview/remuneracao-charts";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { HoursCompareCard } from "@/components/overview/hours-compare-card";
import { loadHoursCompare } from "@/lib/hours-compare";
import { loadClosing, periodOf } from "@/lib/closing";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/remuneracao")({
  pendingComponent: DashboardSkeleton,
  head: () => ({ meta: [{ title: "Remuneração | AB5 Hub" }, { name: "description", content: "Visão geral da remuneração: VT, prêmios, refeições, vale alimentação e alocações do ciclo." }, { property: "og:title", content: "Remuneração | AB5 Hub" }, { property: "og:description", content: "Visão geral da remuneração: VT, prêmios, refeições, vale alimentação e alocações do ciclo." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: RemuneracaoOverview,
});

const STATIC = 5 * 60_000;
const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const brDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const SEM_CLIENTE = "Sem cliente";
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** Mês do ciclo (26 a 25) que contém o dia: depois do dia 25 já é o ciclo do mês seguinte. */
function cycleMonth(today: string, back: number) {
  let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) + (Number(today.slice(8, 10)) > 25 ? 1 : 0) - back;
  while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; }
  return `${y}-${pad(m)}`;
}
type Period = "atual" | "anterior";
const PERIODS: { key: Period; label: string }[] = [{ key: "atual", label: "Ciclo atual" }, { key: "anterior", label: "Ciclo anterior" }];

/** Visão geral do módulo Remuneração (30/11): benefícios do ciclo de fechamento (26 a 25), vale alimentação e alocações. */
function RemuneracaoOverview() {
  const { canAccess, loading } = useAccess();
  const nav = useNavigate();
  const allowed = (MENU_GROUPS.find((g) => g.overview === "/remuneracao")?.items ?? []).some((i) => canAccess(i.url));
  useEffect(() => { if (!loading && !allowed) nav({ to: "/dashboard", replace: true }); }, [loading, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <DashboardSkeleton />;
  if (!allowed) return null;
  return <><MoneyGuard /><Overview /></>;
}

function Overview() {
  const today = todayIso();
  const [period, setPeriod] = useState<Period>("atual");
  const month = cycleMonth(today, period === "atual" ? 0 : 1);
  const { start, end } = periodOf(month);
  const last = addDays(end, -1);

  // Mesma chave do Fechamento: abrir a página depois aproveita o cálculo.
  const closeQ = useQuery({ queryKey: ["closing", month], staleTime: 60_000, placeholderData: keepPreviousData, queryFn: () => loadClosing(month) });
  const vaQ = useQuery({
    queryKey: ["overview", "rem-va"], staleTime: STATIC,
    queryFn: async () => {
      const [co, st] = await Promise.all([
        supabase.from("collaborators").select("id", { count: "exact", head: true }).eq("status", "active").or("contract_type.is.null,contract_type.eq.efetivo"),
        supabase.from("va_settings").select("base_value").maybeSingle(),
      ]);
      return { people: co.count ?? 0, base: Number(st.data?.base_value ?? 0) };
    },
  });
  const alQ = useQuery({
    queryKey: ["overview", "rem-al-v2", start, last], staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: async () => fetchAll<any>((a, b) => supabase.from("daily_allocations").select("id, collaborator_id, works(name, clients(name)), daily_schedules!inner(schedule_date)")
      .gte("daily_schedules.schedule_date", start).lte("daily_schedules.schedule_date", last).order("id").range(a, b)),
  });

  // Leitura do quadro "Apontado × espelho" (mesma chave do HoursCompareCard): começa junto com as outras. O quadro só
  // monta depois que o resto chega, e a leitura dele começava só aí, atrasando as animações de todos (23/12).
  useQuery({ queryKey: ["hours-compare", month], staleTime: 60_000, queryFn: () => loadHoursCompare(month) });

  const fresh = useMemo(() => {
    if (!closeQ.data || !vaQ.data || !alQ.data) return null;
    const rows = closeQ.data;
    let vt = 0, prize = 0, meals = 0, manual = 0;
    const days = new Map<string, { vt: number; prize: number }>();
    for (let x = start; x < end; x = addDays(x, 1)) days.set(x, { vt: 0, prize: 0 });
    const works = new Map<string, number>();
    // Pessoas por dia: com VT pago e só com prêmio (sem VT no dia).
    const ppl = new Map<string, { vt: number; prize: number }>();
    for (const x of days.keys()) ppl.set(x, { vt: 0, prize: 0 });
    const ranking: { label: string; value: number }[] = [];
    // Composição do total: VT diário (com a parte mensal), prêmio motorista, prêmio viagem, pernoite e ajustes manuais.
    const comp = { vt: 0, driver: 0, trip: 0, night: 0, manual: 0 };
    // Quem recebeu cada parte (lista ao clicar na fatia da pizza): nome · valor, do maior para o menor.
    const who: Record<keyof typeof comp, { n: string; v: number }[]> = { vt: [], driver: [], trip: [], night: [], manual: [] };
    for (const r of rows) {
      const v = r.vtAuto + r.vtManual, p = r.prizeAuto + r.prizeManual;
      vt += v; prize += p; meals += r.meals; manual += r.vtManual + r.prizeManual;
      const drv = r.vtRows.filter((x) => x.pays && x.work === "Prêmio Motorista").reduce((a, x) => a + x.value, 0);
      const night = r.prizeRows.filter((x) => x.work.startsWith("Pernoite")).reduce((a, x) => a + x.value, 0);
      comp.driver += drv; comp.vt += r.vtAuto - drv; comp.night += night; comp.trip += r.prizeAuto - night; comp.manual += r.vtManual + r.prizeManual;
      const nm = shortPersonName(r.name);
      for (const [k, v] of [["vt", r.vtAuto - drv], ["driver", drv], ["trip", r.prizeAuto - night], ["night", night], ["manual", r.vtManual + r.prizeManual]] as const) if (v > 0.5) who[k].push({ n: nm, v });
      for (const x of r.vtRows) if (x.pays) { const t = days.get(x.date); if (t) t.vt += x.value; if (x.work) works.set(x.work, (works.get(x.work) ?? 0) + x.value); }
      for (const x of r.prizeRows) { const t = days.get(x.date); if (t) t.prize += x.value; if (x.work) works.set(x.work, (works.get(x.work) ?? 0) + x.value); }
      const vtDays = new Set(r.vtRows.filter((x) => x.pays && x.value > 0).map((x) => x.date));
      const prDays = new Set(r.prizeRows.filter((x) => x.value > 0).map((x) => x.date));
      for (const x of vtDays) { const t = ppl.get(x); if (t) t.vt++; }
      for (const x of prDays) if (!vtDays.has(x)) { const t = ppl.get(x); if (t) t.prize++; }
      if (p > 0) ranking.push({ label: shortPersonName(r.name), value: p });
    }
    const byWork = [...works.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
    const paid = rows.filter((r) => r.vtAuto + r.vtManual + r.prizeAuto + r.prizeManual > 0).length;
    const clock = [...days.entries()].map(([k, v]) => ({ date: k, label: brDay(k), vt: v.vt, prize: v.prize }));
    const pplDays = [...ppl.entries()].map(([k, v]) => ({ date: k, label: brDay(k), vt: v.vt, prize: v.prize }));
    ranking.sort((a, b) => b.value - a.value);
    const people = rows.filter((r) => r.meals > 0).length;
    const alDays = new Map<string, number>();
    // Diárias por cliente (mapa de blocos da aba Alocações): diárias e pessoas diferentes por cliente.
    const alCli = new Map<string, { n: number; people: Set<string> }>();
    for (const a of alQ.data) {
      const k = a.daily_schedules?.schedule_date; if (k) alDays.set(k, (alDays.get(k) ?? 0) + 1);
      const c = String(a.works?.clients?.name ?? a.works?.name ?? SEM_CLIENTE);
      const e = alCli.get(c) ?? { n: 0, people: new Set<string>() };
      e.n++; if (a.collaborator_id) e.people.add(a.collaborator_id); alCli.set(c, e);
    }
    const alByClient = [...alCli.entries()].map(([label, e]) => ({ label, value: e.n, people: e.people.size })).sort((a, b) => b.value - a.value);
    const alSeries = [...days.keys()].map((k) => ({ date: k, label: brDay(k), value: alDays.get(k) ?? 0, tip: brDay(k) }));
    const alPeople = new Set(alQ.data.map((a: any) => a.collaborator_id)).size;
    const series = [...days.entries()].map(([k, v]) => ({ label: brDay(k), a: v.vt, b: v.prize, tip: brDay(k) }));
    const names = (k: keyof typeof comp) => who[k].sort((a, b) => b.v - a.v).map((x) => `${x.n} · ${brl(x.v)}`);
    const parts = [
      { label: "VT diário", value: comp.vt, names: names("vt") }, { label: "Motorista", value: comp.driver, names: names("driver") },
      { label: "Viagem", value: comp.trip, prize: true, names: names("trip") }, { label: "Pernoite", value: comp.night, prize: true, names: names("night") },
      { label: "Ajustes", value: comp.manual, names: names("manual") },
    ];
    return { parts, vt, prize, meals, manual, people, peopleDays: pplDays, alByClient, byWork, paid, clock, ranking: ranking.slice(0, 6), alSeries, alTotal: alQ.data.length, alPeople, series, va: vaQ.data };
  }, [closeQ.data, vaQ.data, alQ.data, start, end]);

  // Abre na hora: o último resultado do ciclo fica guardado no navegador e aparece enquanto o cálculo novo roda.
  const snapKey = `rem-dash-v6:${month}`;
  const snap = useMemo(() => {
    try { const raw = localStorage.getItem(snapKey); return raw ? (JSON.parse(raw) as NonNullable<typeof fresh>) : null; } catch { return null; }
  }, [snapKey]);
  useEffect(() => { if (fresh) { try { localStorage.setItem(snapKey, JSON.stringify(fresh)); } catch { /* sem espaço/privado */ } } }, [fresh, snapKey]);
  const d = fresh ?? snap;
  const title = `${MONTHS[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;
  return (
    <FitScreen>
    <div className={cn("flex flex-col gap-3 transition-opacity duration-300 lg:h-full", (closeQ.isPlaceholderData || alQ.isPlaceholderData || (!fresh && !!snap)) && "opacity-70")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-xl font-semibold tracking-tight">Remuneração</h1>
          <p className="hidden text-xs text-muted-foreground md:block">Ciclo de {title}: {brDay(start)} a {brDay(last)}. Clique em um quadro para abrir a página.</p>
        </div>
        <div className="flex rounded-full border bg-muted/40 p-0.5 text-xs">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" onClick={() => setPeriod(p.key)}
              className={cn("rounded-full px-3 py-1 transition-colors duration-300", period === p.key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>{p.label}</button>
          ))}
        </div>
      </div>
      {!d ? <DashboardSkeleton /> : (
        <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
        <div className="grid gap-3 md:grid-cols-2 lg:h-[13.25rem] lg:shrink-0 lg:grid-cols-4">
          <OverviewCard dark title="Benefícios do ciclo" to="/fechamento" linkLabel="Abrir Premiações" hint="VT + prêmios (viagem, pernoite, motorista) do Fechamento, com ajustes manuais" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <Big dark value={brl(d.vt + d.prize)} />
            <div className="mt-auto">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-background/10">
                <div className="ov-widen h-full bg-background" style={{ width: `${(d.vt / Math.max(1, d.vt + d.prize)) * 100}%` }} />
                <div className="ov-widen h-full bg-destructive" style={{ width: `${(d.prize / Math.max(1, d.vt + d.prize)) * 100}%`, animationDelay: "90ms" }} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-background/60">
                <div><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-background" />VT</span><b className="font-display text-base text-background tabular-nums"><CountUp value={brl(d.vt)} /></b></div>
                <div><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-destructive" />Prêmios</span><b className="font-display text-base text-background tabular-nums"><CountUp value={brl(d.prize)} /></b></div>
                <div><span>Ajustes</span><b className="block font-display text-base text-background tabular-nums"><CountUp value={brl(d.manual)} /></b></div>
              </div>
            </div>
          </OverviewCard>

          <HoursCompareCard month={month} />

          <OverviewCard title="Vale Alimentação" to="/relatorios/vale-alimentacao" linkLabel="Abrir Vale Alimentação" hint="Efetivos ativos com direito ao VA × valor base; descontos por faltas e atrasos saem das folhas de ponto na página" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.va.people} /><span className="text-xs text-muted-foreground">efetivos com direito</span></div>
            <div className="mt-auto grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-muted/50 p-2"><p className="text-[11px] text-muted-foreground">Valor base</p><p className="font-display text-lg font-semibold tabular-nums"><CountUp value={brl(d.va.base)} /></p></div>
              <div className="rounded-xl bg-muted/50 p-2"><p className="text-[11px] text-muted-foreground">Máximo do mês</p><p className="font-display text-lg font-semibold tabular-nums text-destructive"><CountUp value={brl(d.va.base * d.va.people)} /></p></div>
            </div>
          </OverviewCard>

          <OverviewCard title="Alocações do ciclo" to="/relatorios" linkLabel="Abrir Alocações" hint="Diárias escaladas em obras por dia no ciclo" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.alTotal} /><span className="text-xs text-muted-foreground">diárias · {d.alPeople} pessoas</span></div>
            <div className="mt-auto"><HoverBars data={d.alSeries} format={(v) => `${v} diárias`} height="h-14" /></div>
          </OverviewCard>

        </div>
        {/* Meio: quadro principal de ponta a ponta (dias do ciclo em quadradinhos, como os RDOs). */}
        <OverviewCard dark title="Benefícios por dia do ciclo" to="/fechamento" linkLabel="Abrir Premiações" hint="Cada coluna é um dia do ciclo (26 a 25): quadradinhos claros = VT, meio-tom = prêmios, na proporção do dia de maior valor. Passe o mouse para ver o dia." className="min-h-0 lg:flex-1" bodyClassName="min-h-0">
          <BenefitStrip days={d.clock} people={d.peopleDays} format={brl} total={d.vt + d.prize} vt={d.vt} prize={d.prize} paid={d.paid} parts={d.parts ?? []} />
        </OverviewCard>

        {/* Embaixo: um gráfico de 2 colunas e dois menores, cada um de um tipo. */}
        <div className="grid gap-3 md:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-4">
          <OverviewCard title="Diárias por cliente" to="/relatorios" linkLabel="Abrir Alocações" hint="Diárias escaladas no ciclo por cliente: a área de cada bloco é o número de diárias. Passe o mouse para ver diárias, pessoas e %." className="min-h-0 md:col-span-2" bodyClassName="min-h-0">
            {d.alByClient.length ? <AllocTreemap rows={d.alByClient} /> : <p className="text-xs text-muted-foreground">Nenhuma alocação no ciclo.</p>}
          </OverviewCard>

          <OverviewCard title="Benefícios por obra" to="/fechamento" linkLabel="Abrir Premiações" hint="VT e prêmios automáticos somados pela obra do dia (5 maiores + outras)" className="min-h-0" bodyClassName="min-h-0">
            {d.byWork.length ? <SegmentRing rows={d.byWork} format={brl} /> : <p className="text-xs text-muted-foreground">Nenhum benefício no ciclo.</p>}
          </OverviewCard>

          <OverviewCard title="Maiores prêmios do ciclo" to="/fechamento" linkLabel="Abrir Premiações" hint="Pessoas com mais prêmios (viagem, pernoite, motorista e ajustes); cada arco é uma pessoa" className="min-h-0" bodyClassName="min-h-0">
            {d.ranking.length ? <RadialRank rows={d.ranking} format={brl} /> : <p className="text-xs text-muted-foreground">Nenhum prêmio no ciclo.</p>}
          </OverviewCard>
        </div>
        </div>
      )}
    </div>
    </FitScreen>
  );
}
