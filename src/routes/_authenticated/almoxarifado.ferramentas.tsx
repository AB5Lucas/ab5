import { createFileRoute } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LossesTab, MaintenanceTab, ToolboxesTab } from "@/components/almoxarifado/tools-tabs";
import { useStockReader } from "@/components/almoxarifado/use-stock";

const TABS = ["caixas", "manutencao", "perdas"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/almoxarifado/ferramentas")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => (TABS.includes(s["tab"] as Tab) ? { tab: s["tab"] as Tab } : {}),
  head: () => ({ meta: [{ title: "Ferramentas | AB5 Hub" }, { name: "description", content: "Caixas de ferramentas por funcionário, itens em manutenção e perdas atreladas ao funcionário." }] }),
  component: Page,
});

function Page() {
  const { tab = "caixas" } = Route.useSearch(); const nav = Route.useNavigate(); const reader = useStockReader();
  return <div className="space-y-4">
    <PageHeader title="Ferramentas" description="Caixas de ferramentas sob responsabilidade de cada funcionário, manutenção e perdas (perda, quebra e furto ficam no nome do funcionário, ao custo médio)." />
    {reader.isLoading ? null : !reader.data ? <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Sem acesso ao almoxarifado.</div>
      : <Tabs value={tab} onValueChange={(v) => nav({ search: v === "caixas" ? {} : { tab: v as Tab }, replace: true })}>
        <TabsList><TabsTrigger value="caixas">Caixas de ferramentas</TabsTrigger><TabsTrigger value="manutencao">Manutenção</TabsTrigger><TabsTrigger value="perdas">Perdas</TabsTrigger></TabsList>
        <TabsContent value="caixas"><ToolboxesTab /></TabsContent>
        <TabsContent value="manutencao"><MaintenanceTab /></TabsContent>
        <TabsContent value="perdas"><LossesTab /></TabsContent>
      </Tabs>}
  </div>;
}
