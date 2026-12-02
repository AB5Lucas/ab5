import { shortPersonName } from "@/lib/short-name";
import { MENU_GROUPS } from "@/lib/menu";
import { FitScreen } from "@/components/overview/fit-screen";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useAccess } from "@/hooks/use-access";
import { Big, HoverBars, LineArea, OverviewCard, RankBars } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { BenefitFlow, DayMoneyTiles, RadialRank, SegmentRing } from "@/components/overview/remuneracao-charts";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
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
const SEM_OBRA = "Sem obra";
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
  return <Overview />;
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
    queryKey: ["overview", "rem-al", start, last], staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: async () => fetchAll<any>((a, b) => supabase.from("daily_allocations").select("id, collaborator_id, daily_schedules!inner(schedule_date)")
      .gte("daily_schedules.schedule_date", start).lte("daily_schedules.schedule_date", last).order("id").range(a, b)),
  });

  const fresh = useMemo(() => {
    if (!closeQ.data || !vaQ.data || !alQ.data) return null;
    const rows = closeQ.data;
    let vt = 0, prize = 0, meals = 0, manual = 0;
    const days = new Map<string, { vt: number; prize: number }>();
    for (let x = start; x < end; x = addDays(x, 1)) days.set(x, { vt: 0, prize: 0 });
    const works = new Map<string, number>();
    // Fluxo tipo de benefício → obra (quadro do meio, Sankey); soma = VT + prêmios do ciclo.
    // Prêmio Motorista, fixo mensal do motorista e ajustes manuais não têm obra: vão para "Sem obra".
    const flow = new Map<string, number>();
    const addFlow = (type: string, work: string, value: number) => { if (value > 0.005) { const k = `${type}\u0000${work || SEM_OBRA}`; flow.set(k, (flow.get(k) ?? 0) + value); } };
    const ranking: { label: string; value: number }[] = [];
    for (const r of rows) {
      const v = r.vtAuto + r.vtManual, p = r.prizeAuto + r.prizeManual;
      vt += v; prize += p; meals += r.meals; manual += r.vtManual + r.prizeManual;
      for (const x of r.vtRows) if (x.pays) { const t = days.get(x.date); if (t) t.vt += x.value; if (x.work) works.set(x.work, (works.get(x.work) ?? 0) + x.value); }
      for (const x of r.prizeRows) { const t = days.get(x.date); if (t) t.prize += x.value; if (x.work) works.set(x.work, (works.get(x.work) ?? 0) + x.value); }
      let inRows = 0;
      for (const x of r.vtRows) if (x.pays) {
        inRows += x.value;
        if (x.work === "Prêmio Motorista") addFlow("Prêmio Motorista", SEM_OBRA, x.value); else addFlow("VT", x.work, x.value);
      }
      for (const x of r.prizeRows) {
        inRows += x.value;
        if (x.work.startsWith("Pernoite")) addFlow("Pernoite", x.work.replace(/^Pernoite\s*-\s*/, ""), x.value); else addFlow("Prêmio viagem", x.work, x.value);
      }
      addFlow("Fixo e ajustes", SEM_OBRA, v + p - inRows);
      if (p > 0) ranking.push({ label: shortPersonName(r.name), value: p });
    }
    const byWork = [...works.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
    const paid = rows.filter((r) => r.vtAuto + r.vtManual + r.prizeAuto + r.prizeManual > 0).length;
    const clock = [...days.entries()].map(([k, v]) => ({ date: k, label: brDay(k), vt: v.vt, prize: v.prize }));
    // Obras: as 6 maiores; o resto vira "Outras obras"; "Sem obra" fica por último.
    const destTot = new Map<string, number>();
    for (const [k, val] of flow) { const w = k.split("\u0000")[1]!; destTot.set(w, (destTot.get(w) ?? 0) + val); }
    const topDest = new Set([...destTot.entries()].filter(([w]) => w !== SEM_OBRA).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => w));
    const links = new Map<string, { from: string; to: string; value: number }>();
    for (const [k, val] of flow) {
      const [from, w] = k.split("\u0000") as [string, string];
      const to = w === SEM_OBRA || topDest.has(w) ? w : "Outras obras";
      const key = `${from}\u0000${to}`;
      const cur = links.get(key);
      if (cur) cur.value += val; else links.set(key, { from, to, value: val });
    }
    const flowLinks = [...links.values()];
    ranking.sort((a, b) => b.value - a.value);
    const people = rows.filter((r) => r.meals > 0).length;
    const alDays = new Map<string, number>();
    for (const a of alQ.data) { const k = a.daily_schedules?.schedule_date; if (k) alDays.set(k, (alDays.get(k) ?? 0) + 1); }
    const alSeries = [...days.keys()].map((k) => ({ label: brDay(k), value: alDays.get(k) ?? 0, tip: brDay(k) }));
    const alPeople = new Set(alQ.data.map((a: any) => a.collaborator_id)).size;
    const series = [...days.entries()].map(([k, v]) => ({ label: brDay(k), a: v.vt, b: v.prize, tip: brDay(k) }));
    return { vt, prize, meals, manual, people, flowLinks, byWork, paid, clock, ranking: ranking.slice(0, 6), alSeries, alTotal: alQ.data.length, alPeople, series, va: vaQ.data };
  }, [closeQ.data, vaQ.data, alQ.data, start, end]);

  // Abre na hora: o último resultado do ciclo fica guardado no navegador e aparece enquanto o cálculo novo roda.
  const snapKey = `rem-dash-v4:${month}`;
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
                <div className="ov-widen h-full bg-background/40" style={{ width: `${(d.prize / Math.max(1, d.vt + d.prize)) * 100}%`, animationDelay: "90ms" }} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-background/60">
                <div><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-background" />VT</span><b className="font-display text-base text-background tabular-nums"><CountUp value={brl(d.vt)} /></b></div>
                <div><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-background/40" />Prêmios</span><b className="font-display text-base text-background tabular-nums"><CountUp value={brl(d.prize)} /></b></div>
                <div><span>Ajustes</span><b className="block font-display text-base text-background tabular-nums"><CountUp value={brl(d.manual)} /></b></div>
              </div>
            </div>
          </OverviewCard>

          <OverviewCard title="Refeições do ciclo" to="/fechamento" linkLabel="Abrir Premiações" hint="Dias trabalhados que contam refeição no Fechamento" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.meals} /><span className="text-xs text-muted-foreground">{d.people} pessoas</span></div>
            <div className="mt-auto">
              <p className="text-[11px] text-muted-foreground">Média por pessoa</p>
              <p className="font-display text-2xl font-semibold tabular-nums"><CountUp value={(d.people ? d.meals / d.people : 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} /></p>
            </div>
          </OverviewCard>

          <OverviewCard title="Vale Alimentação" to="/relatorios/vale-alimentacao" linkLabel="Abrir Vale Alimentação" hint="Efetivos ativos com direito ao VA × valor base; descontos por faltas e atrasos saem das folhas de ponto na página" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.va.people} /><span className="text-xs text-muted-foreground">efetivos com direito</span></div>
            <div className="mt-auto grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Valor base</p><p className="font-display text-lg font-semibold tabular-nums"><CountUp value={brl(d.va.base)} /></p></div>
              <div className="rounded-xl bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Máximo do mês</p><p className="font-display text-lg font-semibold tabular-nums"><CountUp value={brl(d.va.base * d.va.people)} /></p></div>
            </div>
          </OverviewCard>

          <OverviewCard title="Alocações do ciclo" to="/relatorios" linkLabel="Abrir Alocações" hint="Diárias escaladas em obras por dia no ciclo" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.alTotal} /><span className="text-xs text-muted-foreground">diárias · {d.alPeople} pessoas</span></div>
            <div className="mt-auto"><HoverBars data={d.alSeries} format={(v) => `${v} diárias`} height="h-14" /></div>
          </OverviewCard>

        </div>
        {/* Meio: quadro principal de ponta a ponta (fluxo tipo de benefício → obra, Sankey). */}
        <OverviewCard dark title="Para onde vão os benefícios" to="/fechamento" linkLabel="Abrir Premiações" hint="Fluxo do ciclo: à esquerda o tipo (VT, Prêmio Motorista, prêmio viagem, pernoite, fixo e ajustes), à direita a obra; a espessura de cada faixa é o valor. Passe o mouse numa faixa ou num nome para destacar." className="min-h-0 lg:flex-1" bodyClassName="min-h-0">
          <BenefitFlow links={d.flowLinks} format={brl} />
        </OverviewCard>

        {/* Embaixo: um gráfico de 2 colunas e dois menores, cada um de um tipo. */}
        <div className="grid gap-3 md:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-4">
          <OverviewCard title="VT × prêmios por dia" to="/fechamento" linkLabel="Abrir Premiações" hint="Valores automáticos do Fechamento por dia (sem ajustes manuais)" className="min-h-0 md:col-span-2" bodyClassName="flex min-h-0 flex-col justify-end">
            <DayMoneyTiles days={d.clock} format={brl} />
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
