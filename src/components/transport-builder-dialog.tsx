import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Car, Copy, CopyPlus, GripVertical, Users, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { cnhIssues } from "@/lib/logistics";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Person = { collaborator_id: string; name: string };
const OWN = "__own__";
const POOL = "__pool__";
const NONE = "__none__";
// Caixa de um carro numa viagem: "<vehicle_schedule_id>#<viagem>". A 2ª viagem em diante é exceção (carro duplicado).
const boxKey = (vsId: string, trip: number) => `${vsId}#${trip}`;
const parseKey = (key: string) => {
  const [vsId = "", t] = key.split("#");
  return { vsId, trip: Number(t) || 1 };
};

export function TransportBuilderDialog({
  open,
  onOpenChange,
  date,
  clientId,
  clientName,
  dayLabel,
  people,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  date: string;
  clientId: string;
  clientName: string;
  dayLabel: string;
  people: Person[];
}) {
  const qc = useQueryClient();
  const [dragId, setDragId] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["transport-builder", clientId, date],
    enabled: open && !!clientId,
    queryFn: async () => {
      const [{ data: vs }, { data: tp }, { data: drivers }, { data: trips }] = await Promise.all([
        supabase
          .from("vehicle_schedules")
          .select("id, vehicle_id, driver_id, client_id, extra_client_ids, extra_driver_ids, is_maintenance, vehicles(plate, brand, model, passenger_capacity)")
          .eq("schedule_date", date)
          .eq("is_maintenance", false)
          .or(`client_id.eq.${clientId},extra_client_ids.cs.{${clientId}}`),
        supabase.from("transport_passengers").select("id, vehicle_schedule_id, collaborator_id, trip, created_at").eq("schedule_date", date).eq("client_id", clientId),
        supabase.from("collaborators").select("id, full_name, is_driver, driver_license_category, driver_license_expiry").eq("status", "active").order("full_name"),
        supabase.from("transport_trips").select("vehicle_schedule_id, trip, label").eq("client_id", clientId),
      ]);
      // Motorista do frete DESTE cliente: o principal (driver_id) ou, se o cliente é obra adicional do carro, o do extra.
      const cars = (vs ?? []).slice().sort((a, b) => (a.vehicles?.plate ?? "").localeCompare(b.vehicles?.plate ?? "")).map((c) => {
        const i = c.client_id === clientId ? -1 : (c.extra_client_ids ?? []).indexOf(clientId);
        return { ...c, driver_id: i < 0 ? c.driver_id : (c.extra_driver_ids?.[i] || null) };
      });
      // Qualquer ativo pode dirigir; motoristas primeiro e "!" em quem está sem CNH válida (só aviso).
      const all = (drivers ?? []).map((d) => ({ ...d, warn: cnhIssues(d, date)[0] ?? null })).sort((a, b) => Number(b.is_driver) - Number(a.is_driver));
      // Viagens de cada carro (1 = normal; mais que 1 = carro duplicado) e o horário de cada uma.
      const ids = new Set(cars.map((c) => c.id));
      const tripCount = new Map<string, number>();
      const tripLabel = new Map<string, string>();
      (trips ?? []).filter((t) => ids.has(t.vehicle_schedule_id)).forEach((t) => {
        tripCount.set(t.vehicle_schedule_id, Math.max(tripCount.get(t.vehicle_schedule_id) ?? 1, t.trip));
        if (t.label) tripLabel.set(boxKey(t.vehicle_schedule_id, t.trip), t.label);
      });
      return { cars, passengers: tp ?? [], drivers: all, tripCount, tripLabel };
    },
  });

  const cars = q.data?.cars ?? [];
  const passengers = q.data?.passengers ?? [];
  const drivers = q.data?.drivers ?? [];
  const tripsOf = (vsId: string) => q.data?.tripCount.get(vsId) ?? 1;
  const labelOf = (key: string) => q.data?.tripLabel.get(key) ?? "";
  const nameOf = useMemo(() => {
    const m = new Map<string, string>();
    drivers.forEach((d) => m.set(d.id, d.full_name));
    people.forEach((p) => m.set(p.collaborator_id, p.name));
    return m;
  }, [drivers, people]);

  const driverIds = new Set(cars.map((c) => c.driver_id).filter(Boolean) as string[]);
  // Passageiro de um carro que deixou de atender este cliente (trocado na Transporte) volta para a lista.
  const carIds = new Set(cars.map((c) => c.id));
  // e quem saiu do cliente na Programação (não está mais na lista do dia) não aparece como "—" no carro.
  const inDay = new Set(people.map((p) => p.collaborator_id));
  const live = passengers.filter((p) => (!p.vehicle_schedule_id || carIds.has(p.vehicle_schedule_id)) && inDay.has(p.collaborator_id));
  const keyOf = (p: (typeof live)[number]) =>
    p.vehicle_schedule_id ? boxKey(p.vehicle_schedule_id, Math.min(Math.max(p.trip ?? 1, 1), tripsOf(p.vehicle_schedule_id))) : OWN;
  const placed = new Map(live.map((p) => [p.collaborator_id, keyOf(p)]));
  const pool = people
    .filter((p) => !placed.has(p.collaborator_id) && !driverIds.has(p.collaborator_id))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const inBox = (key: string) =>
    live
      .filter((p) => keyOf(p) === key && !driverIds.has(p.collaborator_id))
      .map((p) => ({ collaborator_id: p.collaborator_id, name: nameOf.get(p.collaborator_id) ?? "—" }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["transport-builder"] });
    qc.invalidateQueries({ queryKey: ["allocations"] });
    qc.invalidateQueries({ queryKey: ["built-transport"] });
  };

  const place = useMutation({
    mutationFn: async ({ collaboratorId, key }: { collaboratorId: string; key: string }) => {
      const { error } = await supabase.rpc("set_transport_passenger", {
        _date: date,
        _client_id: clientId,
        _vs_id: key === OWN || key === POOL ? (null as unknown as string) : parseKey(key).vsId,
        _collaborator_id: collaboratorId,
        _remove: key === POOL,
        _trip: key === OWN || key === POOL ? 1 : parseKey(key).trip,
      });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const changeDriver = useMutation({
    mutationFn: async ({ vsId, driverId }: { vsId: string; driverId: string | null }) => {
      // Frete do cliente certo: principal ou obra adicional (extra_driver_ids[i]).
      const { error } = await supabase.rpc("set_vehicle_driver_for_client", { _vs_id: vsId, _driver_id: driverId as string, _client_id: clientId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Motorista atualizado também na aba Transporte");
      refresh();
      for (const key of ["vehicle-schedules", "km-report", "transport-builder-fleet", "schedule-alerts", "driver-bonus-calc-v3", "transport-needs"]) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addTrip = useMutation({
    mutationFn: async (vsId: string) => {
      const { data, error } = await supabase.rpc("transport_add_trip", { _vs_id: vsId, _client_id: clientId });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n) => { toast.success(`Carro duplicado: ${n}ª viagem`); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeTrip = useMutation({
    mutationFn: async ({ vsId, trip }: { vsId: string; trip: number }) => {
      const { error } = await supabase.rpc("transport_remove_trip", { _vs_id: vsId, _client_id: clientId, _trip: trip });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Viagem removida"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const setLabel = useMutation({
    mutationFn: async ({ vsId, trip, label }: { vsId: string; trip: number; label: string }) => {
      const { error } = await supabase.rpc("transport_set_trip_label", { _vs_id: vsId, _client_id: clientId, _trip: trip, _label: label });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const isWeekend = true; // montagem liberada em qualquer dia
  const [newVeh, setNewVeh] = useState("");
  const [newDrv, setNewDrv] = useState(NONE);
  const fleet = useQuery({
    queryKey: ["transport-builder-fleet", date],
    enabled: open && isWeekend,
    queryFn: async () => {
      const [{ data: v }, { data: used }, { data: sched }] = await Promise.all([
        supabase.from("vehicles").select("id, plate, brand, model, status").order("plate"),
        supabase.from("vehicle_schedules").select("vehicle_id, driver_id, extra_driver_ids, clients(name)").eq("schedule_date", date),
        supabase.from("daily_schedules").select("id").eq("schedule_date", date).maybeSingle(),
      ]);
      const where = new Map<string, string>();
      (used ?? []).forEach((u: any) => where.set(u.vehicle_id, u.clients?.name ?? "outro uso"));
      const busyDrv = new Map<string, string>();
      (used ?? []).forEach((u: any) => [u.driver_id, ...(u.extra_driver_ids ?? [])].forEach((d: string | null) => d && busyDrv.set(d, `dirige outro veículo (${u.clients?.name ?? "—"})`)));
      if (sched) {
        const { data: al } = await supabase.from("daily_allocations").select("collaborator_id, works(client_id, client)").eq("schedule_id", sched.id);
        (al ?? []).forEach((a: any) => a.works?.client_id !== clientId && busyDrv.set(a.collaborator_id, `escalado em ${a.works?.client ?? "outra obra"}`));
      }
      return {
        vehicles: (v ?? []).map((x) => ({
          ...x,
          why: x.status === "maintenance" || x.status === "inactive" ? "Em manutenção/inativo" : where.has(x.id) ? `Já alocado em ${where.get(x.id)}` : null,
        })),
        busyDrv,
      };
    },
  });
  const addVehicle = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("weekend_add_vehicle", {
        _client_id: clientId, _date: date, _vehicle_id: newVeh, _driver_id: (newDrv === NONE ? null : newDrv) as string,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Veículo adicionado"); setNewVeh(""); setNewDrv(NONE); refresh(); qc.invalidateQueries({ queryKey: ["transport-builder-fleet"] }); },
    onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["transport-builder-fleet"] }); },
  });

  const copyPrev = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("copy_transport_prev", { _client_id: clientId, _date: date });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n) => {
      toast.success(n ? `${n} colaborador(es) copiados do dia anterior` : "Nada para copiar do dia anterior");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function drop(key: string) {
    setHover(null);
    const id = dragId;
    setDragId(null);
    if (!id) return;
    const current = placed.get(id) ?? POOL;
    if (current === key) return;
    if (key !== OWN && key !== POOL) {
      const car = cars.find((c) => c.id === parseKey(key).vsId);
      const cap = car?.vehicles?.passenger_capacity ?? 0;
      if (cap > 0 && inBox(key).length + (car?.driver_id ? 1 : 0) >= cap) {
        toast.error(`Capacidade do carro atingida (${cap} lugares, incluindo o motorista).`);
        return;
      }
    }
    place.mutate({ collaboratorId: id, key });
  }

  const carLabel = (c: (typeof cars)[number]) =>
    [c.vehicles?.brand, c.vehicles?.model, c.vehicles?.plate].filter(Boolean).join(" ");

  const text = useMemo(() => {
    const lines = [`*${clientName.toUpperCase()} - TRANSPORTE*`, dayLabel, ""];
    const own = inBox(OWN);
    if (own.length) {
      lines.push("*Próprio*", ...own.map((p) => p.name), "");
    }
    cars.forEach((c) => {
      const n = tripsOf(c.id);
      for (let t = 1; t <= n; t++) {
        const key = boxKey(c.id, t);
        const list = inBox(key);
        const label = labelOf(key);
        lines.push(`*${carLabel(c)}${n > 1 ? ` - ${t}ª viagem` : ""}${label ? ` (${label})` : ""}*`);
        if (c.driver_id) lines.push(nameOf.get(c.driver_id) ?? "—");
        lines.push(...list.map((p) => p.name), "");
      }
    });
    return lines.join("\n").trim();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cars, passengers, nameOf, clientName, dayLabel, q.data?.tripCount, q.data?.tripLabel]);

  const row = (p: Person) => (
    <li
      key={p.collaborator_id}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", p.collaborator_id); setDragId(p.collaborator_id); }}
      onDragEnd={() => setDragId(null)}
      className="flex cursor-grab items-center gap-1.5 px-2 py-1 text-xs"
    >
      <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground" />
      <span className="truncate">{p.name}</span>
    </li>
  );

  const zone = (key: string) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setHover(key); },
    onDragLeave: () => setHover((h) => (h === key ? null : h)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(key); },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Montar Transporte — {clientName}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={copyPrev.isPending} onClick={() => copyPrev.mutate()}>
            <Copy className="h-4 w-4" /> Dia anterior
          </Button>
          <Button
            size="sm"
            onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Transporte copiado"))}
          >
            <Copy className="h-4 w-4" /> Copiar texto
          </Button>
        </div>
        {isWeekend && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2">
            <span className="text-xs font-semibold uppercase">Adicionar veículo</span>
            <Select value={newVeh} onValueChange={setNewVeh}>
              <SelectTrigger className="h-8 w-64 text-xs"><SelectValue placeholder="Veículo" /></SelectTrigger>
              <SelectContent>
                {(fleet.data?.vehicles ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id} disabled={!!v.why}>
                    {[v.brand, v.model].filter(Boolean).join(" ")} {v.plate}{v.why ? ` — ${v.why}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={newDrv} onValueChange={setNewDrv}>
              <SelectTrigger className="h-8 w-64 text-xs"><SelectValue placeholder="Motorista" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sem motorista</SelectItem>
                {drivers.map((d) => {
                  const why = fleet.data?.busyDrv.get(d.id);
                  return <SelectItem key={d.id} value={d.id} disabled={!!why}>{d.full_name}{why ? ` — ${why}` : d.warn ? ` — ! ${d.warn}` : ""}</SelectItem>;
                })}
              </SelectContent>
            </Select>
            <Button size="sm" disabled={!newVeh || addVehicle.isPending} onClick={() => addVehicle.mutate()}>
              <Car className="h-4 w-4" /> Adicionar
            </Button>
          </div>
        )}
        <div className="grid gap-3 lg:grid-cols-[1fr_260px]">
          <div className="grid content-start gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <section {...zone(OWN)} className={cn("panel flex h-64 flex-col overflow-hidden", hover === OWN && "ring-2 ring-emerald-500")}>
              <header className="flex items-center gap-1.5 border-b border-border bg-secondary/60 px-2 py-1.5">
                <h3 className="font-display flex-1 text-[11px] font-semibold uppercase">Próprio (recebe VT)</h3>
                <Badge variant="outline" className="px-1 py-0 text-[10px]"><Users className="mr-0.5 h-2.5 w-2.5" />{inBox(OWN).length}</Badge>
              </header>
              <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">{inBox(OWN).map(row)}</ul>
            </section>
            {cars.flatMap((c) => {
              const n = tripsOf(c.id);
              return Array.from({ length: n }, (_, idx) => idx + 1).map((t) => {
              const key = boxKey(c.id, t);
              const list = inBox(key);
              const cap = c.vehicles?.passenger_capacity ?? 0;
              const used = list.length + (c.driver_id ? 1 : 0);
              return (
                <section key={key} {...zone(key)} className={cn("panel flex h-64 flex-col overflow-hidden", hover === key && "ring-2 ring-emerald-500")}>
                  <header className="space-y-1 border-b border-border bg-secondary/60 px-2 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <Car className="h-3 w-3" />
                      <h3 className="font-display flex-1 truncate text-[11px] font-semibold uppercase">
                        {carLabel(c)}{n > 1 && <span className="ml-1 font-normal normal-case text-muted-foreground">· {t}ª viagem</span>}
                      </h3>
                      <Badge variant={cap > 0 && used >= cap ? "destructive" : "outline"} className="px-1 py-0 text-[10px]">
                        {used}{cap > 0 ? `/${cap}` : ""}
                      </Badge>
                      {t === n && n < 4 && (
                        <button
                          type="button"
                          title="Duplicar carro (outra viagem em outro horário)"
                          disabled={addTrip.isPending}
                          onClick={() => addTrip.mutate(c.id)}
                          className="rounded p-0.5 text-muted-foreground/60 hover:bg-background hover:text-foreground disabled:opacity-40"
                        >
                          <CopyPlus className="h-3 w-3" />
                        </button>
                      )}
                      {t > 1 && (
                        <button
                          type="button"
                          title="Remover esta viagem (quem está nela volta para Sem transporte)"
                          disabled={removeTrip.isPending}
                          onClick={() => {
                            if (list.length && !confirm(`Remover a ${t}ª viagem? ${list.length} colaborador(es) voltam para Sem transporte.`)) return;
                            removeTrip.mutate({ vsId: c.id, trip: t });
                          }}
                          className="rounded p-0.5 text-muted-foreground/60 hover:bg-background hover:text-destructive disabled:opacity-40"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    {t === 1 ? (
                      <Select
                        value={c.driver_id ?? NONE}
                        onValueChange={(v) => changeDriver.mutate({ vsId: c.id, driverId: v === NONE ? null : v })}
                      >
                        <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Motorista" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>Sem motorista</SelectItem>
                          {drivers.map((d) => <SelectItem key={d.id} value={d.id}>{d.full_name}{d.warn ? ` — ! ${d.warn}` : ""}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="flex h-7 items-center truncate px-1 text-xs text-muted-foreground">
                        Motorista: {c.driver_id ? nameOf.get(c.driver_id) ?? "—" : "sem motorista"}
                      </p>
                    )}
                    {n > 1 && (
                      <Input
                        key={`${key}:${labelOf(key)}`}
                        defaultValue={labelOf(key)}
                        placeholder="Horário (ex.: 06:00)"
                        className="h-6 text-[11px]"
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v !== labelOf(key)) setLabel.mutate({ vsId: c.id, trip: t, label: v });
                        }}
                        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                      />
                    )}
                  </header>
                  <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">{list.map(row)}</ul>
                </section>
              );
              });
            })}
            {cars.length === 0 && !q.isLoading && (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground sm:col-span-2">
                Nenhum carro escalado para este cliente neste dia na aba Transporte.
              </p>
            )}
          </div>
          <aside {...zone(POOL)} className={cn("panel flex max-h-[60vh] flex-col overflow-hidden", hover === POOL && "ring-2 ring-emerald-500")}>
            <header className="border-b border-border bg-secondary/60 px-3 py-2">
              <p className="font-display text-xs font-semibold uppercase">Sem transporte</p>
              <p className="text-[11px] text-muted-foreground">{pool.length} colaborador(es)</p>
            </header>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">{pool.map(row)}</ul>
          </aside>
        </div>
        <Textarea readOnly value={text} rows={8} className="font-mono text-xs" />
      </DialogContent>
    </Dialog>
  );
}
