import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileDown, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/lib/scheduling";
import { deliverRdoFile } from "@/lib/rdo-download";
import { maxPhotos, periodLabel, pickPhotos, previousWeek, type ReportData, type ReportKind, type ReportText } from "@/lib/work-report";
import { generateWorkReport } from "@/lib/work-report.functions";
import { loadPhotos, workReportFile, type LoadedPhoto } from "@/lib/work-report-client";

type Result = { data: ReportData; text: ReportText; photos: LoadedPhoto[]; missing: number };

/** RDO › Relatórios: resumo semanal (por cliente ou serviço) e entrega de obra, em PDF para o cliente, com as fotos dos RDOs. */
export function WorkReportTab({ clients, reportId }: { clients: [string, string][]; reportId?: string | undefined }) {
  const week = previousWeek(todayISO());
  const [kind, setKind] = useState<ReportKind>("semanal");
  const [clientId, setClientId] = useState("");
  const [workId, setWorkId] = useState("all");
  const [from, setFrom] = useState(week.from);
  const [to, setTo] = useState(week.to);
  const [result, setResult] = useState<Result | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const reset = () => { setResult(null); setOff(new Set()); };

  // Obra concluída também entra (a entrega é gerada depois de encerrar).
  const works = useQuery({
    queryKey: ["work-report-works", clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data, error } = await supabase.from("works").select("id, name").eq("client_id", clientId).eq("is_stock", false).order("name");
      if (error) throw error;
      return data;
    },
  });
  const gen = useMutation({
    mutationFn: async (): Promise<Result> => {
      const r = await generateWorkReport({ data: { kind, clientId, workId: workId === "all" ? null : workId, from: kind === "semanal" ? from : null, to: kind === "semanal" ? to : null } });
      const picks = pickPhotos(r.data.rdos, r.text, maxPhotos(kind));
      const photos = await loadPhotos(picks);
      return { ...r, photos, missing: picks.length - photos.length };
    },
    onSuccess: (r) => { setOff(new Set()); setResult(r); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Gerados sozinhos: semanal na segunda e entrega quando a obra chega a 100% (work_reports, 0389).
  const auto = useQuery({
    queryKey: ["work-reports"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("work_reports").select("id, kind, period_from, period_to, status, error, created_at, clients(name), works(name)")
        .neq("status", "sem_rdo").order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data as { id: string; kind: ReportKind; period_from: string | null; period_to: string | null; status: string; error: string | null; clients: { name: string } | null; works: { name: string } | null }[];
    },
  });
  const open = useMutation({
    mutationFn: async (id: string): Promise<Result> => {
      const { data: r, error } = await (supabase as any).from("work_reports").select("data, text").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!r?.data || !r.text) throw new Error("Esse relatório ainda não está pronto");
      const picks = pickPhotos(r.data.rdos, r.text, maxPhotos(r.data.kind)), photos = await loadPhotos(picks);
      return { data: r.data, text: r.text, photos, missing: picks.length - photos.length };
    },
    onSuccess: (r) => { setOff(new Set()); setResult(r); },
    onError: (e: Error) => toast.error(e.message),
  });
  const openReport = open.mutate;
  useEffect(() => { if (reportId) openReport(reportId); }, [reportId, openReport]);
  const chosen = useMemo(() => (result?.photos ?? []).filter((p) => !off.has(p.path)), [result, off]);

  async function download() {
    if (!result) return;
    setBusy(true);
    try { await deliverRdoFile(await workReportFile(result.data, result.text, chosen)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF. Tente novamente."); }
    finally { setBusy(false); }
  }
  const ready = !!clientId && (kind === "entrega" ? workId !== "all" : !!from && !!to && from <= to);

  return (
    <div className="space-y-4">
      <fieldset disabled={gen.isPending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <Label htmlFor="report-kind">Relatório</Label>
          <Select value={kind} onValueChange={(v) => { setKind(v as ReportKind); reset(); }}>
            <SelectTrigger id="report-kind"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="semanal">Resumo semanal</SelectItem>
              <SelectItem value="entrega">Entrega de obra</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1">
          <Label htmlFor="report-client">Cliente</Label>
          <Select value={clientId} onValueChange={(v) => { setClientId(v); setWorkId("all"); reset(); }}>
            <SelectTrigger id="report-client"><SelectValue placeholder="Selecione o cliente" /></SelectTrigger>
            <SelectContent>{clients.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1 sm:col-span-2">
          <Label htmlFor="report-work">Serviço</Label>
          <Select value={kind === "entrega" && workId === "all" ? "" : workId} onValueChange={(v) => { setWorkId(v); reset(); }} disabled={!clientId}>
            <SelectTrigger id="report-work" className="w-full min-w-0"><SelectValue placeholder="Selecione o serviço" /></SelectTrigger>
            <SelectContent>
              {kind === "semanal" && <SelectItem value="all">Todos os serviços do cliente</SelectItem>}
              {(works.data ?? []).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {kind === "semanal" && (
          <>
            <div className="space-y-1"><Label htmlFor="report-from">De</Label><Input id="report-from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} /></div>
            <div className="space-y-1"><Label htmlFor="report-to">Até</Label><Input id="report-to" type="date" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} /></div>
          </>
        )}
      </fieldset>
      <Button className="w-full sm:w-auto" disabled={!ready || gen.isPending} onClick={() => { reset(); gen.mutate(); }}>
        {gen.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {gen.isPending ? "Lendo os RDOs e as fotos..." : result ? "Gerar de novo" : "Gerar relatório"}
      </Button>

      {open.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Abrindo o relatório e as fotos...</p>}
      {result && (
        <div className="panel space-y-4 p-4">
          <p className="font-medium">{result.data.kind === "semanal" ? "Resumo semanal" : "Entrega de obra"} · {result.data.client} · {periodLabel(result.data.from, result.data.to)}</p>
          {(result.text.conferir.length > 0 || result.missing > 0) && (
            <div className="space-y-1 border-l-2 border-amber-500 pl-3 text-sm">
              <p className="font-medium">Confira antes de enviar (não sai no PDF)</p>
              <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                {result.text.conferir.map((c) => <li key={c}>{c}</li>)}
                {result.missing > 0 && <li>{result.missing} foto(s) não puderam ser abertas e ficaram de fora.</li>}
              </ul>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="report-summary">Resumo</Label>
            <Textarea id="report-summary" rows={4} value={result.text.resumo} onChange={(e) => setResult({ ...result, text: { ...result.text, resumo: e.target.value } })} />
          </div>
          {result.text.analise.map((a, i) => (
            <div key={i} className="space-y-1">
              <Label htmlFor={`report-insight-${i}`}>{a.titulo || "Análise"}</Label>
              <Textarea id={`report-insight-${i}`} rows={2} value={a.texto}
                onChange={(e) => setResult({ ...result, text: { ...result.text, analise: result.text.analise.map((x, k) => (k === i ? { ...x, texto: e.target.value } : x)) } })} />
            </div>
          ))}
          <div className="space-y-2">
            <p className="text-sm font-medium">Fotos ({chosen.length} de {result.photos.length})</p>
            {!result.photos.length && <p className="text-sm text-muted-foreground">Os RDOs desse período não têm fotos.</p>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {result.photos.map((p) => (
                <label key={p.path} className="cursor-pointer space-y-1 text-xs">
                  <img src={p.data} alt={p.caption} className={`aspect-[4/3] w-full rounded object-contain bg-muted ${off.has(p.path) ? "opacity-30" : ""}`} />
                  <span className="flex items-start gap-2">
                    <Checkbox checked={!off.has(p.path)} onCheckedChange={(v) => setOff((s) => { const n = new Set(s); if (v) n.delete(p.path); else n.add(p.path); return n; })} />
                    <span className="min-w-0 text-muted-foreground">{p.caption}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <Button disabled={busy} onClick={() => void download()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} Baixar PDF
          </Button>
        </div>
      )}

      {!!auto.data?.length && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Gerados automaticamente</p>
          <ul className="divide-y rounded border">
            {auto.data.map((r) => (
              <li key={r.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{r.kind === "semanal" ? "Resumo semanal" : "Entrega de obra"} · {r.clients?.name ?? "—"}</p>
                  <p className="text-xs text-muted-foreground">{r.kind === "semanal" && r.period_from && r.period_to ? periodLabel(r.period_from, r.period_to) : r.works?.name}</p>
                  {r.status === "erro" && <p className="text-xs text-destructive">Não foi gerado: {r.error}</p>}
                </div>
                {r.status === "pronto"
                  ? <Button size="sm" variant="outline" disabled={open.isPending} onClick={() => { reset(); openReport(r.id); }}>Abrir</Button>
                  : r.status === "pendente" && <span className="text-xs text-muted-foreground">Na fila</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
