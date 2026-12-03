import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadHoursCompare, compareTotals, foraTotal, FORA_LABELS, type CompareRow } from "@/lib/hours-compare";
import { readMirrorPdf, type MirrorKind, type MirrorPerson } from "@/lib/timesheet-mirror";
import { downloadMirrorFile, listMirrorFiles } from "@/lib/timesheet-mirror.functions";
import { cn } from "@/lib/utils";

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

function ComparativoPage() {
  const [month, setMonth] = useState(defaultMonth);
  const [q, setQ] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);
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
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => (!onlyDiff || r.diff === null || Math.abs(r.diff) >= 0.05) && (!t || `${r.reg} ${r.name}`.toLowerCase().includes(t)))
      .sort((a, b) => (b.diff === null ? -1 : Math.abs(b.diff)) - (a.diff === null ? -1 : Math.abs(a.diff)) || a.name.localeCompare(b.name, "pt-BR"));
  }, [rows, q, onlyDiff]);
  const tot = cmp.data ? compareTotals(rows, cmp.data.hasMirror) : null;
  const [y, m] = month.split("-").map(Number);

  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const head = ["Matrícula", "Nome", "Tipo", "Início", "Fim", "Espelho total pago", ...FORA_LABELS.map((f) => `Fora: ${f.label}`), "Dias soltos (na diferença)", "Apontado normais", "Apontado HE 60%", "Apontado HE 100%", "Apontado total", "Espelho comparável normais", "Espelho comparável HE 60%", "Espelho comparável HE 100%", "Espelho comparável total", "Diferença RDO (comparável − apontado)"];
    const body = shown.map((r) => [r.reg, r.name, KIND_LABEL[r.kind ?? ""] ?? "", br(r.start), br(r.end), r.pagoTotal ?? "", ...FORA_LABELS.map((f) => (r.pago ? r.fora[f.key] : "")), r.pago ? r.soltos : "", r.apontado.normal, r.apontado.he60, r.apontado.he100, r.apontado.total,
      r.pago?.normal ?? "", r.pago?.he60 ?? "", r.pago?.he100 ?? "", r.pago?.total ?? "", r.diff ?? ""]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), "Comparativo");
    XLSX.writeFile(wb, `Comparativo horas ${month}.xlsx`);
  }

  const Split = ({ s, strong }: { s: CompareRow["apontado"] | null; strong?: boolean }) => s
    ? <><TableCell className="text-right tabular-nums">{h(s.normal)}</TableCell><TableCell className="text-right tabular-nums">{h(s.he60)}</TableCell><TableCell className="text-right tabular-nums">{h(s.he100)}</TableCell><TableCell className={cn("text-right tabular-nums", strong && "font-semibold")}>{h(s.total)}</TableCell></>
    : <TableCell colSpan={4} className="text-center text-xs text-muted-foreground">sem espelho</TableCell>;

  return <div className="space-y-5">
    <PageHeader title="Comparativo" description="Horas apontadas (RDO; escalado sem RDO = jornada) × horas pagas no espelho de ponto, por colaborador, no período de cada espelho. Abonos, treinamento, feriado, fim de semana e motorista sem escala nem RDO ficam fora da diferença; dias soltos entram." />
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5"><Label htmlFor="cmp-m">Ciclo</Label><Input id="cmp-m" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" /></div>
      <p className="pb-2 text-sm text-muted-foreground">{MONTHS[m! - 1]}/{y}{cmp.data && `: ${br(cmp.data.period.start)} a ${br(cmp.data.period.end)}`}</p>
      <div className="flex min-w-48 flex-1 flex-col gap-1.5"><Label htmlFor="cmp-q">Nome ou matrícula</Label><Input id="cmp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar" /></div>
      <label className="flex items-center gap-2 pb-2 text-sm"><Switch checked={onlyDiff} onCheckedChange={setOnlyDiff} />Só com diferença</label>
      <Button variant="outline" onClick={exportXlsx} disabled={!shown.length}><Download className="h-4 w-4" />Exportar</Button>
    </div>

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
    </div>

    {cmp.error && <div role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{(cmp.error as Error).message}</div>}
    {cmp.isLoading && <p className="text-sm text-muted-foreground">Calculando as horas apontadas…</p>}
    {tot && <div className="space-y-2">
      {tot.pago && <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {FORA_LABELS.map((f) => <div key={f.key} title={f.hint} className="rounded-xl border border-dashed p-3"><p className="text-xs text-muted-foreground">{f.label} <span className="opacity-70">(fora)</span></p><p className="font-display text-xl font-semibold tabular-nums text-muted-foreground">{h(tot.fora[f.key])} h</p></div>)}
        <div title="Ponto batido em dia útil sem escala nem RDO no HUB. Entra na diferença" className="rounded-xl border border-amber-500/40 p-3"><p className="text-xs text-amber-700 dark:text-amber-400">Dias soltos (na diferença)</p><p className="font-display text-xl font-semibold tabular-nums">{h(tot.soltos)} h</p></div>
      </div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {[["Espelho (total)", tot.pagoTotal !== null ? `${h(tot.pagoTotal)} h` : "—", "Normais + HE 60% + HE 100% pagos"],
        ["Espelho comparável", tot.pago ? `${h(tot.pago.total)} h` : "—", `Espelho sem o que fica fora (${tot.pago ? h(foraTotal(tot.fora)) : 0} h); inclui os dias soltos`],
        ["Apontado", `${h(tot.apontado.total)} h`, "RDO; escalado sem RDO = jornada do dia"],
        ["Diferença RDO", tot.pago ? `${signed(tot.pago.total - tot.apontado.total)} h` : "—", "Espelho comparável − apontado"]].map(([l, v, t]) =>
        <div key={l} title={t} className={cn("rounded-xl border p-3", l === "Diferença RDO" && "bg-muted/40")}><p className="text-xs text-muted-foreground">{l}</p><p className="font-display text-xl font-semibold tabular-nums">{v}</p></div>)}
      </div>
    </div>}

    {cmp.data && <div className="overflow-x-auto"><Table>
      <TableHeader>
        <TableRow><TableHead colSpan={4} /><TableHead colSpan={3} className="text-center">Espelho, detalhe (h)</TableHead><TableHead colSpan={4} className="text-center">Apontado (h)</TableHead><TableHead colSpan={4} className="text-center">Espelho comparável (h)</TableHead><TableHead /></TableRow>
        <TableRow>{["Matrícula", "Nome", "Tipo", "Período", "Total pago", "Fora", "Dias soltos", "Normais", "HE 60%", "HE 100%", "Total", "Normais", "HE 60%", "HE 100%", "Total", "Diferença RDO"].map((t, i) => <TableHead key={i} className={i >= 4 ? "text-right" : ""}>{t}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((r) => <TableRow key={r.key}>
          <TableCell className="tabular-nums">{r.reg}</TableCell>
          <TableCell className="min-w-56 font-medium">{r.name}{!r.collaboratorId && <span className="ml-2 text-xs text-muted-foreground">(matrícula não cadastrada)</span>}</TableCell>
          <TableCell className="text-xs text-muted-foreground">{KIND_LABEL[r.kind ?? ""] ?? "—"}</TableCell>
          <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{br(r.start).slice(0, 5)} a {br(r.end).slice(0, 5)}</TableCell>
          {r.pago ? <>
            <TableCell className="text-right tabular-nums text-muted-foreground">{h(r.pagoTotal ?? 0)}</TableCell>
            {(() => { const ft = foraTotal(r.fora); return <TableCell className="text-right tabular-nums text-muted-foreground" title={ft ? FORA_LABELS.filter((f) => r.fora[f.key]).map((f) => `${f.label}: ${h(r.fora[f.key])} h`).join("\n") : undefined}>{ft ? h(ft) : "—"}</TableCell>; })()}
            <TableCell className={cn("text-right tabular-nums", r.soltos ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")} title={r.soltosDays ? `${r.soltosDays} dia(s) útil(eis) com ponto sem escala nem RDO no HUB (na diferença)` : undefined}>{r.soltos ? h(r.soltos) : "—"}</TableCell>
          </> : <TableCell colSpan={3} />}
          <Split s={r.apontado} strong /><Split s={r.pago} strong />
          <TableCell className={cn("text-right font-semibold tabular-nums", r.diff !== null && r.diff > 0.05 && "text-amber-600 dark:text-amber-400", r.diff !== null && r.diff < -0.05 && "text-sky-600 dark:text-sky-400")}>{r.diff === null ? "—" : signed(r.diff)}</TableCell>
        </TableRow>)}
        {!shown.length && <TableRow><TableCell colSpan={16} className="py-10 text-center text-muted-foreground">Nenhum colaborador encontrado</TableCell></TableRow>}
      </TableBody>
    </Table></div>}
    <p className="text-xs text-muted-foreground">Ficam fora da diferença (coluna Fora; passe o mouse para ver o motivo): abonos (dias pagos sem trabalho) e o ponto batido sem escala, sem RDO e sem ausência no HUB quando a pessoa estava num quadro da Programação (treinamento etc.), é motorista, ou o dia é feriado ou fim de semana. Dias soltos (dia útil com ponto sem escala nem RDO) entram na diferença. Diferença RDO = espelho comparável − apontado: positivo (laranja) pagamos mais horas do que o apontado; negativo (azul) o apontado passou do ponto. Apontado: RDO do dia (pessoa em dois RDOs no mesmo dia: soma até a jornada, acima disso vale o maior); escalado sem RDO conta a jornada (9 h seg–qui, 8 h sex, 8 h no fim de semana); folga, férias e atestado não contam. Dia útil até a jornada é normal, o excedente HE 60%; sábado HE 60%; domingo e feriado HE 100%.</p>
  </div>;
}
