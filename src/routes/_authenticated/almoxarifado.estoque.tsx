import { createFileRoute } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BalancesTab } from "@/components/almoxarifado/stock-balances";
import { LocationsTab, MovementsTab, ReceiptsTab } from "@/components/almoxarifado/stock-tabs";
import { useStockReader } from "@/components/almoxarifado/use-stock";

const TABS = ["saldos", "movimentacoes", "recebimentos", "locais"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/almoxarifado/estoque")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => (TABS.includes(s["tab"] as Tab) ? { tab: s["tab"] as Tab } : {}),
  head: () => ({ meta: [{ title: "Estoque | AB5 Hub" }, { name: "description", content: "Saldos, movimentações, recebimento de compras e localizações do almoxarifado." }] }),
  component: Page,
});

function Page() {
  const { tab = "saldos" } = Route.useSearch(); const nav = Route.useNavigate(); const reader = useStockReader();
  return <div className="space-y-4">
    <PageHeader title="Estoque" description="Saldo por almoxarifado (central e obras) com custo médio ponderado. Toda entrada e saída fica no histórico, lançada no cliente e serviço." />
    {reader.isLoading ? null : !reader.data ? <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Sem acesso ao estoque.</div>
      : <Tabs value={tab} onValueChange={(v) => nav({ search: v === "saldos" ? {} : { tab: v as Tab }, replace: true })}>
        <TabsList><TabsTrigger value="saldos">Saldos</TabsTrigger><TabsTrigger value="movimentacoes">Movimentações</TabsTrigger>
          <TabsTrigger value="recebimentos">Recebimentos</TabsTrigger><TabsTrigger value="locais">Localizações</TabsTrigger></TabsList>
        <TabsContent value="saldos"><BalancesTab /></TabsContent>
        <TabsContent value="movimentacoes"><MovementsTab /></TabsContent>
        <TabsContent value="recebimentos"><ReceiptsTab /></TabsContent>
        <TabsContent value="locais"><LocationsTab /></TabsContent>
      </Tabs>}
  </div>;
}
