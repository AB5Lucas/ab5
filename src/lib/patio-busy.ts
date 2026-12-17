import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";

/**
 * Quem, em cada dia, tem integração ou treinamento (agendamento ativo ou quadro da Programação).
 * Essas pessoas não contam como Pátio nos dashboards, mesmo escaladas no PATIO (pedido do usuário, 17/12/2026).
 * Chave: `${data}|${colaborador}`.
 */
export async function fetchPatioExclusions(from: string, to: string): Promise<Set<string>> {
  const [ap, box] = await Promise.all([
    fetchAll<{ collaborator_id: string | null; scheduled_date: string }>((a, b) =>
      supabase
        .from("appointments")
        .select("collaborator_id, scheduled_date")
        .in("type", ["integracao", "treinamento"])
        .in("status", ["agendado", "realizado"])
        .gte("scheduled_date", from)
        .lte("scheduled_date", to)
        .order("id")
        .range(a, b),
    ),
    fetchAll<{
      collaborator_id: string | null;
      box_key: string;
      daily_schedules: { schedule_date: string } | null;
    }>((a, b) =>
      supabase
        .from("daily_status_entries")
        .select("collaborator_id, box_key, daily_schedules!inner(schedule_date)")
        .or("box_key.eq.treinamento,box_key.like.integracao*")
        .gte("daily_schedules.schedule_date", from)
        .lte("daily_schedules.schedule_date", to)
        .order("id")
        .range(a, b),
    ),
  ]);
  const out = new Set<string>();
  for (const a of ap)
    if (a.collaborator_id) out.add(`${String(a.scheduled_date).slice(0, 10)}|${a.collaborator_id}`);
  for (const e of box)
    if (e.collaborator_id && e.daily_schedules)
      out.add(`${String(e.daily_schedules.schedule_date).slice(0, 10)}|${e.collaborator_id}`);
  return out;
}

/** Está no Pátio naquele dia: escalado no PATIO e sem integração/treinamento. */
export function countsAsPatio(
  exclusions: Set<string> | undefined,
  date: string,
  collaboratorId: string,
) {
  return !exclusions?.has(`${date}|${collaboratorId}`);
}
