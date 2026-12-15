import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

// Sem página inicial (pedido do usuário, 15/12): a raiz abre direto no login,
// ou no dashboard quando já há sessão no navegador.
export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    if (typeof window !== "undefined") {
      const { data } = await supabase.auth.getSession();
      if (data.session) throw redirect({ to: "/dashboard", replace: true });
    }
    throw redirect({ to: "/auth", replace: true });
  },
});
