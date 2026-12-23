import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CatalogTab } from "@/components/almoxarifado/catalog-tab";
import { LossesTab, MaintenanceTab } from "@/components/almoxarifado/tools-tabs";
import { useStockReader } from "@/components/almoxarifado/use-stock";

const TABS = ["itens", "manutencao", "perdas"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/almoxarifado/itens")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => (TABS.includes(s["tab"] as Tab) ? { tab: s["tab"] as Tab } : {}),
  head: () => ({ meta: [{ title: "Itens | AB5 Hub" }, { name: "description", content: "Catálogo de itens do almoxarifado (consumo, ferramentas, equipamentos e EPIs, com importação por planilha), manutenção e perdas." }] }),
  component: Page,
});

function Page() {
  const { tab = "itens" } = Route.useSearch(); const nav = Route.useNavigate(); const reader = useStockReader();
  // Mesma regra de alm_item_save: gestão/acesso geral de edição ou responsável de almoxarifado (epi_can_operate).
  const can = useQuery({ queryKey: ["alm-catalog-edit"], staleTime: 5 * 60_000, queryFn: async () => {
    const sb = supabase as any; const [a, b] = await Promise.all([sb.rpc("alm_general", { _edit: true }), sb.rpc("epi_can_operate")]); return !!a.data || !!b.data; } });
  const current: Tab = reader.data ? tab : "itens";
  return <div className="space-y-4">
    <PageHeader title="Itens" description="Catálogo único do almoxarifado. O custo médio é calculado pelas entradas; o mínimo do item vale para todo almoxarifado sem mínimo próprio. Manutenção e perdas (perda, quebra e furto no nome do funcionário, ao custo médio)." />
    <Tabs value={current} onValueChange={(v) => nav({ search: v === "itens" ? {} : { tab: v as Tab }, replace: true })}>
      <TabsList><TabsTrigger value="itens">Itens</TabsTrigger>
        {reader.data && <><TabsTrigger value="manutencao">Manutenção</TabsTrigger><TabsTrigger value="perdas">Perdas</TabsTrigger></>}</TabsList>
      <TabsContent value="itens"><CatalogTab canEdit={!!can.data} /></TabsContent>
      {reader.data && <><TabsContent value="manutencao"><MaintenanceTab /></TabsContent><TabsContent value="perdas"><LossesTab /></TabsContent></>}
    </Tabs>
  </div>;
}
