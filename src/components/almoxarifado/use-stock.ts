import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import type { Loc, StockRow } from "@/lib/almoxarifado-stock";
import type { ValidaResult } from "@/lib/valida-epi";
import { almRpc } from "./use-alm";

// Tabelas da migração 0238 ainda fora dos tipos gerados.
const sb = supabase as any;

/** Quem pode ver o estoque (gestão, acesso geral, responsáveis e liberados na Entrega de EPI). */
export function useStockReader() {
  return useQuery({ queryKey: ["alm-stock-reader"], staleTime: 5 * 60_000, queryFn: async () => !!(await sb.rpc("alm_stock_reader")).data });
}

/** Almoxarifados que o usuário pode movimentar (titular/substituto, acesso geral de edição ou gestão). */
export function useServeWarehouses() {
  return useQuery({ queryKey: ["alm-can-serve"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const whs = (await supabase.from("alm_warehouses").select("id").eq("active", true)).data ?? [];
      const ok = await Promise.all(whs.map(async (w) => [w.id, !!(await sb.rpc("alm_can_serve", { _wh: w.id })).data] as const));
      return new Set(ok.filter(([, v]) => v).map(([id]) => id));
    } });
}

export function useStock() {
  return useQuery({ queryKey: ["alm-stock"],
    queryFn: async () => await fetchAll<StockRow>((a, b) => sb.from("alm_stock").select("warehouse_id, item_id, qty, min_qty, location_id").order("warehouse_id").order("item_id").range(a, b)) });
}

export type ValidaRun = { at: string; ok: boolean; message: string | null; details: Partial<ValidaResult> };
/** Leituras do Valida EPI (0369): a última e a última que deu certo. */
type EpiCostDetails = { semPreco?: { ym: string; codigo: string; item: string; qtd: number }[]; semCodigo?: string[]; semObra?: string[]; semCliente?: string[] };
export function useValidaRuns() {
  return useQuery({ queryKey: ["alm-valida-runs"], staleTime: 60_000,
    queryFn: async () => {
      const q = () => sb.from("alm_valida_runs").select("at, ok, message, details").neq("kind", "custo").order("at", { ascending: false }).limit(1);
      const [last, good, cost] = await Promise.all([q(), q().eq("ok", true), sb.from("alm_valida_runs").select("at, ok, message, details").eq("kind", "custo").order("at", { ascending: false }).limit(1)]);
      if (last.error) throw last.error;
      return { cost: (cost.data?.[0] ?? null) as (Omit<ValidaRun, "details"> & { details: EpiCostDetails }) | null, last: (last.data?.[0] ?? null) as ValidaRun | null, good: (good.data?.[0] ?? null) as ValidaRun | null };
    } });
}

export function useLocations() {
  return useQuery({ queryKey: ["alm-locations"], staleTime: 60_000,
    queryFn: async () => await fetchAll<Loc>((a, b) => sb.from("alm_locations").select("id, warehouse_id, aisle, bay, level, code").order("code").order("id").range(a, b)) });
}

export type Movement = { id: string; at: string; warehouse_id: string; item_id: string; kind: string; origin: string; delta: number; unit_cost: number; total: number; balance_after: number;
  client_id: string | null; work_id: string | null; collaborator_id: string | null; doc: string | null; notes: string | null; actor_id: string | null; toolbox_id: string | null };

/** Movimentações desde a data (ISO), mais recentes primeiro. */
export function useMovements(since: string) {
  return useQuery({ queryKey: ["alm-movements", since],
    queryFn: async () => await fetchAll<Movement>((a, b) => sb.from("alm_movements").select("*").gte("at", since).order("at", { ascending: false }).order("id").range(a, b)) });
}

export function useToolboxes() {
  return useQuery({ queryKey: ["alm-toolboxes"],
    queryFn: async () => {
      const [b, i] = await Promise.all([
        fetchAll<any>((a, z) => sb.from("alm_toolboxes").select("*").order("created_at", { ascending: false }).order("id").range(a, z)),
        fetchAll<any>((a, z) => sb.from("alm_toolbox_items").select("*").order("toolbox_id").order("item_id").range(a, z)),
      ]);
      return { boxes: b, items: i as { toolbox_id: string; item_id: string; qty: number }[] };
    } });
}

export function useMaintenance() {
  return useQuery({ queryKey: ["alm-maintenance"],
    queryFn: async () => await fetchAll<any>((a, b) => sb.from("alm_maintenance").select("*").order("created_at", { ascending: false }).order("id").range(a, b)) });
}

export function useLosses() {
  return useQuery({ queryKey: ["alm-losses"],
    queryFn: async () => await fetchAll<any>((a, b) => sb.from("alm_losses").select("*").order("occurred_on", { ascending: false }).order("id").range(a, b)) });
}

const STOCK_KEYS = ["alm-stock", "alm-movements", "alm-items", "alm-toolboxes", "alm-maintenance", "alm-losses", "alm-receipts", "alm-locations"];

/** Chama uma RPC do estoque, atualiza tudo o que depende do saldo e avisa. */
export function useStockAction(onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Record<string, unknown>; ok?: string }) => almRpc<unknown>(fn, args),
    onSuccess: (_d, v) => { for (const k of STOCK_KEYS) qc.invalidateQueries({ queryKey: [k] }); if (v.ok) toast.success(v.ok); onDone?.(); },
    onError: (e: Error) => toast.error(e.message),
  });
}
