/**
 * Programação › Enviar (02/12, a pedido): mensagens do WhatsApp da programação para o grupo
 * "Ab5 Equipe Geral Informações" — 1ª mensagem de saudação e depois uma por cliente e uma por quadro (integração,
 * ASO, treinamento, folga, férias, atestado, personalizados…), por dia, no formato do "Copiar mensagem" dos quadros
 * (lib/schedule-messages.ts). Dias: padrão = próximo dia útil; na sexta, sábado, domingo e segunda que tiverem
 * escalação. Destinos desmarcados ficam lembrados no navegador (os novos vêm marcados). O envio sai pelo servidor
 * (sem abrir navegador) assim que o canal do WhatsApp para grupo estiver configurado.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, SendHorizontal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { addDaysIso, nextBusinessDay } from "@/lib/schedule-alerts";
import { greeting, loadScheduleMessages } from "@/lib/schedule-messages";
import { WEEKDAYS } from "@/components/schedule-planner/boxes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const GROUP = "Ab5 Equipe Geral Informações";
const STORE = "prog-send-unchecked-v2";
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const wd = (iso: string) => new Date(`${iso}T12:00:00`).getDay();
const short = (iso: string) =>
  `${WEEKDAYS[wd(iso)]!.slice(0, 3)} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function ScheduleSendButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        className="bg-emerald-600 text-white hover:bg-emerald-700"
        onClick={() => setOpen(true)}
      >
        Enviar <SendHorizontal className="h-4 w-4 fill-current" />
      </Button>
      {open && <SendDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SendDialog({ onClose }: { onClose: () => void }) {
  const today = todayIso();
  const holidays = useQuery({
    queryKey: ["holidays-dates"],
    queryFn: async () =>
      ((await supabase.from("holidays").select("date")).data ?? []).map((h) => h.date as string),
  });
  const options = useMemo(
    () => Array.from({ length: 10 }, (_, i) => addDaysIso(today, i + 1)),
    [today],
  );
  const data = useQuery({
    queryKey: ["prog-send-v2", options.join(",")],
    queryFn: () => loadScheduleMessages(supabase as never, options),
  });
  const [days, setDays] = useState<string[] | null>(null);
  useEffect(() => {
    if (days || !data.data || !holidays.data) return;
    const next = nextBusinessDay(today, new Set(holidays.data));
    const withPeople = new Set(data.data.filter((m) => m.kind === "client").map((m) => m.date));
    // Sexta: sábado, domingo e o próximo dia útil (segunda) que tiverem escalação; demais dias: o próximo dia útil.
    const pre = wd(today) === 5 ? options.filter((d) => d <= next && withPeople.has(d)) : [next];
    setDays(pre.length ? pre : [next]);
  }, [data.data, holidays.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const [unchecked, setUnchecked] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(STORE) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const toggle = (key: string) => {
    const n = new Set(unchecked);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    setUnchecked(n);
    try {
      localStorage.setItem(STORE, JSON.stringify([...n]));
    } catch {
      /* sem espaço */
    }
  };
  const chosen = (days ?? []).slice().sort();
  const dayMsgs = (data.data ?? []).filter((m) => chosen.includes(m.date));
  const targets = [...new Map(dayMsgs.map((m) => [m.key, m])).values()].sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === "client" ? -1 : 1) ||
      a.label.localeCompare(b.label, "pt-BR"),
  );
  const messages = [
    greeting(today),
    ...dayMsgs.filter((m) => !unchecked.has(m.key)).map((m) => m.text),
  ];
  const count = (d: string) =>
    new Set((data.data ?? []).filter((m) => m.date === d).map((m) => m.key)).size;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Enviar programação no WhatsApp</DialogTitle>
          <DialogDescription>
            Para o grupo <b>{GROUP}</b>: a saudação, uma mensagem por cliente e uma por quadro.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1">
          <p className="text-xs font-medium">Dias</p>
          <div className="flex flex-wrap gap-1.5">
            {options.map((d) => {
              const on = chosen.includes(d);
              const n = count(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(on ? chosen.filter((x) => x !== d) : [...chosen, d])}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs transition-colors",
                    on ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
                    !n && !on && "text-muted-foreground",
                  )}
                >
                  {short(d)}
                  {n ? ` · ${n}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-medium">
            Clientes e quadros{" "}
            {targets.length
              ? `(${targets.filter((t) => !unchecked.has(t.key)).length} de ${targets.length})`
              : ""}
          </p>
          {data.isLoading ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando a programação…
            </p>
          ) : targets.length ? (
            <div className="grid gap-1 sm:grid-cols-2 md:grid-cols-3">
              {targets.map((t) => (
                <label
                  key={t.key}
                  className="flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"
                >
                  <Checkbox checked={!unchecked.has(t.key)} onCheckedChange={() => toggle(t.key)} />
                  <span className={cn("truncate", t.kind === "box" && "text-muted-foreground")}>
                    {t.label}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Nada programado nos dias escolhidos.</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium">Mensagens ({messages.length})</p>
            <Button
              size="sm"
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              disabled
              title="O envio pelo servidor ainda está sendo configurado"
            >
              <SendHorizontal className="h-3.5 w-3.5 fill-current" /> Enviar para o grupo
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            O envio direto ao grupo pelo servidor ainda está sendo configurado.
          </p>
          <div className="space-y-2">
            {messages.map((m, i) => (
              <pre key={i} className="whitespace-pre-wrap rounded-lg border p-2 font-sans text-xs">
                {m}
              </pre>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
