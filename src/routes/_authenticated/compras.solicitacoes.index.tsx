import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Copy, History, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ScColumnsButton, useScColumns } from "@/components/compras/sc-columns";
import { ScFocusNote, ScIndicators, useScFocus } from "@/components/compras/sc-indicators";
import { RowMenu } from "@/components/compras/row-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAccess } from "@/hooks/use-access";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SC_DONE_STATUSES } from "@/lib/purchase-requests";
import { TotvsSyncBar } from "@/components/compras/totvs";
import { CronogramaAviso } from "@/components/compras/cronograma-aviso";
import { CronogramaPanel } from "@/components/compras/cronograma";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScHeaderDialog, ScRemoveDialog, ScTable, StatusFilter, statusCounts, useClientsList, useScRemove, useScRequests, type ScRow } from "@/components/compras/sc-shared";

export const Route = createFileRoute("/_authenticated/compras/solicitacoes/")({
  head: () => ({ meta: [{ title: "Solicitações de Compra | AB5 Hub" }, { name: "description", content: "Minhas solicitações de compra, status e envio para aprovação." }] }),
  component: Page,
});

/** Visão do solicitante: as SCs dele e as que tem em cópia (observador), filtro de status, Enviar, Apagar (não enviada) e Cancelar (enviada). */
type Scope = "todas" | "minhas" | "copia";
function Page() {
  const { user, isAdmin: admin } = useCurrentUser();
  const { canAccess } = useAccess();
  // Administrador e comprador veem todas as SCs (a RLS libera).
  const isAdmin = admin || canAccess("/compras/comprador");
  const qc = useQueryClient();
  const [status, setStatus] = useState("all");
  const [scope, setScope] = useState<Scope>("todas");
  const [creating, setCreating] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [tab, setTab] = useState(() => (typeof location !== "undefined" && location.hash === "#cronograma" ? "cronograma" : "lista"));
  const [removing, setRemoving] = useState<ScRow | null>(null);
  const uid = user?.id ?? "00000000-0000-0000-0000-000000000000";
  const list = useScRequests(`mine-${uid}-${isAdmin}`, (q) => (isAdmin ? q : q.or(`requester_id.eq.${uid},observer_ids.cs.{${uid}}`)));
  const [show, setShow] = useState<"abertas" | "concluidas" | "todas" | "totvs_sem_pedido">("abertas");
  const done = (r: ScRow) => SC_DONE_STATUSES.includes(r.status);
  const all = list.data ?? [];
  // SCs do TOTVS enviadas há mais de 7 dias com item ainda sem pedido (para Compras cobrar ou cancelar).
  const noOrder = useQuery({
    queryKey: ["sc-totvs-no-order"],
    queryFn: async () => new Set((((await supabase.rpc("totvs_sc_without_order" as never, { _days: 7 } as never)).data ?? []) as unknown as string[])),
  });
  const shownAll = all.filter((r) => show === "todas" || (show === "totvs_sem_pedido" ? !!noOrder.data?.has(r.id) : show === "concluidas" ? done(r) : !done(r)));
  const mine = shownAll.filter((r) => r.requester_id === uid);
  const copied = shownAll.filter((r) => r.requester_id !== uid && (r.observer_ids ?? []).includes(uid));
  const scoped = scope === "minhas" ? mine : scope === "copia" ? copied : shownAll;
  const clients = useClientsList();
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  // Indicadores: as SCs em aberto do que está escolhido em Acompanhar.
  const inScope = (r: ScRow) => scope === "todas" || (scope === "minhas" ? r.requester_id === uid : r.requester_id !== uid && (r.observer_ids ?? []).includes(uid));
  const focus = useScFocus(all.filter((r) => !done(r) && inScope(r)), "em aberto");
  const columns = useScColumns("solicitacoes");
  const rows = focus.focused ? focus.focused.rows : scoped.filter((r) => status === "all" || r.status === status);
  const send = useMutation({
    mutationFn: async (id: string) => { const { data, error } = await supabase.rpc("purchase_request_send", { _id: id }); if (error) throw error; return data; },
    onSuccess: (to) => { toast.success(to === "compras" ? "Enviada direto para o Comprador" : "Enviada para o validador"); qc.invalidateQueries({ queryKey: ["sc-requests"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useScRemove(() => setRemoving(null));
  const navigate = useNavigate();
  const [editing, setEditing] = useState<ScRow | null>(null);
  // Lápis: rascunho abre o cabeçalho; em validação, puxa de volta antes (bloqueado se o validador estiver com ela aberta).
  const edit = useMutation({
    mutationFn: async (r: ScRow) => {
      if (r.stage === "aprovacao") {
        const { error } = await supabase.rpc("purchase_request_recall", { _id: r.id });
        if (error) throw error;
        const { data } = await supabase.from("purchase_requests").select("*").eq("id", r.id).maybeSingle();
        return (data as ScRow | null) ?? r;
      }
      return r;
    },
    // Lápis abre a própria SC já em edição (cabeçalho e itens).
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["sc-requests"] }); qc.invalidateQueries({ queryKey: ["menu-badges"] }); navigate({ to: "/compras/solicitacoes/$id", params: { id: r.id }, search: { edit: true, from: "solicitacoes" } }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Copiar: SC nova (rascunho, número novo, minha) com o mesmo cabeçalho e itens; status, pedidos e datas ficam de fora.
  const copy = useMutation({
    mutationFn: async (r: ScRow) => {
      const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const payload = {
        category: r.category, nature: r.nature, priority: r.priority, client_id: r.client_id ?? "",
        due_date: r.due_date && r.due_date >= today ? r.due_date : null, delivery_kind: r.delivery_kind, delivery_place: r.delivery_place ?? "",
        notes: r.notes ?? "", justification: r.justification || "Cópia de " + r.number, observer_ids: r.observer_ids ?? [],
      };
      const { data: newId, error } = await supabase.rpc("purchase_request_create", { _p: payload as never });
      if (error) throw error;
      const { data: items, error: ie } = await supabase.from("purchase_request_items").select("*").eq("request_id", r.id).order("item_no");
      if (ie) throw ie;
      if (items?.length) {
        const { error: ce } = await supabase.from("purchase_request_items").insert(items.map((i) => ({
          request_id: newId as string, item_no: i.item_no, quantity: i.quantity, unit: i.unit, description: i.description, budget: i.budget,
          notes: i.notes, work_id: i.work_id, cc_code: i.cc_code, photo_path: i.photo_path, quote_path: i.quote_path, link_url: i.link_url,
        })));
        if (ce) throw ce;
      }
      if (r.total_budget != null) await supabase.from("purchase_requests").update({ total_budget: r.total_budget }).eq("id", newId as string);
      return newId as string;
    },
    onSuccess: (id) => {
      toast.success("Cópia criada. Confira a data prazo e envie.");
      qc.invalidateQueries({ queryKey: ["sc-requests"] });
      navigate({ to: "/compras/solicitacoes/$id", params: { id }, search: { from: "solicitacoes" } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // Ações: o passo principal (Enviar ou Editar) e o copiar na linha; o resto no menu ⋯.
  const rowActions = (r: ScRow) => {
    const own = r.requester_id === uid, draft = r.stage === "rascunho";
    // Emergência: administrador (diretoria) envia e edita o rascunho de outro solicitante.
    const canSend = draft && (own || admin);
    const canCancel = own && (r.stage === "aprovacao" || r.stage === "compras") && !done(r);
    return (
      <div className="flex items-center gap-1">
        {canSend && <Button size="sm" className="h-7 px-2 text-xs" disabled={send.isPending} title={own ? undefined : `Enviar pela pessoa (${r.requester_name ?? "solicitante"})`} onClick={() => send.mutate(r.id)}><Send className="h-3.5 w-3.5" /> Enviar</Button>}
        {own && r.stage === "aprovacao" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" title="Puxar de volta e editar (antes da validação)" disabled={edit.isPending} onClick={() => edit.mutate(r)}><Pencil className="h-3.5 w-3.5" /> Editar</Button>}
        <Button size="icon" variant="ghost" className="h-7 w-7" title="Copiar para uma SC nova" aria-label="Copiar solicitação" disabled={copy.isPending} onClick={() => copy.mutate(r)}><Copy className="h-4 w-4" /></Button>
        {(canSend || canCancel) && (
          <RowMenu of={r.number}>
            {canSend && <DropdownMenuItem disabled={edit.isPending} onSelect={() => edit.mutate(r)}><Pencil className="h-4 w-4" /> Editar</DropdownMenuItem>}
            {own && draft && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(r)}><Trash2 className="h-4 w-4" /> Apagar</DropdownMenuItem>}
            {canCancel && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(r)}><Ban className="h-4 w-4" /> Cancelar</DropdownMenuItem>}
          </RowMenu>
        )}
      </div>
    );
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Solicitações" description="Suas solicitações e as que você acompanha em cópia. Enviar manda para o validador (gestor do cliente); depois de validada, vai para o Comprador. Antes da validação você pode puxar de volta pelo lápis (fica bloqueado enquanto o validador está com ela aberta); depois, só se o validador ou o Comprador devolver. O botão de copiar cria uma SC nova igual." />
      <CronogramaAviso history={eventsOpen} onHistoryChange={setEventsOpen} />
      <Tabs value={tab} onValueChange={(v) => { setTab(v); history.replaceState(null, "", v === "cronograma" ? "#cronograma" : location.pathname + location.search); }}>
        <TabsList>
          <TabsTrigger value="lista">Solicitações</TabsTrigger>
          <TabsTrigger value="cronograma">Cronograma</TabsTrigger>
        </TabsList>
        <TabsContent value="cronograma" className="mt-4"><CronogramaPanel readOnly /></TabsContent>
        <TabsContent value="lista" className="mt-4 space-y-4">
      <ScIndicators focus={focus} ready={!!list.data} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="block text-xs">Mostrar</Label>
          <Select value={show} onValueChange={(v) => { focus.clear(); setShow(v as typeof show); }}>
            <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="abertas">Em aberto ({all.filter((r) => !done(r)).length})</SelectItem>
              <SelectItem value="concluidas">Compradas/encerradas ({all.filter(done).length})</SelectItem>
              <SelectItem value="todas">Todas ({all.length})</SelectItem>
              <SelectItem value="totvs_sem_pedido">TOTVS sem pedido há mais de 7 dias ({all.filter((r) => noOrder.data?.has(r.id)).length})</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="block text-xs">Acompanhar</Label>
          <Select value={scope} onValueChange={(v) => { focus.clear(); setScope(v as Scope); }}>
            <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">{isAdmin ? "Todas do sistema" : "Todas"} ({shownAll.length})</SelectItem>
              <SelectItem value="minhas">Feitas por mim ({mine.length})</SelectItem>
              <SelectItem value="copia">Em cópia (observador) ({copied.length})</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <StatusFilter value={status} onChange={(v) => { focus.clear(); setStatus(v); }} counts={statusCounts(scoped)} />
        <Button variant="outline" className="ml-auto" onClick={() => setEventsOpen(true)}><History className="h-4 w-4" /> Eventos</Button>
        <ScColumnsButton {...columns} />
        <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Nova</Button>
      </div>
      <TotvsSyncBar canSync={canAccess("/compras/comprador") || admin} />
      <ScFocusNote focus={focus} />
      {list.isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> : (
        <ScTable rows={rows} clientName={clientName} linkFrom="solicitacoes" showRequester={scope !== "minhas"} layout={columns.prefs} actions={rowActions} />
      )}
        </TabsContent>
      </Tabs>
      <ScHeaderDialog open={creating} onOpenChange={setCreating} />
      <ScHeaderDialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)} editing={editing} />
      <ScRemoveDialog row={removing} onClose={() => setRemoving(null)} pending={remove.isPending} onConfirm={(r) => remove.mutate(r)} />
    </div>
  );
}
