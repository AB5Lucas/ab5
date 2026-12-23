import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, type AppRole } from "@/hooks/use-auth";

/** Perfis configuráveis na página Acessos (encarregado segue regra própria: só Externo). */
export const CONFIG_ROLES: AppRole[] = ["admin", "coordenador", "encarregado", "programmer", "viewer", "cliente"];

/** Sem configuração salva: perfis antigos mantêm acesso total; Coordenador começa sem nada. */
export function defaultAllowed(role: AppRole, url: string) {
  if (url.startsWith("/almoxarifado/")) return role === "admin";
  if (role === "encarregado") return url.startsWith("/externo");
  if (role === "coordenador") return false;
  if (role === "cliente") return url === "/externo/relatorio-diario";
  if (url === "/admin/acessos" || url === "/fechamentos/financeiro") return role === "admin";
  return true;
}

export function useRoleAccess() {
  return useQuery({
    queryKey: ["role-access"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("role_page_access").select("role, path, allowed");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUserAccess(userId?: string | null) {
  return useQuery({
    queryKey: ["user-access", userId],
    staleTime: 5 * 60_000,
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_page_access")
        .select("path, allowed")
        .eq("user_id", userId!);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Aba do almoxarife: quem abre são os responsáveis cadastrados (titular ou substituto) e a gestão, não a página Acessos. */
export const ALM_SERVER_URL = "/almoxarifado/almoxarife";
function useAlmServer(userId?: string | null) {
  return useQuery({
    queryKey: ["alm-is-server", userId],
    staleTime: 5 * 60_000,
    enabled: !!userId,
    // Falha aqui não pode travar o menu inteiro: sem resposta, a aba só não aparece.
    queryFn: async () => !!(await (supabase as any).rpc("alm_is_server")).data,
  });
}

/** Acesso a uma página: acesso individual da pessoa > perfil (antigo) > padrão. Mesma ordem de can_access_page. */
export function useAccess() {
  const { role, loading, user } = useCurrentUser();
  const q = useRoleAccess();
  const u = useUserAccess(user?.id);
  const alm = useAlmServer(user?.id);
  const canAccess = (url: string) => {
    if (url === ALM_SERVER_URL) return !!alm.data;
    if (role === "admin" && url === "/admin/acessos") return true;
    const ex = (u.data ?? []).find((r) => r.path === url);
    if (ex) return ex.allowed;
    const row = (q.data ?? []).find((r) => r.role === role && r.path === url);
    return row ? row.allowed : defaultAllowed(role, url);
  };
  return { canAccess, loading: loading || q.isLoading || (!!user?.id && (u.isLoading || alm.isLoading)) };
}
