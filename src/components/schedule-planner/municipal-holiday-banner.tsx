import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarHeart, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatBR } from "@/lib/scheduling";
import { dominantCity, entitledTo, FOLGA_STATUS_LABEL, weekBounds, type MunicipalFolgaHoliday } from "@/lib/municipal-folga";

type FolgaStatus = { collaborator_id: string; full_name: string; folga_date: string | null; folga_city: string | null; status: string };

/**
 * Aviso de feriado municipal com folga na Programação (migração 0394): no dia de um feriado de Mogi Mirim ou da sede
 * (Mogi Guaçu), mostra quem tem direito à folga pela cidade onde atuou na semana e quem já folgou no semestre.
 * A folga conta quando a pessoa está no quadro "Folga" numa das datas do semestre.
 */
export function MunicipalHolidayBanner({ date, version }: { date: string; version: string }) {
  const [open, setOpen] = useState(false);
  const [control, setControl] = useState(false);
  const year = Number(date.slice(0, 4));

  const holidays = useQuery({
    queryKey: ["municipal-folga-holidays", year],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any).from("municipal_folga_holidays")
        .select("date, city, name, is_hq, semester")
        .gte("date", `${year}-01-01`).lte("date", `${year}-12-31`).order("date");
      return (data ?? []) as MunicipalFolgaHoliday[];
    },
  });
  const holiday = holidays.data?.find((h) => h.date === date) ?? null;
  const otherCities = useMemo(() => [...new Set((holidays.data ?? []).filter((h) => !h.is_hq).map((h) => h.city))], [holidays.data]);

  const week = weekBounds(date);
  const weekCities = useQuery({
    queryKey: ["municipal-folga-week", week.from, version],
    enabled: !!holiday,
    queryFn: async () => {
      const { data } = await (supabase as any).from("daily_allocations")
        .select("collaborator_id, daily_schedules!inner(schedule_date), works(clients(city))")
        .gte("daily_schedules.schedule_date", week.from).lte("daily_schedules.schedule_date", week.to);
      const by = new Map<string, (string | null)[]>();
      for (const a of (data ?? []) as any[]) by.set(a.collaborator_id, [...(by.get(a.collaborator_id) ?? []), a.works?.clients?.city ?? null]);
      return new Map([...by].map(([id, cs]) => [id, dominantCity(cs)]));
    },
  });

  const status = useQuery({
    queryKey: ["municipal-folga-status", year, holiday?.semester, version],
    enabled: !!holiday,
    queryFn: async () => {
      const { data } = await (supabase as any).from("v_municipal_folga_status")
        .select("collaborator_id, full_name, folga_date, folga_city, status")
        .eq("year", year).eq("semester", holiday!.semester);
      return ((data ?? []) as FolgaStatus[]).sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR"));
    },
  });

  if (!holiday) return null;
  const all = status.data ?? [];
  const entitled = all.filter((p) => entitledTo(holiday, weekCities.data?.get(p.collaborator_id) ?? null, otherCities));
  const offToday = entitled.filter((p) => p.folga_date === date).length;
  const already = entitled.filter((p) => p.status === "folgou" && p.folga_date !== date).length;
  const pending = entitled.filter((p) => p.status !== "folgou").length;
  const sem = `${holiday.semester}º semestre`;
  const who = holiday.is_hq ? `quem não atuou em ${otherCities.join(" / ") || "outra cidade"} nesta semana (sede)` : `quem atuou em ${holiday.city} nesta semana`;

  return (
    <div className="order-3 basis-full rounded-md border border-info/40 bg-info/10 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1 font-medium text-foreground">
          <CalendarHeart className="h-3.5 w-3.5 text-info" /> Feriado municipal em {holiday.city}: {holiday.name} · {sem}
        </span>
        <span className="text-muted-foreground">
          Folga para {who}: {entitled.length} · {offToday} no quadro Folga hoje · {already} já folgaram no semestre ·{" "}
          <span className={pending > 0 ? "text-destructive" : ""}>{pending} sem folga</span>
        </span>
        <span className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setOpen((o) => !o)}>
            <ChevronRight className={cn("h-3 w-3 transition-transform", open && "rotate-90")} /> Quem tem direito
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setControl(true)}>Controle do semestre</Button>
        </span>
      </div>
      {open && (
        <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-4">
          {entitled.map((p) => (
            <li key={p.collaborator_id} className="flex items-center justify-between gap-2">
              <span className="truncate">{p.full_name}</span>
              <span className={cn("shrink-0", p.status === "folgou" ? "text-success" : "text-muted-foreground")}>
                {p.folga_date === date ? "folga hoje" : p.status === "folgou" ? `folgou ${formatBR(p.folga_date!)}` : "—"}
              </span>
            </li>
          ))}
          {entitled.length === 0 && <li className="text-muted-foreground">Ninguém com direito pela regra da semana.</li>}
        </ul>
      )}
      <p className="mt-1 text-[11px] text-muted-foreground">
        Para dar a folga, coloque a pessoa no quadro Folga neste dia. Sem conseguir o da sua cidade, pode folgar no da outra; sem folga no semestre, recebe 100%.
      </p>

      <Dialog open={control} onOpenChange={setControl}>
        <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col">
          <DialogHeader>
            <DialogTitle>Folga do feriado municipal · {sem} de {year}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Feriados do semestre:{" "}
            {(holidays.data ?? []).filter((h) => h.semester === holiday.semester).map((h) => `${formatBR(h.date)} ${h.city}`).join(" · ")}
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted text-left">
                <tr><th className="px-2 py-1">Colaborador</th><th className="px-2 py-1">Situação</th><th className="px-2 py-1">Folga</th></tr>
              </thead>
              <tbody>
                {all.map((p) => (
                  <tr key={p.collaborator_id} className="border-t border-border">
                    <td className="px-2 py-1">{p.full_name}</td>
                    <td className={cn("px-2 py-1", p.status === "folgou" ? "text-success" : p.status === "pago_100" ? "text-destructive" : "text-muted-foreground")}>
                      {FOLGA_STATUS_LABEL[p.status] ?? p.status}
                    </td>
                    <td className="px-2 py-1">{p.folga_date ? `${formatBR(p.folga_date)} · ${p.folga_city}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
