/**
 * Histórico do colaborador (botão entre Editar e Excluir na aba Colaboradores).
 * Junta, só para leitura:
 * - Programação (daily_status_entries): falta, atestado, médico, licença, abono, folga, férias,
 *   afastado, interjornada, ASO, treinamento, integração e quadros personalizados (com o título do dia);
 *   dias seguidos do mesmo quadro viram um período (fim de semana no meio não quebra).
 * - Ausências cadastradas: atestados (medical_leaves, com CID), férias (vacations) e folgas (days_off).
 *   Dia da Programação já coberto pelo cadastro do mesmo tipo não se repete. Nada com "feriado" (motivo, observação ou título do quadro, qualquer tipo) entra.
 * - Cadastro: admissão, aviso prévio, demissão, mudança de função e alteração salarial
 *   (collaborator_changes, gravado pelo gatilho; linhas de salário só chegam para quem vê salário — RLS can_see_salary).
 * - Experiência (migração 0269): quadro no topo com o período atual; quem edita colaboradores pode renovar
 *   (1º → 2º período, mais 45 dias) ou dispensar (inativa com a data de demissão escolhida).
 * - Integrações (client_integrations): todos os clientes em que a pessoa tem integração, inclusive as marcadas
 *   como Documentação, com data, validade e situação (ativos e inativos).
 * Filtro de tipos com seleção múltipla (MultiFilter) e período (DateRangePicker).
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { experienceInfo, secondPeriodEnd, secondPeriodStart, todaySP } from "@/lib/experience";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { fetchAll } from "@/lib/fetch-all";
import { docStatus } from "@/lib/doc-status";
import { MultiFilter } from "@/components/multi-filter";
import { DateRangePicker, type DayRange } from "@/components/date-range-picker";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Collaborator = Tables<"collaborators">;

/** Tipos do histórico, na ordem do filtro. */
const TYPES = [
  { key: "falta", label: "Falta", tone: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" },
  { key: "atestado", label: "Atestado", tone: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200" },
  { key: "medico", label: "Médico", tone: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200" },
  { key: "licenca", label: "Licença", tone: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200" },
  { key: "afastado", label: "Afastado", tone: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200" },
  { key: "abono", label: "Abono", tone: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200" },
  { key: "ferias", label: "Férias", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  { key: "folga", label: "Folga", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  { key: "interjornada", label: "Interjornada", tone: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
  { key: "aso", label: "ASO", tone: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
  { key: "treinamento", label: "Treinamento", tone: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
  { key: "integracao", label: "Integração", tone: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
  { key: "personalizada", label: "Personalizada", tone: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200" },
  { key: "funcao", label: "Mudança de função", tone: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200" },
  { key: "salario", label: "Alteração salarial", tone: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200" },
  { key: "experiencia", label: "Experiência", tone: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-200" },
  { key: "admissao", label: "Admissão", tone: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200" },
  { key: "aviso", label: "Aviso prévio", tone: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" },
  { key: "demissao", label: "Demissão", tone: "bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200" },
] as const;
const TYPE_BY_KEY = new Map<string, (typeof TYPES)[number]>(TYPES.map((t) => [t.key, t]));

type Event = {
  id: string;
  type: string;
  start: string;
  end: string;
  /** Dias contados (Programação: dias lançados; cadastro: dias corridos). */
  days: number | null;
  detail: string;
  source: "Programação" | "Ausências" | "Cadastro" | "Ficha de registro";
};

const br = (d: string) => d.split("-").reverse().join("/");
const toDate = (d: string) => new Date(`${d}T12:00:00`);
const addDays = (d: string, n: number) => {
  const x = toDate(d);
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000) + 1;
/** Entre a e b (exclusive) só há sábados e domingos (ou nada): os dias continuam o mesmo período. */
const onlyWeekendBetween = (a: string, b: string) => {
  for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) {
    const wd = toDate(d).getDay();
    if (wd !== 0 && wd !== 6) return false;
  }
  return true;
};

/** Registro com "feriado" no motivo, observação ou título (sem acento/caixa), de qualquer tipo, fica fora do histórico. */
const isHoliday = (...texts: (string | null | undefined)[]) =>
  texts.some((t) => !!t && t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes("feriado"));

type StatusRow = { id: string; box_key: string; notes: string | null; schedule_id: string; daily_schedules: { schedule_date: string } | null };

const money = (v: number | null) => (v == null ? "sem valor" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function CollaboratorHistoryDialog({
  collaborator, onOpenChange, canSeeSalary, canWrite = false, onChanged,
}: { collaborator: Collaborator | null; onOpenChange: (open: boolean) => void; canSeeSalary: boolean; canWrite?: boolean; onChanged?: () => void }) {
  const qc = useQueryClient();
  const [dismissDate, setDismissDate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [types, setTypes] = useState<string[]>([]);
  const [range, setRange] = useState<DayRange | null>(null);
  const id = collaborator?.id ?? "";

  /** Integrações por cliente (inclusive as marcadas como Documentação). */
  const integrations = useQuery({
    queryKey: ["collaborator-history", id, "integrations"],
    enabled: !!id,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("client_integrations")
        .select("id, integration_date, expires_at, documentation, notes, clients(name)")
        .eq("collaborator_id", id!)
        .order("integration_date", { ascending: false });
      if (error) throw error;
      return (rows ?? []).sort((a, b) => (a.clients?.name ?? "").localeCompare(b.clients?.name ?? "", "pt-BR"));
    },
  });

  const data = useQuery({
    queryKey: ["collaborator-history", id],
    enabled: !!id,
    queryFn: async () => {
      const [status, leaves, vacations, daysOff, changes, positions] = await Promise.all([
        fetchAll<StatusRow>((a, b) => supabase
          .from("daily_status_entries")
          .select("id, box_key, notes, schedule_id, daily_schedules(schedule_date)")
          .eq("collaborator_id", id)
          .order("id")
          .range(a, b) as unknown as PromiseLike<{ data: StatusRow[] | null; error: unknown }>),
        supabase.from("medical_leaves").select("id, start_date, end_date, cid, cid_description, notes").eq("collaborator_id", id),
        supabase.from("vacations").select("id, start_date, end_date, status, notes").eq("collaborator_id", id),
        supabase.from("days_off").select("id, date, end_date, reason, notes").eq("collaborator_id", id),
        supabase.from("collaborator_changes").select("id, kind, effective_date, old_position_id, new_position_id, old_position_label, new_position_label, old_salary, new_salary, source, note, created_at").eq("collaborator_id", id),
        supabase.from("positions").select("id, name"),
      ]);
      for (const r of [leaves, vacations, daysOff, changes, positions]) if (r.error) throw r.error;
      const scheduleIds = [...new Set(status.filter((s) => s.box_key === "personalizada").map((s) => s.schedule_id))];
      const titles = new Map<string, string>();
      for (let i = 0; i < scheduleIds.length; i += 200) {
        const { data: t, error } = await supabase
          .from("schedule_box_titles")
          .select("schedule_id, title")
          .eq("box_key", "personalizada")
          .in("schedule_id", scheduleIds.slice(i, i + 200));
        if (error) throw error;
        (t ?? []).forEach((x) => titles.set(x.schedule_id, x.title));
      }
      return {
        status, titles, leaves: leaves.data ?? [], vacations: vacations.data ?? [], daysOff: daysOff.data ?? [],
        changes: changes.data ?? [], positionName: new Map((positions.data ?? []).map((p) => [p.id, p.name])),
      };
    },
  });

  const events = useMemo<Event[]>(() => {
    if (!data.data || !collaborator) return [];
    const { status, titles, leaves, vacations, daysOff, changes, positionName } = data.data;
    const out: Event[] = [];

    // Cadastros de ausência
    const cov = { atestado: [] as { start: string; end: string }[], ferias: [] as { start: string; end: string }[], folga: [] as { start: string; end: string }[] };
    const covered: Record<string, { start: string; end: string }[]> = cov;
    for (const l of leaves) {
      cov.atestado.push({ start: l.start_date, end: l.end_date });
      const cid = [l.cid, l.cid_description].filter(Boolean).join(" – ");
      out.push({ id: `ml-${l.id}`, type: "atestado", start: l.start_date, end: l.end_date, days: daysBetween(l.start_date, l.end_date), detail: [cid && `CID ${cid}`, l.notes].filter(Boolean).join(" · "), source: "Ausências" });
    }
    for (const v of vacations) {
      if (v.status !== "cancelled") cov.ferias.push({ start: v.start_date, end: v.end_date });
      out.push({ id: `va-${v.id}`, type: "ferias", start: v.start_date, end: v.end_date, days: daysBetween(v.start_date, v.end_date), detail: [v.status === "cancelled" ? "Cancelada" : "", v.notes].filter(Boolean).join(" · "), source: "Ausências" });
    }
    for (const d of daysOff) {
      const end = d.end_date ?? d.date;
      cov.folga.push({ start: d.date, end });
      // Folga de feriado não entra no histórico (o dia continua coberto, para não voltar pela Programação).
      if (isHoliday(d.reason, d.notes)) continue;
      out.push({ id: `do-${d.id}`, type: "folga", start: d.date, end, days: daysBetween(d.date, end), detail: [d.reason, d.notes].filter(Boolean).join(" · "), source: "Ausências" });
    }

    // Programação: agrupa dias seguidos do mesmo quadro (e mesmo título, no personalizado)
    const days = status
      .filter((s) => s.daily_schedules?.schedule_date)
      .map((s) => {
        const date = s.daily_schedules!.schedule_date;
        const integ = s.box_key.startsWith("integracao");
        const type = integ ? "integracao" : s.box_key;
        const label = integ
          ? s.box_key.slice("integracao:".length) || ""
          : s.box_key === "personalizada" ? titles.get(s.schedule_id) ?? "" : "";
        return { id: s.id, date, type, label, notes: s.notes?.trim() ?? "" };
      })
      .filter((s) => !(covered[s.type] ?? []).some((c) => s.date >= c.start && s.date <= c.end))
      .filter((s) => !isHoliday(s.notes, s.label))
      .sort((a, b) => a.type.localeCompare(b.type) || a.label.localeCompare(b.label) || a.date.localeCompare(b.date));
    let cur: (Event & { label: string; notes: Set<string> }) | null = null;
    const flush = () => {
      if (!cur) return;
      out.push({ ...cur, detail: [cur.label, ...cur.notes].filter(Boolean).join(" · ") });
      cur = null;
    };
    for (const d of days) {
      if (cur && cur.type === d.type && cur.label === d.label && (d.date === cur.end || onlyWeekendBetween(cur.end, d.date))) {
        if (d.date !== cur.end) cur.days = (cur.days ?? 0) + 1;
        cur.end = d.date;
        if (d.notes) cur.notes.add(d.notes);
        continue;
      }
      flush();
      cur = { id: `st-${d.id}`, type: d.type, start: d.date, end: d.date, days: 1, detail: "", source: "Programação", label: d.label, notes: new Set(d.notes ? [d.notes] : []) };
    }
    flush();

    // Cadastro
    if (collaborator.hire_date) out.push({ id: "hire", type: "admissao", start: collaborator.hire_date, end: collaborator.hire_date, days: null, detail: "", source: "Cadastro" });
    if (collaborator.notice_start) {
      const end = collaborator.notice_end ?? collaborator.notice_start;
      out.push({ id: "notice", type: "aviso", start: collaborator.notice_start, end, days: daysBetween(collaborator.notice_start, end), detail: "", source: "Cadastro" });
    }
    for (const c of changes) {
      if (c.kind === "funcao") {
        // Cargo pelo cadastro de funções; sem vínculo (importado da ficha), o nome como está na ficha.
        const name = (pid: string | null, label: string | null) => (pid ? positionName.get(pid) ?? label ?? "função excluída" : label ?? "sem função");
        const detail = [`${name(c.old_position_id, c.old_position_label)} → ${name(c.new_position_id, c.new_position_label)}`, c.note].filter(Boolean).join(" · ");
        out.push({ id: `ch-${c.id}`, type: "funcao", start: c.effective_date, end: c.effective_date, days: null, detail, source: c.source === "ficha" ? "Ficha de registro" : "Cadastro" });
      } else if (c.kind === "experiencia") {
        out.push({ id: `ch-${c.id}`, type: "experiencia", start: c.effective_date, end: c.effective_date, days: null, detail: c.note ?? "", source: "Cadastro" });
      } else if (c.kind === "salario" && canSeeSalary) {
        const detail = [`${money(c.old_salary)} → ${money(c.new_salary)}`, c.note].filter(Boolean).join(" · ");
        out.push({ id: `ch-${c.id}`, type: "salario", start: c.effective_date, end: c.effective_date, days: null, detail, source: c.source === "ficha" ? "Ficha de registro" : "Cadastro" });
      }
    }
    if (collaborator.termination_date) out.push({ id: "term", type: "demissao", start: collaborator.termination_date, end: collaborator.termination_date, days: null, detail: "", source: "Cadastro" });

    return out.filter((e) => !isHoliday(e.detail)).sort((a, b) => b.start.localeCompare(a.start) || b.end.localeCompare(a.end));
  }, [data.data, collaborator, canSeeSalary]);

  const filtered = useMemo(
    () => events.filter((e) => (types.length === 0 || types.includes(e.type)) && (!range || (e.start <= range.to && e.end >= range.from))),
    [events, types, range],
  );

  /** Totais por tipo do que está na tela (dias lançados/corridos; eventos sem dias contam 1). */
  const totals = useMemo(() => {
    const m = new Map<string, { n: number; days: number }>();
    for (const e of filtered) {
      const t = m.get(e.type) ?? { n: 0, days: 0 };
      t.n += 1;
      t.days += e.days ?? 0;
      m.set(e.type, t);
    }
    return TYPES.filter((t) => m.has(t.key)).map((t) => ({ ...t, ...m.get(t.key)! }));
  }, [filtered]);

  const exp = collaborator ? experienceInfo(collaborator) : null;
  const expActive = !!collaborator && collaborator.status === "active" && !!exp && (exp.phase === "first" || exp.phase === "second");

  /** Renovar (1º → 2º período) ou dispensar (inativa com a data de demissão; o gatilho tira das escalações). */
  const updateExperience = async (patch: Record<string, unknown>, ok: string) => {
    if (!collaborator) return;
    setBusy(true);
    const { error } = await supabase.from("collaborators").update(patch as never).eq("id", collaborator.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(ok);
    setDismissDate(null);
    qc.invalidateQueries({ queryKey: ["collaborator-history", collaborator.id] });
    onChanged?.();
  };
  const renew = () => {
    if (!exp || !confirm(`Renovar a experiência por mais 45 dias (até ${br(secondPeriodEnd(exp.start))})?`)) return;
    void updateExperience({ experience_status: "second" }, "Experiência renovada.");
  };
  const dismiss = () => {
    if (!dismissDate) { toast.error("Informe a data da dispensa."); return; }
    if (collaborator?.hire_date && dismissDate < collaborator.hire_date) { toast.error("A dispensa não pode ser antes da admissão."); return; }
    if (!confirm(`Dispensar ${collaborator?.full_name} em ${br(dismissDate)}? O colaborador fica inativo e sai das escalações a partir dessa data.`)) return;
    void updateExperience({ experience_status: "dismissed", status: "inactive", termination_date: dismissDate }, "Colaborador dispensado.");
  };

  const present = useMemo(() => new Set(events.map((e) => e.type)), [events]);
  const options = TYPES.filter((t) => t.key !== "salario" || canSeeSalary).map((t) => ({ value: t.key, label: present.has(t.key) ? t.label : `${t.label} (sem registros)` }));

  return (
    <Dialog
      open={!!collaborator}
      onOpenChange={(o) => {
        if (!o) { setTypes([]); setRange(null); setDismissDate(null); }
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Histórico — {collaborator?.full_name}</DialogTitle>
        </DialogHeader>

        {expActive && exp && (
          <div className={`flex flex-wrap items-end gap-3 rounded-md border p-3 ${exp.overdue ? "border-destructive/50 bg-destructive/5" : "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30"}`}>
            <div className="mr-auto text-sm">
              <div className="font-medium">Em experiência — {exp.phase === "first" ? "1º período" : "2º período (renovado)"}</div>
              <div className="text-muted-foreground">
                {br(exp.phase === "first" ? exp.start : secondPeriodStart(exp.start))} a {br(exp.end)}
                {exp.overdue && <span className="ml-1 font-medium text-destructive">· venceu sem renovação</span>}
              </div>
            </div>
            {canWrite && (
              <>
                {exp.phase === "first" && <Button variant="outline" size="sm" disabled={busy} onClick={renew}>Renovar por mais 45 dias</Button>}
                {dismissDate === null ? (
                  <Button variant="destructive" size="sm" disabled={busy} onClick={() => setDismissDate(exp.overdue ? todaySP() : exp.end)}>Dispensar</Button>
                ) : (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="dismiss-date" className="block">Data da dispensa</Label>
                      <Input id="dismiss-date" type="date" className="w-40" value={dismissDate} onChange={(e) => setDismissDate(e.target.value)} />
                    </div>
                    <Button variant="destructive" size="sm" disabled={busy} onClick={dismiss}>Confirmar dispensa</Button>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setDismissDate(null)}>Cancelar</Button>
                  </>
                )}
              </>
            )}
          </div>
        )}

        <div className="rounded-md border p-3">
          <div className="mb-2 text-sm font-medium">
            Integrações por cliente{integrations.data ? ` (${integrations.data.length})` : ""}
          </div>
          {integrations.isLoading ? (
            <div className="text-sm text-muted-foreground">Carregando...</div>
          ) : !integrations.data?.length ? (
            <div className="text-sm text-muted-foreground">Nenhuma integração registrada.</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {integrations.data.map((i) => {
                const st = i.documentation ? "documentation" : docStatus(i.expires_at, todaySP());
                const look = {
                  valid: { label: "Válida", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
                  expiring: { label: "Vencendo", tone: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" },
                  expired: { label: "Vencida", tone: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" },
                  documentation: { label: "Documentação", tone: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200" },
                }[st];
                return (
                  <div key={i.id} className="rounded-md border px-2.5 py-1.5 text-xs" title={i.notes ?? undefined}>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{i.clients?.name ?? "—"}</span>
                      <Badge variant="outline" className={`border-0 ${look.tone}`}>{look.label}</Badge>
                    </div>
                    <div className="text-muted-foreground">
                      Integração {br(i.integration_date)}{i.expires_at ? ` · validade ${br(i.expires_at)}` : ""}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <MultiFilter title="Tipos" options={options} values={types} onChange={setTypes} noun="tipos" className="w-56" />
          <DateRangePicker value={range} onChange={setRange} onClear={() => setRange(null)} emptyLabel="Todo o histórico" />
          <div className="ml-auto pb-2 text-sm text-muted-foreground">{filtered.length} de {events.length}</div>
        </div>

        {totals.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {totals.map((t) => (
              <span key={t.key} className={`rounded-md px-2 py-1 text-xs font-medium ${t.tone}`}>
                {t.label}: {t.n}{t.days > 0 ? ` (${t.days} ${t.days === 1 ? "dia" : "dias"})` : ""}
              </span>
            ))}
          </div>
        )}

        <div className="max-h-[60vh] overflow-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tipo</TableHead>
                <TableHead>Período</TableHead>
                <TableHead className="text-right">Dias</TableHead>
                <TableHead>Detalhes</TableHead>
                <TableHead>Origem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.isLoading ? (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Carregando…</TableCell></TableRow>
              ) : data.error ? (
                <TableRow><TableCell colSpan={5} className="text-center text-destructive">Não foi possível carregar o histórico.</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Nenhum registro.</TableCell></TableRow>
              ) : (
                filtered.map((e) => {
                  const t = TYPE_BY_KEY.get(e.type);
                  return (
                    <TableRow key={e.id}>
                      <TableCell><span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${t?.tone ?? ""}`}>{t?.label ?? e.type}</span></TableCell>
                      <TableCell className="whitespace-nowrap">{e.start === e.end ? br(e.start) : `${br(e.start)} a ${br(e.end)}`}</TableCell>
                      <TableCell className="text-right">{e.days ?? "—"}</TableCell>
                      <TableCell className="max-w-xs text-sm">{e.detail || "—"}</TableCell>
                      <TableCell><Badge variant="outline">{e.source}</Badge></TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
