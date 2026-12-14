// @refresh reset
// Session hook changes must remount consumers, never reuse an older hook queue during Fast Refresh.
import { useSyncExternalStore } from "react";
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

/**
 * Sessão compartilhada (14/12): uma assinatura só para o app inteiro. Antes cada componente que usava useSession
 * (~26 por página: menu, sino, busca, avisos, a própria página…) tinha o próprio estado começando em "carregando",
 * a própria assinatura e um getSession — cada página nova mostrava o esqueleto por um quadro e cada volta à aba
 * redesenhava tudo. Só avisa quando o login muda de fato (usuário ou token).
 */
type AuthSnap = { session: Session | null; loading: boolean };
const SERVER_SNAP: AuthSnap = { session: null, loading: true };
let authSnap: AuthSnap = SERVER_SNAP;
let authStarted = false;
const authListeners = new Set<() => void>();
const setAuth = (s: Session | null) => {
  const same = !authSnap.loading && authSnap.session?.access_token === s?.access_token && authSnap.session?.user?.id === s?.user?.id;
  if (same) return;
  authSnap = { session: s, loading: false };
  for (const l of authListeners) l();
};
function startAuth() {
  if (authStarted || typeof window === "undefined") return;
  authStarted = true;
  supabase.auth.onAuthStateChange((_event, s) => setAuth(s));
  void supabase.auth.getSession().then(({ data }) => setAuth(data.session));
}
const subscribeAuth = (cb: () => void) => { startAuth(); authListeners.add(cb); return () => { authListeners.delete(cb); }; };

export function useSession() {
  const { session, loading } = useSyncExternalStore(subscribeAuth, () => authSnap, () => SERVER_SNAP);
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
