import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAccess } from "@/hooks/use-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MONTHS, addDays, buildSchedule, iso, weekday, type ScheduleEvent, type ScheduleException, type ScheduleKind } from "@/lib/purchase-schedule";

type Saved = { month: string; exceptions: ScheduleException[]; events: ScheduleEvent[]; message: string | null; updated_at: string };

const KIND_CLASS: Record<ScheduleKind, string> = {
  inventario: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  compra: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  mars: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "mars-compra": "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  ferramentas: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  consumo: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  papelaria: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};
const WEEK = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const ym = (y: number, m: number) => iso(y, m, 1);
const todaySP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Aba Cronograma do Comprador: calendário mensal com a programação de compras (só orientação, não trava nada). */
export function CronogramaPanel() {
  const qc = useQueryClient();
  const { isAdmin } = useCurrentUser();
  const { canAccess } = useAccess();
  const canEdit = isAdmin || canAccess("/compras/comprador");
  const today = todaySP();
  const [cur, setCur] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }));
  const shift = (n: number) => setCur(({ y, m }) => { const t = y * 12 + (m - 1) + n; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; });

  const saved = useQuery({
    queryKey: ["purchase-schedule", ym(cur.y, cur.m)],
    queryFn: async () => ((await supabase.from("purchase_schedules" as never).select("*").eq("month", ym(cur.y, cur.m)).maybeSingle()).data ?? null) as Saved | null,
  });
  const holidaysOf = async (y: number, m: number) => {
    const end = addDays(iso(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1), 14); // compras do fim do mês podem cair no seguinte
    const { data } = await supabase.from("holidays").select("date, name").gte("date", iso(y, m, 1)).lte("date", end);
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
    const map = new Map<string, ScheduleEvent[]>();
    for (const e of saved.data?.events ?? []) for (const d of e.dates) map.set(d, [...(map.get(d) ?? []), e]);
    return map;
  }, [saved.data]);
  const excByDay = useMemo(() => new Map((saved.data?.exceptions ?? []).map((e) => [e.date, e.reason])), [saved.data]);

  // Popup "Programar compras": mês + exceções (dias sem compra programada).
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ month: string; exceptions: ScheduleException[] }>({ month: "", exceptions: [] });
  const [preview, setPreview] = useState<string | null>(null);
  const openForm = () => {
    setForm({ month: `${cur.y}-${String(cur.m).padStart(2, "0")}`, exceptions: saved.data?.exceptions?.length ? saved.data.exceptions : [{ date: "", reason: "" }] });
    setPreview(null);
    setOpen(true);
  };
  const setExc = (i: number, p: Partial<ScheduleException>) => setForm((f) => ({ ...f, exceptions: f.exceptions.map((e, j) => (j === i ? { ...e, ...p } : e)) }));
  const save = useMutation({
    mutationFn: async () => {
      const [y, m] = form.month.split("-").map(Number) as [number, number];
      const exceptions = form.exceptions.filter((e) => e.date).map((e) => ({ date: e.date, reason: e.reason.trim() }));
      const r = buildSchedule(y, m, await holidaysOf(y, m), exceptions);
      const { error } = await supabase.from("purchase_schedules" as never).upsert({ month: ym(y, m), exceptions, events: r.events, message: r.message, updated_at: new Date().toISOString() } as never, { onConflict: "month" });
      if (error) throw error;
      return { y, m, message: r.message };
    },
    onSuccess: ({ y, m, message }) => {
      toast.success(`Cronograma de ${MONTHS[m - 1]} programado`);
      qc.invalidateQueries({ queryKey: ["purchase-schedule"] });
      setCur({ y, m });
      setPreview(message);
    },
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
        {canEdit && <Button onClick={openForm}><CalendarClock className="h-4 w-4" /> Programar compras</Button>}
      </div>
      <p className="text-sm text-muted-foreground">Orientação para as solicitações do mês: nenhuma compra é travada por este cronograma.</p>

      <div className="overflow-x-auto rounded-md border">
        <div className="grid min-w-[760px] grid-cols-7">
          {WEEK.map((w) => <div key={w} className="border-b bg-muted/40 px-2 py-1.5 text-xs font-medium text-muted-foreground">{w}</div>)}
          {cells.map((d) => {
            const inMonth = Number(d.slice(5, 7)) === cur.m;
            const wd = weekday(d);
            const hol = holidays.data?.get(d);
            const exc = excByDay.get(d);
            return (
              <div key={d} className={`min-h-24 border-b border-r p-1.5 text-xs ${inMonth ? "" : "bg-muted/30 text-muted-foreground"} ${wd === 0 || wd === 6 ? "bg-muted/20" : ""}`}>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 ${d === today ? "bg-primary text-primary-foreground" : ""}`}>{Number(d.slice(8, 10))}</span>
                  {hol && <span className="truncate text-[10px] text-destructive" title={hol}>{hol}</span>}
                </div>
                {exc !== undefined && <div className="mb-1 truncate rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground" title={exc || "Sem compra programada"}>Sem compra: {exc || "exceção"}</div>}
                <div className="space-y-1">
                  {(byDay.get(d) ?? []).map((e, i) => (
                    <div key={i} className={`rounded px-1 py-0.5 leading-tight ${KIND_CLASS[e.kind]}`} title={[e.label, e.note].filter(Boolean).join(" · ")}>{e.label}</div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {saved.data?.message ? (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Mensagem para o WhatsApp</h3>
            <Button variant="outline" size="sm" onClick={() => copy(saved.data!.message!)}><Copy className="h-3.5 w-3.5" /> Copiar</Button>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm">{saved.data.message}</pre>
        </div>
      ) : !saved.isLoading && <p className="text-sm text-muted-foreground"><span className="capitalize">{MONTHS[cur.m - 1]}</span> ainda não foi programado.{canEdit ? " Use Programar compras." : ""}</p>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Programar compras</DialogTitle>
            <DialogDescription>As datas seguem as regras fixas do setor, só em dias úteis, já descontando os feriados cadastrados. Informe os dias em que não pode haver solicitação de compra programada (férias, folgas, bloqueios).</DialogDescription>
          </DialogHeader>
          {preview ? (
            <div className="space-y-2">
              <pre className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-md border p-3 font-sans text-sm">{preview}</pre>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sched-month">Mês</Label>
                <Input id="sched-month" type="month" className="w-48" value={form.month} onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Exceções (sem compra programada)</Label>
                {form.exceptions.map((e, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input type="date" aria-label="Data da exceção" className="w-40" value={e.date} onChange={(ev) => setExc(i, { date: ev.target.value })} />
                    <Input placeholder="Motivo (ex.: férias da Vitória)" aria-label="Motivo da exceção" value={e.reason} onChange={(ev) => setExc(i, { reason: ev.target.value })} />
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Remover exceção" onClick={() => setForm((f) => ({ ...f, exceptions: f.exceptions.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setForm((f) => ({ ...f, exceptions: [...f.exceptions, { date: "", reason: "" }] }))}><Plus className="h-3.5 w-3.5" /> Adicionar data</Button>
              </div>
              {saved.data && form.month === `${cur.y}-${String(cur.m).padStart(2, "0")}` && <p className="text-xs text-muted-foreground">Este mês já tem cronograma: ao programar de novo, ele é substituído.</p>}
            </div>
          )}
          <DialogFooter>
            {preview ? <>
              <Button variant="outline" onClick={() => setOpen(false)}>Fechar</Button>
              <Button onClick={() => copy(preview)}><Copy className="h-4 w-4" /> Copiar mensagem</Button>
            </> : <>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button disabled={!form.month || save.isPending} onClick={() => save.mutate()}>Programar</Button>
            </>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
