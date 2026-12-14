import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type React from "react";
import { shortPersonName } from "@/lib/short-name";
import { pendingDocuments, type PendingDocument } from "@/lib/document-pending";
import { MENU_GROUPS } from "@/lib/menu";
import { FitScreen } from "@/components/overview/fit-screen";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useAccess } from "@/hooks/use-access";
import { Big, Donut, HoverBars, OverviewCard, SegDonut } from "@/components/overview/charts";
import { CountUp } from "@/components/count-up";
import { Pie3D } from "@/components/overview/pie-3d";
import { DocRadar, RadarSummary, type RadarDoc } from "@/components/overview/doc-radar";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";
import { latestByKey, docStatus } from "@/lib/doc-status";
import { cn } from "@/lib/utils";

const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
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
    queryKey: ["overview", "doc-docs"], staleTime: 30_000, refetchInterval: 30_000,
    queryFn: async () => {
      const [aso, integ, trn, conf, onb] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("asos").select("id, collaborator_id, expires_at").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("client_integrations").select("id, collaborator_id, client_id, expires_at, documentation").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("collaborator_trainings").select("id, collaborator_id, training_id, expires_at").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("conference_items").select("id, collaborator_id, client_id, training_id, type, status, created_at").neq("status", "concluido").order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("client_onboardings").select("id, collaborator_id, client_id, status, next_check_date").in("status", ["pendente", "liberado"]).order("id").range(a, b)),
      ]);
      return { aso, integ, trn, conf, onb };
    },
  });
  const pendingQ = useQuery({
    queryKey: ["overview", "doc-pending", today], staleTime: 30_000, refetchInterval: 30_000,
    queryFn: async () => {
      const [appointments, allocations, works] = await Promise.all([
        fetchAll<any>((a, b) => supabase.from("appointments").select("id, collaborator_id, client_id, training_id, type, status, scheduled_date").or(`status.eq.agendado,and(status.eq.realizado,scheduled_date.gte.${addDays(today, -90)})`).order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("daily_allocations").select("id, collaborator_id, work_id, daily_schedules!inner(schedule_date)").gte("daily_schedules.schedule_date", addDays(today, -30)).lte("daily_schedules.schedule_date", today).order("id").range(a, b)),
        fetchAll<any>((a, b) => supabase.from("works").select("id, client_id, name").order("id").range(a, b)),
      ]);
      return { appointments, allocations, works };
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
    if (!cadQ.data || !docsQ.data || !perQ.data || !pendingQ.data) return null;
    const active = new Map<string, string>(cadQ.data.collabs.filter((c: any) => c.status === "active").map((c: any) => [c.id, c.full_name]));
    const trName = new Map<string, string>(cadQ.data.trainings.map((t: any) => [t.id, t.name]));
    const clName = new Map<string, string>(cadQ.data.clients.map((c: any) => [c.id, c.name]));
    const workById = new Map<string, any>(pendingQ.data.works.map((work: any) => [work.id, work]));
    const recentWork = new Map<string, any>();
    for (const allocation of [...pendingQ.data.allocations].sort((a: any, b: any) => String(a.daily_schedules?.schedule_date).localeCompare(String(b.daily_schedules?.schedule_date)))) {
      const work = workById.get(allocation.work_id);
      if (work) recentWork.set(allocation.collaborator_id, work);
    }
    const notices: PendingDocument[] = [];
    const lateClients = new Map<string, number>();
    const limit = addDays(today, 90);
    const radar: RadarDoc[] = [];
    const pieNames = { ok: [] as string[], soon: [] as string[], late: [] as string[] };
    const status = { aso: { ok: 0, soon: 0, late: 0 }, integracao: { ok: 0, soon: 0, late: 0 }, treinamento: { ok: 0, soon: 0, late: 0 } };
    // Nomes por tipo e situação (dica ao passar o mouse em "a vencer" / "vencidos").
    const statusNames = { aso: { soon: [] as string[], late: [] as string[] }, integracao: { soon: [] as string[], late: [] as string[] }, treinamento: { soon: [] as string[], late: [] as string[] } };
    // Vencimentos por dia: todos os dias do mês atual (o dia de hoje fica em destaque).
    const monthDays = Array.from({ length: new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate() }, (_, i) => `${today.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`);
    const weeks = monthDays.map((x) => ({ date: x, label: brDay(x), value: 0, tip: brDay(x) }));
    const dayIdx = new Map(monthDays.map((x, i) => [x, i]));
    const add = (kind: RadarDoc["kind"], list: any[], key: (x: any) => string, doc: (x: any) => string) => {
      for (const x of latestByKey(list.filter((y) => active.has(y.collaborator_id)), key).values()) {
        const st = docStatus(x.expires_at, today);
        const assigned = recentWork.get(x.collaborator_id);
        const clientId = kind === "integracao" ? x.client_id : assigned?.client_id ?? null;
        const clientName = clName.get(clientId) ?? "Sem obra vinculada";
        notices.push({ id: `${kind}:${x.id}`, kind, collaboratorId: x.collaborator_id, clientId, trainingId: x.training_id ?? null, person: active.get(x.collaborator_id) ?? "—", work: assigned?.client_id === clientId ? `${clientName} · ${assigned.name}` : clientName, label: doc(x), expires: x.expires_at, documentation: !!x.documentation });
        if (st === "expired" && clientId && !x.documentation) lateClients.set(clientName, (lateClients.get(clientName) ?? 0) + 1);

        // Marcados "Documentação" ficam fora da Situação da documentação.
        if (!x.documentation || st === "valid") status[kind][st === "valid" ? "ok" : st === "expiring" ? "soon" : "late"]++;
        if (!x.documentation && st !== "valid") statusNames[kind][st === "expiring" ? "soon" : "late"].push(`${active.get(x.collaborator_id) ?? "—"}${kind === "aso" ? "" : ` · ${doc(x).replace(/^Integração · /, "")}`}${x.expires_at ? ` · ${brDay(x.expires_at)}` : ""}`);
        pieNames[st === "valid" ? "ok" : st === "expiring" ? "soon" : "late"].push(`${shortPersonName(active.get(x.collaborator_id) ?? "—")} · ${doc(x)}`);
        if (!x.expires_at || x.expires_at > limit) continue;
        const days = diffDays(today, x.expires_at);
        const wi = dayIdx.get(x.expires_at.slice(0, 10)); if (wi != null) weeks[wi]!.value++;
        // Marcados "Documentação" também ficam fora do radar (pedido 30/11).
        if (!x.documentation) radar.push({ id: `${kind}:${x.id}`, kind, person: active.get(x.collaborator_id) ?? "—", doc: doc(x), days, expires: x.expires_at });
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
    const certTop = [...certBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const upcoming = radar.filter((x) => x.days >= 0).sort((a, b) => a.days - b.days).slice(0, 12);
    const pending = pendingDocuments(notices, pendingQ.data.appointments, today);
    // Demais avisos de Documentos: agendamento vencido, conferência parada há 3+ dias, Novos Clientes com conferência hoje/vencida.
    const typeName = (t: string, x: any) => t.startsWith("integ") ? `Integração · ${clName.get(x.client_id) ?? "cliente"}` : t.startsWith("trein") ? (trName.get(x.training_id) ?? "Treinamento") : "ASO";
    const workOf = (cid: string, clientId?: string | null) => { const w = recentWork.get(cid); return clientId ? (clName.get(clientId) ?? "—") : w ? `${clName.get(w.client_id) ?? ""} · ${w.name}` : "Sem obra vinculada"; };
    const extra: (PendingDocument & { tag: string })[] = [];
    for (const a of pendingQ.data.appointments) if (a.status === "agendado" && a.scheduled_date < today && active.has(a.collaborator_id))
      extra.push({ id: `ap:${a.id}`, kind: "aso", collaboratorId: a.collaborator_id, clientId: a.client_id, trainingId: a.training_id, person: active.get(a.collaborator_id)!, work: workOf(a.collaborator_id, a.client_id), label: `Agendamento vencido · ${typeName(String(a.type).toLowerCase(), a)}`, expires: a.scheduled_date, tag: "Agendamento" });
    for (const c of docsQ.data.conf) if (String(c.created_at).slice(0, 10) <= addDays(today, -3) && active.has(c.collaborator_id))
      extra.push({ id: `cf:${c.id}`, kind: "aso", collaboratorId: c.collaborator_id, clientId: c.client_id, trainingId: c.training_id, person: active.get(c.collaborator_id)!, work: workOf(c.collaborator_id, c.client_id), label: `Conferência pendente · ${typeName(String(c.type).toLowerCase(), c)}`, expires: String(c.created_at).slice(0, 10), tag: "Conferência" });
    for (const o of docsQ.data.onb) if (o.status === "pendente" && o.next_check_date && o.next_check_date <= today && active.has(o.collaborator_id))
      extra.push({ id: `on:${o.id}`, kind: "aso", collaboratorId: o.collaborator_id, clientId: o.client_id, trainingId: null, person: active.get(o.collaborator_id)!, work: clName.get(o.client_id) ?? "—", label: "Novos Clientes · conferência", expires: o.next_check_date, tag: "Novos Clientes" });
    pending.push(...extra);
    pending.sort((a, b) => (a.expires ?? "").localeCompare(b.expires ?? "") || a.person.localeCompare(b.person, "pt-BR"));
    const lateByClient = [...lateClients.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
    const okAll = status.aso.ok + status.integracao.ok + status.treinamento.ok;
    const totAll = okAll + status.aso.soon + status.integracao.soon + status.treinamento.soon + status.aso.late + status.integracao.late + status.treinamento.late;
    const pieParts = [
      { key: "ok", label: "Em dia", n: pieNames.ok.length, names: pieNames.ok.sort() },
      { key: "soon", label: "Próximos do vencimento", n: pieNames.soon.length, names: pieNames.soon.sort() },
      { key: "late", label: "Vencidos", n: pieNames.late.length, names: pieNames.late.sort(), color: "var(--destructive)" },
    ];
    return { pieParts, upcoming, lateByClient, pending, okAll, totAll, radar, status, statusNames, weeks, apTypes, apTotal: ap.length, apDone: ap.filter((a: any) => a.status === "realizado").length, apLate,
      conf: docsQ.data.conf.length, confOld, confTypes, onbPend: onbPend.length, onbLate, onbFree: docsQ.data.onb.length - onbPend.length,
      cert: perQ.data.cert.length, lists: perQ.data.lists.length, certTop };
  }, [cadQ.data, docsQ.data, perQ.data, pendingQ.data, today]);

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
                    <span className="ov-widen absolute inset-y-0 left-0 rounded-full bg-destructive" style={{ width: `${(t.done / maxAp) * 100}%`, animationDelay: `${i * 90 + 60}ms` }} />
                  </span>
                  <span className="text-right tabular-nums text-background/60">{t.done}/{t.total}</span>
                </div>
              ))}
            </div>
          </OverviewCard>

          <OverviewCard title="Documentação em dia" to="/agendamentos" linkLabel="Abrir Documentação" hint="ASO, integrações e treinamentos dos colaboradores ativos: em dia, próximos do vencimento e vencidos" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <Pie3D total={d.totAll} totalLabel={`em dia: ${d.totAll ? Math.round(d.okAll / d.totAll * 100) : 0}%`} parts={d.pieParts} unit={["documento", "documentos"]} badge={(name) => name.slice(0, 2).toUpperCase()} compact listSide />
          </OverviewCard>

          <OverviewCard title={`Certificados — ${pLabel}`} to="/demandas/certificados" linkLabel="Abrir Certificados" hint="Certificados e listas de presença emitidos no período" className="min-h-0" bodyClassName="flex min-h-0 flex-col">
            <div className="flex items-baseline gap-2"><Big value={d.cert} /><span className="text-xs text-muted-foreground">emitidos · {d.lists} {d.lists === 1 ? "lista" : "listas"} de presença</span></div>
            {/* Mesmo formato das barras de Agendamentos: nome, barra h-1.5 e número. */}
            <div className="mt-auto space-y-1.5">
              {d.certTop.map(([label, value], i) => {
                const max = Math.max(1, ...d.certTop.map(([, v]) => v));
                return <div key={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-[11px]" title={`${label}: ${value} certificados`}>
                  <span className="truncate">{label}</span>
                  <span className="relative h-1.5 overflow-hidden rounded-full bg-muted">
                    <span className="ov-widen absolute inset-y-0 left-0 rounded-full bg-destructive" style={{ width: `${(value / max) * 100}%`, animationDelay: `${i * 90}ms` }} />
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">{value}</span>
                </div>;
              })}
              {!d.certTop.length && <p className="py-3 text-xs text-muted-foreground">Nenhum certificado no período.</p>}
            </div>
          </OverviewCard>

          <OverviewCard title="Notificações — documentos pendentes" to="/agendamentos" linkLabel="Abrir Documentação" hint="Tudo que gera aviso em Documentos: documentos vencidos/próximos sem agendamento, agendamentos vencidos, conferências paradas e Novos Clientes com conferência hoje ou vencida" className="min-h-0" bodyClassName="flex min-h-0 flex-col overflow-hidden">
            <div className="mb-1 flex shrink-0 items-baseline gap-2"><Big value={d.pending.length} /><span className="text-xs text-muted-foreground">pendências</span></div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {d.pending.map((row) => <div key={row.id} className="border-b border-border py-1 text-xs leading-tight last:border-0" title={`${row.person} · ${row.work} · ${row.label}`}>
                <div className="flex justify-between gap-2"><span className="truncate font-medium">{shortPersonName(row.person)}</span><span className={cn("shrink-0 tabular-nums", row.expires && row.expires <= today ? "text-destructive" : "text-muted-foreground")}>{row.expires ? brDay(row.expires) : "Sem vencimento"}</span></div>
                <p className="truncate text-[11px] text-muted-foreground">{row.work}</p><p className="truncate text-[11px] text-destructive">{row.label}</p>
              </div>)}
              {!d.pending.length && <p className="py-3 text-xs text-muted-foreground">Nenhuma pendência.</p>}
            </div>
          </OverviewCard>

        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:min-h-0 lg:flex-1 lg:grid-cols-4 lg:grid-rows-2">

          <OverviewCard dark title="Situação da documentação" to="/agendamentos" linkLabel="Abrir Documentação" hint="Documentos válidos por tipo e colaboradores com documentos vencidos" className="min-h-0 lg:col-span-2 lg:col-start-1 lg:row-start-1" bodyClassName="min-h-0">
            <div className="invert-scope grid h-full min-h-0 grid-cols-3 gap-4 xl:grid-cols-[repeat(3,minmax(0,1fr))_1.2fr]">
              {(["aso", "integracao", "treinamento"] as const).map((k) => {
                const s = d.status[k], total = s.ok + s.soon + s.late;
                return <div key={k} className="flex min-w-0 flex-col items-center justify-center gap-2.5">
                  <p className="text-sm font-medium">{TYPE_LABEL[k]}</p>
                  {/* Anel em faixas: válidos, a vencer (30 dias) e vencidos. */}
                  <SegDonut parts={[{ value: s.ok, className: "stroke-foreground" }, { value: s.soon, className: "stroke-foreground/40" }, { value: s.late, className: "stroke-destructive" }]}
                    center={`${total ? Math.round(s.ok / total * 100) : 0}%`} sub="em dia" size="h-28 w-28 xl:h-32 xl:w-32" />
                  <div className="grid w-full max-w-[15rem] grid-cols-3 text-center text-[11px] text-muted-foreground">
                    <span title="Em dia"><b className="block font-display text-sm font-semibold text-foreground tabular-nums"><CountUp value={s.ok} /></b><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-foreground" />válidos</span></span>
                    <NamesTip names={d.statusNames[k].soon} title={`${TYPE_LABEL[k]} a vencer (30 dias)`}><span className="cursor-help"><b className="block font-display text-sm font-semibold text-foreground tabular-nums"><CountUp value={s.soon} /></b><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-foreground/40" />a vencer</span></span></NamesTip>
                    <NamesTip names={d.statusNames[k].late} title={`${TYPE_LABEL[k]} vencidos`}><span className={cn("cursor-help", s.late && "text-destructive")}><b className={cn("block font-display text-sm font-semibold tabular-nums", s.late ? "text-destructive" : "text-foreground")}><CountUp value={s.late} /></b><span className="inline-flex items-center gap-1"><i className={cn("h-1.5 w-1.5 rounded-full", s.late ? "bg-destructive" : "bg-muted")} />vencidos</span></span></NamesTip>
                  </div>
                </div>;
              })}
              <div className="hidden min-h-0 flex-col justify-center border-l border-border pl-4 xl:flex">
                <p className="mb-3 text-xs text-muted-foreground">Vencidos por cliente</p>
                <div className="space-y-3">
                  {d.lateByClient.slice(0, 4).map((person, i) => <div key={person.label} className="text-xs">
                    <div className="flex items-baseline justify-between gap-2"><span className="truncate font-medium">{person.label}</span><span className="font-display text-sm font-semibold tabular-nums text-destructive">{person.value}</span></div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="ov-widen h-full rounded-full bg-destructive/80" style={{ width: `${person.value / Math.max(1, d.lateByClient[0]?.value ?? 1) * 100}%`, animationDelay: `${i * 90}ms` }} /></div>
                  </div>)}
                  {!d.lateByClient.length && <p className="text-xs text-muted-foreground">Nenhum vencido.</p>}
                </div>
              </div>
            </div>
          </OverviewCard>

          <OverviewCard dark title={`Vencimentos por dia — ${MONTHS_PT[Number(today.slice(5, 7)) - 1]}`} to="/agendamentos" linkLabel="Abrir Documentação" hint="Documentos dos ativos que vencem em cada dia do mês atual" className="min-h-0 lg:col-span-2 lg:col-start-1 lg:row-start-2" bodyClassName="flex min-h-0 flex-col">
            <div className="mb-3 flex items-baseline gap-2"><Big dark value={d.weeks.reduce((s, w) => s + w.value, 0)} /><span className="text-xs text-background/60">documentos vencem no mês</span></div>
            <div className="min-h-0 flex-1"><HoverBars dark data={d.weeks} format={(v) => `${v} ${v === 1 ? "documento" : "documentos"}`} height="h-32 xl:h-36" /></div>
          </OverviewCard>

          <OverviewCard title="Radar — 90 dias" to="/agendamentos" linkLabel="Abrir Documentação" hint="ASO, integrações e treinamentos dos colaboradores ativos: distância do centro = dias até vencer" className="min-h-0 lg:col-span-2 lg:col-start-3 lg:row-start-1 lg:row-span-2" bodyClassName="flex min-h-0 gap-4">
            <div className="min-h-0 min-w-0 flex-1"><DocRadar docs={d.radar} summary={false} /></div>
            <div className="hidden w-60 shrink-0 flex-col gap-4 border-l border-border pl-4 xl:flex">
              <RadarSummary docs={d.radar} />
              <div className="min-h-0 overflow-hidden border-t border-border pt-3">
                <p className="mb-3 text-xs font-medium">Próximos a vencer</p>
                <div className="space-y-3">
                  {d.upcoming.slice(0, 6).map((x, i) => <div key={x.id} className="ov-fade flex items-center gap-2" style={{ animationDelay: `${i * 70}ms` }}>
                    <span className="shrink-0 font-display text-sm font-semibold tabular-nums text-destructive">{x.days}<span className="text-[11px] text-destructive/70">d</span></span>
                    <div className="min-w-0 text-xs leading-tight"><p className="truncate font-medium">{shortPersonName(x.person)}</p><p className="truncate text-muted-foreground">{x.doc}</p></div>
                  </div>)}
                </div>
              </div>
            </div>
          </OverviewCard>
        </div>
        </div>
      )}
    </div>
    </FitScreen>
  );
}

/** Dica imediata com os nomes (ao passar o mouse em "a vencer" / "vencidos"). */
function NamesTip({ names, title, children }: { names: string[]; title: string; children: React.ReactElement }) {
  if (!names.length) return children;
  const sorted = [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side="bottom" className="max-h-72 max-w-xs overflow-y-auto text-left">
          <p className="mb-1 font-semibold">{title}</p>
          <ul className="space-y-0.5">{sorted.slice(0, 40).map((n, i) => <li key={i}>{n}</li>)}</ul>
          {sorted.length > 40 && <p className="mt-1 opacity-70">+{sorted.length - 40} na Documentação</p>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
