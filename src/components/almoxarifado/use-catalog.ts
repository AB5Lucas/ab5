import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";

const sb = supabase as any;

export function useAlmItems() {
  return useQuery({ queryKey: ["alm-items"], staleTime: 60_000,
    queryFn: async () => (await sb.from("alm_items").select("*").order("name")).data as any[] ?? [] });
}

export function useAlmCollaborators() {
  return useQuery({ queryKey: ["epi-collaborators"], staleTime: 10 * 60_000,
    queryFn: async () => await fetchAll<any>((a, b) => supabase.from("collaborators").select("id, full_name, cpf, registration_number, phone, status").order("full_name").order("id").range(a, b)) });
}

export function useAlmWorks() {
  return useQuery({ queryKey: ["epi-works"], staleTime: 10 * 60_000,
    queryFn: async () => await fetchAll<any>((a, b) => supabase.from("works").select("id, code, name, client_id, active, is_stock").order("name").order("id").range(a, b)) });
}
