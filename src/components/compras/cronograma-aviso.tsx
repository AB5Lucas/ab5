import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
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

/**
 * Faixa de aviso na aba Solicitações: no dia de um evento do Cronograma em que o usuário é participante.
 * Envio de SC pede Sim/Não uma vez por evento (no Sim abre a SC nova e a resposta só vale depois de salvar o cabeçalho);
 * Inventário e Comprar pedem o andamento em cada dia. A resposta aparece no evento para os compradores.
 */
export function CronogramaAviso() {
  const { user } = useCurrentUser();
  const qc = useQueryClient();
  const today = todayISO();
  const [changing, setChanging] = useState<Set<string>>(new Set());
  const [scFor, setScFor] = useState<TodayEvent | null>(null);

  const events = useQuery({
    queryKey: ["schedule-today", user?.id, today],
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_schedule_events" as never)
        .select("id, kind, label, dates, guidance, category")
        .contains("dates", [today])
        .contains("participants", JSON.stringify([{ user_id: user!.id }]));
      if (error) throw error;
      return (data ?? []) as unknown as TodayEvent[];
    },
  });
  const ids = (events.data ?? []).map((e) => e.id);
  const responses = useQuery({
    queryKey: ["schedule-today-responses", user?.id, ids.join(",")],
    enabled: !!user?.id && ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_schedule_responses" as never).select("*").eq("user_id", user!.id).in("event_id", ids);
      if (error) throw error;
      return (data ?? []) as unknown as ScheduleResponse[];
    },
  });

  const answer = useMutation({
    mutationFn: async ({ e, v, sc }: { e: TodayEvent; v: string; sc?: string }) => {
      const { error } = await supabase.rpc("purchase_schedule_answer" as never, { _event: e.id, _day: today, _answer: v, _sc: sc ?? null } as never);
      if (error) throw error;
    },
    onSuccess: (_d, { e }) => {
      setChanging((s) => { const n = new Set(s); n.delete(e.id); return n; });
      qc.invalidateQueries({ queryKey: ["schedule-today-responses"] });
      qc.invalidateQueries({ queryKey: ["purchase-schedule-responses"] });
      toast.success("Resposta registrada no Cronograma");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!events.data?.length) return null;
  return (
    <div className="space-y-2">
      {events.data.map((e) => {
        const w = wording(e, today);
        const mine = (responses.data ?? []).filter((r) => r.event_id === e.id);
        const done = e.category === "envio_sc" ? mine.sort((a, b) => b.answered_at.localeCompare(a.answered_at))[0] : mine.find((r) => r.day === today);
        if (done && !changing.has(e.id)) {
          return (
            <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              <CalendarClock className="h-4 w-4 shrink-0" />
              <span><b className="text-foreground">EVENTO:</b> {w.title} Sua resposta: <b className="text-foreground">{ANSWER_LABEL[done.answer] ?? done.answer}</b>.</span>
              <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setChanging((s) => new Set(s).add(e.id))}>Alterar</Button>
            </div>
          );
        }
        return (
          <div key={e.id} role="alert" className="space-y-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-4 py-3">
            <p className="flex items-start gap-2 text-sm"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span><b>EVENTO:</b> {w.title}{w.question && <> <b>{w.question}</b></>}</span></p>
            {e.guidance?.trim() && <p className="whitespace-pre-line pl-6 text-xs text-muted-foreground">{e.guidance.trim()}</p>}
            <div className="flex flex-wrap gap-2 pl-6">
              {w.options.map((o) => (
                <Button key={o.v} size="sm" variant="outline" disabled={answer.isPending}
                  onClick={() => (o.v === "sim" ? setScFor(e) : answer.mutate({ e, v: o.v }))}>{o.l}</Button>
              ))}
              {done && <Button size="sm" variant="ghost" onClick={() => setChanging((s) => { const n = new Set(s); n.delete(e.id); return n; })}>Cancelar</Button>}
            </div>
          </div>
        );
      })}
      <ScHeaderDialog open={!!scFor} onOpenChange={(o) => !o && setScFor(null)}
        onCreated={(id) => { if (scFor) answer.mutate({ e: scFor, v: "sim", sc: id }); }} />
    </div>
  );
}
