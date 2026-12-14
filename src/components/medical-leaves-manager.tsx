// Ausências › Atestados: layout da planilha Controle_Atestados do RH + sincronização da pasta do RH.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, ExternalLink, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAccess } from "@/hooks/use-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateBR } from "@/lib/scheduling";
import { fetchAll } from "@/lib/fetch-all";
import { invalidateScheduleDay } from "@/lib/invalidate-day";
import { findDateConflicts } from "@/lib/date-conflicts";
import { addDays, cidDescription, daysBetween, normCid, normName } from "@/lib/medical-leaves";
import { syncMedicalLeaves } from "@/lib/medical-leaves.functions";

type Row = { id: string; collaborator_id: string; start_date: string; end_date: string; cid: string | null; cid_description: string | null; source: string; document_url: string | null; file_path: string | null; notes: string | null };
const today = () => new Date().toISOString().slice(0, 10);
const SOURCE: Record<string, string> = { manual: "Manual", planilha: "Planilha", pasta: "Pasta" };
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export function MedicalLeavesManager() {
  const { canWrite: roleWrite } = useCurrentUser();
  const { canAccess } = useAccess();
  const canWrite = roleWrite || canAccess("/ausencias");
  const qc = useQueryClient();
  const sync = useServerFn(syncMedicalLeaves);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [fq, setFq] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [person, setPerson] = useState("");
  const [start, setStart] = useState(today());
  const [days, setDays] = useState("1");
  const [cid, setCid] = useState("");
  const [cidDesc, setCidDesc] = useState("");
  const [notes, setNotes] = useState("");
  const [syncIds, setSyncIds] = useState<string[]>([]);

  const people = useQuery({ queryKey: ["collaborators-min", "active"] /* mesma chave com dados diferentes misturava o cache (14/12) */, queryFn: async () => {
    const { data, error } = await supabase.from("collaborators").select("id, full_name").eq("status", "active").order("full_name");
    if (error) throw error; return data;
  } });
  const allNames = useQuery({ queryKey: ["collaborators-names-all"], queryFn: async () => {
    const { data, error } = await supabase.from("collaborators").select("id, full_name").limit(5000);
    if (error) throw error; return new Map(data.map((p) => [p.id, p.full_name]));
  } });
  const cids = useQuery({ queryKey: ["cid-codes"], staleTime: 3600_000, queryFn: async () => (await fetchAll<{ code: string; description: string }>((a, b) =>
    supabase.from("cid_codes").select("code, description").order("code").range(a, b) as never)) });
  const cidMap = useMemo(() => new Map((cids.data ?? []).map((c) => [normCid(c.code), c.description])), [cids.data]);
  const rows = useQuery({ queryKey: ["medical_leaves"], queryFn: async () => (await fetchAll<Row>((a, b) =>
    supabase.from("medical_leaves").select("*").order("start_date", { ascending: false }).order("id").range(a, b) as never)) });
  const lastRun = useQuery({ queryKey: ["medical-leave-sync-runs"], queryFn: async () => {
    const { data, error } = await supabase.from("medical_leave_sync_runs").select("*").order("started_at", { ascending: false }).order("id").limit(10);
    if (error) throw error;
    return data ?? [];
  }, refetchInterval: (q) => syncIds.length || q.state.data?.some(r => !r.finished_at && Date.now() - Date.parse(r.started_at) < 600_000) ? 3000 : 30_000 });
  const running = lastRun.data?.some(r => !r.finished_at && Date.now() - Date.parse(r.started_at) < 600_000) ?? false;
  const syncFiles = useQuery({ queryKey: ["medical-leave-sync-files"], queryFn: () => fetchAll((a,b) =>
    supabase.from("medical_leave_sync_files").select("drive_item_id,name,folder,status,last_error,suggested_name,attempts,needs_review,updated_at").order("drive_item_id").range(a,b)), refetchInterval: running || syncIds.length ? 3000 : 30_000 });
  const activeBefore = useRef(false);
  const finishedSeen = useRef("");
  useEffect(() => {
    if (syncIds.length && syncIds.every(id => { const r = lastRun.data?.find(r => r.id === id); return r && (r.finished_at || Date.now() - Date.parse(r.started_at) >= 600_000); })) setSyncIds([]);
    const finished = (lastRun.data ?? []).filter(r => r.finished_at).map(r => `${r.id}:${r.finished_at}`).join("|");
    if (finishedSeen.current && finished !== finishedSeen.current || activeBefore.current && !running) {
      void qc.invalidateQueries({ queryKey: ["medical_leaves"] });
      void qc.invalidateQueries({ queryKey: ["medical-leave-sync-files"] });
      invalidateScheduleDay(qc);
    }
    finishedSeen.current = finished;
    activeBefore.current = running;
  }, [lastRun.data, running, syncIds, qc]);

  const shown = (rows.data ?? []).filter((r) => (!month || r.start_date.slice(0, 7) === month)
    && (!fq.trim() || normName(allNames.data?.get(r.collaborator_id)).includes(normName(fq))));

  const runSync = useMutation({
    mutationFn: () => sync(),
    onSuccess: (res) => {
      setSyncIds(res.runIds);
      if (!res.started) toast.info("Já existe uma sincronização em andamento.");
      else if (res.failed) toast.error("A sincronização falhou; veja o histórico de execuções.");
      else toast.success(`Sincronização concluída: ${res.processed} lido(s), ${res.created} lançado(s), ${res.renamed} renomeado(s)${res.pending ? `, ${res.pending} para a próxima` : ""}.`);
      qc.invalidateQueries({ queryKey: ["medical_leaves"] });
      qc.invalidateQueries({ queryKey: ["medical-leave-sync-runs"] });
    },
    onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["medical-leave-sync-runs"] }); },
  });

  const reset = () => { setPerson(""); setStart(today()); setDays("1"); setCid(""); setCidDesc(""); setNotes(""); };
  const startEdit = (r: Row) => { setEditingId(r.id); setPerson(r.collaborator_id); setStart(r.start_date); setDays(String(daysBetween(r.start_date, r.end_date))); setCid(r.cid ?? ""); setCidDesc(r.cid_description ?? ""); setNotes(r.notes ?? ""); setOpen(true); };
  const onCid = (v: string) => { setCid(v); const d = cidDescription(v, cidMap); if (d) setCidDesc(d); };

  const save = useMutation({
    mutationFn: async () => {
      if (!person) throw new Error("Selecione o colaborador");
      const n = Math.round(Number(days));
      if (!Number.isFinite(n) || n < 1) throw new Error("Quantidade de dias inválida");
      const end = addDays(start, n - 1);
      const conflicts = await findDateConflicts(person, start, end, editingId ? { table: "medical_leaves", id: editingId } : undefined);
      if (conflicts.length && !window.confirm(`ALERTA: o colaborador já tem algo marcado nessa data:\n\n• ${conflicts.join("\n• ")}\n\nDeseja salvar mesmo assim?`)) throw new Error("Lançamento cancelado por conflito de datas");
      const payload = { collaborator_id: person, start_date: start, end_date: end, cid: cid.trim().toUpperCase() || null, cid_description: cidDesc.trim() || null, notes: notes.trim() || null };
      const { error } = editingId ? await supabase.from("medical_leaves").update(payload).eq("id", editingId) : await supabase.from("medical_leaves").insert({ ...payload, source: "manual" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(editingId ? "Registro atualizado." : "Registro salvo."); setOpen(false); reset(); setEditingId(null); qc.invalidateQueries({ queryKey: ["medical_leaves"] }); invalidateScheduleDay(qc); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("medical_leaves").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Registro removido."); qc.invalidateQueries({ queryKey: ["medical_leaves"] }); invalidateScheduleDay(qc); },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportXlsx = async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const list = (rows.data ?? []).filter((r) => (!month || r.start_date.slice(0, 7) === month) && (!fq.trim() || normName(allNames.data?.get(r.collaborator_id)).includes(normName(fq))));
    const byMonth = new Map<string, Row[]>();
    for (const r of [...list].sort((a, b) => a.start_date.localeCompare(b.start_date))) { const k = r.start_date.slice(0, 7); byMonth.set(k, [...(byMonth.get(k) ?? []), r]); }
    for (const [ym, rs] of [...byMonth].sort()) {
      const [y, m] = ym.split("-");
      const ws = XLSX.utils.aoa_to_sheet([["Nome", "Dia", "CID", "Descrição CID", "Quantidade de Dias"],
        ...rs.map((r) => [allNames.data?.get(r.collaborator_id) ?? "", formatDateBR(r.start_date), r.cid ?? "", r.cid_description ?? "", daysBetween(r.start_date, r.end_date)])]);
      ws["!cols"] = [{ wch: 40 }, { wch: 12 }, { wch: 10 }, { wch: 50 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, ws, `${MONTHS[Number(m) - 1]} ${y}`.slice(0, 31));
    }
    if (!byMonth.size) { toast.error("Nenhum atestado para exportar."); return; }
    XLSX.writeFile(wb, `Controle_Atestados${month ? ` ${month.slice(5)}-${month.slice(0, 4)}` : ""}.xlsx`);
  };

  const run = lastRun.data?.find(r => !r.finished_at) ?? [...(lastRun.data ?? [])].sort((a,b) => (b.finished_at ?? b.started_at).localeCompare(a.finished_at ?? a.started_at))[0];
  const runErrors = (run?.errors ?? []) as { file: string; error: string }[];

  return (
    <div className="space-y-4">
      <PageHeader title="Atestados" description="Atestados médicos no layout do controle do RH, sincronizados todo dia com a pasta de atestados."
        actions={<div className="flex flex-wrap gap-2">
          {canAccess("/ausencias") && <Button size="sm" variant="outline" disabled={runSync.isPending || running || syncIds.length > 0} onClick={() => runSync.mutate()}><RefreshCw className={`h-4 w-4 ${runSync.isPending || running ? "animate-spin" : ""}`} /> {runSync.isPending || running || syncIds.length ? "Sincronizando…" : "Sincronizar agora"}</Button>}
          <Button size="sm" variant="outline" onClick={exportXlsx}><Download className="h-4 w-4" /> Exportar</Button>
          {canWrite && <Button size="sm" onClick={() => { reset(); setEditingId(null); setOpen(true); }}><Plus className="h-4 w-4" /> Lançar atestado</Button>}
        </div>} />

      {run && (
        <div className="panel p-3 text-sm">
          <div>Última sincronização: <b>{new Date(run.started_at).toLocaleString("pt-BR")}</b>{!run.finished_at && (running ? " (em andamento)" : " (interrompida — pode tentar novamente)")} · {run.processed} lido(s) · {run.created} criado(s) · {run.renamed} renomeado(s) · {run.pending} pendente(s) · {runErrors.length} aviso(s)</div>
          {runErrors.length > 0 && <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-xs text-destructive">{runErrors.map((e, i) => <li key={i}><b>{e.file}</b>: {e.error}</li>)}</ul>}
        </div>
      )}
      {(syncFiles.data ?? []).some(f => f.status !== "done" || f.last_error) && <details className="border-b pb-3 text-sm">
        <summary className="cursor-pointer font-medium">Arquivos pendentes e avisos ({(syncFiles.data ?? []).filter(f => f.status !== "done" || f.last_error).length})</summary>
        <div className="mt-2 max-h-64 overflow-auto"><Table><TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Pasta</TableHead><TableHead>Situação</TableHead><TableHead>Tentativas no dia da leitura</TableHead><TableHead>Aviso</TableHead><TableHead>Nome sugerido</TableHead></TableRow></TableHeader><TableBody>
          {(syncFiles.data ?? []).filter(f => f.status !== "done" || f.last_error).map(f => <TableRow key={f.drive_item_id}><TableCell>{f.name}</TableCell><TableCell className="max-w-48 truncate" title={f.folder}>{f.folder.match(/\/(\d{6})\//)?.[1] ?? f.folder}</TableCell><TableCell>{f.needs_review ? "Conferir leitura da IA" : ({pending:"Pendente",processing:"Lendo",done:"Importado",error:"Erro"}[f.status] ?? f.status)}</TableCell><TableCell>{f.attempts}/3</TableCell><TableCell className="min-w-64">{f.last_error ?? "—"}</TableCell><TableCell className="min-w-48">{f.suggested_name ?? "—"}</TableCell></TableRow>)}
        </TableBody></Table></div>
      </details>}

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="ml-q" className="block text-xs">Colaborador</Label>
          <div className="relative w-64"><Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input id="ml-q" className="pl-8" placeholder="Buscar pelo nome" value={fq} onChange={(e) => setFq(e.target.value)} /></div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ml-m" className="block text-xs">Mês</Label>
          <Input id="ml-m" type="month" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
        {month && <Button variant="ghost" size="sm" onClick={() => setMonth("")}>Todos os meses</Button>}
        <span className="ml-auto text-xs text-muted-foreground">{shown.length} de {(rows.data ?? []).length}</span>
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Nome</TableHead><TableHead>Dia</TableHead><TableHead>CID</TableHead><TableHead>Descrição CID</TableHead><TableHead>Quantidade de Dias</TableHead><TableHead>Origem</TableHead><TableHead>Arquivo</TableHead><TableHead className="w-16" />
          </TableRow></TableHeader>
          <TableBody>
            {rows.isLoading ? <TableRow><TableCell colSpan={8} className="text-sm text-muted-foreground">Carregando...</TableCell></TableRow>
              : shown.length === 0 ? <TableRow><TableCell colSpan={8} className="text-sm text-muted-foreground">Nenhum atestado neste filtro.</TableCell></TableRow>
              : shown.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{allNames.data?.get(r.collaborator_id) ?? "—"}</TableCell>
                  <TableCell>{formatDateBR(r.start_date)}</TableCell>
                  <TableCell>{r.cid || "—"}</TableCell>
                  <TableCell className="max-w-[280px] truncate" title={r.cid_description ?? ""}>{r.cid_description || "—"}</TableCell>
                  <TableCell>{daysBetween(r.start_date, r.end_date)}</TableCell>
                  <TableCell><Badge variant="secondary">{SOURCE[r.source] ?? r.source}</Badge></TableCell>
                  <TableCell>{r.document_url ? <a href={r.document_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs underline" title={r.file_path ?? ""}><ExternalLink className="h-3 w-3" /> Abrir</a> : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {canWrite && <Button variant="ghost" size="icon" aria-label="Editar registro" onClick={() => startEdit(r)}><Pencil className="h-4 w-4" /></Button>}
                    {canWrite && <Button variant="ghost" size="icon" aria-label="Remover registro" onClick={() => remove.mutate(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingId ? "Editar atestado" : "Lançar atestado"}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1">
              <Label>Colaborador *</Label>
              <Select value={person} onValueChange={setPerson}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>{(people.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Dia *</Label><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
              <div className="space-y-1"><Label>Quantidade de dias *</Label><Input type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} />
                <p className="text-xs text-muted-foreground">Até {Number(days) >= 1 ? formatDateBR(addDays(start, Math.round(Number(days)) - 1)) : "—"}</p></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
              <div className="space-y-1"><Label>CID</Label><Input list="cid-list" value={cid} onChange={(e) => onCid(e.target.value)} placeholder="Ex.: M54.5" />
                <datalist id="cid-list">{(cids.data ?? []).filter((c) => !cid || normCid(c.code).startsWith(normCid(cid))).slice(0, 50).map((c) => <option key={c.code} value={c.code}>{c.description}</option>)}</datalist></div>
              <div className="space-y-1"><Label>Descrição CID</Label><Input value={cidDesc} onChange={(e) => setCidDesc(e.target.value)} /></div>
            </div>
            <div className="space-y-1"><Label>Observações</Label><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending || !canWrite}>{save.isPending ? "Salvando..." : "Salvar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
