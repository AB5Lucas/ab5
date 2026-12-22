import { ProgressiveRows } from "@/components/progressive-rows";
import { LeaveNotice } from "@/components/leave-notice";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { copyNameList } from "@/lib/copy-names";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ImportDialog, type ImportColumn, type ImportRow } from "@/components/import-dialog";
import { AppointmentDialog } from "@/components/appointment-dialog";
import { useInConference, useScheduled } from "@/hooks/use-scheduled";
import { FollowUpFilter, followUpApplies, matchesFollowUp, type FollowUp } from "@/components/controles/follow-up-filter";
import { emptyToNull, normText, parseDate } from "@/lib/import-helpers";
import { asoStatusOf, formatDateBR, todayISO, ASO_LABEL, type AsoStatus } from "@/lib/scheduling";
import { pendingFirst } from "@/lib/pending-first";
import { fetchAll } from "@/lib/results-engine";
import { asoExpiry } from "@/lib/doc-status";


type Row = {
  id: string;
  collaborator_id: string;
  exam_date: string;
  expires_at: string;
  notes: string | null;
};

const IMPORT_COLUMNS: ImportColumn[] = [
  {
    key: "matricula",
    required: true,
    hint: "Matrícula do colaborador já cadastrado.",
    example: "1042",
  },
  {
    key: "data_aso",
    required: true,
    hint: "Data de realização. AAAA-MM-DD ou DD/MM/AAAA. O vencimento é calculado automaticamente (1 ano).",
    example: "15/01/2026",
  },
];

const schema = z.object({
  collaborator_id: z.string().uuid("Selecione o colaborador"),
  exam_date: z.string().min(10, "Informe a data de realização"),
});

type FormState = { collaborator_id: string; exam_date: string; notes: string };

const emptyForm: FormState = { collaborator_id: "", exam_date: todayISO(), notes: "" };

/** Vencimento = 1 ano após a realização − 1 dia (mesma regra do banco). */
const expiryOf = asoExpiry;

export function AsosPage() {
  const { canWrite, isAdmin } = useCurrentUser();
  const scheduled = useScheduled("aso");
  const inConf = useInConference("aso");
  const qc = useQueryClient();
  const today = todayISO();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [followUp, setFollowUp] = useState<FollowUp>("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [personQuery, setPersonQuery] = useState("");

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const asos = useQuery({
    queryKey: ["asos"],
    queryFn: async () => {
      return fetchAll<Row>((a, b) => supabase
        .from("asos")
        .select("id, collaborator_id, exam_date, expires_at, notes")
        .order("exam_date", { ascending: false })
        .order("id")
        .range(a, b));
    },
  });

  const collaborators = useQuery({
    queryKey: ["collaborators-min-active-aso"],
    queryFn: async () => {
      return fetchAll<{ id: string; full_name: string; registration_number: string; position_id: string | null }>((a, b) => supabase
        .from("collaborators")
        .select("id, full_name, registration_number, position_id")
        .eq("status", "active")
        .order("full_name")
        .order("id")
        .range(a, b));
    },
  });

  const positions = useQuery({
    queryKey: ["positions", "names"],
    queryFn: async () => {
      const { data, error } = await supabase.from("positions").select("id, name").order("name");
      if (error) throw error;
      return data;
    },
  });

  const personById = useMemo(() => {
    const m = new Map<
      string,
      { id: string; full_name: string; registration_number: string; position_id: string | null }
    >();
    (collaborators.data ?? []).forEach((p) => m.set(p.id, p));
    return m;
  }, [collaborators.data]);

  const positionById = useMemo(() => {
    const m = new Map<string, string>();
    (positions.data ?? []).forEach((p) => m.set(p.id, p.name));
    return m;
  }, [positions.data]);

  const filtered = useMemo(() => {
    const q = normText(search);
    // Ativos sem nenhum ASO entram como pendentes ("Sem ASO cadastrado"), no topo junto dos vencidos.
    const withAso = new Set((asos.data ?? []).map((r) => r.collaborator_id));
    const missing: Row[] = asos.data
      ? (collaborators.data ?? []).filter((p) => !withAso.has(p.id)).map((p) => ({ id: `missing:${p.id}`, collaborator_id: p.id, exam_date: "", expires_at: "", notes: null }))
      : [];
    return pendingFirst([...missing, ...(asos.data ?? [])].filter((r) => {
      const p = personById.get(r.collaborator_id);
      if (!p) return false;
      const status = asoStatusOf(r.expires_at, today);
      if (statusFilter !== "all" && status !== statusFilter) return false;
      if (followUpApplies(statusFilter) && !matchesFollowUp(followUp, r.collaborator_id, scheduled, inConf)) return false;
      if (q) {
        const hit =
          normText(p?.full_name ?? "").includes(q) || normText(p?.registration_number ?? "").includes(q);
        if (!hit) return false;
      }
      return true;
    }), (r) => { const st = asoStatusOf(r.expires_at, today); return st === "missing" ? "expired" : st; }, (r) => r.expires_at, {
      handled: (r) => scheduled.has(r.collaborator_id) || inConf.has(r.collaborator_id),
      name: (r) => personById.get(r.collaborator_id)?.full_name ?? "",
    });
  }, [asos.data, collaborators.data, search, statusFilter, followUp, scheduled, inConf, personById, today]);

  const summary = useMemo(() => {
    const s = { total: filtered.length, valid: 0, expiring: 0, expired: 0, missing: 0 };
    filtered.forEach((r) => {
      const st = asoStatusOf(r.expires_at, today);
      if (st === "valid") s.valid++;
      else if (st === "expiring") s.expiring++;
      else if (st === "missing") s.missing++;
      else s.expired++;
    });
    return s;
  }, [filtered, today]);

  const peopleOptions = useMemo(() => {
    const q = normText(personQuery);
    const list = collaborators.data ?? [];
    const out = !q ? list.slice(0, 50) : list
      .filter((p) => normText(p.full_name).includes(q) || normText(p.registration_number).includes(q))
      .slice(0, 50);
    // O colaborador já escolhido (ex.: "Registrar ASO" de quem está sem ASO) aparece mesmo fora dos 50 primeiros.
    const sel = form.collaborator_id ? list.find((p) => p.id === form.collaborator_id) : undefined;
    return sel && !out.some((p) => p.id === sel.id) ? [sel, ...out] : out;
  }, [collaborators.data, personQuery, form.collaborator_id]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = schema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
      const payload = {
        collaborator_id: form.collaborator_id,
        exam_date: form.exam_date,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from("asos").update(payload).eq("id", editing.id);
        if (error) throw error;
        return;
      }
      const dup = (asos.data ?? []).find((r) => r.collaborator_id === payload.collaborator_id);
      if (dup) {
        const { error } = await supabase.from("asos").update(payload).eq("id", dup.id);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from("asos").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(editing ? "ASO atualizado" : "ASO salvo");
      setOpen(false);
      setEditing(null);
      setForm(emptyForm);
      qc.invalidateQueries({ queryKey: ["asos"] });
      qc.invalidateQueries({ queryKey: ["schedule-ctx"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("asos").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("ASO excluído e colaborador inativado");
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ["asos"] });
      qc.invalidateQueries({ queryKey: ["collaborators"] });
      qc.invalidateQueries({ queryKey: ["schedule-ctx"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function openNew(collaboratorId?: string) {
    setEditing(null);
    setForm({ ...emptyForm, collaborator_id: collaboratorId ?? "" });
    setPersonQuery("");
    setOpen(true);
  }

  function openEdit(r: Row) {
    setEditing(r);
    setForm({ collaborator_id: r.collaborator_id, exam_date: r.exam_date, notes: r.notes ?? "" });
    setPersonQuery("");
    setOpen(true);
  }

  async function importRows(rows: ImportRow[]) {
    const errors: string[] = [];
    let inserted = 0;

    const byReg = new Map<string, string>();
    (collaborators.data ?? []).forEach((p) => {
      const k = normText(p.registration_number ?? "");
      if (k) byReg.set(k, p.id);
    });
    const existing = new Map<string, string>((asos.data ?? []).map((r) => [r.collaborator_id, r.id]));
    const seen = new Set<string>();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const line = i + 2;
      const reg = normText(r["matricula"] ?? "");
      const personId = reg ? byReg.get(reg) : undefined;
      if (!personId) {
        errors.push(`Linha ${line}: matrícula "${r["matricula"] ?? ""}" não encontrada no cadastro.`);
        continue;
      }
      const date = parseDate(r["data_aso"] ?? "");
      if (!date) {
        errors.push(`Linha ${line}: data de realização do ASO inválida.`);
        continue;
      }
      if (seen.has(personId)) {
        errors.push(`Linha ${line}: matrícula repetida na planilha.`);
        continue;
      }
      seen.add(personId);

      const payload = {
        collaborator_id: personId,
        exam_date: date,
        notes: emptyToNull(r["observacoes"] ?? ""),
      };
      const dupId = existing.get(personId);
      const { error } = dupId
        ? await supabase.from("asos").update(payload).eq("id", dupId)
        : await supabase.from("asos").insert(payload);
      if (error) errors.push(`Linha ${line}: ${error.message}`);
      else inserted++;
    }

    await qc.invalidateQueries({ queryKey: ["asos"] });
    await qc.invalidateQueries({ queryKey: ["schedule-ctx"] });
    return { inserted, errors };
  }

  const statusBadge = (st: AsoStatus) => (
    <Badge variant={st === "valid" ? "outline" : st === "expiring" ? "secondary" : "destructive"}>
      {ASO_LABEL[st]}
    </Badge>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="ASOs"
        description="Atestados de Saúde Ocupacional dos colaboradores. O vencimento é calculado automaticamente: 1 ano após a realização."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void copyNameList("ASOs", filtered.map((r) => personById.get(r.collaborator_id)?.full_name))}>
              <Copy className="h-4 w-4" />
              Copiar nomes
            </Button>
            <AppointmentDialog type="aso" />
            {canWrite && (
              <ImportDialog
                entity="ASOs"
                description="Importe os ASOs em massa. Informe apenas a matrícula e a data de realização — o vencimento é calculado automaticamente (1 ano)."
                columns={IMPORT_COLUMNS}
                onImport={importRows}
              />
            )}
            {canWrite && (
              <Button size="sm" onClick={() => openNew()}>
                <Plus className="h-4 w-4" /> Novo ASO
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="outline">Total: {summary.total}</Badge>
        <Badge variant="outline">Válidos: {summary.valid}</Badge>
        <Badge variant="secondary">Próximos a vencer: {summary.expiring}</Badge>
        <Badge variant="destructive">Vencidos: {summary.expired}</Badge>
        <Badge variant="destructive">Sem ASO: {summary.missing}</Badge>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="aso-search">Colaborador</Label>
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="aso-search"
              className="pl-8"
              placeholder="Buscar por nome ou matrícula"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label>Status</Label>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="valid">Válidos</SelectItem>
              <SelectItem value="expiring">Próximos a vencer</SelectItem>
              <SelectItem value="expired">Vencidos</SelectItem>
              <SelectItem value="missing">Sem ASO</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {followUpApplies(statusFilter) && <FollowUpFilter value={followUp} onChange={setFollowUp} />}
      </div>

      <div className="rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Matrícula</TableHead>
              <TableHead>Colaborador</TableHead>
              <TableHead className="hidden lg:table-cell">Função</TableHead>
              <TableHead className="hidden md:table-cell">Realização</TableHead>
              <TableHead className="hidden md:table-cell">Vencimento</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {asos.isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                  Carregando...
                </TableCell>
              </TableRow>
            )}
            {!asos.isLoading && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                  Nenhum ASO encontrado.
                </TableCell>
              </TableRow>
            )}
            <ProgressiveRows items={filtered}>{(r) => {
              const p = personById.get(r.collaborator_id);
              return (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{p?.registration_number ?? "—"}</TableCell>
                  <TableCell className="font-medium">{p?.full_name ?? "—"}{scheduled.has(r.collaborator_id) && <Badge title={scheduled.get(r.collaborator_id)} variant="destructive" className="ml-2 px-1.5 py-0 text-[11px] cursor-help">Agendado</Badge>}{inConf.has(r.collaborator_id) && <Badge variant="destructive" className="ml-2 px-1.5 py-0 text-[11px]">Conferência</Badge>}</TableCell>
                  <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                    {(p?.position_id && positionById.get(p.position_id)) || "—"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{formatDateBR(r.exam_date)}</TableCell>
                  <TableCell className="hidden md:table-cell">{formatDateBR(r.expires_at)}</TableCell>
                  <TableCell>{statusBadge(asoStatusOf(r.expires_at, today))}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <AppointmentDialog type="aso" iconOnly initialValues={{ collaborator_id: r.collaborator_id }} />
                      {canWrite && r.id.startsWith("missing:") && (
                        <Button size="icon" variant="ghost" onClick={() => openNew(r.collaborator_id)} aria-label="Registrar ASO" title="Registrar ASO">
                          <Plus className="h-4 w-4" />
                        </Button>
                      )}
                      {canWrite && !r.id.startsWith("missing:") && (
                        <Button size="icon" variant="ghost" onClick={() => openEdit(r)} aria-label="Editar">
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {canWrite && !r.id.startsWith("missing:") && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setDeleting(r)}
                          aria-label="Excluir"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            }}</ProgressiveRows>
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar ASO" : "Novo ASO"}</DialogTitle>
            <DialogDescription>
              O vencimento é calculado automaticamente: 1 ano após a data de realização.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="aso-person">Colaborador</Label>
              <Input
                id="aso-person"
                placeholder="Pesquisar por nome ou matrícula"
                value={personQuery}
                onChange={(e) => setPersonQuery(e.target.value)}
              />
              <Select value={form.collaborator_id} onValueChange={(v) => set("collaborator_id", v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {peopleOptions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.registration_number} — {p.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <LeaveNotice collaboratorId={form.collaborator_id} date={form.exam_date} />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="aso-date">Data de realização</Label>
                <Input
                  id="aso-date"
                  type="date"
                  value={form.exam_date}
                  onChange={(e) => set("exam_date", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Vencimento (automático)</Label>
                <Input readOnly value={form.exam_date ? formatDateBR(expiryOf(form.exam_date)) : "—"} />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="aso-notes">Observações</Label>
              <Textarea
                id="aso-notes"
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir ASO</AlertDialogTitle>
            <AlertDialogDescription>
              O ASO de {personById.get(deleting?.collaborator_id ?? "")?.full_name ?? "—"} será removido e o
              colaborador será inativado, com demissão na data de hoje (sai das escalações a partir de hoje). Esta
              ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
