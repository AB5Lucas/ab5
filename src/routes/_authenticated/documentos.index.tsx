import { MENU_GROUPS } from "@/lib/menu";
import { FitScreen } from "@/components/overview/fit-screen";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useAccess } from "@/hooks/use-access";
import { Big, Donut, HoverBars, OverviewCard } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { DocRadar, type RadarDoc } from "@/components/overview/doc-radar";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { latestByKey, docStatus } from "@/lib/doc-status";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/documentos/")({
  pendingComponent: DashboardSkeleton,
  head: () => ({ meta: [{ title: "Documentos | AB5 Hub" }, { name: "description", content: "Visão geral dos documentos: agendamentos, vencimentos, conferência e certificados." }, { property: "og:title", content: "Documentos | AB5 Hub" }, { property: "og:description", content: "Visão geral dos documentos: agendamentos, vencimentos, conferência e certificados." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: DocumentosOverview,
});

const STATIC = 5 * 60_000;
const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (iso: string, n: number) => isoOf(new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000));
const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
const todayIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const brDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Period = "hoje" | "amanha" | "semana" | "mes";
const PERIODS: { key: Period; label: string }[] = [
  { key: "hoje", label: "Hoje" }, { key: "amanha", label: "Amanhã" }, { key: "semana", label: "Esta semana" }, { key: "mes", label: "Mês atual" },
];
function rangeOf(p: Period, today: string) {
  if (p === "hoje") return { from: today, to: today };
  if (p === "amanha") { const t = addDays(today, 1); return { from: t, to: t }; }
  if (p === "semana") { const wd = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; const mon = addDays(today, -wd); return { from: mon, to: addDays(mon, 6) }; }
  const ym = today.slice(0, 7);
  const last = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}` };
}
const TYPE_LABEL: Record<string, string> = { aso: "ASO", integracao: "Integração", treinamento: "Treinamento" };

/** Visão geral do módulo Documentos (30/11): agendamentos, radar de vencimentos, conferência, certificados e novos clientes. */
function DocumentosOverview() {
  const { canAccess, loading } = useAccess();
  const nav = useNavigate();
  const allowed = (MENU_GROUPS.find((g) => g.overview === "/documentos")?.items ?? []).some((i) => canAccess(i.url));
  useEffect(() => { if (!loading && !allowed) nav({ to: "/dashboard", replace: true }); }, [loading, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <DashboardSkeleton />;
  if (!allowed) return null;
  return <Overview />;
}

function Overview() {
  const today = todayIso();
  const [period, setPeriod] = useState<Period>("mes");
  const R = rangeOf(period, today);
  const single = R.from === R.to;

  const cadQ = useQuery({
    queryKey: ["overview", "doc-cad"], staleTime: STATIC,
    queryFn: async () => {
      const [co, tr, cl] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("collaborators").select("id, full_name, status").order("id").range(a, b)),
        supabase.from("trainings").select("id, name"),
        supabase.from("clients").select("id, name"),
      ]);
      return { collabs: co, trainings: tr.data ?? [], clients: cl.data ?? [] };
    },
  });
  const docsQ = useQuery({
    queryKey: ["overview", "doc-docs"], staleTime: STATIC,
    queryFn: async () => {
      const [aso, integ, trn, conf, onb] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("asos").select("id, collaborator_id, expires_at").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("client_integrations").select("id, collaborator_id, client_id, expires_at").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("collaborator_trainings").select("id, collaborator_id, training_id, expires_at").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("conference_items").select("id, type, status, created_at").neq("status", "concluido").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("client_onboardings").select("id, status, next_check_date").in("status", ["pendente", "liberado"]).order("id").range(a, b)),
      ]);
      return { aso, integ, trn, conf, onb };
    },
  });
  const perQ = useQuery({
    queryKey: ["overview", "doc-per", R.from, R.to], staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: async () => {
      const [ap, cert, lists] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("appointments").select("id, type, status, scheduled_date").gte("scheduled_date", R.from).lte("scheduled_date", R.to).neq("status", "cancelado").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("training_certificates").select("id, training_id, issued_at").gte("issued_at", `${R.from}T00:00:00`).lte("issued_at", `${R.to}T23:59:59`).order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("attendance_lists").select("id, issued_at").gte("issued_at", `${R.from}T00:00:00`).lte("issued_at", `${R.to}T23:59:59`).order("id").range(a, b)),
      ]);
      return { ap, cert, lists };
    },
  });

  const d = useMemo(() => {
    if (!cadQ.data || !docsQ.data || !perQ.data) return null;
    const active = new Map<string, string>(cadQ.data.collabs.filter((c: any) => c.status === "active").map((c: any) => [c.id, c.full_name]));
    const trName = new Map<string, string>(cadQ.data.trainings.map((t: any) => [t.id, t.name]));
    const clName = new Map<string, string>(cadQ.data.clients.map((c: any) => [c.id, c.name]));
    const limit = addDays(today, 90);
    const radar: RadarDoc[] = [];
    const status = { aso: { ok: 0, soon: 0, late: 0 }, integracao: { ok: 0, soon: 0, late: 0 }, treinamento: { ok: 0, soon: 0, late: 0 } };
    const weeks = Array.from({ length: 12 }, (_, i) => ({ label: brDay(addDays(today, i * 7)), value: 0, tip: `${brDay(addDays(today, i * 7))} a ${brDay(addDays(today, i * 7 + 6))}` }));
    const add = (kind: RadarDoc["kind"], list: any[], key: (x: any) => string, doc: (x: any) => string) => {
      for (const x of latestByKey(list.filter((y) => active.has(y.collaborator_id)), key).values()) {
        const st = docStatus(x.expires_at, today);
        status[kind][st === "valid" ? "ok" : st === "expiring" ? "soon" : "late"]++;
        if (!x.expires_at || x.expires_at > limit) continue;
        const days = diffDays(today, x.expires_at);
        if (days >= 0 && days < 84) weeks[Math.floor(days / 7)]!.value++;
        radar.push({ id: `${kind}:${x.id}`, kind, person: active.get(x.collaborator_id) ?? "—", doc: doc(x), days, expires: x.expires_at });
      }
    };
    add("aso", docsQ.data.aso, (x) => x.collaborator_id, () => "ASO");
    add("integracao", docsQ.data.integ, (x) => `${x.collaborator_id}|${x.client_id}`, (x) => `Integração · ${clName.get(x.client_id) ?? "cliente"}`);
    add("treinamento", docsQ.data.trn, (x) => `${x.collaborator_id}|${x.training_id}`, (x) => trName.get(x.training_id) ?? "Treinamento");
    const ap = perQ.data.ap;
    const apTypes = ["aso", "integracao", "treinamento"].map((k) => ({ key: k, label: TYPE_LABEL[k]!, total: ap.filter((a: any) => a.type === k).length, done: ap.filter((a: any) => a.type === k && a.status === "realizado").length }));
    const apLate = ap.filter((a: any) => a.status === "agendado" && a.scheduled_date < today).length;
    const confOld = docsQ.data.conf.filter((c: any) => String(c.created_at).slice(0, 10) <= addDays(today, -3)).length;
    const confTypes = ["aso", "integracao", "treinamento"].map((k) => ({ label: TYPE_LABEL[k]!, n: docsQ.data!.conf.filter((c: any) => String(c.type).startsWith(k)).length }));
    const onbPend = docsQ.data.onb.filter((o: any) => o.status === "pendente");
    const onbLate = onbPend.filter((o: any) => o.next_check_date && o.next_check_date < today).length;
    const certBy = new Map<string, number>();
    for (const c of perQ.data.cert) certBy.set(trName.get(c.training_id) ?? "Treinamento", (certBy.get(trName.get(c.training_id) ?? "Treinamento") ?? 0) + 1);
    const certTop = [...certBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const upcoming = radar.filter((x) => x.days >= 0).sort((a, b) => a.days - b.days).slice(0, 12);
    const lateBy = new Map<string, number>();
    for (const x of radar) if (x.days < 0) lateBy.set(x.person, (lateBy.get(x.person) ?? 0) + 1);
    const latePeople = [...lateBy.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label: label.split(" ").slice(0, 2).join(" "), value }));
    const okAll = status.aso.ok + status.integracao.ok + status.treinamento.ok;
    const totAll = okAll + status.aso.soon + status.integracao.soon + status.treinamento.soon + status.aso.late + status.integracao.late + status.treinamento.late;
    return { upcoming, latePeople, okAll, totAll, radar, status, weeks, apTypes, apTotal: ap.length, apDone: ap.filter((a: any) => a.status === "realizado").length, apLate,
      conf: docsQ.data.conf.length, confOld, confTypes, onbPend: onbPend.length, onbLate, onbFree: docsQ.data.onb.length - onbPend.length,
      cert: perQ.data.cert.length, lists: perQ.data.lists.length, certTop };
  }, [cadQ.data, docsQ.data, perQ.data, today]);

  const pLabel = period === "hoje" ? "hoje" : period === "amanha" ? "amanhã" : period === "semana" ? "esta semana" : "mês atual";
  const when = single ? brDay(R.from) : `${brDay(R.from)} a ${brDay(R.to)}`;
  const maxAp = Math.max(1, ...(d?.apTypes.map((x) => x.total) ?? [1]));
  return (
    <FitScreen>
    <div className={cn("flex flex-col gap-3 transition-opacity duration-300 lg:h-full", perQ.isPlaceholderData && "opacity-70")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-xl font-semibold tracking-tight">Documentos</h1>
          <p className="hidden text-xs text-muted-foreground md:block">{when}. Clique em um quadro para abrir a página.</p>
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
          <OverviewCard dark title={`Agendamentos — ${pLabel}`} to="/documentos/agendamentos" linkLabel="Abrir Agendamentos" hint="ASO, integrações e treinamentos agendados ou realizados no período (cancelados fora)" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline justify-between gap-2"><Big dark value={d.apTotal} /><span className="text-[11px] text-background/60">{d.apDone} realizados{d.apLate > 0 && ` · ${d.apLate} atrasados`}</span></div>
            <div className="mt-auto space-y-1.5">
              {d.apTypes.map((t, i) => (
                <div key={t.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-[11px]" title={`${t.label}: ${t.done} de ${t.total} realizados`}>
                  <span className="truncate">{t.label}</span>
                  <span className="relative h-1.5 overflow-hidden rounded-full bg-background/10">
                    <span className="ov-widen absolute inset-y-0 left-0 rounded-full bg-background/30" style={{ width: `${(t.total / maxAp) * 100}%`, animationDelay: `${i * 90}ms` }} />
                    <span className="ov-widen absolute inset-y-0 left-0 rounded-full bg-background" style={{ width: `${(t.done / maxAp) * 100}%`, animationDelay: `${i * 90 + 60}ms` }} />
                  </span>
                  <span className="text-right tabular-nums text-background/60">{t.done}/{t.total}</span>
                </div>
              ))}
            </div>
          </OverviewCard>

          <OverviewCard title="Conferência" to="/conferencia" linkLabel="Abrir Conferência" hint="Documentos aguardando conferência (concluídos fora)" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.conf} /><span className="text-xs text-muted-foreground">pendentes{d.confOld > 0 && ` · ${d.confOld} há mais de 3 dias`}</span></div>
            <div className="mt-auto grid grid-cols-3 gap-2">
              {d.confTypes.map((t, i) => (
                <div key={t.label} className="ov-fade rounded-xl bg-muted/50 p-2" style={{ animationDelay: `${i * 90}ms` }}>
                  <p className="text-[10px] text-muted-foreground">{t.label}</p>
                  <p className="font-display text-xl font-semibold tabular-nums"><CountUp value={t.n} /></p>
                </div>
              ))}
            </div>
          </OverviewCard>

          <OverviewCard title={`Certificados — ${pLabel}`} to="/demandas/certificados" linkLabel="Abrir Certificados" hint="Certificados e listas de presença emitidos no período" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.cert} /><span className="text-xs text-muted-foreground">emitidos · {d.lists} {d.lists === 1 ? "lista" : "listas"} de presença</span></div>
            <div className="mt-auto space-y-1">
              {d.certTop.length ? d.certTop.map(([n, v], i) => (
                <div key={n} className="grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-2 text-[11px]">
                  <span className="relative h-4 overflow-hidden rounded bg-muted"><span className="ov-widen absolute inset-y-0 left-0 bg-foreground/15" style={{ width: `${(v / (d.certTop[0]?.[1] ?? 1)) * 100}%`, animationDelay: `${i * 80}ms` }} /><span className="relative px-1.5 leading-4">{n}</span></span>
                  <span className="text-right tabular-nums text-muted-foreground">{v}</span>
                </div>
              )) : <p className="text-[11px] text-muted-foreground">Nenhum certificado emitido no período.</p>}
            </div>
          </OverviewCard>

          <OverviewCard title="Novos clientes" to="/agendamentos" linkLabel="Abrir Documentação" hint="Documentação › Novos Clientes: em conferência e liberados para integrar" className="min-h-0" bodyClassName="flex min-h-0 items-center">
            {(() => {
              const tot = d.onbPend + d.onbFree;
              return (
                <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="space-y-2">
                    <div><div className="font-display text-3xl font-semibold leading-none tabular-nums"><CountUp value={d.onbPend} /></div><p className="text-[11px] text-muted-foreground">em conferência{d.onbLate > 0 && ` · ${d.onbLate} atrasadas`}</p></div>
                    <div><div className="font-display text-xl font-semibold leading-none tabular-nums"><CountUp value={d.onbFree} /></div><p className="text-[11px] text-muted-foreground">liberados para integrar</p></div>
                  </div>
                  <Donut frac={tot ? d.onbFree / tot : 0} center={tot ? `${Math.round((d.onbFree / tot) * 100)}%` : "—"} sub="liberados" />
                </div>
              );
            })()}
          </OverviewCard>

        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-4 lg:grid-rows-2">

          <OverviewCard dark title="Radar — 90 dias" to="/agendamentos" linkLabel="Abrir Documentação" hint="ASO, integrações e treinamentos dos colaboradores ativos: distância do centro = dias até vencer" className="min-h-0 lg:col-start-1 lg:row-start-1 lg:row-span-2" bodyClassName="min-h-0">
            <DocRadar docs={d.radar} />
          </OverviewCard>

          <OverviewCard title="Vencimentos por semana — próximas 12 semanas" to="/agendamentos" linkLabel="Abrir Documentação" hint="Documentos dos ativos que vencem em cada semana a partir de hoje" className="min-h-0 lg:col-span-2 lg:col-start-2 lg:row-start-1" bodyClassName="flex min-h-0 flex-col justify-end">
            <div className="mb-2 flex items-baseline gap-2"><Big value={d.weeks.reduce((s, w) => s + w.value, 0)} /><span className="text-xs text-muted-foreground">documentos vencem nas próximas 12 semanas</span></div>
            <HoverBars data={d.weeks} format={(v) => `${v} ${v === 1 ? "documento" : "documentos"}`} height="h-[calc(100%-4rem)] min-h-16" />
          </OverviewCard>

          <OverviewCard title="Situação da documentação" to="/agendamentos" linkLabel="Abrir Documentação" hint="Último documento de cada colaborador ativo por tipo: em dia, vencendo (30 dias) e vencido" className="min-h-0 lg:col-start-2 lg:row-start-2" bodyClassName="flex min-h-0 flex-col justify-center gap-4">
            {(["aso", "integracao", "treinamento"] as const).map((k, i) => {
              const s = d.status[k], tot = Math.max(1, s.ok + s.soon + s.late);
              return (
                <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
                  <span className="font-medium">{TYPE_LABEL[k]}</span>
                  <div className="col-span-2 row-start-2 flex h-3 overflow-hidden rounded-full bg-muted">
                    <span className="ov-widen h-full bg-foreground" style={{ width: `${(s.ok / tot) * 100}%`, animationDelay: `${i * 100}ms` }} title={`Em dia: ${s.ok}`} />
                    <span className="ov-widen h-full bg-foreground/45" style={{ width: `${(s.soon / tot) * 100}%`, animationDelay: `${i * 100 + 60}ms` }} title={`Vencendo: ${s.soon}`} />
                    <span className="ov-widen h-full bg-destructive/70" style={{ width: `${(s.late / tot) * 100}%`, animationDelay: `${i * 100 + 120}ms` }} title={`Vencidos: ${s.late}`} />
                  </div>
                  <span className="text-right tabular-nums text-muted-foreground">{s.ok} · {s.soon} · <span className="text-destructive">{s.late}</span></span>
                </div>
              );
            })}
            <div className="flex gap-4 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-foreground" />Em dia</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-foreground/45" />Vencendo</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-destructive/70" />Vencidos</span>
            </div>
          </OverviewCard>

          <OverviewCard title="Documentação em dia" to="/agendamentos" linkLabel="Abrir Documentação" hint="Documentos dos ativos (ASO, integrações e treinamentos) dentro da validade" className="min-h-0 lg:col-start-4 lg:row-start-1" bodyClassName="flex min-h-0 items-center justify-center">
            <Donut frac={d.totAll ? d.okAll / d.totAll : 0} center={`${d.totAll ? Math.round((d.okAll / d.totAll) * 100) : 0}%`} sub={`${d.okAll} de ${d.totAll}`} size="h-32 w-32" />
          </OverviewCard>

          <OverviewCard title="Vencidos por pessoa" to="/agendamentos" linkLabel="Abrir Documentação" hint="Colaboradores ativos com mais documentos vencidos" className="min-h-0 lg:col-start-3 lg:row-start-2" bodyClassName="min-h-0 overflow-hidden">
            <div className="mb-1 flex items-baseline gap-2"><Big value={d.latePeople.length} /><span className="text-xs text-muted-foreground">pessoas</span></div>
            <div className="space-y-1">
              {d.latePeople.slice(0, 5).map((p, i) => (
                <div key={p.label} className="ov-fade grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-[11px]" style={{ animationDelay: `${i * 60}ms` }}>
                  <span className="truncate">{p.label}</span><span className="tabular-nums text-destructive">{p.value}</span>
                </div>
              ))}
              {!d.latePeople.length && <p className="text-xs text-muted-foreground">Ninguém com documento vencido.</p>}
            </div>
          </OverviewCard>

          <OverviewCard title="Próximos a vencer" to="/agendamentos" linkLabel="Abrir Documentação" hint="Documentos dos ativos que vencem primeiro a partir de hoje" className="min-h-0 lg:col-start-4 lg:row-start-2" bodyClassName="min-h-0 overflow-hidden">
            <div className="space-y-2">
              {d.upcoming.map((x, i) => (
                <div key={x.id} className="ov-fade grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-2" style={{ animationDelay: `${i * 50}ms` }}>
                  <span className={cn("rounded-lg py-1 text-center font-display text-sm font-semibold tabular-nums", x.days <= 7 ? "bg-foreground text-background" : "bg-muted")}>{x.days}d</span>
                  <div className="min-w-0 text-[11px] leading-tight"><p className="truncate font-medium">{x.person.split(" ").slice(0, 2).join(" ")}</p><p className="truncate text-muted-foreground">{x.doc} · {brDay(x.expires)}</p></div>
                </div>
              ))}
              {!d.upcoming.length && <p className="text-xs text-muted-foreground">Nada vence nos próximos 90 dias.</p>}
            </div>
          </OverviewCard>
        </div>
        </div>
      )}
    </div>
    </FitScreen>
  );
}
