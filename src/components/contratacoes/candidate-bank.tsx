// Contratações › Banco de currículos (lista, filtros, detalhe, sincronização e sugestões para a vaga).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, ExternalLink, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DateRangePicker, type DayRange } from "@/components/date-range-picker";
import { MultiFilter } from "@/components/multi-filter";
import { fetchAll } from "@/lib/fetch-all";
import { normName } from "@/lib/medical-leaves";
import { familiesFrom, familyKey, rankCandidate, type FamilyScore } from "@/lib/candidates";
import { syncCandidates } from "@/lib/candidates.functions";
import type { Database } from "@/integrations/supabase/types";

type Cand = Database["public"]["Tables"]["candidates"]["Row"];
type AiInfo = { escolaridade?: string | null; cursos?: string[]; cnh?: string | null; experiencias?: { empresa?: string | null; cargo?: string | null; periodo?: string | null }[]; resumo?: string | null };
export const CAND_STATUS: Record<string, string> = { disponivel: "Disponível", contratado: "Contratado", descartado: "Descartado" };
const ORIGEM: Record<string, string> = { planilha: "Planilha", pasta: "Pasta", manual: "Manual" };
const br = (d: string | null) => d ? d.split("-").reverse().join("/") : "—";
const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const fams = (c: Cand) => (Array.isArray(c.familias) ? c.familias : []) as FamilyScore[];

export function useCandidates() {
  return useQuery({ queryKey: ["candidates"], queryFn: () => fetchAll<Cand>((a, b) => supabase.from("candidates").select("*").order("data_recebimento", { ascending: false, nullsFirst: false }).order("id").range(a, b) as never) });
}
export function useFamilies() {
  return useQuery({ queryKey: ["candidate-families"], staleTime: 3600_000, queryFn: async () => familiesFrom(((await supabase.from("positions").select("name").eq("active", true)).data ?? []).map(p => p.name)) });
}

export function CandidateBank() {
  const qc = useQueryClient();
  const sync = useServerFn(syncCandidates);
  const cands = useCandidates(); const families = useFamilies();
  const [range, setRange] = useState<DayRange | null>(null);
  const [fn, setFn] = useState<string[]>([]);
  const [city, setCity] = useState<string[]>([]);
  const [status, setStatus] = useState<string>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Cand | null>(null);
  const [showLog, setShowLog] = useState(false);
  const runs = useQuery({ queryKey: ["candidate-sync-runs"], queryFn: async () => (await supabase.from("candidate_sync_runs").select("*").order("started_at", { ascending: false }).limit(5)).data ?? [],
    refetchInterval: (qq) => qq.state.data?.some(r => !r.finished_at && Date.now() - Date.parse(r.started_at) < 600_000) ? 3000 : 60_000 });
  const running = runs.data?.some(r => !r.finished_at && Date.now() - Date.parse(r.started_at) < 600_000) ?? false;
  const files = useQuery({ queryKey: ["candidate-sync-files", running], queryFn: () => fetchAll((a, b) => supabase.from("candidate_sync_files").select("drive_item_id,name,status,last_error,suggested_name,attempts").order("drive_item_id").range(a, b)) });
  // "Sincronizar agora" segue lote após lote até zerar a fila (ou até um lote não avançar / a IA pausar).
  const [loop, setLoop] = useState(false);
  const runSync = useMutation({ mutationFn: () => sync(), onSuccess: (r) => { if (!loop) toast[r.started ? "success" : "info"](r.started ? "Sincronização iniciada; continua até zerar os pendentes." : "Já existe uma sincronização em andamento; acompanhando."); setLoop(true); void qc.invalidateQueries({ queryKey: ["candidate-sync-runs"] }); }, onError: (e: Error) => { setLoop(false); toast.error(e.message); } });
  const [wasRunning, setWasRunning] = useState(false);
  if (wasRunning !== running) { setWasRunning(running); if (!running) { void qc.invalidateQueries({ queryKey: ["candidates"] }); void qc.invalidateQueries({ queryKey: ["candidate-sync-files"] }); } }
  useEffect(() => {
    if (!loop || running || runSync.isPending || !runs.data?.[0]?.finished_at) return;
    const lr = runs.data[0];
    if (!lr.pending) { setLoop(false); toast.success("Currículos pendentes zerados."); return; }
    if (!lr.processed) { setLoop(false); toast.info("O último lote não avançou; confira os avisos."); return; }
    const t = setTimeout(() => runSync.mutate(), 1500); return () => clearTimeout(t);
  }, [loop, running, runs.data, runSync]);

  const cities = useMemo(() => [...new Set((cands.data ?? []).map(c => (c.cidade ?? "").trim().toUpperCase()).filter(Boolean))].sort(), [cands.data]);
  const shown = useMemo(() => {
    const qn = normName(q), qd = q.replace(/\D/g, ""); const fk = new Set(fn.map(familyKey));
    return (cands.data ?? []).filter(c => (!range || (c.data_recebimento && c.data_recebimento >= range.from && c.data_recebimento <= range.to))
      && (status === "all" || c.status === status)
      && (!city.length || city.includes((c.cidade ?? "").trim().toUpperCase()))
      && (!fk.size || [c.familia_primaria, c.familia_secundaria, ...fams(c).map(f => f.family)].some(f => fk.has(familyKey(f))))
      && (!q.trim() || normName(c.nome).includes(qn) || (qd.length >= 4 && `${c.contato_principal ?? ""}${c.contato_secundario ?? ""}`.replace(/\D/g, "").includes(qd))));
  }, [cands.data, range, fn, city, status, q]);
  const last = runs.data?.[0];
  const fileProblems = (files.data ?? []).filter(f => f.status === "error" || f.suggested_name);
  const pendingFiles = running && last ? (last.pending ?? 0) : (files.data ?? []).filter(f => !["done", "skipped"].includes(f.status) && (f.attempts ?? 0) < 3).length;

  const exportXlsx = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(shown.map(c => ({ "Data cadastro": br(c.data_cadastro), "Data recebimento": br(c.data_recebimento), "Data entrevista": br(c.data_entrevista), Nome: c.nome, Cidade: c.cidade, Sexo: c.sexo, Idade: c.idade, "Contato principal": c.contato_principal, "Contato secundário": c.contato_secundario, "E-mail": c.email, "Função primária": c.familia_primaria ?? c.funcao_primaria, "Função secundária": c.familia_secundaria ?? c.funcao_secundaria, Status: CAND_STATUS[c.status], Origem: ORIGEM[c.origem], Observação: c.observacao, Arquivo: c.file_url })));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Banco de currículos"); XLSX.writeFile(wb, `Banco de curriculos ${today()}.xlsx`);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <DateRangePicker label="Recebimento" value={range} onChange={setRange} onClear={() => setRange(null)} />
        <MultiFilter title="Função" options={(families.data ?? []).map(f => ({ value: f, label: f }))} values={fn} onChange={setFn} searchable />
        <MultiFilter title="Cidade" options={cities.map(c => ({ value: c, label: c }))} values={city} onChange={setCity} searchable />
        <div className="space-y-1"><Label>Status</Label>
          <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos</SelectItem>{Object.entries(CAND_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label>Busca</Label><Input className="w-56" placeholder="Nome ou telefone" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={exportXlsx}><Download className="mr-1 h-4 w-4" />Exportar</Button>
          <Button onClick={() => runSync.mutate()} disabled={running || loop || runSync.isPending}><RefreshCw className={`mr-1 h-4 w-4 ${running ? "animate-spin" : ""}`} />{running || loop ? "Sincronizando…" : "Sincronizar agora"}</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>{shown.length} de {cands.data?.length ?? 0} candidatos</span>
        {last && <span>Última leitura {new Date(last.started_at).toLocaleString("pt-BR")}: {last.processed} processados, {last.created} novos, {last.linked} vinculados, {last.renamed} renomeados{running ? " (em andamento)" : ""}</span>}
        <span className={pendingFiles ? "font-medium text-foreground" : ""}>Faltam {pendingFiles} arquivos{loop ? " · continuando até zerar" : ""}</span>
        {fileProblems.length > 0 && <button className="underline" onClick={() => setShowLog(true)}>{fileProblems.length} avisos/erros</button>}
      </div>
      <div className="panel overflow-x-auto">
        <Table><TableHeader><TableRow>
          <TableHead>Recebimento</TableHead><TableHead>Nome</TableHead><TableHead>Cidade</TableHead><TableHead>Idade</TableHead><TableHead>Contato</TableHead>
          <TableHead>Função primária</TableHead><TableHead>Função secundária</TableHead><TableHead>Status</TableHead><TableHead>Origem</TableHead><TableHead>Arquivo</TableHead>
        </TableRow></TableHeader>
          <TableBody>{shown.slice(0, 500).map(c => (
            <TableRow key={c.id} className="cursor-pointer" onClick={() => setOpen(c)}>
              <TableCell>{br(c.data_recebimento)}</TableCell><TableCell className="font-medium">{c.nome}</TableCell><TableCell>{c.cidade ?? "—"}</TableCell><TableCell>{c.idade ?? "—"}</TableCell>
              <TableCell>{c.contato_principal ?? "—"}</TableCell><TableCell>{c.familia_primaria ?? c.funcao_primaria ?? "—"}</TableCell><TableCell>{c.familia_secundaria ?? c.funcao_secundaria ?? "—"}</TableCell>
              <TableCell><Badge variant={c.status === "disponivel" ? "outline" : c.status === "contratado" ? "default" : "secondary"}>{CAND_STATUS[c.status]}</Badge></TableCell>
              <TableCell>{ORIGEM[c.origem]}</TableCell>
              <TableCell>{c.file_url ? <a href={c.file_url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 underline"><ExternalLink className="h-3.5 w-3.5" />Abrir</a> : "—"}</TableCell>
            </TableRow>))}</TableBody></Table>
        {shown.length > 500 && <p className="p-2 text-xs text-muted-foreground">Mostrando 500 de {shown.length}; use os filtros (a exportação leva todos).</p>}
      </div>
      {open && <CandidateDetail cand={open} families={families.data ?? []} onClose={() => setOpen(null)} />}
      <Dialog open={showLog} onOpenChange={setShowLog}><DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Arquivos com aviso ou erro</DialogTitle></DialogHeader>
        <Table><TableHeader><TableRow><TableHead>Arquivo</TableHead><TableHead>Situação</TableHead><TableHead>Nome sugerido</TableHead></TableRow></TableHeader>
          <TableBody>{fileProblems.map(f => <TableRow key={f.drive_item_id}><TableCell className="text-xs">{f.name}</TableCell><TableCell className="text-xs">{f.status === "error" ? f.last_error : "Renomear à mão (sem permissão de gravação)"}</TableCell><TableCell className="text-xs">{f.suggested_name ?? "—"}</TableCell></TableRow>)}</TableBody></Table>
      </DialogContent></Dialog>
    </div>
  );
}

export function CandidateDetail({ cand, families, onClose }: { cand: Cand; families: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ nome: cand.nome, cidade: cand.cidade ?? "", idade: cand.idade?.toString() ?? "", contato_principal: cand.contato_principal ?? "", contato_secundario: cand.contato_secundario ?? "", email: cand.email ?? "", familia_primaria: cand.familia_primaria ?? "", familia_secundaria: cand.familia_secundaria ?? "", data_entrevista: cand.data_entrevista ?? "", observacao: cand.observacao ?? "", status: cand.status });
  const ai = (cand.ai ?? {}) as AiInfo;
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("candidates").update({ nome: f.nome.trim(), nome_norm: normName(f.nome), cidade: f.cidade || null, idade: f.idade ? parseInt(f.idade, 10) : null, contato_principal: f.contato_principal || null, contato_secundario: f.contato_secundario || null, email: f.email || null, familia_primaria: f.familia_primaria || null, familia_secundaria: f.familia_secundaria || null, data_entrevista: f.data_entrevista || null, observacao: f.observacao || null, status: f.status, updated_at: new Date().toISOString() }).eq("id", cand.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Candidato atualizado."); void qc.invalidateQueries({ queryKey: ["candidates"] }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(s => ({ ...s, [k]: e.target.value }));
  const famSelect = (k: "familia_primaria" | "familia_secundaria") => (
    <Select value={f[k] || "__none"} onValueChange={v => setF(s => ({ ...s, [k]: v === "__none" ? "" : v }))}><SelectTrigger><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="__none">—</SelectItem>{families.map(x => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select>);
  return (
    <Dialog open onOpenChange={o => !o && onClose()}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>{cand.nome}</DialogTitle></DialogHeader>
      {ai.resumo && <p className="text-sm">{ai.resumo}</p>}
      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <div><span className="text-muted-foreground">Recebido: </span>{br(cand.data_recebimento)}</div>
        <div><span className="text-muted-foreground">Funções da planilha: </span>{[cand.funcao_primaria, cand.funcao_secundaria].filter(Boolean).join(" / ") || "—"}</div>
        {ai.escolaridade && <div><span className="text-muted-foreground">Escolaridade: </span>{ai.escolaridade}</div>}
        {ai.cnh && <div><span className="text-muted-foreground">CNH: </span>{ai.cnh}</div>}
        {!!ai.cursos?.length && <div className="col-span-2"><span className="text-muted-foreground">Cursos: </span>{ai.cursos.join(", ")}</div>}
        {!!fams(cand).length && <div className="col-span-2"><span className="text-muted-foreground">Compatível com: </span>{fams(cand).map(x => `${x.family} ${x.score}%`).join(" · ")}</div>}
        {cand.file_url && <div className="col-span-2"><a className="underline" href={cand.file_url} target="_blank" rel="noreferrer">Abrir currículo ({cand.file_name})</a>{cand.suggested_name && <span className="text-muted-foreground"> · renomear para: {cand.suggested_name}</span>}</div>}
      </div>
      {!!ai.experiencias?.length && <div className="text-sm"><p className="font-medium">Experiências</p><ul className="list-disc pl-5">{ai.experiencias.map((x, i) => <li key={i}>{[x.cargo, x.empresa, x.periodo].filter(Boolean).join(" · ")}</li>)}</ul></div>}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Nome</Label><Input value={f.nome} onChange={set("nome")} /></div>
        <div className="space-y-1"><Label>Cidade</Label><Input value={f.cidade} onChange={set("cidade")} /></div>
        <div className="space-y-1"><Label>Contato principal</Label><Input value={f.contato_principal} onChange={set("contato_principal")} /></div>
        <div className="space-y-1"><Label>Contato secundário</Label><Input value={f.contato_secundario} onChange={set("contato_secundario")} /></div>
        <div className="space-y-1"><Label>E-mail</Label><Input value={f.email} onChange={set("email")} /></div>
        <div className="space-y-1"><Label>Idade</Label><Input type="number" value={f.idade} onChange={set("idade")} /></div>
        <div className="space-y-1"><Label>Função primária</Label>{famSelect("familia_primaria")}</div>
        <div className="space-y-1"><Label>Função secundária</Label>{famSelect("familia_secundaria")}</div>
        <div className="space-y-1"><Label>Data da entrevista</Label><Input type="date" value={f.data_entrevista} onChange={set("data_entrevista")} /></div>
        <div className="space-y-1"><Label>Status</Label><Select value={f.status} onValueChange={v => setF(s => ({ ...s, status: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(CAND_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
        <div className="col-span-2 space-y-1"><Label>Observação</Label><Textarea value={f.observacao} onChange={set("observacao")} /></div>
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Fechar</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Salvar</Button></DialogFooter>
    </DialogContent></Dialog>
  );
}

/** Currículos sugeridos para a vaga (família da função, sem o nível). */
export function SuggestedCandidates({ requestId, positionName, onClose }: { requestId: string; positionName: string; onClose: () => void }) {
  const qc = useQueryClient(); const cands = useCandidates();
  const active = useQuery({ queryKey: ["active-collab-ids"], queryFn: async () => new Set(((await supabase.from("collaborators").select("id").eq("status", "active").limit(5000)).data ?? []).map(c => c.id)) });
  const family = positionName.replace(/\s+N\d+\s*$/i, "").trim();
  const ranked = useMemo(() => (cands.data ?? []).flatMap(c => { const r = rankCandidate({ ...c, familias: fams(c), collaborator_active: !!c.collaborator_id && !!active.data?.has(c.collaborator_id) }, family, today()); return r ? [{ c, ...r }] : []; })
    .sort((a, b) => b.score - a.score).slice(0, 50), [cands.data, active.data, family]);
  const call = useMutation({
    mutationFn: async (c: Cand) => { const { error } = await supabase.from("candidates").update({ data_entrevista: c.data_entrevista ?? today(), hiring_request_id: requestId, updated_at: new Date().toISOString() }).eq("id", c.id); if (error) throw error; },
    onSuccess: () => { toast.success("Marcado como chamado para entrevista e vinculado à vaga."); void qc.invalidateQueries({ queryKey: ["candidates"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={o => !o && onClose()}><DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
      <DialogHeader><DialogTitle>Currículos sugeridos · {family}</DialogTitle></DialogHeader>
      {cands.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : !ranked.length ? <p className="text-sm text-muted-foreground">Nenhum candidato disponível para esta função.</p> : (
        <Table><TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Motivo</TableHead><TableHead>Contato</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{ranked.map(({ c, reason }) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">{c.nome}<div className="text-xs text-muted-foreground">{c.cidade ?? ""}</div></TableCell>
              <TableCell className="text-xs">{reason}</TableCell>
              <TableCell className="text-xs">{c.contato_principal ?? "—"}{c.email ? <div>{c.email}</div> : null}</TableCell>
              <TableCell className="whitespace-nowrap text-right">
                {c.file_url && <Button asChild size="sm" variant="ghost"><a href={c.file_url} target="_blank" rel="noreferrer">Abrir</a></Button>}
                {c.hiring_request_id === requestId && c.data_entrevista ? <Badge variant="secondary">Chamado {br(c.data_entrevista)}</Badge>
                  : <Button size="sm" variant="outline" onClick={() => call.mutate(c)} disabled={call.isPending}>Chamar p/ entrevista</Button>}
              </TableCell>
            </TableRow>))}</TableBody></Table>)}
    </DialogContent></Dialog>
  );
}
