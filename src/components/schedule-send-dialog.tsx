/**
 * Programação › Enviar (02/12, a pedido): monta as mensagens do WhatsApp da programação para o grupo
 * "Ab5 Equipe Geral Informações" — 1ª mensagem de saudação e depois uma por cliente (e por dia), no mesmo formato
 * do "Copiar mensagem" do quadro. O navegador não consegue escolher um grupo do WhatsApp sozinho (o WhatsApp não
 * oferece isso sem serviço pago), então cada mensagem é copiada com um clique e colada no grupo, em sequência.
 * Dias: padrão = próximo dia útil; na sexta, sábado, domingo e segunda que tiverem escalação. Clientes desmarcados
 * ficam lembrados no navegador (os novos vêm marcados).
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ChevronRight, Copy, ExternalLink, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { addDaysIso, nextBusinessDay } from "@/lib/schedule-alerts";
import { dayLine, WEEKDAYS } from "@/components/schedule-planner/boxes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const GROUP = "Ab5 Equipe Geral Informações";
const STORE = "prog-send-unchecked-v1";
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const wd = (iso: string) => new Date(`${iso}T12:00:00`).getDay();
const short = (iso: string) => `${WEEKDAYS[wd(iso)]!.slice(0, 3)} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Saudação pelo dia do envio: sexta = segunda e fim de semana; demais = amanhã. */
export function greeting(today: string): string {
  return wd(today) === 5 ? "Boa tarde!\nSegue o planejamento de segunda e fim de semana:" : "Boa tarde!\nSegue o planejamento de amanhã:";
}

type DayData = { date: string; clients: { id: string; name: string; people: string[] }[] };

async function loadDays(dates: string[]): Promise<DayData[]> {
  if (!dates.length) return [];
  const scheds = (await supabase.from("daily_schedules").select("id, schedule_date").in("schedule_date", dates)).data ?? [];
  const ids = scheds.map((s) => s.id);
  const [allocs, appts, works, people] = await Promise.all([
    ids.length ? fetchAll<any>((a, b) => supabase.from("daily_allocations").select("id, schedule_id, work_id, collaborator_id").in("schedule_id", ids).order("id").range(a, b)) : Promise.resolve([]),
    fetchAll<any>((a, b) => supabase.from("appointments").select("id, collaborator_id, scheduled_date").in("scheduled_date", dates).in("status", ["agendado", "realizado"]).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("works").select("id, name, client_id, clients(name)").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("collaborators").select("id, full_name").order("id").range(a, b)),
  ]);
  const workBy = new Map(works.map((w) => [w.id, w]));
  const nameBy = new Map(people.map((p) => [p.id, p.full_name as string]));
  return dates.map((date) => {
    const sid = scheds.find((s) => s.schedule_date === date)?.id;
    // Quem está agendado (ASO, treinamento, integração) no dia não aparece no cliente, como no quadro.
    const busy = new Set(appts.filter((a) => a.scheduled_date === date).map((a) => a.collaborator_id));
    const by = new Map<string, { id: string; name: string; people: Set<string> }>();
    for (const a of allocs) {
      if (a.schedule_id !== sid || !a.collaborator_id || busy.has(a.collaborator_id)) continue;
      const w = workBy.get(a.work_id);
      const key = w?.client_id ?? `w:${a.work_id}`;
      const g = by.get(key) ?? { id: key, name: w?.clients?.name ?? w?.name ?? "Sem cliente", people: new Set<string>() };
      g.people.add(nameBy.get(a.collaborator_id) ?? "—");
      by.set(key, g);
    }
    const clients = [...by.values()].map((g) => ({ id: g.id, name: g.name, people: [...g.people].sort((x, y) => x.localeCompare(y, "pt-BR")) }))
      .sort((x, y) => x.name.localeCompare(y.name, "pt-BR"));
    return { date, clients };
  });
}

export function ScheduleSendButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" className="ml-auto bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setOpen(true)}>
        Enviar <ChevronRight className="h-4 w-4" />
      </Button>
      {open && <SendDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SendDialog({ onClose }: { onClose: () => void }) {
  const today = todayIso();
  const holidays = useQuery({ queryKey: ["holidays-dates"], queryFn: async () => ((await supabase.from("holidays").select("date")).data ?? []).map((h) => h.date as string) });
  const options = useMemo(() => Array.from({ length: 10 }, (_, i) => addDaysIso(today, i + 1)), [today]);
  // Dias que dá para escolher: os 10 próximos; já carrega a escala de todos para saber quais têm gente.
  const data = useQuery({ queryKey: ["prog-send", options.join(",")], queryFn: () => loadDays(options) });
  const [days, setDays] = useState<string[] | null>(null);
  useEffect(() => {
    if (days || !data.data || !holidays.data) return;
    const next = nextBusinessDay(today, new Set(holidays.data));
    const withPeople = new Set(data.data.filter((d) => d.clients.length).map((d) => d.date));
    // Sexta: sábado, domingo e o próximo dia útil (segunda) que tiverem escalação; demais dias: o próximo dia útil.
    const pre = wd(today) === 5 ? options.filter((d) => d <= next && withPeople.has(d)) : [next];
    setDays(pre.length ? pre : [next]);
  }, [data.data, holidays.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const [unchecked, setUnchecked] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(STORE) ?? "[]")); } catch { return new Set(); }
  });
  const toggleClient = (id: string) => {
    const n = new Set(unchecked);
    if (n.has(id)) n.delete(id); else n.add(id);
    setUnchecked(n);
    try { localStorage.setItem(STORE, JSON.stringify([...n])); } catch { /* sem espaço */ }
  };
  const chosen = (days ?? []).slice().sort();
  const dayData = (data.data ?? []).filter((d) => chosen.includes(d.date));
  const clients = [...new Map(dayData.flatMap((d) => d.clients).map((c) => [c.id, c.name])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));

  const messages = useMemo(() => {
    const out = [greeting(today)];
    for (const d of dayData) for (const c of d.clients) {
      if (unchecked.has(c.id)) continue;
      out.push([`*${c.name}*`, dayLine(d.date), "", c.people.join("\n")].join("\n"));
    }
    return out;
  }, [dayData, unchecked, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState<Set<number>>(new Set());
  useEffect(() => { setStep(0); setCopied(new Set()); }, [messages.length, chosen.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = async (i: number) => {
    try {
      await navigator.clipboard.writeText(messages[i]!);
      setCopied((s) => new Set(s).add(i));
      setStep(Math.min(i + 1, messages.length));
      toast.success(`Mensagem ${i + 1} de ${messages.length} copiada — cole no grupo (Ctrl+V e Enter)`);
    } catch { toast.error("Não consegui copiar. Clique de novo."); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Enviar programação no WhatsApp</DialogTitle>
          <DialogDescription>Para o grupo <b>{GROUP}</b>: uma mensagem por cliente. Copie cada uma e cole no grupo, na ordem.</DialogDescription>
        </DialogHeader>

        <div className="space-y-1">
          <p className="text-xs font-medium">Dias</p>
          <div className="flex flex-wrap gap-1.5">
            {options.map((d) => {
              const on = chosen.includes(d);
              const n = data.data?.find((x) => x.date === d)?.clients.length ?? 0;
              return (
                <button key={d} type="button" onClick={() => setDays(on ? chosen.filter((x) => x !== d) : [...chosen, d])}
                  className={cn("rounded-full border px-3 py-1 text-xs transition-colors", on ? "border-foreground bg-foreground text-background" : "hover:bg-muted", !n && !on && "text-muted-foreground")}>
                  {short(d)}{n ? ` · ${n}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium">Clientes {clients.length ? `(${clients.length - clients.filter(([id]) => unchecked.has(id)).length} de ${clients.length})` : ""}</p>
          {data.isLoading ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando a programação…</p>
            : clients.length ? (
              <div className="grid gap-1 sm:grid-cols-2 md:grid-cols-3">
                {clients.map(([id, name]) => (
                  <label key={id} className="flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs hover:bg-muted">
                    <Checkbox checked={!unchecked.has(id)} onCheckedChange={() => toggleClient(id)} />
                    <span className="truncate">{name}</span>
                  </label>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">Nenhum cliente com escalação nos dias escolhidos.</p>}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium">Mensagens ({messages.length})</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => window.open("https://web.whatsapp.com/", "whatsapp")}><ExternalLink className="h-3.5 w-3.5" /> Abrir WhatsApp Web</Button>
              <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={step >= messages.length || messages.length < 2} onClick={() => void copy(step)}>
                <Send className="h-3.5 w-3.5" /> {step >= messages.length ? "Tudo copiado" : `Copiar ${step + 1} de ${messages.length}`}
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            {messages.map((m, i) => (
              <div key={i} className={cn("flex gap-2 rounded-lg border p-2", i === step && "border-emerald-600 ring-1 ring-emerald-600/40")}>
                <pre className="min-w-0 flex-1 whitespace-pre-wrap font-sans text-xs">{m}</pre>
                <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" title="Copiar esta mensagem" onClick={() => void copy(i)}>
                  {copied.has(i) ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
