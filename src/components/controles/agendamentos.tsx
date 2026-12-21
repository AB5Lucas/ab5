import { TrainingDateInput } from "@/components/training-date-input";
import { IntegrationTransportField } from "@/components/integration-transport-field";
import { notifyIntegrationTransport } from "@/lib/integration-transport";
import { LeaveNotice } from "@/components/leave-notice";
import { findDateConflicts } from "@/lib/date-conflicts";
import { futureSameKind, replacedText } from "@/lib/appointment-replace";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Car, Check, Copy, Minus, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { PageHeader } from "@/components/page-header";
import { MultiFilter } from "@/components/multi-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, formatDateBR, todayISO } from "@/lib/scheduling";
import { normText } from "@/lib/import-helpers";
import { fetchAll } from "@/lib/results-engine";
import { OnboardingPendingNotice, onboardingPendingWarning } from "@/components/controles/onboarding-pending";
import type { AppointmentType } from "@/components/appointment-dialog";
import { APPOINTMENT_TYPE_LABEL } from "@/components/appointment-dialog";
import { Tabs as SubTabs, TabsContent as SubTabsContent, TabsList as SubTabsList, TabsTrigger as SubTabsTrigger } from "@/components/ui/tabs";
type Row = {
  id: string;
  type: AppointmentType;
  collaborator_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  training_id: string | null;
  work_id: string | null;
  client_id: string | null;
  status: string;
  notes: string | null;
  completed_date: string | null;
  completed_time: string | null;
  original_date: string | null;
  original_time: string | null;
  reschedules: unknown;
  /** Já agendado na plataforma do cliente; o banco volta para false quando a data ou o horário mudam. */
  client_booked: boolean;
  /** Integração: presencial (monta transporte) ou online. */
  needs_transport: boolean;
};

const SELECT_COLS =
  "id, type, collaborator_id, scheduled_date, scheduled_time, training_id, work_id, client_id, status, notes, completed_date, completed_time, original_date, original_time, reschedules, client_booked, needs_transport";

const hourLabel = (t: string | null) => {
  if (!t) return "—";
  const [h, m] = t.slice(0, 5).split(":");
  return m === "00" ? `${h}h` : `${h}h${m}`;
};

const addMonths = (iso: string, months: number) => {
  const d = new Date(iso + "T12:00:00");
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
};

type FormState = {
  type: AppointmentType;
  collaborator_id: string;
  scheduled_date: string;
  scheduled_time: string;
  training_id: string;
  client_id: string;
  notes: string;
  pays_transport_voucher: boolean;
  needs_transport: boolean | null;
};

const emptyForm = (): FormState => ({
  type: "aso",
  collaborator_id: "",
  scheduled_date: todayISO(),
  scheduled_time: "07:00",
  training_id: "",
  client_id: "",
  notes: "",
  pays_transport_voucher: false,
  needs_transport: null,
});

/** Agendamentos de ASO, treinamento e integração (página própria em Documentos › Agendamentos). */
export function AppointmentsPage() {
  const { canWrite } = useCurrentUser();
  const qc = useQueryClient();
  const today = todayISO();

  const [openNew, setOpenNew] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [personQuery, setPersonQuery] = useState("");

  const [doneRow, setDoneRow] = useState<Row | null>(null);
  const [doneDate, setDoneDate] = useState(today);
  const [redoRow, setRedoRow] = useState<Row | null>(null);
  const [redoDate, setRedoDate] = useState(today);
  const [redoTime, setRedoTime] = useState("07:00");
  const [deleteRow, setDeleteRow] = useState<Row | null>(null);

  const [fPeriod, setFPeriod] = useState("all");
  /** Dia escolhido quando o Período é "Dia específico". */
  const [fDay, setFDay] = useState(todayISO());
  const [fType, setFType] = useState("all");
  const [fWork, setFWork] = useState("all");
  /** Treinamentos escolhidos (pelo nome; vazio = todos). */
  const [fTrainings, setFTrainings] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const appointments = useQuery({
    queryKey: ["appointments", "all"],
    queryFn: async () => {
      // Em páginas (ordem estável): sem isso a lista cortava em 1000 e sumiam os agendamentos mais recentes.
      return (await fetchAll<Row>((a, b) => supabase
        .from("appointments")
        .select(SELECT_COLS)
        .order("scheduled_date", { ascending: true })
        .order("id")
        .range(a, b) as never));
    },
  });

  const collaborators = useQuery({
    queryKey: ["collaborators-min", "all"] /* mesma chave com dados diferentes misturava o cache (14/12) */,
    queryFn: async () => {
      return fetchAll<{ id: string; full_name: string; registration_number: string }>((a, b) => supabase
        .from("collaborators")
        .select("id, full_name, registration_number")
        .order("full_name")
        .order("id")
        .range(a, b));
    },
  });

  const trainings = useQuery({
    queryKey: ["trainings-min"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trainings")
        .select("id, name, description, validity_months")
        .eq("active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const clients = useQuery({
    queryKey: ["clients-min"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, name, city, state")
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const collabTrainings = useQuery({
    queryKey: ["collab-trainings-min"],
    queryFn: async () => {
      return fetchAll<{ id: string; collaborator_id: string; training_id: string; completed_at: string | null; expires_at: string | null }>((a, b) => supabase
        .from("collaborator_trainings")
        .select("id, collaborator_id, training_id, completed_at, expires_at")
        .order("id")
        .range(a, b));
    },
  });

  const asoRecs = useQuery({
    queryKey: ["asos-min-validity"],
    queryFn: async () => {
      return fetchAll<{ collaborator_id: string; expires_at: string | null }>((a, b) => supabase.from("asos").select("collaborator_id, expires_at").order("id").range(a, b));
    },
  });

  const integrationRecs = useQuery({
    queryKey: ["integrations-min-validity"],
    queryFn: async () => {
      return fetchAll<{ collaborator_id: string; client_id: string; expires_at: string | null }>((a, b) => supabase
        .from("client_integrations")
        .select("collaborator_id, client_id, expires_at")
        .order("id")
        .range(a, b));
    },
  });

  const personById = useMemo(() => {
    const m = new Map<string, { full_name: string; registration_number: string }>();
    (collaborators.data ?? []).forEach((p) => m.set(p.id, p));
    return m;
  }, [collaborators.data]);

  const trainingById = useMemo(() => {
    const m = new Map<string, { label: string; validity_months: number }>();
    (trainings.data ?? []).forEach((t) =>
      m.set(t.id, {
        label: t.description ? `${t.name} — ${t.description}` : t.name,
        validity_months: t.validity_months,
      }),
    );
    return m;
  }, [trainings.data]);

  const clientById = useMemo(() => {
    const m = new Map<string, string>();
    (clients.data ?? []).forEach((c) => m.set(c.id, c.name));
    return m;
  }, [clients.data]);

  const clientOptions = useMemo(
    () =>
      (clients.data ?? [])
        .map((c) => ({ id: c.id, name: c.city ? `${c.name} · ${c.city}` : c.name }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [clients.data],
  );

  /** Agendamentos da lista atual (pendentes ou histórico): base das opções dos filtros. */
  const listed = useMemo(
    () => (appointments.data ?? []).filter((r) => (showHistory ? r.status !== "agendado" : r.status === "agendado")),
    [appointments.data, showHistory],
  );
  /** Filtro Cliente: só clientes com integração na lista. */
  const clientFilterOptions = useMemo(() => {
    const ids = new Set(listed.filter((r) => r.type === "integracao" && r.client_id).map((r) => r.client_id as string));
    return clientOptions.filter((c) => ids.has(c.id));
  }, [listed, clientOptions]);
  /** Filtro Treinamento: só treinamentos com agendamento na lista. */
  const trainingFilterOptions = useMemo(() => {
    const names = new Set(listed.filter((r) => r.type === "treinamento" && r.training_id).map((r) => trainingById.get(r.training_id as string)?.label ?? "Treinamento"));
    return [...names].sort((a, b) => a.localeCompare(b, "pt-BR")).map((n) => ({ value: n, label: n }));
  }, [listed, trainingById]);

  const currentValidity = (collaboratorId: string, trainingId: string | null) => {
    if (!trainingId) return null;
    const recs = (collabTrainings.data ?? []).filter(
      (r) => r.collaborator_id === collaboratorId && r.training_id === trainingId,
    );
    if (recs.length === 0) return null;
    const latest = recs.reduce((a, b) => ((b.expires_at ?? "") > (a.expires_at ?? "") ? b : a));
    return latest;
  };

  const filteredPeople = useMemo(() => {
    const q = normText(personQuery);
    const list = collaborators.data ?? [];
    if (!q) return list.slice(0, 60);
    return list
      .filter((p) => normText(p.full_name).includes(q) || normText(p.registration_number).includes(q))
      .slice(0, 60);
  }, [collaborators.data, personQuery]);

  const rows = useMemo(() => {
    const q = normText(search);
    return (appointments.data ?? []).filter((r) => {
      const pending = r.status === "agendado";
      if (showHistory ? pending : !pending) return false;
      if (fType !== "all" && r.type !== fType) return false;
      if (fWork !== "all" && r.client_id !== fWork) return false;
      if (fTrainings.length && !fTrainings.includes(trainingById.get(r.training_id ?? "")?.label ?? "")) return false;
      if (!showHistory) {
        if (fPeriod === "today" && r.scheduled_date !== today) return false;
        if (fPeriod === "tomorrow" && r.scheduled_date !== addDays(today, 1)) return false;
        if (fPeriod === "week" && (r.scheduled_date < today || r.scheduled_date > addDays(today, 7)))
          return false;
        if (fPeriod === "late" && r.scheduled_date >= today) return false;
        if (fPeriod === "day" && r.scheduled_date !== fDay) return false;
      }
      if (q) {
        const p = personById.get(r.collaborator_id);
        const hay = normText(`${p?.full_name ?? ""} ${p?.registration_number ?? ""}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [appointments.data, fPeriod, fType, fWork, fTrainings, trainingById, personById, search, showHistory, today, fDay]);

  // Nomes dos agendamentos filtrados, um por linha, sem repetir (mesma ordem da tabela).
  const copyNames = async () => {
    const names = [...new Set(rows.map((r) => personById.get(r.collaborator_id)?.full_name).filter((n): n is string => !!n))];
    if (!names.length) { toast.error("Nenhum agendamento na lista"); return; }
    await navigator.clipboard.writeText(names.join("\n"));
    toast.success(`${names.length} ${names.length === 1 ? "nome copiado" : "nomes copiados"}`);
  };

  const pendingCount = (appointments.data ?? []).filter((r) => r.status === "agendado").length;
  const lateCount = (appointments.data ?? []).filter(
    (r) => r.status === "agendado" && r.scheduled_date < today,
  ).length;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["appointments"] });
    qc.invalidateQueries({ queryKey: ["appointments-day"] });
    qc.invalidateQueries({ queryKey: ["collab-trainings-min"] });
    qc.invalidateQueries({ queryKey: ["schedule-ctx"] });
    qc.invalidateQueries({ queryKey: ["asos"] });
    qc.invalidateQueries({ queryKey: ["client-integrations"] });
    qc.invalidateQueries({ queryKey: ["training-records"] });
    qc.invalidateQueries({ queryKey: ["conference"] });
  };

  const create = useMutation({
    mutationFn: async () => {
      if (!form.collaborator_id) throw new Error("Selecione o colaborador");
      if (!form.scheduled_date) throw new Error("Informe a data");
      if (!form.scheduled_time) throw new Error("Informe o horário");
      if (form.type === "treinamento" && !form.training_id) throw new Error("Selecione a NR");
      if (form.type === "integracao" && !form.client_id) throw new Error("Selecione o cliente");
      if (form.type === "integracao" && form.needs_transport === null) throw new Error("Informe se a integração precisa de transporte");
      const conflicts = await findDateConflicts(form.collaborator_id, form.scheduled_date, form.scheduled_date, undefined, form.scheduled_time,
        { type: form.type, training_id: form.type === "treinamento" ? form.training_id : null, client_id: form.type === "integracao" ? form.client_id : null });
      if (conflicts.length) throw new Error(`Não é possível agendar: ${conflicts.join("; ")}`);
      const replaced = await futureSameKind({ collaborator_id: form.collaborator_id, type: form.type, training_id: form.training_id, client_id: form.client_id });
      const { error } = await supabase.from("appointments").insert({
        type: form.type,
        collaborator_id: form.collaborator_id,
        scheduled_date: form.scheduled_date,
        scheduled_time: form.scheduled_time,
        original_date: form.scheduled_date,
        original_time: form.scheduled_time,
        training_id: form.type === "treinamento" ? form.training_id : null,
        client_id: form.type === "integracao" ? form.client_id : null,
        work_id: null,
        pays_transport_voucher: form.type === "integracao" ? form.pays_transport_voucher : false,
        needs_transport: form.type === "integracao" ? form.needs_transport !== false : true,
        notes: form.notes.trim() || null,
      });
      if (error) throw error;
      // Integração com transporte: o banco já montou o transporte; mostra o resultado.
      if (form.type === "integracao" && form.needs_transport === true)
        await notifyIntegrationTransport(form.scheduled_date, form.client_id, clientById.get(form.client_id) ?? "cliente");
      const warn = form.type === "integracao" ? await onboardingPendingWarning(form.collaborator_id, form.client_id) : null;
      return { replaced, warn };
    },
    onSuccess: ({ replaced, warn }) => {
      toast.success(`Agendamento criado${replacedText(replaced ?? [])}`);
      if (warn) toast.warning(warn);
      setOpenNew(false);
      setForm(emptyForm());
      setPersonQuery("");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /**
   * Confirma a realização e manda para a Conferência (uma linha; o "todos" repete por linha).
   * Tudo numa transação no banco (appointment_complete): marca realizado, cria o item da Conferência e os aceites por
   * cliente; repetir não duplica o item. O cadastro (ASO, treinamento, integração) só muda ao concluir a Conferência.
   */
  const doComplete = async (row: Row, date: string) => {
    if (!date) throw new Error("Informe a data real de realização");
    if (row.type === "integracao" && !row.client_id) throw new Error("O agendamento não tem cliente vinculado");
    const { error } = await supabase.rpc("appointment_complete", { _id: row.id, _date: date, ...(row.scheduled_time ? { _time: row.scheduled_time } : {}) });
    if (error) throw new Error(error.message);
  };
  const complete = useMutation({
    mutationFn: ({ row, date }: { row: Row; date: string }) => doComplete(row, date),
    onSuccess: () => {
      toast.success("Realização confirmada e enviada para a Conferência");
      setDoneRow(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doReschedule = async (row: Row, date: string, time: string) => {
      if (!date) throw new Error("Informe a nova data");
      const nextTime = time || row.scheduled_time;
      if (!nextTime) throw new Error("Informe o horário");
      const conflicts = await findDateConflicts(row.collaborator_id, date, date, { table: "appointments", id: row.id }, nextTime);
      if (conflicts.length) throw new Error(`Não é possível remarcar: ${conflicts.join("; ")}`);
      const history = (Array.isArray(row.reschedules) ? row.reschedules : []) as Record<string, string | null>[];
      const nextHistory: Record<string, string | null>[] = [
        ...history,
        { from_date: row.scheduled_date, from_time: row.scheduled_time, at: new Date().toISOString() },
      ];
      const { error } = await supabase
        .from("appointments")
        .update({
          scheduled_date: date,
          scheduled_time: time || row.scheduled_time,
          reschedules: nextHistory,
        })
        .eq("id", row.id);
      if (error) throw error;
  };
  const reschedule = useMutation({
    mutationFn: async ({ row, date, time }: { row: Row; date: string; time: string }) => {
      await doReschedule(row, date, time);
      if (row.type === "integracao" && row.client_id && row.needs_transport && date !== row.scheduled_date)
        await notifyIntegrationTransport(date, row.client_id, clientById.get(row.client_id) ?? "cliente");
    },
    onSuccess: () => {
      toast.success("Agendamento remarcado");
      setRedoRow(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleBooked = useMutation({
    mutationFn: async (row: Row) => {
      const { error } = await supabase.from("appointments").update({ client_booked: !row.client_booked }).eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["appointments"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  // Integração: precisa (ou não) de transporte. O banco tira a pessoa do carro ao marcar "não" e monta ao marcar "sim".
  const toggleTransport = useMutation({
    mutationFn: async (row: Row) => {
      const next = !row.needs_transport;
      const { error } = await supabase.from("appointments").update({ needs_transport: next, pays_transport_voucher: !next }).eq("id", row.id);
      if (error) throw error;
      if (next && row.client_id && row.status === "agendado")
        await notifyIntegrationTransport(row.scheduled_date, row.client_id, clientById.get(row.client_id) ?? "cliente");
      return next;
    },
    onSuccess: (next) => {
      toast.success(next ? "Marcado: precisa de transporte" : "Marcado: não precisa de transporte (saiu da Transporte)");
      invalidate();
      qc.invalidateQueries({ queryKey: ["transport-needs"] });
      qc.invalidateQueries({ queryKey: ["transport-builder"] });
      qc.invalidateQueries({ queryKey: ["servicos-integ"] });
      qc.invalidateQueries({ queryKey: ["vehicle-schedules"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doRemove = async (row: Row) => {
    const { error } = await supabase.from("appointments").delete().eq("id", row.id);
    if (error) throw error;
  };
  const remove = useMutation({
    mutationFn: doRemove,
    onSuccess: () => {
      toast.success("Agendamento excluído");
      setDeleteRow(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Ação em todos os agendamentos filtrados (pendentes): confirmar, remarcar ou excluir, um por um. */
  const [bulk, setBulk] = useState<"done" | "redo" | "delete" | null>(null);
  const [bulkDate, setBulkDate] = useState(today);
  const [bulkTime, setBulkTime] = useState("");
  const runBulk = useMutation({
    mutationFn: async ({ kind, list }: { kind: "done" | "redo" | "delete"; list: Row[] }) => {
      if (kind !== "delete" && !bulkDate) throw new Error("Informe a data");
      const errors: string[] = [];
      let ok = 0;
      for (const r of list) {
        try {
          if (kind === "done") await doComplete(r, bulkDate);
          else if (kind === "redo") await doReschedule(r, bulkDate, bulkTime);
          else await doRemove(r);
          ok++;
        } catch (e) {
          errors.push(`${personById.get(r.collaborator_id)?.full_name ?? "—"}: ${(e as Error).message}`);
        }
      }
      return { ok, errors, kind };
    },
    onSuccess: ({ ok, errors, kind }) => {
      const verb = kind === "done" ? "confirmado(s)" : kind === "redo" ? "remarcado(s)" : "excluído(s)";
      if (ok) toast.success(`${ok} agendamento(s) ${verb}`);
      if (errors.length) toast.error(`${errors.length} não ${kind === "delete" ? "excluído(s)" : "alterado(s)"}: ${errors.slice(0, 3).join(" · ")}${errors.length > 3 ? "…" : ""}`, { duration: 10000 });
      setBulk(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const detailOf = (r: Row) => {
    if (r.type === "treinamento") return r.training_id ? trainingById.get(r.training_id)?.label ?? "—" : "—";
    if (r.type === "integracao") return r.client_id ? `${clientById.get(r.client_id) ?? "—"}` : "—";
    return "Exame ASO";
  };

  const latestBy = <T extends { expires_at: string | null }>(recs: T[]) =>
    recs.length === 0 ? null : recs.reduce((a, b) => ((b.expires_at ?? "") > (a.expires_at ?? "") ? b : a));

  const validityCell = (r: Row) => {
    let rec: { expires_at: string | null } | null = null;
    if (r.type === "treinamento") rec = currentValidity(r.collaborator_id, r.training_id);
    else if (r.type === "aso")
      rec = latestBy((asoRecs.data ?? []).filter((a) => a.collaborator_id === r.collaborator_id));
    else if (r.type === "integracao")
      rec = latestBy(
        (integrationRecs.data ?? []).filter(
          (a) => a.collaborator_id === r.collaborator_id && a.client_id === r.client_id,
        ),
      );
    if (!rec) return <span className="text-muted-foreground">Não possui</span>;
    if (!rec.expires_at) return <span>Sem validade</span>;
    if (rec.expires_at < today)
      return (
        <span className="font-medium text-destructive">{formatDateBR(rec.expires_at)} — Vencido</span>
      );
    return <span>{formatDateBR(rec.expires_at)}</span>;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Agendamentos"
        description="Pendências de ASO, treinamento e integração. Confirme a realização (✓) ou informe uma nova data (X)."
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void copyNames()} disabled={!rows.length}>
              <Copy className="h-4 w-4" /> Copiar nomes
            </Button>
            {canWrite ? (
              <Button size="sm" onClick={() => setOpenNew(true)}>
                <Plus className="h-4 w-4" /> Novo Agendamento
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Pendentes</p>
            <p className="font-display text-2xl">{pendingCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Atrasados</p>
            <p className="font-display text-2xl text-destructive">{lateCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Exibindo</p>
            <p className="font-display text-2xl">{rows.length}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="space-y-1">
            <Label className="text-xs">Período</Label>
            <Select value={fPeriod} onValueChange={setFPeriod} disabled={showHistory}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="today">Hoje</SelectItem>
                <SelectItem value="tomorrow">Amanhã</SelectItem>
                <SelectItem value="week">Próximos 7 dias</SelectItem>
                <SelectItem value="late">Atrasados</SelectItem>
                <SelectItem value="day">Dia específico</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {fPeriod === "day" && !showHistory && (
            <div className="space-y-1">
              <Label className="text-xs">Dia</Label>
              <Input type="date" value={fDay} onChange={(e) => setFDay(e.target.value)} />
            </div>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Tipo</Label>
            <Select value={fType} onValueChange={(v) => { setFType(v); setFWork("all"); setFTrainings([]); }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="aso">ASO</SelectItem>
                <SelectItem value="treinamento">Treinamento</SelectItem>
                <SelectItem value="integracao">Integração</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {fType === "treinamento" ? (
            <MultiFilter title="Treinamento" labelClassName="text-xs" values={fTrainings} onChange={setFTrainings} options={trainingFilterOptions} className="w-full" />
          ) : (
            <div className="space-y-1">
              <Label className="text-xs">Cliente</Label>
              <Select value={fWork} onValueChange={setFWork}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {clientFilterOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Colaborador</Label>
            <Input
              placeholder="Nome ou matrícula"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              variant={showHistory ? "default" : "outline"}
              size="sm"
              className="w-full"
              onClick={() => { setShowHistory((v) => !v); setFWork("all"); setFTrainings([]); }}
            >
              <CalendarClock className="h-4 w-4" />
              {showHistory ? "Ver pendentes" : "Histórico"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {canWrite && !showHistory && rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{rows.length} filtrado(s):</span>
          <Button size="sm" variant="outline" onClick={() => { setBulkDate(today); setBulk("done"); }}>
            <Check className="h-4 w-4" /> Confirmar todos
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setBulkDate(addDays(today, 1)); setBulkTime(""); setBulk("redo"); }}>
            <CalendarClock className="h-4 w-4" /> Remarcar todos
          </Button>
          <Button size="sm" variant="outline" className="text-destructive" onClick={() => setBulk("delete")}>
            <X className="h-4 w-4" /> Excluir todos
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Horário</TableHead>
              <TableHead>Colaborador</TableHead>
              <TableHead>Matrícula</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>NR / Obra</TableHead>
              <TableHead>Validade</TableHead>
              {showHistory ? <TableHead>Realizado em</TableHead> : <TableHead className="text-right">Ações</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground">
                  Nenhum agendamento encontrado.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => {
              const p = personById.get(r.collaborator_id);
              const late = r.status === "agendado" && r.scheduled_date < today;
              return (
                <TableRow key={r.id} className={late ? "bg-destructive/5" : undefined}>
                  <TableCell className="whitespace-nowrap text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canWrite || showHistory || toggleBooked.isPending}
                        title={r.client_booked ? "Agendado na plataforma do cliente (clique para desmarcar)" : "Ainda não agendado na plataforma do cliente (clique quando agendar)"}
                        aria-label="Alternar agendado na plataforma do cliente"
                        aria-pressed={r.client_booked}
                        onClick={() => toggleBooked.mutate(r)}
                        className={`h-2.5 w-2.5 shrink-0 rounded-full border border-border ${r.client_booked ? "bg-success" : "bg-muted-foreground/40"}`}
                      />
                      {formatDateBR(r.scheduled_date)}
                      {late && <Badge variant="destructive">Atrasado</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{hourLabel(r.scheduled_time)}</TableCell>
                  <TableCell className="text-xs">{p?.full_name ?? "—"}</TableCell>
                  <TableCell className="text-xs">{p?.registration_number ?? "—"}</TableCell>
                  <TableCell className="text-xs">{APPOINTMENT_TYPE_LABEL[r.type]}</TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-center gap-1.5">
                      {detailOf(r)}
                      {r.type === "integracao" && (
                        <button
                          type="button"
                          disabled={!canWrite || showHistory || toggleTransport.isPending}
                          title={r.needs_transport ? "Precisa de transporte (clique para marcar que não precisa)" : "Não precisa de transporte (clique para marcar que precisa)"}
                          aria-label="Alternar se precisa de transporte"
                          aria-pressed={r.needs_transport}
                          onClick={() => toggleTransport.mutate(r)}
                          className={`rounded p-0.5 ${r.needs_transport ? "text-foreground" : "text-muted-foreground/40 line-through"}`}
                        >
                          <Car className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{validityCell(r)}</TableCell>
                  {showHistory ? (
                    <TableCell className="text-xs">
                      {r.completed_date ? formatDateBR(r.completed_date) : "—"}
                      {Array.isArray(r.reschedules) && r.reschedules.length > 0 && (
                        <span className="ml-1 text-muted-foreground">
                          ({r.reschedules.length} reagend.)
                        </span>
                      )}
                    </TableCell>
                  ) : (
                    <TableCell className="text-right">
                      {canWrite && (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label="Marcar como realizado"
                            onClick={() => {
                              setDoneRow(r);
                              setDoneDate(r.scheduled_date);
                            }}
                          >
                            <Check className="h-4 w-4 text-emerald-500" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label="Não realizado, reagendar"
                            onClick={() => {
                              setRedoRow(r);
                              setRedoDate(r.scheduled_date);
                              setRedoTime(r.scheduled_time?.slice(0, 5) ?? "07:00");
                            }}
                          >
                            <X className="h-4 w-4 text-destructive" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label="Excluir agendamento"
                            onClick={() => setDeleteRow(r)}
                          >
                            <Minus className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Novo agendamento */}
      <Dialog open={openNew} onOpenChange={setOpenNew}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Novo Agendamento</DialogTitle>
            <DialogDescription>
              O agendamento aparece automaticamente na Programação Diária na data marcada.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>Tipo *</Label>
              <Select value={form.type} onValueChange={(v) => set("type", v as AppointmentType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="aso">ASO</SelectItem>
                  <SelectItem value="treinamento">Treinamento</SelectItem>
                  <SelectItem value="integracao">Integração</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Colaborador *</Label>
              <Input
                placeholder="Pesquisar por nome ou matrícula"
                value={personQuery}
                onChange={(e) => setPersonQuery(e.target.value)}
              />
              <Select value={form.collaborator_id} onValueChange={(v) => set("collaborator_id", v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {filteredPeople.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.registration_number} — {p.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <LeaveNotice collaboratorId={form.collaborator_id} date={form.scheduled_date} />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-date">Data *</Label>
                {form.type === "treinamento" ? (
                  <TrainingDateInput id="new-date" value={form.scheduled_date} onChange={(v) => set("scheduled_date", v)} trainingId={form.training_id || null} />
                ) : (
                  <Input
                    id="new-date"
                    type="date"
                    value={form.scheduled_date}
                    onChange={(e) => set("scheduled_date", e.target.value)}
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-time">
                  {form.type === "treinamento" ? "Horário de início *" : "Horário *"}
                </Label>
                <Input
                  id="new-time"
                  type="time"
                  value={form.scheduled_time}
                  onChange={(e) => set("scheduled_time", e.target.value)}
                />
              </div>
            </div>

            {form.type === "treinamento" && (
              <div className="space-y-1.5">
                <Label>NR *</Label>
                <Select value={form.training_id} onValueChange={(v) => set("training_id", v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a NR" />
                  </SelectTrigger>
                  <SelectContent>
                    {(trainings.data ?? []).map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.description ? `${t.name} — ${t.description}` : t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {form.type === "integracao" && (
              <>
                <div className="space-y-1.5">
                  <Label>Cliente *</Label>
                  <Select value={form.client_id} onValueChange={(v) => set("client_id", v)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o cliente" />
                    </SelectTrigger>
                    <SelectContent>
                      {clientOptions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <IntegrationTransportField value={form.needs_transport} onChange={(v) => setForm((f) => ({ ...f, needs_transport: v, pays_transport_voucher: !v }))} />
                <OnboardingPendingNotice collaboratorId={form.collaborator_id} clientId={form.client_id} />
                <label className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                  <span>Pagar VT para a pessoa</span>
                  <Switch
                    checked={form.pays_transport_voucher}
                    onCheckedChange={(v) => set("pays_transport_voucher", v)}
                  />
                </label>
                <div className="space-y-1.5">
                  <Label htmlFor="new-notes">Observação</Label>
                  <Textarea
                    id="new-notes"
                    rows={2}
                    value={form.notes}
                    onChange={(e) => set("notes", e.target.value)}
                  />
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpenNew(false)}>
              Cancelar
            </Button>
            <Button onClick={() => create.mutate()} disabled={create.isPending}>
              Agendar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmar realização */}
      <Dialog open={!!bulk} onOpenChange={(v) => !v && !runBulk.isPending && setBulk(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulk === "done" ? "Confirmar realização" : bulk === "redo" ? "Remarcar" : "Excluir"} — {rows.length} agendamento(s) filtrado(s)
            </DialogTitle>
            <DialogDescription>
              {bulk === "done"
                ? "Todos vão para a Conferência com a data real abaixo."
                : bulk === "redo"
                  ? "Todos passam para a nova data. Horário em branco mantém o horário de cada um."
                  : "Os agendamentos filtrados serão apagados. Esta ação não pode ser desfeita."}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-40 overflow-y-auto rounded border border-border p-2 text-xs">
            {rows.map((r) => (
              <div key={r.id}>{personById.get(r.collaborator_id)?.full_name ?? "—"} · {detailOf(r)} · {formatDateBR(r.scheduled_date)}</div>
            ))}
          </div>
          {bulk !== "delete" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{bulk === "done" ? "Data real de realização" : "Nova data"}</Label>
                <Input type="date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} />
              </div>
              {bulk === "redo" && (
                <div className="space-y-1">
                  <Label>Novo horário (opcional)</Label>
                  <Input type="time" value={bulkTime} onChange={(e) => setBulkTime(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBulk(null)} disabled={runBulk.isPending}>Cancelar</Button>
            <Button
              variant={bulk === "delete" ? "destructive" : "default"}
              disabled={runBulk.isPending}
              onClick={() => bulk && runBulk.mutate({ kind: bulk, list: rows })}
            >
              {runBulk.isPending ? "Processando…" : bulk === "done" ? "Confirmar todos" : bulk === "redo" ? "Remarcar todos" : "Excluir todos"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!doneRow} onOpenChange={(v) => !v && setDoneRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar realização?</DialogTitle>
            <DialogDescription>
              {doneRow
                ? `${personById.get(doneRow.collaborator_id)?.full_name ?? ""} — ${detailOf(doneRow)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="done-date">Data real de realização</Label>
            <Input
              id="done-date"
              type="date"
              value={doneDate}
              onChange={(e) => setDoneDate(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              A validade é calculada a partir desta data.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDoneRow(null)}>
              Cancelar
            </Button>
            <Button
              disabled={complete.isPending}
              onClick={() => doneRow && complete.mutate({ row: doneRow, date: doneDate })}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reagendar */}
      <Dialog open={!!redoRow} onOpenChange={(v) => !v && setRedoRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agendamento não realizado</DialogTitle>
            <DialogDescription>Informe a nova data e horário. O agendamento continua pendente.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="redo-date">Nova data</Label>
              <Input id="redo-date" type="date" value={redoDate} onChange={(e) => setRedoDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="redo-time">Novo horário</Label>
              <Input id="redo-time" type="time" value={redoTime} onChange={(e) => setRedoTime(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRedoRow(null)}>
              Cancelar
            </Button>
            <Button
              disabled={reschedule.isPending}
              onClick={() => redoRow && reschedule.mutate({ row: redoRow, date: redoDate, time: redoTime })}
            >
              Reagendar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Excluir agendamento */}
      <AlertDialog open={!!deleteRow} onOpenChange={(v) => !v && setDeleteRow(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteRow
                ? `${APPOINTMENT_TYPE_LABEL[deleteRow.type]} — ${personById.get(deleteRow.collaborator_id)?.full_name ?? ""} em ${formatDateBR(deleteRow.scheduled_date)}. Esta ação não pode ser desfeita.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleteRow) remove.mutate(deleteRow);
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
