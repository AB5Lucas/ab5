import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";

const sb = supabase as any;

export function useEpiCanOperate() {
  return useQuery({ queryKey: ["epi-can-operate"], staleTime: 5 * 60_000, queryFn: async () => !!(await sb.rpc("epi_can_operate")).data });
}

export function useAlmItems() {
  return useQuery({ queryKey: ["alm-items"], staleTime: 60_000,
    queryFn: async () => (await sb.from("alm_items").select("*").order("name")).data as any[] ?? [] });
}

export function useEpiCollaborators() {
  return useQuery({ queryKey: ["epi-collaborators"], staleTime: 10 * 60_000,
    queryFn: async () => await fetchAll<any>((a, b) => supabase.from("collaborators").select("id, full_name, cpf, registration_number, phone, status").order("full_name").order("id").range(a, b)) });
}

export function useEpiDeliveries() {
  return useQuery({ queryKey: ["epi-deliveries"],
    queryFn: async () => {
      const [d, i, c] = await Promise.all([
        fetchAll<any>((a, b) => sb.from("epi_deliveries").select("id, number, collaborator_id, client_id, work_id, warehouse_id, kind, reason, status, mode, signed_at, created_at, tsa, verify_code, operator_id, token_expires_at").order("created_at", { ascending: false }).order("id").range(a, b)),
        fetchAll<any>((a, b) => sb.from("epi_delivery_items").select("id, delivery_id, item_id, name, unit, quantity, ca_number, next_replacement").order("id").range(a, b)),
        fetchAll<any>((a, b) => sb.from("epi_consents").select("id, collaborator_id, signed_at, revoked_at, verify_code, doc_hash, mode").order("id").range(a, b)),
      ]);
      return { deliveries: d, items: i, consents: c };
    } });
}

export function useEpiWorks() {
  return useQuery({ queryKey: ["epi-works"], staleTime: 10 * 60_000,
    queryFn: async () => await fetchAll<any>((a, b) => supabase.from("works").select("id, code, name, client_id, active, is_stock").order("name").order("id").range(a, b)) });
}

/** Serviço e cliente da alocação mais recente do funcionário na Programação (até hoje). */
export async function lastAllocation(collaboratorId: string): Promise<{ work_id: string; client_id: string | null; date: string } | null> {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await sb.from("daily_allocations").select("work_id, daily_schedules!inner(schedule_date), works(client_id)")
    .eq("collaborator_id", collaboratorId).not("work_id", "is", null).lte("daily_schedules.schedule_date", today)
    .order("created_at", { ascending: false }).limit(60);
  const rows = ((data ?? []) as any[]).filter((r) => r.work_id).sort((a, b) => String(b.daily_schedules.schedule_date).localeCompare(String(a.daily_schedules.schedule_date)));
  const r = rows[0];
  return r ? { work_id: r.work_id, client_id: r.works?.client_id ?? null, date: r.daily_schedules.schedule_date } : null;
}

/** URL temporária de uma evidência guardada no bucket privado. */
export async function evidenceUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from("epi-evidence").createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}
export async function urlToDataUrl(url: string): Promise<string | null> {
  try { const b = await (await fetch(url)).blob(); return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); }); } catch { return null; }
}

export const whatsappLink = (phone: string | null | undefined, text: string) => {
  const d = (phone ?? "").replace(/\D/g, "");
  const n = d.length >= 12 ? d : d.length >= 10 ? `55${d}` : "";
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
};
