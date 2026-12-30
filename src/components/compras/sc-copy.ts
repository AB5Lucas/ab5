import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { ScRow } from "@/components/compras/sc-shared";

/** Copiar: SC nova em preparação, em nome de quem copia, com cabeçalho e itens; datas, verba, status e pedido ficam de fora (purchase_request_copy). */
export function useScCopy() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (r: Pick<ScRow, "id" | "system">) => {
      const { data, error } = await supabase.rpc("purchase_request_copy" as never, { _id: r.id } as never);
      if (error) throw error;
      return { id: data as unknown as string, totvs: r.system === "TOTVS" };
    },
    onSuccess: ({ id, totvs }) => {
      toast.success(totvs
        ? "Cópia criada. Em Editar cabeçalho, preencha a data prazo e o novo número do TOTVS (os itens passam a vir dele) ou troque para Planilha."
        : "Cópia criada. Em Editar cabeçalho, preencha a data prazo dos itens; depois informe a verba e envie.", { duration: 10_000 });
      void qc.invalidateQueries({ queryKey: ["sc-requests"] });
      void navigate({ to: "/compras/solicitacoes/$id", params: { id }, search: { from: "solicitacoes", edit: true } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
