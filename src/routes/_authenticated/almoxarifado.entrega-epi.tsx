import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Lock, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { AlmField } from "@/components/almoxarifado/fields";
import { DeliveryDialog } from "@/components/epi/delivery-dialog";
import { DeliveryDetail, statusBadge } from "@/components/epi/delivery-detail";
import { CatalogTab } from "@/components/epi/catalog-tab";
import { FichasTab, useFichas } from "@/components/epi/fichas-tab";
import { useAlmItems, useEpiCanOperate, useEpiCollaborators, useEpiDeliveries, useEpiWorks } from "@/components/epi/use-epi";
import { useClientsList } from "@/components/compras/sc-shared";
import { caExpired } from "@/lib/epi-delivery";

export const Route = createFileRoute("/_authenticated/almoxarifado/entrega-epi")({
  validateSearch: (s: Record<string, unknown>) => ({ d: typeof s["d"] === "string" ? (s["d"] as string) : undefined }),
  head: () => ({ meta: [{ title: "Entrega de EPI | AB5 Hub" }, { name: "description", content: "Entrega de EPI com assinatura eletrônica, prova de vida e reconhecimento facial no AB5 Hub." }] }),
  component: Page,
});

const dt = (s: string | null) => s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
const STATUSES = ["assinada", "pendente", "cancelada"];

function Kpi({ label, value, tone }: { label: string; value: number | string; tone?: "warn" | "bad" | undefined }) {
  return <div className="panel p-4"><p className="text-xs text-muted-foreground">{label}</p>
    <p className={`font-display text-2xl font-semibold ${tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-600" : ""}`}>{value}</p></div>;
}

function Page() {
  const { d } = Route.useSearch(); const nav = Route.useNavigate();
  const can = useEpiCanOperate(); const data = useEpiDeliveries(); const cols = useEpiCollaborators(); const items = useAlmItems();
  const fichas = useFichas();
  const [creating, setCreating] = useState<{ collaboratorId?: string } | null>(null);
  const [text, setText] = useState(""); const [stF, setStF] = useState<string[]>([]); const [clF, setClF] = useState<string[]>([]);
  const clients = useClientsList(); const works = useEpiWorks();
  const cliName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const workName = new Map((works.data ?? []).map((w) => [w.id, w.name]));
  const colName = new Map((cols.data ?? []).map((c) => [c.id, c.full_name]));
  const itemCount = useMemo(() => { const m = new Map<string, number>(); for (const i of data.data?.items ?? []) m.set(i.delivery_id, (m.get(i.delivery_id) ?? 0) + 1); return m; }, [data.data]);
  const t = text.trim().toLowerCase();
  const rows = (data.data?.deliveries ?? []).filter((x) => (!stF.length || stF.includes(x.status)) && (!clF.length || clF.includes(x.client_id)) && (!t || `${x.number} ${colName.get(x.collaborator_id) ?? ""} ${x.reason} ${cliName.get(x.client_id) ?? ""} ${workName.get(x.work_id) ?? ""}`.toLowerCase().includes(t)));
  const month = new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const kpis = {
    month: (data.data?.deliveries ?? []).filter((x) => x.status === "assinada" && x.kind === "entrega" && x.signed_at?.slice(0, 7) === month).length,
    pending: (data.data?.deliveries ?? []).filter((x) => x.status === "pendente").length,
    overdue: fichas.rows.filter((r) => r.overdue.length).length,
    ca: (items.data ?? []).filter((i) => i.active && i.is_epi && i.ca_valid_until && (caExpired(i.ca_valid_until, today) || i.ca_valid_until <= in30)).length,
  };
  const canEdit = !!can.data;

  return <div className="space-y-4">
    <PageHeader title="Entrega de EPI" />
    {!can.isLoading && !canEdit && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Somente responsáveis de almoxarifado, gestão ou pessoas liberadas em Acessos operam esta aba.</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi label="Entregas assinadas no mês" value={kpis.month} />
      <Kpi label="Aguardando assinatura (link)" value={kpis.pending} tone={kpis.pending ? "warn" : undefined} />
      <Kpi label="Colaboradores com troca vencida" value={kpis.overdue} tone={kpis.overdue ? "bad" : undefined} />
      <Kpi label="EPIs com CA vencido ou a vencer (30 dias)" value={kpis.ca} tone={kpis.ca ? "warn" : undefined} />
    </div>
    <Tabs defaultValue="entregas">
      <TabsList><TabsTrigger value="entregas">Entregas</TabsTrigger><TabsTrigger value="fichas">Fichas</TabsTrigger><TabsTrigger value="catalogo">Catálogo</TabsTrigger></TabsList>
      <TabsContent value="entregas" className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <AlmField label="Busca" id="epi-q"><Input id="epi-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nº, colaborador, cliente ou serviço" /></AlmField>
          <MultiFilter title="Cliente" options={[...new Set((data.data?.deliveries ?? []).map((x) => x.client_id))].map((id) => ({ value: id, label: cliName.get(id) ?? "—" })).sort((a, b) => a.label.localeCompare(b.label))} values={clF} onChange={setClF} />
          <MultiFilter title="Status" options={STATUSES.map((s) => ({ value: s, label: s }))} values={stF} onChange={setStF} />
          <Button className="sm:ml-auto" disabled={!canEdit} onClick={() => setCreating({})}><Plus className="h-4 w-4" />Nova entrega</Button>
        </div>
        <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Nº", "Data", "Colaborador", "Cliente", "Serviço", "Tipo", "Motivo", "Itens", "Modo", "Status", "Carimbo"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{rows.length ? rows.map((x) => <TableRow key={x.id} className="cursor-pointer" onClick={() => nav({ search: { d: x.id } })}>
            <TableCell className="font-medium">{x.number}</TableCell><TableCell className="whitespace-nowrap">{dt(x.signed_at ?? x.created_at)}</TableCell><TableCell>{colName.get(x.collaborator_id) ?? "—"}</TableCell><TableCell>{cliName.get(x.client_id) ?? "—"}</TableCell><TableCell>{x.work_id ? workName.get(x.work_id) ?? "—" : "—"}</TableCell>
            <TableCell>{x.kind === "entrega" ? "Entrega" : "Devolução"}</TableCell><TableCell>{x.reason}</TableCell><TableCell>{itemCount.get(x.id) ?? 0}</TableCell>
            <TableCell>{x.mode === "link" ? "Link" : "Presencial"}</TableCell><TableCell><Badge className={statusBadge(x.status)}>{x.status}</Badge></TableCell>
            <TableCell>{x.status !== "assinada" ? "—" : x.tsa ? "Sim" : <span className="text-amber-600">Pendente</span>}</TableCell></TableRow>)
            : <TableRow><TableCell colSpan={11} className="h-32 text-center text-muted-foreground">{data.isLoading ? "Carregando…" : "Nenhuma entrega."}</TableCell></TableRow>}</TableBody></Table></div>
      </TabsContent>
      <TabsContent value="fichas"><FichasTab canEdit={canEdit} onDeliver={(id) => setCreating({ collaboratorId: id })} /></TabsContent>
      <TabsContent value="catalogo"><CatalogTab canEdit={canEdit} /></TabsContent>
    </Tabs>
    {creating && <DeliveryDialog preset={creating} onClose={() => setCreating(null)} onSigned={(id) => { setCreating(null); nav({ search: { d: id } }); }} />}
    {d && <DeliveryDetail id={d} onClose={() => nav({ search: { d: undefined } })} />}
  </div>;
}
