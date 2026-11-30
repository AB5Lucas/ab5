import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { canManagePrizeHours } from "@/lib/prize-hours";

/** Perfil admin/programador ou marcação individual @horas-premio (mesma regra da RLS). */
export function useCanPrizeHours() {
  const { role, user } = useCurrentUser();
  const byRole = canManagePrizeHours(role);
  const q = useQuery({
    queryKey: ["can-prize-hours", user?.id], enabled: !!user && !byRole, staleTime: 5 * 60_000,
    queryFn: async () => { const { data } = await (supabase.rpc as any)("can_manage_prize_hours"); return !!data; },
  });
  return byRole || !!q.data;
}
