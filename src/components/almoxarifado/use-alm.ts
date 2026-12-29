import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { fetchAll } from "@/lib/fetch-all";

// Chamar pelo objeto: solta, a função perde o this (this.rest) e toda chamada falhava.
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as any).rpc(fn, args);
export async function almRpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export function useWarehouses() {
  return useQuery({ queryKey: ["alm-warehouses"], staleTime: 60_000,
    queryFn: async () => (await supabase.from("alm_warehouses").select("*").order("name")).data ?? [] });
}

/** Papéis do usuário no módulo (a RLS e as funções decidem de verdade). */
export function useAlmPerms() {
  const { user } = useCurrentUser();
  const q = useQuery({ queryKey: ["alm-perms", user?.id], enabled: !!user, staleTime: 5 * 60_000,
    queryFn: async () => {
      const [m, ge, gv] = await Promise.all([rpc("alm_is_manager"), rpc("alm_general", { _edit: true }), rpc("alm_general", { _edit: false })]);
      return { manager: !!m.data, generalEdit: !!ge.data, generalView: !!gv.data };
    } });
  return { loading: q.isLoading, manager: !!q.data?.manager, generalEdit: !!q.data?.generalEdit, generalView: !!q.data?.generalView, userId: user?.id ?? null };
}

export function useAlmRequests() {
  return useQuery({ queryKey: ["alm-requests"],
    queryFn: async () => {
      const [r, i] = await Promise.all([
        supabase.from("alm_requests").select("*").order("created_at", { ascending: false }),
        supabase.from("alm_request_items").select("id, request_id, status, restock, purchase_item_id"),
      ]);
      if (r.error) throw r.error;
      return { requests: r.data ?? [], items: i.data ?? [] };
    } });
}

/** Passos do histórico que mudam a situação da requisição (edição de cabeçalho, verba e reposição não contam). */
const STATUS_ACTIONS = ["enviada ao almoxarifado", "ALMOXARIFADO", "COMPRAR", "CANCELADO", "desfeito", "SC gerada", "SC gerada em rascunho", "SC gerada e enviada à validação", "cancelada"];
/** Data do status: o último desses passos em cada requisição. A chave começa como a da lista, para atualizar junto. */
export function useAlmStatusDates() {
  return useQuery({ queryKey: ["alm-requests", "status-dates"],
    queryFn: async () => {
      const rows = await fetchAll<{ request_id: string; at: string }>((a, b) => supabase.from("alm_events").select("request_id, at").in("action", STATUS_ACTIONS).order("at", { ascending: false }).order("id").range(a, b));
      const m = new Map<string, string>();
      for (const e of rows) if (!m.has(e.request_id)) m.set(e.request_id, e.at);
      return m;
    } });
}

export function useAlmRequest(id: string | null) {
  return useQuery({ queryKey: ["alm-request", id], enabled: !!id,
    queryFn: async () => {
      const [r, items, ev] = await Promise.all([
        supabase.from("alm_requests").select("*").eq("id", id!).maybeSingle(),
        supabase.from("alm_request_items").select("*").eq("request_id", id!).order("item_no"),
        supabase.from("alm_events").select("*").eq("request_id", id!).order("at", { ascending: false }),
      ]);
      const pis = (items.data ?? []).map((x) => x.purchase_item_id).filter(Boolean) as string[];
      const scItems = pis.length ? (await supabase.from("purchase_request_items").select("id, status, request_id").in("id", pis)).data ?? [] : [];
      const scIds = [...new Set([...(r.data?.purchase_request_ids ?? []), ...scItems.map((s) => s.request_id)])];
      const scs = scIds.length ? (await supabase.from("purchase_requests").select("id, number, status, stage").in("id", scIds)).data ?? [] : [];
      return { request: r.data, items: items.data ?? [], events: ev.data ?? [], scItems, scs };
    } });
}

/** Categorias dos itens (Almoxarifado › Cadastros). */
export function useAlmCategories() {
  return useQuery({ queryKey: ["alm-categories"], staleTime: 5 * 60_000,
    queryFn: async () => ((await (supabase as any).from("alm_item_categories").select("id, name, active").order("name")).data ?? []) as { id: string; name: string; active: boolean }[] });
}
