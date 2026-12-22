import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, CalendarClock, CalendarPlus, ChevronLeft, ChevronRight, Copy, CopyPlus, Filter, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchSelect } from "@/components/search-select";
import { useScUsers } from "@/components/compras/sc-shared";
import { ANSWER_LABEL, type ScheduleResponse } from "@/components/compras/cronograma-aviso";
import {
  DEFAULT_GUIDANCE, MONTHS, REQUEST_KINDS, addDays, buildSchedule, dm, expandExceptions, iso, joinDates, mergeExceptions, scheduleMessage, weekday,
  type ScheduleException, type ScheduleKind,
} from "@/lib/purchase-schedule";

type Saved = { month: string; exceptions: ScheduleException[]; message: string | null };
type Participant = { user_id: string; required: boolean };
type Reminder = { days: number; time: string };
type EventRow = {
  id: string; month: string; kind: ScheduleKind; label: string; dates: string[]; due: string | null; note: string | null; guidance: string | null;
  participants: Participant[]; reminders: Reminder[]; reminders_sent: string[]; color: string | null; category: string | null; reminded_at: string | null; auto: boolean; moved_from: string[] | null;
};
type EventForm = {
  id?: string | undefined; month: string; kind: ScheduleKind; label: string; dates: string[]; guidance: string; participants: Participant[];
  reminders: { days: string; time: string }[]; sent: string[]; color: string | null; category: string; auto: boolean; moved_from: string[] | null; note: string | null;
};

const KIND_CLASS: Record<ScheduleKind, string> = {
  inventario: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  compra: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  mars: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "mars-compra": "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  ferramentas: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  consumo: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  papelaria: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  manual: "bg-primary/15 text-primary",
};
/** Cores que o usuário pode escolher para o evento (vazio = cor do tipo). */
const COLORS: { key: string; label: string; chip: string; dot: string }[] = [
  { key: "azul", label: "Azul", chip: "bg-blue-500/20 text-blue-700 dark:text-blue-300", dot: "bg-blue-500" },
  { key: "verde", label: "Verde", chip: "bg-green-500/20 text-green-700 dark:text-green-300", dot: "bg-green-500" },
  { key: "amarelo", label: "Amarelo", chip: "bg-yellow-400/25 text-yellow-800 dark:text-yellow-300", dot: "bg-yellow-400" },
  { key: "laranja", label: "Laranja", chip: "bg-orange-500/20 text-orange-700 dark:text-orange-300", dot: "bg-orange-500" },
  { key: "vermelho", label: "Vermelho", chip: "bg-red-500/20 text-red-700 dark:text-red-300", dot: "bg-red-500" },
  { key: "rosa", label: "Rosa", chip: "bg-pink-500/20 text-pink-700 dark:text-pink-300", dot: "bg-pink-500" },
  { key: "roxo", label: "Roxo", chip: "bg-purple-500/20 text-purple-700 dark:text-purple-300", dot: "bg-purple-500" },
  { key: "cinza", label: "Cinza", chip: "bg-zinc-500/20 text-zinc-700 dark:text-zinc-300", dot: "bg-zinc-500" },
];
const chipClass = (kind: ScheduleKind, color: string | null | undefined) => COLORS.find((c) => c.key === color)?.chip ?? KIND_CLASS[kind] ?? KIND_CLASS.manual;
/** Categoria do evento (filtro e popup); o padrão vem do tipo gerado pelas regras. */
const CATEGORIES = [{ v: "inventario", l: "Inventário" }, { v: "envio_sc", l: "Envio de SC" }, { v: "comprar", l: "Comprar" }];
const NO_CAT = "__sem__";
const categoryOf = (kind: ScheduleKind): string | null =>
  kind === "inventario" || kind === "mars" ? "inventario" : REQUEST_KINDS.includes(kind) ? "envio_sc" : kind === "compra" || kind === "mars-compra" ? "comprar" : null;
const FILTER_KEY = "ab5.cronograma.filtro";
type ScheduleFilter = { cats: string[] | null; people: string[] | null }; // null = todos
const REMIND = [
  { v: "0", l: "No dia" }, { v: "1", l: "1 dia antes" }, { v: "2", l: "2 dias antes" },
  { v: "3", l: "3 dias antes" }, { v: "7", l: "1 semana antes" },
];
const WEEK = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const ym = (y: number, m: number) => iso(y, m, 1);
const todaySP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const monthKey = (d: string) => `${d.slice(0, 7)}-01`;
/** Mesma chave que purchase_schedule_remind() grava em reminders_sent (dias|HH:MI|{datas}). */
const reminderKey = (days: string | number, time: string, dates: string[]) => `${Number(days)}|${(time || "08:00").slice(0, 5)}|{${[...dates].sort().join(",")}}`;

/** Aba Cronograma do Comprador: calendário mensal da programação de compras (só orientação, não trava nada). Cada evento
 *  abre com data, orientação, participantes e lembrete (enviado pelas notificações do HUB); dá para incluir evento à mão. */
/** readOnly: cópia da aba Comprador na aba Solicitações, só para ver e filtrar (as alterações ficam na aba Comprador). */
export function CronogramaPanel({ readOnly = false }: { readOnly?: boolean } = {}) {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  // Só quem tem a alçada Comprador programa e altera (purchase_schedule_can_edit, o mesmo teste das políticas); os demais só veem.
  const editor = useQuery({
    queryKey: ["purchase-schedule-can-edit", user?.id],
    staleTime: 10 * 60_000,
    queryFn: async () => !!(await supabase.rpc("purchase_schedule_can_edit" as never)).data,
  });
  const canEdit = !readOnly && editor.data === true;
  // Filtro do calendário (categoria e participante), guardado no navegador.
  const [filter, setFilterState] = useState<ScheduleFilter>(() => {
    try { return { cats: null, people: null, ...JSON.parse(localStorage.getItem(FILTER_KEY) ?? "{}") }; } catch { return { cats: null, people: null }; }
  });
  const setFilter = (f: ScheduleFilter) => { setFilterState(f); try { localStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* ignora */ } };
  const visible = (e: EventRow) =>
    (!filter.cats || filter.cats.includes(e.category ?? NO_CAT)) &&
    (!filter.people || (e.participants ?? []).some((p) => filter.people!.includes(p.user_id)) || (filter.people.includes(NO_CAT) && !(e.participants ?? []).length));
  const today = todaySP();
  const [cur, setCur] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }));
  const shift = (n: number) => setCur(({ y, m }) => { const t = y * 12 + (m - 1) + n; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; });
  const curMonth = ym(cur.y, cur.m);
  const [refreshing, setRefreshing] = useState(false);
  const prevMonth = ym(cur.m === 1 ? cur.y - 1 : cur.y, cur.m === 1 ? 12 : cur.m - 1);
  // Evento guardado no mês seguinte mas movido para este (ex.: inventário de janeiro feito em 28-30/12) também aparece aqui.
  const nextMonth = ym(cur.m === 12 ? cur.y + 1 : cur.y, cur.m === 12 ? 1 : cur.m + 1);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["purchase-schedule"] }); qc.invalidateQueries({ queryKey: ["purchase-schedule-events"] }); };

  const saved = useQuery({
    queryKey: ["purchase-schedule", curMonth],
    queryFn: async () => ((await supabase.from("purchase_schedules" as never).select("month, exceptions, message").eq("month", curMonth).maybeSingle()).data ?? null) as Saved | null,
  });
  // Eventos do mês e do anterior (compras do fim do mês caem no seguinte).
  const events = useQuery({
    queryKey: ["purchase-schedule-events", curMonth],
    queryFn: async () => ((await supabase.from("purchase_schedule_events" as never).select("*").in("month", [prevMonth, curMonth, nextMonth])).data ?? []) as EventRow[],
  });
  const users = useScUsers();
  const userName = useMemo(() => new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"])), [users.data]);
  const userOptions = useMemo(() => (users.data ?? []).filter((u) => u.active).map((u) => ({ value: u.id, label: u.full_name || u.email || "—", hint: u.email ?? undefined })), [users.data]);

  const holidaysOf = async (y: number, m: number) => {
    const end = addDays(iso(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1), 14);
    const { data } = await supabase.from("holidays").select("date, name").gte("date", addDays(iso(y, m, 1), -7)).lte("date", end);
    return new Map((data ?? []).map((h) => [h.date as string, h.name as string]));
  };
  const holidays = useQuery({ queryKey: ["purchase-schedule-holidays", cur.y, cur.m], queryFn: () => holidaysOf(cur.y, cur.m) });

  // Calendário: semanas de segunda a domingo.
  const cells = useMemo(() => {
    const first = iso(cur.y, cur.m, 1);
    let start = first;
    while (weekday(start) !== 1) start = addDays(start, -1);
    const out: string[] = [];
    for (let d = start; out.length < 42; d = addDays(d, 1)) out.push(d);
    return out.slice(0, out[35]!.slice(5, 7) === first.slice(5, 7) ? 42 : 35);
  }, [cur]);
  const byDay = useMemo(() => {
    const map = new Map<string, EventRow[]>();
    for (const e of (events.data ?? []).filter(visible)) for (const d of e.dates) map.set(d, [...(map.get(d) ?? []), e]);
    for (const list of map.values()) list.sort((a, b) => a.dates[0]!.localeCompare(b.dates[0]!) || a.label.localeCompare(b.label));
    return map;
  }, [events.data, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  const peopleInEvents = useMemo(() => {
    const ids = new Set((events.data ?? []).flatMap((e) => (e.participants ?? []).map((p) => p.user_id)));
    return [...ids].map((id) => ({ id, name: userName.get(id) ?? "Usuário" })).sort((a, b) => a.name.localeCompare(b.name));
  }, [events.data, userName]);
  const toggle = (list: string[] | null, all: string[], v: string, on: boolean) => {
    const cur = list ?? all;
    const next = on ? [...new Set([...cur, v])] : cur.filter((x) => x !== v);
    return next.length === all.length && all.every((x) => next.includes(x)) ? null : next;
  };
  const filtered = !!filter.cats || !!filter.people;
  const excByDay = useMemo(() => expandExceptions(saved.data?.exceptions ?? []), [saved.data]);

  /** Refaz a mensagem do WhatsApp do mês a partir dos eventos gravados (datas mudadas e eventos manuais entram). */
  const rebuildMessage = async (month: string) => {
    const [y, m] = [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
    const [{ data: ev }, { data: sc }] = await Promise.all([
      supabase.from("purchase_schedule_events" as never).select("*").eq("month", month),
      supabase.from("purchase_schedules" as never).select("exceptions").eq("month", month).maybeSingle(),
    ]);
    // A mensagem traz só os eventos das categorias Inventário e Envio de SC, com as datas do calendário.
    const rows = ((ev ?? []) as EventRow[])
      .filter((r) => ["inventario", "envio_sc"].includes(r.category ?? categoryOf(r.kind) ?? ""))
      .sort((a, b) => (a.dates.slice().sort()[0] ?? "").localeCompare(b.dates.slice().sort()[0] ?? "") || a.label.localeCompare(b.label));
    const exceptions = ((sc as { exceptions?: ScheduleException[] } | null)?.exceptions ?? []);
    const auto = buildSchedule(y, m, await holidaysOf(y, m), exceptions);
    const moved = new Set(rows.filter((r) => r.moved_from).map((r) => r.label));
    const adjustments = [
      ...auto.adjustments.filter((a) => rows.some((r) => r.auto && r.label === a.label) && !moved.has(a.label)).map((a) => a.text),
      ...rows.filter((r) => r.moved_from && joinDates(r.moved_from) !== joinDates(r.dates)).map((r) => `${r.label}: alterado de ${joinDates(r.moved_from!)} para ${joinDates(r.dates)}.`),
    ];
    const message = scheduleMessage(m, rows, adjustments);
    const { error } = await supabase.from("purchase_schedules" as never).upsert({ month, exceptions, message, updated_at: new Date().toISOString() } as never, { onConflict: "month" });
    if (error) throw error;
    return message;
  };

  // Popup "Programar compras": mês + exceções De/Até (Até vazio = só o dia).
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ month: string; exceptions: ScheduleException[] }>({ month: "", exceptions: [] });
  const [preview, setPreview] = useState<string | null>(null);
  const openForm = () => {
    const merged = mergeExceptions(saved.data?.exceptions ?? []);
    setForm({ month: curMonth.slice(0, 7), exceptions: merged.length ? merged : [{ date: "", to: "", reason: "" }] });
    setPreview(null);
    setOpen(true);
  };
  const setExc = (i: number, p: Partial<ScheduleException>) => setForm((f) => ({ ...f, exceptions: f.exceptions.map((e, j) => (j === i ? { ...e, ...p } : e)) }));
  const program = useMutation({
    mutationFn: async () => {
      const [y, m] = form.month.split("-").map(Number) as [number, number];
      const month = ym(y, m);
      const exceptions = form.exceptions.filter((e) => e.date).map((e) => ({ date: e.date, ...(e.to && e.to > e.date ? { to: e.to } : {}), reason: e.reason.trim() }));
      const r = buildSchedule(y, m, await holidaysOf(y, m), exceptions);
      // Eventos automáticos são refeitos; orientação, participantes e lembrete ficam (pelo nome do evento). Os manuais ficam.
      const { data: old } = await supabase.from("purchase_schedule_events" as never).select("*").eq("month", month).eq("auto", true);
      const prev = new Map(((old ?? []) as EventRow[]).map((o) => [o.label, o]));
      const { error: delErr } = await supabase.from("purchase_schedule_events" as never).delete().eq("month", month).eq("auto", true);
      if (delErr) throw delErr;
      const rows = r.events.map((e) => {
        const o = prev.get(e.label);
        return {
          month, kind: e.kind, label: e.label, dates: e.dates, due: e.due ?? null, note: e.note ?? null, auto: true,
          guidance: o?.guidance ?? (REQUEST_KINDS.includes(e.kind) ? DEFAULT_GUIDANCE : null), color: o?.color ?? null, category: o?.category ?? categoryOf(e.kind),
          participants: o?.participants ?? [], reminders: o?.reminders ?? [],
        };
      });
      const { error } = await supabase.from("purchase_schedule_events" as never).insert(rows as never);
      if (error) throw error;
      const { error: e2 } = await supabase.from("purchase_schedules" as never).upsert({ month, exceptions, events: [], updated_at: new Date().toISOString() } as never, { onConflict: "month" });
      if (e2) throw e2;
      return { y, m, message: await rebuildMessage(month) };
    },
    onSuccess: ({ y, m, message }) => { toast.success(`Cronograma de ${MONTHS[m - 1]} programado`); refresh(); setCur({ y, m }); setPreview(message); },
    onError: (e: Error) => toast.error(e.message),
  });

  // Evento: abrir, mudar data, orientação, participantes e lembrete; ou incluir à mão.
  const [ev, setEv] = useState<EventForm | null>(null);
  const responses = useQuery({
    queryKey: ["purchase-schedule-responses", ev?.id],
    enabled: !!ev?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_schedule_responses" as never).select("*").eq("event_id", ev!.id!).order("day");
      if (error) throw error;
      return (data ?? []) as unknown as ScheduleResponse[];
    },
  });
  const [addUser, setAddUser] = useState("");
  const openEvent = (e: EventRow) => setEv({
    id: e.id, month: e.month, kind: e.kind, label: e.label, dates: e.dates.slice().sort(), guidance: e.guidance ?? "", participants: e.participants ?? [],
    reminders: (e.reminders ?? []).map((r) => ({ days: String(r.days), time: r.time.slice(0, 5) })), sent: e.reminders_sent ?? [], auto: e.auto, moved_from: e.moved_from,
    note: e.note, color: e.color ?? null, category: e.category ?? categoryOf(e.kind) ?? "",
  });
  const newEvent = (date?: string) => {
    const d = date ?? (today.slice(0, 7) === curMonth.slice(0, 7) ? today : curMonth);
    setEv({ month: monthKey(d), kind: "manual", label: "", dates: [d], guidance: "", participants: [], reminders: [{ days: "1", time: "08:00" }], sent: [], auto: false, moved_from: null, note: null, color: null, category: "" });
  };
  const setDate = (i: number, v: string) => setEv((f) => f && { ...f, dates: f.dates.map((d, j) => (j === i ? v : d)) });
  const saveEvent = useMutation({
    mutationFn: async () => {
      const f = ev!;
      const dates = [...new Set(f.dates.filter(Boolean))].sort();
      if (!f.label.trim()) throw new Error("Informe o título do evento");
      if (!dates.length) throw new Error("Informe ao menos uma data");
      const orig = (events.data ?? []).find((x) => x.id === f.id);
      const changed = !!orig && joinDates(orig.dates.slice().sort()) !== joinDates(dates);
      const month = f.id ? f.month : monthKey(dates[0]!);
      const row = {
        month, kind: f.kind, label: f.label.trim(), dates, guidance: f.guidance.trim() || null, participants: f.participants,
        color: f.color, category: f.category || null,
        reminders: [...new Map(f.reminders.map((r) => [`${r.days}|${r.time || "08:00"}`, { days: Number(r.days), time: r.time || "08:00" }])).values()],
        remind_days: null, auto: f.auto,
        moved_from: f.auto && changed ? orig!.moved_from ?? orig!.dates.slice().sort() : f.moved_from,
        ...(f.id ? {} : { note: null }),
      };
      const q = f.id
        ? supabase.from("purchase_schedule_events" as never).update(row as never).eq("id", f.id)
        : supabase.from("purchase_schedule_events" as never).insert(row as never);
      const { error } = await q;
      if (error) throw error;
      await rebuildMessage(month);
    },
    onSuccess: () => { toast.success("Evento salvo"); setEv(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const deleteEvent = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("purchase_schedule_events" as never).delete().eq("id", ev!.id!);
      if (error) throw error;
      await rebuildMessage(ev!.month);
    },
    onSuccess: () => { toast.success("Evento excluído"); setEv(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast.success("Mensagem copiada"), () => toast.error("Não foi possível copiar"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Mês anterior" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <h2 className="w-44 text-center text-base font-semibold capitalize">{MONTHS[cur.m - 1]} de {cur.y}</h2>
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Próximo mês" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="ghost" size="sm" onClick={() => setCur({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })}>Hoje</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant={filtered ? "secondary" : "outline"}><Filter className="h-4 w-4" /> Filtrar{filtered ? " (ativo)" : ""}</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-3">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Categorias</p>
                {[...CATEGORIES, { v: NO_CAT, l: "Sem categoria" }].map((c) => (
                  <label key={c.v} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={!filter.cats || filter.cats.includes(c.v)}
                      onCheckedChange={(on) => setFilter({ ...filter, cats: toggle(filter.cats, [...CATEGORIES.map((x) => x.v), NO_CAT], c.v, on === true) })} />
                    {c.l}
                  </label>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Participantes</p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {user && peopleInEvents.some((x) => x.id === user.id) && <button type="button" className="text-xs text-primary underline" onClick={() => setFilter({ ...filter, people: [user.id] })}>Só os meus</button>}
                  {[...peopleInEvents, { id: NO_CAT, name: "Sem participantes" }].map((u) => (
                    <label key={u.id} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox checked={!filter.people || filter.people.includes(u.id)}
                        onCheckedChange={(on) => setFilter({ ...filter, people: toggle(filter.people, [...peopleInEvents.map((x) => x.id), NO_CAT], u.id, on === true) })} />
                      <span className="truncate">{u.name}</span>
                    </label>
                  ))}
                </div>
              </div>
              <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setFilter({ cats: null, people: null })}>Exibir tudo</Button>
            </PopoverContent>
          </Popover>
          {canEdit && <>
          <Button variant="outline" onClick={() => newEvent()}><CalendarPlus className="h-4 w-4" /> Novo evento</Button>
          <Button onClick={openForm}><CalendarClock className="h-4 w-4" /> Programar compras</Button>
          </>}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Orientação para as solicitações do mês: nenhuma compra é travada por este cronograma. {canEdit ? "Clique num evento para mudar a data, escrever a orientação e escolher quem recebe o lembrete; clique num dia vazio para incluir um evento." : (readOnly ? "Clique num evento para ver os detalhes. As alterações são feitas pelos compradores, na aba Comprador." : "Clique num evento para ver os detalhes. Só os compradores alteram o cronograma.")}</p>

      <div className="overflow-x-auto rounded-md border">
        <div className="grid min-w-[760px] grid-cols-7">
          {WEEK.map((w) => <div key={w} className="border-b bg-muted/40 px-2 py-1.5 text-xs font-medium text-muted-foreground">{w}</div>)}
          {cells.map((d) => {
            const inMonth = Number(d.slice(5, 7)) === cur.m;
            const wd = weekday(d);
            const hol = holidays.data?.get(d);
            const exc = excByDay.get(d);
            return (
              <div key={d} className={`min-h-24 border-b border-r p-1.5 text-xs ${inMonth ? "" : "bg-muted/30 text-muted-foreground"} ${wd === 0 || wd === 6 ? "bg-muted/20" : ""} ${canEdit ? "cursor-pointer hover:bg-accent/30" : ""}`}
                onClick={canEdit ? () => newEvent(d) : undefined}>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 ${d === today ? "bg-primary text-primary-foreground" : ""}`}>{Number(d.slice(8, 10))}</span>
                  {hol && <span className="truncate text-[10px] text-destructive" title={hol}>{hol}</span>}
                </div>
                {exc !== undefined && inMonth && <div className="mb-1 truncate rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground" title={exc || "Sem compra programada"}>Sem compra: {exc || "exceção"}</div>}
                <div className="space-y-1">
                  {(byDay.get(d) ?? []).map((e) => (
                    <button key={e.id} type="button" className={`block w-full rounded px-1 py-0.5 text-left leading-tight hover:ring-1 hover:ring-current ${chipClass(e.kind, e.color)}`}
                      title={[e.label, e.note, e.participants?.length ? `${e.participants.length} participante(s)` : null].filter(Boolean).join(" · ")}
                      onClick={(x) => { x.stopPropagation(); openEvent(e); }}>
                      {e.reminders?.length > 0 && e.participants?.length > 0 && <Bell className="mr-0.5 inline h-2.5 w-2.5" aria-label="Com lembrete" />}{e.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {readOnly ? null : saved.data?.message ? (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Mensagem para o WhatsApp</h3>
            <div className="flex gap-2">
              {canEdit && <Button variant="outline" size="sm" disabled={refreshing} title="Reescreve a mensagem com as datas do calendário dos eventos de Inventário e Envio de SC"
                onClick={async () => {
                  setRefreshing(true);
                  try { await rebuildMessage(curMonth); await qc.invalidateQueries({ queryKey: ["purchase-schedule", curMonth] }); toast.success("Mensagem atualizada com as datas do calendário"); }
                  catch (err) { toast.error((err as Error).message); }
                  finally { setRefreshing(false); }
                }}><RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Atualizar</Button>}
              <Button variant="outline" size="sm" onClick={() => copy(saved.data!.message!)}><Copy className="h-3.5 w-3.5" /> Copiar</Button>
            </div>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm">{saved.data.message}</pre>
        </div>
      ) : !saved.isLoading && <p className="text-sm text-muted-foreground"><span className="capitalize">{MONTHS[cur.m - 1]}</span> ainda não foi programado.{canEdit ? " Use Programar compras." : ""}</p>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Programar compras</DialogTitle>
            <DialogDescription>As datas seguem as regras fixas do setor, só em dias úteis, já descontando os feriados cadastrados. Informe os períodos em que não pode haver solicitação de compra programada (férias, folgas, bloqueios).</DialogDescription>
          </DialogHeader>
          {preview ? (
            <pre className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-md border p-3 font-sans text-sm">{preview}</pre>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sched-month">Mês</Label>
                <Input id="sched-month" type="month" className="w-48" value={form.month} onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Exceções (sem compra programada)</Label>
                <p className="text-xs text-muted-foreground">Deixe o Até em branco para um dia só.</p>
                {form.exceptions.map((e, i) => (
                  <div key={i} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
                    <div className="space-y-0.5"><span className="text-xs text-muted-foreground">De</span>
                      <Input type="date" aria-label="Exceção de" className="w-40" value={e.date} onChange={(ev2) => setExc(i, { date: ev2.target.value })} /></div>
                    <div className="space-y-0.5"><span className="text-xs text-muted-foreground">Até (opcional)</span>
                      <Input type="date" aria-label="Exceção até" className="w-40" min={e.date || undefined} value={e.to ?? ""} onChange={(ev2) => setExc(i, { to: ev2.target.value })} /></div>
                    <Input placeholder="Motivo (ex.: férias da Vitória)" aria-label="Motivo da exceção" value={e.reason} onChange={(ev2) => setExc(i, { reason: ev2.target.value })} />
                    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Remover exceção" onClick={() => setForm((f) => ({ ...f, exceptions: f.exceptions.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setForm((f) => ({ ...f, exceptions: [...f.exceptions, { date: "", to: "", reason: "" }] }))}><Plus className="h-3.5 w-3.5" /> Adicionar período</Button>
              </div>
              {saved.data && form.month === curMonth.slice(0, 7) && <p className="text-xs text-muted-foreground">Este mês já tem cronograma: ao programar de novo, os eventos automáticos são refeitos (orientação, participantes e lembrete ficam). Os eventos incluídos à mão não mudam.</p>}
            </div>
          )}
          <DialogFooter>
            {preview ? <>
              <Button variant="outline" onClick={() => setOpen(false)}>Fechar</Button>
              <Button onClick={() => copy(preview)}><Copy className="h-4 w-4" /> Copiar mensagem</Button>
            </> : <>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button disabled={!form.month || program.isPending} onClick={() => program.mutate()}>Programar</Button>
            </>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!ev} onOpenChange={(o) => !o && setEv(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{ev?.id ? "Evento do cronograma" : "Novo evento de Compras"}</DialogTitle>
            <DialogDescription>{ev?.auto ? "Evento gerado pelas regras do cronograma." : "Evento incluído à mão."} O lembrete vai para os participantes pelas notificações do HUB (sino e e-mail/WhatsApp, conforme a preferência de cada um).</DialogDescription>
          </DialogHeader>
          {ev && <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="ev-title">Título</Label>
              <Input id="ev-title" value={ev.label} disabled={!canEdit} placeholder="Ex.: Enviar SC de itens de papelaria" onChange={(e) => setEv({ ...ev, label: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Categoria</Label>
              <Select value={ev.category || NO_CAT} disabled={!canEdit} onValueChange={(v) => setEv({ ...ev, category: v === NO_CAT ? "" : v })}>
                <SelectTrigger className="w-56" aria-label="Categoria do evento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CAT}>Sem categoria</SelectItem>
                  {CATEGORIES.map((c) => <SelectItem key={c.v} value={c.v}>{c.l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Cor</Label>
              <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Cor do evento">
                <button type="button" role="radio" aria-checked={!ev.color} disabled={!canEdit} onClick={() => setEv({ ...ev, color: null })}
                  className={`rounded px-2 py-1 text-xs ${KIND_CLASS[ev.kind] ?? KIND_CLASS.manual} ${!ev.color ? "ring-2 ring-foreground" : ""}`}>Padrão</button>
                {COLORS.map((c) => (
                  <button key={c.key} type="button" role="radio" aria-checked={ev.color === c.key} aria-label={c.label} title={c.label} disabled={!canEdit}
                    onClick={() => setEv({ ...ev, color: c.key })}
                    className={`h-6 w-6 rounded-full ${c.dot} ${ev.color === c.key ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`} />
                ))}
                <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${chipClass(ev.kind, ev.color)}`}>{ev.label || "Prévia"}</span>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Data{ev.dates.length > 1 ? "s" : ""}</Label>
              <div className="flex flex-wrap items-center gap-2">
                {ev.dates.map((d, i) => (
                  <div key={i} className="flex items-center gap-1">
                    <Input type="date" aria-label={`Data ${i + 1}`} className="w-40" value={d} disabled={!canEdit} onChange={(e) => setDate(i, e.target.value)} />
                    {canEdit && ev.dates.length > 1 && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remover data" onClick={() => setEv({ ...ev, dates: ev.dates.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>}
                  </div>
                ))}
                {canEdit && <Button variant="outline" size="sm" onClick={() => setEv({ ...ev, dates: [...ev.dates, ev.dates.at(-1) ? addDays(ev.dates.at(-1)!, 1) : today] })}><Plus className="h-3.5 w-3.5" /> Data</Button>}
              </div>
              {ev.dates.some((d) => d && (weekday(d) === 0 || weekday(d) === 6 || holidays.data?.has(d) || excByDay.has(d))) &&
                <p className="text-xs text-amber-600 dark:text-amber-400">Atenção: há data em fim de semana, feriado ou exceção.</p>}
              {ev.moved_from && <p className="text-xs text-muted-foreground">Data original pelas regras: {joinDates(ev.moved_from)}.</p>}
              {ev.note && <p className="text-xs text-muted-foreground">{ev.note}{ev.moved_from ? " (pela data original)" : ""}.</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="ev-guidance">Orientação</Label>
              <Textarea id="ev-guidance" rows={4} value={ev.guidance} disabled={!canEdit} placeholder={DEFAULT_GUIDANCE} onChange={(e) => setEv({ ...ev, guidance: e.target.value })} />
              {canEdit && !ev.guidance && <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setEv({ ...ev, guidance: DEFAULT_GUIDANCE })}>Usar o texto padrão de envio da SC</Button>}
            </div>
            <div className="space-y-2">
              <Label>Participantes</Label>
              {ev.participants.length > 0 && <ul className="divide-y rounded-md border">
                {ev.participants.map((p) => (
                  <li key={p.user_id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate">{userName.get(p.user_id) ?? "Usuário"}</span>
                      {(responses.data ?? []).filter((r) => r.user_id === p.user_id).map((r) => (
                        <span key={r.id} className="block text-xs text-muted-foreground">
                          {ANSWER_LABEL[r.answer] ?? r.answer}{ev.dates.length > 1 ? ` (dia ${dm(r.day)})` : ""} · respondeu em {new Date(r.answered_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{r.sc_id ? " · abriu SC" : ""}
                        </span>
                      ))}
                    </span>
                    <div className="flex items-center gap-1">
                      <Select value={p.required ? "req" : "opt"} disabled={!canEdit} onValueChange={(v) => setEv({ ...ev, participants: ev.participants.map((x) => (x.user_id === p.user_id ? { ...x, required: v === "req" } : x)) })}>
                        <SelectTrigger className="h-8 w-32" aria-label="Tipo de participação"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="req">Obrigatório</SelectItem><SelectItem value="opt">Opcional</SelectItem></SelectContent>
                      </Select>
                      {canEdit && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remover ${userName.get(p.user_id) ?? "participante"}`} onClick={() => setEv({ ...ev, participants: ev.participants.filter((x) => x.user_id !== p.user_id) })}><X className="h-4 w-4" /></Button>}
                    </div>
                  </li>
                ))}
              </ul>}
              {canEdit && <SearchSelect value={addUser} placeholder="Adicionar participante" options={userOptions.filter((o) => !ev.participants.some((p) => p.user_id === o.value))}
                onChange={(v) => { if (v) setEv({ ...ev, participants: [...ev.participants, { user_id: v, required: true }] }); setAddUser(""); }} />}
            </div>
            <div className="space-y-2">
              <Label>Lembretes</Label>
              {ev.reminders.length === 0 && <p className="text-xs text-muted-foreground">Sem lembrete.</p>}
              {ev.reminders.map((r, i) => {
                const first = [...ev.dates].filter(Boolean).sort()[0];
                const sent = ev.sent.includes(reminderKey(r.days, r.time, ev.dates.filter(Boolean)));
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <Bell className="h-4 w-4 text-muted-foreground" />
                    <Select value={r.days} disabled={!canEdit} onValueChange={(v) => setEv({ ...ev, reminders: ev.reminders.map((x, j) => (j === i ? { ...x, days: v } : x)) })}>
                      <SelectTrigger className="w-40" aria-label={`Quando enviar o lembrete ${i + 1}`}><SelectValue /></SelectTrigger>
                      <SelectContent>{REMIND.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
                    </Select>
                    <span className="text-sm text-muted-foreground">às</span>
                    <Input type="time" aria-label={`Horário do lembrete ${i + 1}`} className="w-28" value={r.time} disabled={!canEdit} onChange={(e) => setEv({ ...ev, reminders: ev.reminders.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)) })} />
                    {first && <span className="text-xs text-muted-foreground">{sent ? "já enviado" : `envia em ${dm(addDays(first, -Number(r.days)))}`}</span>}
                    {canEdit && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remover lembrete ${i + 1}`} onClick={() => setEv({ ...ev, reminders: ev.reminders.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>}
                  </div>
                );
              })}
              {canEdit && <Button variant="outline" size="sm" onClick={() => setEv({ ...ev, reminders: [...ev.reminders, { days: ev.reminders.length ? "0" : "1", time: "08:00" }] })}><Plus className="h-3.5 w-3.5" /> Adicionar lembrete</Button>}
              {ev.reminders.length > 0 && <p className="text-xs text-muted-foreground">{ev.participants.length ? `Vai para ${ev.participants.length} participante(s), pelo horário de Brasília.` : "Inclua participantes para o lembrete ser enviado."} Mudando a data, os lembretes voltam a valer.</p>}
            </div>
          </div>}
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-1">
              {canEdit && ev?.id && <Button variant="ghost" className="text-destructive" disabled={deleteEvent.isPending} onClick={() => { if (confirm(`Excluir o evento "${ev.label}"?`)) deleteEvent.mutate(); }}><Trash2 className="h-4 w-4" /> Excluir</Button>}
              {canEdit && ev?.id && <Button variant="ghost" title="Abre uma cópia deste evento para ajustar a data e salvar" onClick={() => { setEv({ ...ev, id: undefined, auto: false, label: `${ev.label} (cópia)`, moved_from: null, sent: [], note: null }); toast.info("Cópia aberta: ajuste o título e a data e clique em Salvar"); }}><CopyPlus className="h-4 w-4" /> Copiar evento</Button>}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEv(null)}>{canEdit ? "Cancelar" : "Fechar"}</Button>
              {canEdit && <Button disabled={saveEvent.isPending} onClick={() => saveEvent.mutate()}>Salvar</Button>}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
