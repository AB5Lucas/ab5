import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { CatalogTab } from "@/components/epi/catalog-tab";

export const Route = createFileRoute("/_authenticated/almoxarifado/itens")({
  head: () => ({ meta: [{ title: "Itens | AB5 Hub" }, { name: "description", content: "Catálogo de itens do almoxarifado: consumo, ferramentas, equipamentos e EPIs, com importação por planilha." }] }),
  component: Page,
});

function Page() {
  // Mesma regra de alm_item_save: gestão/acesso geral de edição ou quem opera a Entrega de EPI.
  const can = useQuery({ queryKey: ["alm-catalog-edit"], staleTime: 5 * 60_000, queryFn: async () => {
    const sb = supabase as any; const [a, b] = await Promise.all([sb.rpc("alm_general", { _edit: true }), sb.rpc("epi_can_operate")]); return !!a.data || !!b.data; } });
  return <div className="space-y-4">
    <PageHeader title="Itens" description="Catálogo único do almoxarifado. O custo médio é calculado pelas entradas; o mínimo do item vale para todo almoxarifado sem mínimo próprio." />
    <CatalogTab canEdit={!!can.data} general />
  </div>;
}
