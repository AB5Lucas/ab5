import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "programmer" | "viewer" | "encarregado" | "coordenador" | "cliente";

/** Perfil = alcance dos dados (as páginas vêm do grupo de acesso). */
export const ROLE_LABEL: Record<AppRole, string> = {
  admin: "Administrador",
  programmer: "Interno (todos os clientes)",
  viewer: "Interno (consulta)",
  encarregado: "Serviços vinculados",
  coordenador: "Clientes vinculados",
  cliente: "Cliente externo",
};

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setLoading(false);
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, user: session?.user ?? null, loading };
}

export function useCurrentUser() {
  const { session, user, loading } = useSession();

  const profile = useQuery({
    queryKey: ["me", user?.id],
    staleTime: 5 * 60_000,
    enabled: !!user?.id,
    queryFn: async () => {
      const [{ data: p }, { data: roles }] = await Promise.all([
        supabase.from("users_profiles").select("*").eq("id", user!.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user!.id),
      ]);
      const roleList = (roles ?? []).map((r) => r.role as AppRole);
      const role: AppRole = roleList.includes("admin")
        ? "admin"
        : roleList.includes("programmer")
          ? "programmer"
          : roleList.includes("coordenador")
            ? "coordenador"
          : roleList.includes("encarregado")
            ? "encarregado"
            : roleList.includes("cliente")
              ? "cliente"
              : "viewer";
      return { profile: p, role, roles: roleList };
    },
  });

  const role = profile.data?.role ?? "viewer";

  return {
    session,
    user: user as User | null,
    loading: loading || profile.isLoading,
    profile: profile.data?.profile ?? null,
    role,
    isAdmin: role === "admin",
    canWrite: role !== "cliente",
    isCliente: role === "cliente",
    isForeman: role === "encarregado",
    /** Valores em R$ nos dashboards: só coordenador (e admin); os demais veem os gráficos com os valores borrados. */
    canSeeValues: (profile.data?.roles ?? []).some((r) => r === "admin" || r === "coordenador"),
  };
}
