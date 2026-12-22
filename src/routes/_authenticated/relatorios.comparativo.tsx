import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Download, FileUp, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { loadHoursCompare, compareTotals, daySituation, FORA_LABELS, type CompareDay, type CompareRow } from "@/lib/hours-compare";
import { readMirrorPdf, type MirrorKind, type MirrorPerson } from "@/lib/timesheet-mirror";
import { downloadMirrorFile, listMirrorFiles } from "@/lib/timesheet-mirror.functions";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "@/hooks/use-auth";
import { PayrollConference, usePayrollImport } from "@/components/payroll-conference";



export const Route = createFileRoute("/_authenticated/relatorios/comparativo")({
  head: () => ({ meta: [
    { title: "Comparativo | AB5 Hub" },
    { name: "description", content: "Horas apontadas nos RDOs × horas pagas no espelho de ponto, por colaborador." },
    { property: "og:title", content: "Comparativo | AB5 Hub" },
    { property: "og:description", content: "Diferença entre horas apontadas e espelho de ponto por colaborador." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ComparativoPage,
});

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const br = (d: string) => d.split("-").reverse().join("/");
const h = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${h(Math.abs(v))}`;
/** Mês do ciclo (26 a 25) de hoje; o quadro de Remuneração guarda o mês do filtro em sessionStorage ao abrir esta aba. */
function defaultMonth() {
  try { const s = sessionStorage.getItem("comparativo-month"); if (s && /^\d{4}-\d{2}$/.test(s)) return s; } catch { /* sem storage */ }
  const d = new Date(Date.now() - 3 * 3600_000);
  if (d.getUTCDate() > 25) d.setUTCMonth(d.getUTCMonth() + 1, 1);
  return d.toISOString().slice(0, 7);
}
const KIND_LABEL: Record<string, string> = { efetivo: "Efetivo", intermitente: "Intermitente", pj: "PJ" };
/** Opção do filtro de obra para os dias sem obra (ponto sem escala nem RDO). */
const NONE = "__sem_obra__";
const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dayLabel = (date: string) => `${br(date).slice(0, 5)} ${WD[new Date(date + "T12:00:00").getDay()]}`;
const isDiff = (v: number | null) => v !== null && Math.abs(v) >= 0.05;
const diffCls = (v: number | null) => cn(v !== null && v > 0.05 && "text-amber-600 dark:text-amber-400", v !== null && v < -0.05 && "text-sky-600 dark:text-sky-400");
/** Pessoa no filtro: a = apontado, p = espelho que entra na comparação (só os dias das obras escolhidas, quando há filtro). */
type PersonView = { r: CompareRow; days: CompareDay[]; a: number; p: number | null; diff: number | null; diffDays: number; works: string[] };

function ComparativoPage() {
  const [month, setMonth] = useState(defaultMonth);
  // Aba "Folha × sistema" (22/12): extrato da folha (Domínio) × MO lançada nos serviços; só admin.
  const { role } = useCurrentUser();
  const [tab, setTab] = useState<"horas" | "folha">("horas");
  // Extrato da folha lido sozinho junto com os espelhos (admin): a MO das obras passa a usar o custo real pago.
  const folha = usePayrollImport(month, role === "admin");
  const [q, setQ] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);
  const [works, setWorks] = useState<string[]>([]);
  const [view, setView] = useState<"pessoas" | "dias">("pessoas");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [dayLimit, setDayLimit] = useState(500);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploadKind, setUploadKind] = useState<MirrorKind>("efetivo");
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const listFiles = useServerFn(listMirrorFiles);
  const download = useServerFn(downloadMirrorFile);

  const status = useQuery({ queryKey: ["timesheet-mirrors-status", month], queryFn: async () => {
    const { data, error } = await supabase.from("timesheet_mirrors").select("kind, imported_at, source_file").eq("cycle_month", month);
    if (error) throw error;
    const by = new Map<string, { n: number; at: string; file: string | null }>();
    for (const r of data ?? []) { const e = by.get(r.kind) ?? { n: 0, at: r.imported_at, file: r.source_file }; e.n++; if (r.imported_at > e.at) e.at = r.imported_at; by.set(r.kind, e); }
    return by;
  } });
  const cmp = useQuery({ queryKey: ["hours-compare", month], queryFn: () => loadHoursCompare(month) });

  async function save(kind: MirrorKind, people: MirrorPerson[], file: string) {
    const regs = [...new Set(people.map((p) => p.reg))];
    const { data: cols } = await supabase.from("collaborators").select("id, registration_number").in("registration_number", regs);
    const idOf = new Map((cols ?? []).map((c) => [String(c.registration_number).trim(), c.id]));
    const { error: delErr } = await supabase.from("timesheet_mirrors").delete().eq("cycle_month", month).eq("kind", kind);
    if (delErr) throw delErr;
    const rows = people.map((p) => ({ cycle_month: month, kind, registration_number: p.reg, name: p.name || p.reg, collaborator_id: idOf.get(p.reg) ?? null,
      period_start: p.start, period_end: p.end, normal_min: p.normal, he60_min: p.he60, he100_min: p.he100, abonadas_min: p.abonadas, dsr_min: p.dsr, days_worked: p.days, source_file: file }));
    const dayRows: { mirror_id: string; work_date: string; mark: string; justification: string; day_kind: string; normal_min: number; extra_min: number; holiday_min: number }[] = [];
    for (let i = 0; i < rows.length; i += 200) {
      const part = people.slice(i, i + 200);
      const { data: saved, error } = await supabase.from("timesheet_mirrors").insert(rows.slice(i, i + 200)).select("id, registration_number, period_start");
      if (error) throw error;
      const idOfKey = new Map((saved ?? []).map((s) => [`${s.registration_number}|${s.period_start ?? ""}`, s.id]));
      for (const p of part) {
        const id = idOfKey.get(`${p.reg}|${p.start ?? ""}`);
        if (!id) continue;
        for (const d of p.days_list ?? []) dayRows.push({ mirror_id: id, work_date: d.date, mark: d.mark.slice(0, 120), justification: d.just.slice(0, 120), day_kind: d.kind, normal_min: d.normal, extra_min: d.extra, holiday_min: d.holiday });
      }
    }
    for (let i = 0; i < dayRows.length; i += 500) {
      const { error } = await supabase.from("timesheet_mirror_days").insert(dayRows.slice(i, i + 500));
      if (error) throw error;
    }
    return rows.length;
  }
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["timesheet-mirrors-status", month] }), qc.invalidateQueries({ queryKey: ["hours-compare", month] })]);

  async function importFromDrive() {
    setBusy("Procurando os espelhos do mês…");
    try {
      const { files, missing } = await listFiles({ data: { month } });
      if (!files.length) { toast.error(`Nenhum espelho na pasta do mês${missing.length ? ` (pasta não encontrada: ${missing.map((k) => KIND_LABEL[k]).join(", ")})` : ""}.`); return; }
      const total: string[] = [];
      for (const kind of ["efetivo", "intermitente"] as MirrorKind[]) {
        const list = files.filter((f) => f.kind === kind);
        if (!list.length) continue;
        const people: MirrorPerson[] = [];
        for (const f of list) {
          setBusy(`Baixando ${f.name} (${KIND_LABEL[kind]})…`);
          let buf: ArrayBuffer | Uint8Array | null = null;
          if (f.downloadUrl) { try { const r = await fetch(f.downloadUrl); if (r.ok) buf = await r.arrayBuffer(); } catch { /* plano B abaixo */ } }
          if (!buf) { const { base64 } = await download({ data: { id: f.id } }); buf = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)); }
          people.push(...(await readMirrorPdf(buf, (n, t) => setBusy(`Lendo ${f.name} (${KIND_LABEL[kind]}): página ${n} de ${t}`))));
        }
        const n = await save(kind, people, list.map((f) => f.name).join(", "));
        total.push(`${n} ${KIND_LABEL[kind]!.toLowerCase()}${n === 1 ? "" : "s"}`);
      }
      toast.success(`Espelhos importados: ${total.join(" e ")}`);
      await refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  async function importUpload(file: File) {
    setBusy(`Lendo ${file.name}…`);
    try {
      const people = await readMirrorPdf(await file.arrayBuffer(), (n, t) => setBusy(`Lendo ${file.name}: página ${n} de ${t}`));
      if (!people.length) throw new Error("Nenhum espelho de ponto encontrado no PDF");
      const n = await save(uploadKind, people, file.name);
      toast.success(`${n} espelhos de ${KIND_LABEL[uploadKind]!.toLowerCase()}s importados`);
      await refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  }

  // Mês sem espelho importado (ou importado antes da tabela diária): busca na pasta do OneDrive uma vez ao abrir.
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (!status.data || !cmp.data || busy || tried.current.has(month)) return;
    if (status.data.size && cmp.data.hasDays) return;
    tried.current.add(month);
    void importFromDrive();
  }, [status.data, cmp.data, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = cmp.data?.rows ?? [];
  const names = cmp.data?.workNames ?? {};
  const workLabel = (ids: string[]) => (ids.length ? ids.map((w) => names[w] || "Obra sem nome").join(" + ") : "Sem obra");
  const workOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) for (const d of r.days) for (const w of d.works) ids.add(w);
    return [...[...ids].map((w) => ({ value: w, label: names[w] || "Obra sem nome" })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
      { value: NONE, label: "Sem obra (ponto sem escala nem RDO)" }];
  }, [rows, names]);
  const inWork = (d: CompareDay) => !works.length || (d.works.length ? d.works.some((w) => works.includes(w)) : works.includes(NONE));

  /** Pessoas no filtro de obra e nome, com os totais refeitos pelos dias quando há obra escolhida. */
  const scoped = useMemo<PersonView[]>(() => {
    const t = q.trim().toLowerCase();
    const out: PersonView[] = [];
    for (const r of rows) {
      if (t && !`${r.reg} ${r.name}`.toLowerCase().includes(t)) continue;
      const days = r.days.filter(inWork);
      if (works.length && !days.length) continue;
      const a = works.length ? days.reduce((s, d) => s + d.apontado, 0) : r.apontado.total;
      const p = !r.pago ? null : works.length ? days.reduce((s, d) => s + (d.pagoCmp ?? 0), 0) : r.pago.total;
      const wk = [...new Set(days.flatMap((d) => d.works))];
      out.push({ r, days, a, p, diff: p === null ? null : Math.round((p - a) * 100) / 100, diffDays: days.filter((d) => isDiff(d.diff)).length, works: wk });
    }
    return out;
  }, [rows, q, works]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => scoped.filter((v) => !onlyDiff || v.diff === null || isDiff(v.diff))
    .sort((a, b) => (b.diff === null ? -1 : Math.abs(b.diff)) - (a.diff === null ? -1 : Math.abs(a.diff)) || a.r.name.localeCompare(b.r.name, "pt-BR")), [scoped, onlyDiff]);
  const dayList = useMemo(() => scoped.flatMap((v) => v.days.filter((d) => !onlyDiff || isDiff(d.diff)).map((d) => ({ v, d })))
    .sort((a, b) => a.d.date.localeCompare(b.d.date) || a.v.r.name.localeCompare(b.v.r.name, "pt-BR")), [scoped, onlyDiff]);
  const withMirror = scoped.filter((v) => v.p !== null);
  const sumW = (f: (v: PersonView) => number) => withMirror.reduce((s, v) => s + f(v), 0);
  const tot = cmp.data ? {
    a: cmp.data.hasMirror ? sumW((v) => v.a) : scoped.reduce((s, v) => s + v.a, 0),
    p: cmp.data.hasMirror ? sumW((v) => v.p ?? 0) : null,
    paid: works.length ? null : sumW((v) => v.r.pagoTotal ?? 0),
    people: withMirror.length,
  } : null;
  const fora = cmp.data && !works.length && !q.trim() ? compareTotals(rows, cmp.data.hasMirror) : null;
  const [y, m] = month.split("-").map(Number);
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const head = ["Matrícula", "Nome", "Tipo", "Início", "Fim", "Obras", "Apontado (h)", "Espelho na comparação (h)", "Diferença (h)", "Dias com diferença", "Espelho total pago (h)", ...FORA_LABELS.map((f) => `Fora: ${f.label}`), "Dias soltos (na diferença)"];
    const body = shown.map((v) => [v.r.reg, v.r.name, KIND_LABEL[v.r.kind ?? ""] ?? "", br(v.r.start), br(v.r.end), workLabel(v.works), v.a, v.p ?? "", v.diff ?? "", v.diffDays,
      v.r.pagoTotal ?? "", ...FORA_LABELS.map((f) => (v.r.pago ? v.r.fora[f.key] : "")), v.r.pago ? v.r.soltos : ""]);
    const dHead = ["Data", "Dia", "Matrícula", "Nome", "Obra", "Apontado (h)", "Espelho pago (h)", "Espelho na comparação (h)", "Diferença (h)", "Situação"];
    const dBody = dayList.map(({ v, d }) => [br(d.date), WD[new Date(d.date + "T12:00:00").getDay()], v.r.reg, v.r.name, workLabel(d.works), d.apontado, d.pago ?? "", d.pagoCmp ?? "", d.diff ?? "", daySituation(d)]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), "Colaboradores");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([dHead, ...dBody]), "Dias");
    XLSX.writeFile(wb, `Comparativo horas ${month}.xlsx`);
  }

  const dayCells = (d: CompareDay) => <>
    <TableCell className="text-right tabular-nums">{h(d.apontado)}</TableCell>
    <TableCell className={cn("text-right tabular-nums", d.fora && "text-muted-foreground")} title={d.pago !== null && d.pago !== d.pagoCmp ? `Espelho pago no dia: ${h(d.pago)} h (fora da diferença)` : undefined}>{d.pago === null ? "—" : h(d.fora ? d.pago : d.pagoCmp ?? 0)}</TableCell>
    <TableCell className={cn("text-right font-semibold tabular-nums", diffCls(d.diff))}>{d.diff === null ? "—" : signed(d.diff)}</TableCell>
    <TableCell className={cn("text-xs", d.fora && "text-muted-foreground")}>{daySituation(d)}</TableCell>
  </>;

  return <div className="space-y-5">
    <PageHeader title="Comparativo" description={tab === "folha" ? "Folha do mês (extrato mensal do Domínio) × mão de obra lançada nos serviços: custo real por hora de cada pessoa, horas pagas sem serviço e alertas." : "Horas apontadas nos RDOs × horas pagas no espelho de ponto. Diferença = espelho − apontado: positivo (laranja) o espelho pagou mais que o RDO; negativo (azul) o RDO passou do ponto."} />
    {role === "admin" && <div className="flex w-fit rounded-md border p-0.5">{(["horas", "folha"] as const).map((k) =>
      <button key={k} type="button" onClick={() => setTab(k)} className={cn("rounded px-3 py-1.5 text-sm", tab === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>{k === "horas" ? "Horas: RDO × espelho" : "Folha × sistema"}</button>)}</div>}
    {tab === "folha" && role === "admin" ? <>
      <div className="flex flex-col gap-1.5"><Label htmlFor="cmp-mf">Competência</Label><Input id="cmp-mf" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" /></div>
      <PayrollConference key={month} ym={month} />
    </> : <>
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5"><Label htmlFor="cmp-m">Ciclo</Label><Input id="cmp-m" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" /></div>
      <MultiFilter title="Obra" allLabel="Todas" options={workOptions} values={works} onChange={setWorks} searchable noun="obras" />
      <div className="flex min-w-48 flex-1 flex-col gap-1.5"><Label htmlFor="cmp-q">Colaborador</Label><Input id="cmp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou matrícula" /></div>
      <div className="flex flex-col gap-1.5"><Label>Ver por</Label>
        <div className="flex rounded-md border p-0.5">{(["pessoas", "dias"] as const).map((k) =>
          <button key={k} type="button" onClick={() => setView(k)} className={cn("rounded px-3 py-1.5 text-sm", view === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>{k === "pessoas" ? "Colaborador" : "Dia"}</button>)}</div>
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm"><Switch checked={onlyDiff} onCheckedChange={setOnlyDiff} />Só com diferença</label>
      <Button variant="outline" onClick={exportXlsx} disabled={!shown.length}><Download className="h-4 w-4" />Exportar</Button>
    </div>
    <p className="-mt-3 text-sm text-muted-foreground">{MONTHS[m! - 1]}/{y}{cmp.data && `: ${br(cmp.data.period.start)} a ${br(cmp.data.period.end)}`}{works.length ? ` · ${works.length === 1 ? workOptions.find((o) => o.value === works[0])?.label ?? "" : `${works.length} obras`}` : ""}</p>

    {cmp.error && <div role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{(cmp.error as Error).message}</div>}
    {cmp.isLoading && <p className="text-sm text-muted-foreground">Calculando as horas apontadas…</p>}

    {tot && <div className="grid gap-3 md:grid-cols-3">
      <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Apontado (RDO)</p><p className="font-display text-3xl font-semibold tabular-nums">{h(tot.a)} h</p>
        <p className="mt-1 text-xs text-muted-foreground">Horas dos RDOs; escalado sem RDO conta a jornada{tot.people ? ` · ${tot.people} colaboradores` : ""}</p></div>
      <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Espelho de ponto</p><p className="font-display text-3xl font-semibold tabular-nums">{tot.p === null ? "—" : `${h(tot.p)} h`}</p>
        <p className="mt-1 text-xs text-muted-foreground">{tot.p === null ? "Espelho do ciclo não importado" : tot.paid !== null ? `Horas pagas que entram na comparação (total pago ${h(tot.paid)} h)` : "Horas pagas nos dias dessas obras"}</p></div>
      <div className="rounded-xl border bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Diferença (espelho − apontado)</p>
        <p className={cn("font-display text-3xl font-semibold tabular-nums", diffCls(tot.p === null ? null : tot.p - tot.a))}>{tot.p === null ? "—" : `${signed(tot.p - tot.a)} h`}</p>
        <p className="mt-1 text-xs text-muted-foreground">{tot.p === null ? "" : tot.p - tot.a > 0 ? "O espelho pagou mais horas do que o apontado" : "O apontado passou das horas pagas"}</p></div>
    </div>}
    {fora?.pago && cmp.data?.hasDays && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
      <span className="font-medium text-foreground">Fora da diferença:</span>
      {FORA_LABELS.map((f) => <span key={f.key} title={f.hint}>{f.label} <b className="tabular-nums">{h(fora.fora[f.key])} h</b></span>)}
      <span className="text-amber-700 dark:text-amber-400" title="Dia útil com ponto sem escala nem RDO no HUB: entra na diferença">Dias soltos (na diferença) <b className="tabular-nums">{h(fora.soltos)} h</b></span>
    </div>}

    {cmp.data && view === "pessoas" && <div className="overflow-x-auto rounded-md border"><Table>
      <TableHeader><TableRow>
        <TableHead className="w-8" /><TableHead>Matrícula</TableHead><TableHead>Nome</TableHead><TableHead>{works.length ? "Obras no filtro" : "Obras"}</TableHead>
        <TableHead className="text-right">Apontado (h)</TableHead><TableHead className="text-right">Espelho (h)</TableHead><TableHead className="text-right">Diferença (h)</TableHead><TableHead className="text-right">Dias com dif.</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {shown.map((v) => {
          const isOpen = open.has(v.r.key);
          const days = v.days.filter((d) => !onlyDiff || isDiff(d.diff));
          return <Fragment key={v.r.key}>
            <TableRow className="cursor-pointer" onClick={() => toggle(v.r.key)}>
              <TableCell><ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} /></TableCell>
              <TableCell className="tabular-nums">{v.r.reg}</TableCell>
              <TableCell className="min-w-56 font-medium">{v.r.name}{!v.r.collaboratorId && <span className="ml-2 text-xs text-muted-foreground">(matrícula não cadastrada)</span>}
                <span className="ml-2 text-xs font-normal text-muted-foreground">{KIND_LABEL[v.r.kind ?? ""] ?? ""}</span></TableCell>
              <TableCell className="max-w-72 truncate text-xs text-muted-foreground" title={workLabel(v.works)}>{workLabel(v.works)}</TableCell>
              <TableCell className="text-right tabular-nums">{h(v.a)}</TableCell>
              <TableCell className="text-right tabular-nums">{v.p === null ? <span className="text-xs text-muted-foreground">sem espelho</span> : h(v.p)}</TableCell>
              <TableCell className={cn("text-right font-semibold tabular-nums", diffCls(v.diff))}>{v.diff === null ? "—" : signed(v.diff)}</TableCell>
              <TableCell className="text-right tabular-nums">{v.diffDays || "—"}</TableCell>
            </TableRow>
            {isOpen && <TableRow className="bg-muted/30 hover:bg-muted/30"><TableCell /><TableCell colSpan={7} className="py-2">
              {days.length ? <Table><TableHeader><TableRow>
                <TableHead>Dia</TableHead><TableHead>Obra</TableHead><TableHead className="text-right">Apontado</TableHead><TableHead className="text-right">Espelho</TableHead><TableHead className="text-right">Diferença</TableHead><TableHead>Situação</TableHead>
              </TableRow></TableHeader><TableBody>
                {days.map((d) => <TableRow key={d.date}>
                  <TableCell className="whitespace-nowrap tabular-nums">{dayLabel(d.date)}</TableCell>
                  <TableCell className="max-w-64 truncate text-xs" title={workLabel(d.works)}>{workLabel(d.works)}</TableCell>{dayCells(d)}
                </TableRow>)}
              </TableBody></Table> : <p className="text-xs text-muted-foreground">Nenhum dia com diferença{works.length ? " nas obras filtradas" : ""}.</p>}
            </TableCell></TableRow>}
          </Fragment>;
        })}
        {!shown.length && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">Nenhum colaborador encontrado</TableCell></TableRow>}
      </TableBody>
    </Table></div>}

    {cmp.data && view === "dias" && <div className="overflow-x-auto rounded-md border"><Table>
      <TableHeader><TableRow>
        <TableHead>Dia</TableHead><TableHead>Matrícula</TableHead><TableHead>Nome</TableHead><TableHead>Obra</TableHead>
        <TableHead className="text-right">Apontado (h)</TableHead><TableHead className="text-right">Espelho (h)</TableHead><TableHead className="text-right">Diferença (h)</TableHead><TableHead>Situação</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {dayList.slice(0, dayLimit).map(({ v, d }) => <TableRow key={`${v.r.key}|${d.date}`}>
          <TableCell className="whitespace-nowrap tabular-nums">{dayLabel(d.date)}</TableCell>
          <TableCell className="tabular-nums">{v.r.reg}</TableCell>
          <TableCell className="min-w-48 font-medium">{v.r.name}</TableCell>
          <TableCell className="max-w-64 truncate text-xs" title={workLabel(d.works)}>{workLabel(d.works)}</TableCell>{dayCells(d)}
        </TableRow>)}
        {dayList.length > dayLimit && <TableRow><TableCell colSpan={8} className="text-center"><Button variant="ghost" size="sm" onClick={() => setDayLimit((n) => n + 500)}>Mostrar mais ({dayList.length - dayLimit} dias)</Button></TableCell></TableRow>}
        {!dayList.length && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">Nenhum dia encontrado</TableCell></TableRow>}
      </TableBody>
    </Table></div>}

    <div className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
      <span className="font-medium">Espelhos do ciclo:</span>
      {(["efetivo", "intermitente"] as const).map((k) => { const s = status.data?.get(k); return <span key={k} className="text-muted-foreground">{KIND_LABEL[k]}s: {s ? `${s.n} (importado em ${new Date(s.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })})` : "não importado"}</span>; })}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={!!busy} onClick={importFromDrive}><RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />Reimportar da pasta</Button>
        <select aria-label="Tipo do PDF enviado" className="h-9 rounded-md border bg-background px-2 text-sm" value={uploadKind} onChange={(e) => setUploadKind(e.target.value as MirrorKind)} disabled={!!busy}>
          <option value="efetivo">Efetivos</option><option value="intermitente">Intermitentes</option>
        </select>
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => fileRef.current?.click()}><FileUp className="h-4 w-4" />Enviar PDF</Button>
        <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importUpload(f); }} />
      </div>
      {busy && <p className="w-full text-xs text-muted-foreground">{busy}</p>}
      {folha.on && <p className="w-full text-xs text-muted-foreground">Extrato da folha: {folha.busy ?? (folha.month ? `lido em ${new Date(folha.month.imported_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} (MO das obras pelo custo real pago)` : folha.files.isLoading ? "procurando na pasta do FOPAG…" : folha.file ? "na pasta, ainda não lido" : "ainda não está na pasta do FOPAG (MO das obras provisória: só folha e encargos do último extrato)")}</p>}
    </div>
    <p className="text-xs text-muted-foreground">Apontado: RDO do dia (pessoa em dois RDOs no mesmo dia: soma até a jornada, acima disso vale o maior); escalado e fora de RDO (a obra não fez RDO, ou fez sem ele) conta a jornada (9 h seg–qui, 8 h sex, 8 h no fim de semana); só conta 0 quem está ausente no RDO ou com folga, férias ou atestado no HUB. Espelho: horas normais + extras + HE feriado do dia. Ficam fora da diferença: abonos sem ponto batido (o apontado do dia também sai, salvo presença no RDO; abono com ponto batido é dia trabalhado e compara); diferença de até 10 min na entrada, na saída e no almoço (30 min no dia, Tolerância); e o ponto batido sem escala, sem RDO e sem ausência no HUB quando a pessoa estava num quadro da Programação (treinamento etc.), é motorista, o dia é feriado ou fim de semana, ou é antes da primeira escala dela no ciclo (Integração). Turno da noite: saída depois da meia-noite soma 24 h. Dia útil com ponto sem nada no HUB (dia solto) entra na diferença, em "Sem obra". Com obra escolhida, os totais somam só os dias daquela obra.</p>
    </>}
  </div>;
}
