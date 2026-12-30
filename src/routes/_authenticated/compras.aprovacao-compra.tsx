import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { ScColumnsButton, useScColumns } from "@/components/compras/sc-columns";
import { ScFocusNote, ScIndicators, useScFocus } from "@/components/compras/sc-indicators";
import { ScCopyButton, ScSearchBar, ScSearchNote, useScSearch } from "@/components/compras/sc-search";
import { useScCopy } from "@/components/compras/sc-copy";
import { Tile } from "@/components/compras/tile";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAccess } from "@/hooks/use-access";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScTable, useClientsList, useScRequests, type ScRow } from "@/components/compras/sc-shared";
import { RecommendationView, useFaPerms } from "@/components/compras/recommendation-view";
import { AlcadasPanel } from "@/components/compras/alcadas";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { recCols, useRecTotals } from "@/components/compras/rec-list";

export const Route = createFileRoute("/_authenticated/compras/aprovacao-compra")({
  validateSearch: (s: Record<string, unknown>) => ({ sc: typeof s["sc"] === "string" ? s["sc"] : undefined }),
  head: () => ({ meta: [{ title: "Aprovador | AB5 Hub" }, { name: "description", content: "Recomendações de compra enviadas pelo comprador para aprovação." }] }),
  component: Page,
});

type View = "pendentes" | "ciencia" | "decididas" | "todas";

/**
 * Aprovação final da compra (depois da Recomendação do comprador). Marcelo, admin e quem compra veem todas;
 * Vitória as dentro da verba e as de aprovação dupla; o gestor só as de aprovação dupla dos clientes dele.
 */
function Page() {
  const { user, role } = useCurrentUser();
  const { canAccess } = useAccess();
  const uid = user?.id ?? "";
  const navigate = useNavigate({ from: Route.fullPath });
  const { sc } = Route.useSearch();
  // Com a pesquisa ativa, a lista é o resultado e o filtro da tela vale sobre ele.
  const search = useScSearch("aprovador");
  const copy = useScCopy();
  const [viewL, setViewL] = useState<View>("pendentes");
  const view = search.on ? search.pick("view", "todas") as View : viewL;
  const setView = (v: View) => (search.on ? search.setPick("view", v) : setViewL(v));
  const list = useScRequests("final-approval", (q) => q.not("fa_state", "is", null));
  const clients = useClientsList();
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const perms = useFaPerms();
  const seesAll = !!perms.data?.exec || role === "admin" || canAccess("/compras/comprador");
  const [tab, setTab] = useState("aprovador");
  // Gestor (cadastro do cliente: gestor/substituto, ou o validador da SC): só as SCs dos clientes dele.
  const gestorIds = useQuery({
    queryKey: ["fa-gestor-ids", uid],
    enabled: !!uid,
    queryFn: async () => new Set(((await supabase.rpc("purchase_fa_my_gestor_ids" as never)).data as unknown as string[] | null) ?? []),
  });
  const visible = (list.data ?? []).filter((r) => {
    if (seesAll) return true;
    if (perms.data?.oper || perms.data?.shared) return true;
    return gestorIds.data?.has(r.id) || r.fa_decided_by === uid || r.fa_partial_by === uid;
  });
  const mine = search.on ? search.rows : visible;
  const canOpen = new Set(visible.map((r) => r.id));
  const by: Record<View, (r: ScRow) => boolean> = {
    pendentes: (r) => r.fa_state === "em_aprovacao",
    ciencia: (r) => !!r.fa_ack_needed,
    decididas: (r) => r.fa_state === "aprovada" || r.fa_state === "recusada",
    todas: () => true,
  };
  // Compradas/aprovadas com aprovação dupla: falta só a ciência do Executivo (mesma conta do filtro Mostrar).
  const ackRows = mine.filter(by.ciencia);
  const focus = useScFocus(mine.filter(by.pendentes), "em aprovação", { ack: { rows: ackRows, text: "aguardando a ciência do Executivo" } });
  const columns = useScColumns("aprovador");
  const rows = focus.focused ? focus.focused.rows : mine.filter(by[view]);
  const totals = useRecTotals(rows);
  const open = (id: string | undefined) => navigate({ search: { sc: id }, replace: !id });

  if (sc) return <RecommendationView requestId={sc} mode="aprovacao" isGestor={!!gestorIds.data?.has(sc)} onBack={() => open(undefined)} backLabel={search.on ? "Voltar para a pesquisa" : "Voltar"} />;
  const count = (v: View) => mine.filter(by[v]).length;
  return (
    <div className="space-y-4">
      <PageHeader title="Aprovador" description="Recomendações de compra enviadas pelo comprador. Abra a SC, escolha Aprovado ou Recusado e envie de volta ao comprador." />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="aprovador">Aprovador</TabsTrigger>
          <TabsTrigger value="alcadas">Alçadas</TabsTrigger>
        </TabsList>
        <TabsContent value="aprovador" className="mt-4 space-y-4">
      <ScIndicators focus={focus} ready={search.on ? search.ready : !!list.data} first={
        <button {...focus.button("ack")} className={cn("rounded-lg text-left disabled:cursor-default", focus.ring("ack"))}>
          <Tile label="Aguardando ciência do Executivo" value={(search.on ? search.ready : list.data) ? ackRows.length : "—"} tone={ackRows.length ? "text-amber-600 dark:text-amber-400" : undefined} sub="Aprovação dupla já decidida, falta a ciência" />
        </button>} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="block text-xs">Mostrar</Label>
          <Select value={view} onValueChange={(v) => { focus.clear(); setView(v as View); }}>
            <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pendentes">Em aprovação ({count("pendentes")})</SelectItem>
              <SelectItem value="ciencia">Aguardando ciência do Executivo ({count("ciencia")})</SelectItem>
              <SelectItem value="decididas">Aprovadas/recusadas ({count("decididas")})</SelectItem>
              <SelectItem value="todas">Todas ({count("todas")})</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">
          Compras acima da verba com prazo em até 2 dias: aprovação dupla (Operacional + Gestor da obra; depois a ciência do Executivo)
        </p>
        <div className="ml-auto"><ScColumnsButton {...columns} /></div>
      </div>
      <div className="flex"><ScSearchBar search={search} /></div>
      <ScSearchNote search={search} shown={rows.length} />
      <ScFocusNote focus={focus} />
      {search.on && search.error ? null : (search.on ? !search.ready : list.isLoading) ? <p className="text-sm text-muted-foreground">Carregando...</p> : (
        <ScTable key={search.tableKey} {...search.table} rows={rows} clientName={clientName} linkFrom="aprovador" layout={columns.prefs} extraCols={recCols(totals, true)} actions={(r) => (
          <div className="flex items-center gap-1">
            {(!search.on || (search.own(r) && canOpen.has(r.id))) && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => open(r.id)}><Eye className="h-3.5 w-3.5" /> Abrir</Button>}
            {search.on && <ScCopyButton r={r} copy={copy} />}
          </div>
        )} />
      )}
        </TabsContent>
        <TabsContent value="alcadas" className="mt-4"><AlcadasPanel /></TabsContent>
      </Tabs>
    </div>
  );
}
