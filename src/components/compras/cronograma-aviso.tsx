import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScHeaderDialog, todayISO } from "@/components/compras/sc-shared";

/** Respostas da faixa do Cronograma (mig 0356), com o texto que aparece no evento. */
export const ANSWER_LABEL: Record<string, string> = {
  sim: "Sim ✅", nao: "Não ❌", concluido: "Concluído ✅", andamento: "Em andamento ⏳", nao_iniciado: "Não iniciado ❌", ciente: "Ciente ✅",
};
export type ScheduleResponse = { id: string; event_id: string; user_id: string; day: string; answer: string; sc_id: string | null; answered_at: string };

type TodayEvent = { id: string; kind: string; label: string; dates: string[]; guidance: string | null; category: string | null };

const PROGRESS = [{ v: "concluido", l: "Concluído ✅" }, { v: "andamento", l: "Em andamento ⏳" }, { v: "nao_iniciado", l: "Não iniciado ❌" }];

/** Texto da faixa por categoria. */
function wording(e: TodayEvent, today: string) {
  const days = [...e.dates].sort();
  const part = days.length > 1 ? ` (dia ${days.indexOf(today) + 1} de ${days.length})` : "";
  if (e.category === "envio_sc") {
    const what = e.label.replace(/^envio d[aeo]s? /i, "");
    return {
      title: `Hoje é o dia para envio da ${/solicita/i.test(what) ? what : `Solicitação de ${what}`}.`,
      question: "A obra vai precisar desse tipo de material?",
      options: [{ v: "sim", l: "Sim ✅" }, { v: "nao", l: "Não ❌" }],
    };
  }
  if (e.category === "inventario") return { title: `Hoje é o dia programado para realizar o ${e.label.replace(/^invent/i, "invent")}${part}.`, question: "Como está o andamento?", options: PROGRESS };
  if (e.category === "comprar") return { title: `Hoje é o dia programado para as ${e.label.replace(/^compras/i, "compras")}${part}.`, question: "Como estão as compras?", options: PROGRESS };
  return { title: `Hoje: ${e.label}${part}.`, question: "", options: [{ v: "ciente", l: "Ciente ✅" }] };
}

type Row = { e: TodayEvent; day: string; r?: ScheduleResponse | undefined };

/** Uma linha por evento (Envio de SC e sem categoria) ou por dia (Inventário e Comprar), até hoje, com a resposta do usuário. */
function rowsOf(events: TodayEvent[], responses: ScheduleResponse[], today: string): Row[] {
  const out: Row[] = [];
  for (const e of events) {
    const days = [...e.dates].sort().filter((d) => d <= today);
    if (!days.length) continue;
    const mine = responses.filter((r) => r.event_id === e.id).sort((a, b) => b.answered_at.localeCompare(a.answered_at));
    if (e.category === "inventario" || e.category === "comprar") for (const d of days) out.push({ e, day: d, r: mine.find((r) => r.day === d) });
    else out.push({ e, day: mine[0]?.day ?? (days.includes(today) ? today : days[0]!), r: mine[0] });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || a.e.label.localeCompare(b.e.label));
}

/**
 * Faixa de aviso em Solicitações, Validação e Comprador (a resposta é uma só: some das três): no dia de um evento do Cronograma em que o usuário é participante.
 * Respondeu, a faixa some (no Sim do Envio de SC, só quando a SC nova é criada: a resposta grava no onCreated).
 * O botão Eventos (nas três telas) lista o histórico para mudar uma resposta. A resposta aparece no evento para os compradores.
 */
export function CronogramaAviso({ history, onHistoryChange }: { history: boolean; onHistoryChange: (o: boolean) => void }) {
  const { user } = useCurrentUser();
  const qc = useQueryClient();
  const today = todayISO();
  const [scFor, setScFor] = useState<{ e: TodayEvent; day: string } | null>(null);
  const setHistory = onHistoryChange;
  const since = `${addMonths(today, -3)}-01`;

  const events = useQuery({
    queryKey: ["schedule-mine", user?.id, since],
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_schedule_events" as never)
        .select("id, kind, label, dates, guidance, category")
        .gte("month", since)
        .contains("participants", JSON.stringify([{ user_id: user!.id }]));
      if (error) throw error;
      return ((data ?? []) as unknown as TodayEvent[]).filter((e) => e.dates.some((d) => d <= today));
    },
  });
  const ids = (events.data ?? []).map((e) => e.id);
  const responses = useQuery({
    queryKey: ["schedule-today-responses", user?.id, ids.join(",")],
    enabled: !!user?.id && ids.length > 0,
    // Respondida em outra tela ou janela: some daqui também.
    refetchOnMount: "always", refetchOnWindowFocus: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_schedule_responses" as never).select("*").eq("user_id", user!.id).in("event_id", ids);
      if (error) throw error;
      return (data ?? []) as unknown as ScheduleResponse[];
    },
  });

  const answer = useMutation({
    mutationFn: async ({ e, day, v, sc }: { e: TodayEvent; day: string; v: string; sc?: string }) => {
      const { error } = await supabase.rpc("purchase_schedule_answer" as never, { _event: e.id, _day: day, _answer: v, _sc: sc ?? null } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["schedule-today-responses"] });
      qc.invalidateQueries({ queryKey: ["purchase-schedule-responses"] });
      toast.success("Resposta registrada no Cronograma");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!events.data?.length) {
    return (
      <Dialog open={history} onOpenChange={setHistory}>
        <DialogContent>
          <DialogHeader><DialogTitle>Eventos do Cronograma</DialogTitle><DialogDescription>Você não é participante de nenhum evento de compras até hoje.</DialogDescription></DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }
  const rows = rowsOf(events.data, responses.data ?? [], today);
  const pending = responses.isSuccess || !ids.length ? rows.filter((x) => x.day === today && !x.r) : [];
  const buttons = (x: Row, w: ReturnType<typeof wording>) => w.options.map((o) => (
    <Button key={o.v} size="sm" variant={x.r?.answer === o.v ? "secondary" : "outline"} disabled={answer.isPending}
      onClick={() => (o.v === "sim" ? setScFor({ e: x.e, day: x.day }) : answer.mutate({ e: x.e, day: x.day, v: o.v }))}>{o.l}</Button>
  ));
  return (
    <div className={pending.length ? "space-y-2" : "contents"}>
      {pending.map((x) => {
        const w = wording(x.e, x.day);
        return (
          <div key={x.e.id + x.day} role="alert" className="space-y-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-4 py-3">
            <p className="flex items-start gap-2 text-sm"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span><b>EVENTO:</b> {w.title}{w.question && <> <b>{w.question}</b></>}</span></p>
            {x.e.guidance?.trim() && <p className="whitespace-pre-line pl-6 text-xs text-muted-foreground">{x.e.guidance.trim()}</p>}
            <div className="flex flex-wrap gap-2 pl-6">{buttons(x, w)}</div>
          </div>
        );
      })}
      <Dialog open={history} onOpenChange={setHistory}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Eventos do Cronograma</DialogTitle>
            <DialogDescription>Os eventos de compras em que você é participante, dos últimos meses. Clique numa opção para mudar a sua resposta.</DialogDescription>
          </DialogHeader>
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum evento até hoje.</p> : (
            <ul className="divide-y rounded-md border">
              {rows.map((x) => {
                const w = wording(x.e, x.day);
                return (
                  <li key={x.e.id + x.day} className="space-y-1.5 px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{x.e.label}</span>
                      <span className="text-xs text-muted-foreground">{x.day.split("-").reverse().join("/")}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {x.r ? <>Sua resposta: <b className="text-foreground">{ANSWER_LABEL[x.r.answer] ?? x.r.answer}</b> em {new Date(x.r.answered_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</> : "Sem resposta"}
                      {w.question && <> · {w.question}</>}
                    </p>
                    <div className="flex flex-wrap gap-2">{buttons(x, w)}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <ScHeaderDialog open={!!scFor} onOpenChange={(o) => !o && setScFor(null)}
        onCreated={(id) => { if (scFor) answer.mutate({ e: scFor.e, day: scFor.day, v: "sim", sc: id }); setHistory(false); }} />
    </div>
  );
}

function addMonths(isoDay: string, n: number) {
  const d = new Date(`${isoDay.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
