import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Eye, History, MoreHorizontal, Paperclip, Pencil, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApproversPanel } from "@/components/compras/approvers";
import { CronogramaAviso } from "@/components/compras/cronograma-aviso";
import { CronogramaPanel } from "@/components/compras/cronograma";
import { ReturnScDialog } from "@/components/compras/return-dialog";
import { ScReportButton } from "@/components/compras/sc-report-dialog";
import { TotvsSyncBar } from "@/components/compras/totvs";
import { Pill, ScTable, todayISO, StatusFilter, statusCounts, useClientsList, useScRequests, type ScExtraCol, type ScRow } from "@/components/compras/sc-shared";
import { ScColumnsButton, useScColumns } from "@/components/compras/sc-columns";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { dueBucket, priorityClass, SC_DONE_STATUSES, SC_PRIORITIES, SC_STATUSES, statusClass } from "@/lib/purchase-requests";
import { QuotesAttachDialog } from "@/components/compras/quotes";
import { Tile } from "@/components/compras/tile";
import { cn } from "@/lib/utils";
import { recCols, useRecTotals } from "@/components/compras/rec-list";

export const Route = createFileRoute("/_authenticated/compras/comprador")({
  head: () => ({ meta: [{ title: "Comprador | AB5 Hub" }, { name: "description", content: "Solicitações de compra aprovadas, para o comprador tratar." }] }),
  component: Page,
});

/** Comprador: só chegam as SCs já aprovadas. Muda o status (a data do status é a do dia) e escreve a observação. */
function Page() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("all");
  const [scope, setScope] = useState<"abertas" | "concluidas" | "todas">("abertas");
  const list = useScRequests("buyer", (q) => q.eq("stage", "compras"));
  const clients = useClientsList();
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const done = (r: ScRow) => SC_DONE_STATUSES.includes(r.status);
  const scoped = (list.data ?? []).filter((r) => scope === "todas" || (scope === "concluidas" ? done(r) : !done(r)));
  // Pedido de compras pendente: SC com COMPRA EFETIVADA e item COMPRADO sem o nº do pedido (lançado dentro da SC).
  const noOrder = useQuery({
    queryKey: ["sc-requests", "items-without-order"], refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_request_items").select("request_id, purchase_requests!inner(status, stage)")
        .eq("status", "COMPRADO").or("order_number.is.null,order_number.eq.").eq("purchase_requests.status", "COMPRA EFETIVADA").eq("purchase_requests.stage", "compras");
      if (error) throw error;
      const m = new Map<string, number>();
      for (const i of data ?? []) m.set(i.request_id, (m.get(i.request_id) ?? 0) + 1);
      return m;
    },
  });
  const missing = (r: ScRow) => (r.status === "COMPRA EFETIVADA" ? noOrder.data?.get(r.id) ?? 0 : 0);
  const pending = (list.data ?? []).filter((r) => missing(r) > 0);
  const pendingItems = pending.reduce((n, r) => n + missing(r), 0);
  // Indicadores: cada um conta e, clicado, mostra só as suas SCs (os de prazo e prioridade olham as SCs em aberto).
  const open = (list.data ?? []).filter((r) => !done(r));
  const today = todayISO();
  const [focus, setFocus] = useState("");
  const due = (b: "late" | "soon" | "ok") => open.filter((r) => dueBucket(r.due_date, today) === b);
  const focusSets: Record<string, { rows: ScRow[]; text: string }> = {
    order: { rows: pending, text: "com pedido de compras pendente. Clique no número da SC para lançar o pedido no item" },
    late: { rows: due("late"), text: "em aberto atrasadas" },
    soon: { rows: due("soon"), text: "em aberto que vencem de hoje até 3 dias" },
    ok: { rows: due("ok"), text: "em aberto dentro do prazo (mais de 3 dias)" },
    ...Object.fromEntries(SC_PRIORITIES.map((p) => [p.value, { rows: open.filter((r) => r.priority === p.value), text: `em aberto com prioridade ${p.value}` }])),
  };
  const focused = focusSets[focus]?.rows.length ? focusSets[focus] : undefined;
  const focusProps = (key: string) => {
    const on = !!focused && focus === key;
    return { type: "button" as const, "aria-pressed": on, disabled: !focusSets[key]!.rows.length, onClick: () => setFocus(on ? "" : key), title: on ? "Voltar à lista completa" : `Ver só as SCs ${focusSets[key]!.text.split(".")[0]}` };
  };
  const ring = (key: string) => (focused && focus === key ? "ring-2 ring-primary" : "");
  const dueTile = (key: "late" | "soon" | "ok", label: string, sub: string, tone: string) => (
    <button {...focusProps(key)} className={cn("rounded-lg text-left disabled:cursor-default", ring(key))}>
      <Tile label={label} value={list.data ? focusSets[key]!.rows.length : "—"} sub={sub} tone={focusSets[key]!.rows.length ? tone : undefined} />
    </button>
  );
  const columns = useScColumns();
  const itemsText = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;
  const rows = focused ? focused.rows : scoped.filter((r) => status === "all" || r.status === status);
  const orderCol: ScExtraCol = {
    key: "order", label: "Pedido de compras AB5", values: (r) => [missing(r) ? "Pendente" : ""], sort: (r) => missing(r), className: "whitespace-nowrap",
    cell: (r) => (missing(r) ? <Pill className="bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100" title="Item COMPRADO sem o pedido de compras. Abra a SC para lançar o número">Falta em {itemsText(missing(r))}</Pill> : <span className="text-muted-foreground">—</span>),
  };
  const [eventsOpen, setEventsOpen] = useState(false);
  const [edit, setEdit] = useState<ScRow | null>(null);
  const [form, setForm] = useState({ status: "", notes: "", date: "" });
  const [returning, setReturning] = useState<ScRow | null>(null);
  // Cancelar a SC inteira (com motivo).
  const [cancelling, setCancelling] = useState<ScRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const cancelSc = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("purchase_request_buyer_cancel" as never, { _id: cancelling!.id, _notes: cancelReason } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("SC cancelada"); setCancelling(null); setCancelReason(""); qc.invalidateQueries({ queryKey: ["sc-requests"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Recomendação: clipe das cotações em cada SC; a subaba lista as SCs com cotação (ou já enviadas à aprovação).
  const [tab, setTab] = useState(() => (typeof location !== "undefined" && ["recomendacao", "aprovadores", "cronograma"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "solicitacoes"));
  const changeTab = (v: string) => { setTab(v); try { history.replaceState(history.state, "", `${location.pathname}${location.search}#${v}`); } catch { /* ignora */ } };
  const [attachRow, setAttachRow] = useState<ScRow | null>(null);
  const navigate = useNavigate();
  const openRec = (id: string) => void navigate({ to: "/compras/solicitacoes/$id", params: { id }, search: { tab: "recomendacao", from: "comprador" } });
  const openRows = useMemo(() => (list.data ?? []).filter((r) => !done(r) || r.fa_state), [list.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = useRecTotals(openRows);
  const recRows = openRows.filter((r) => r.fa_state || (totals.get(r.id)?.quotes ?? 0) > 0);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("purchase_request_set_status", { _id: edit!.id, _status: form.status, _notes: form.notes, ...(form.date ? { _date: form.date } : {}) });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Status atualizado"); setEdit(null); qc.invalidateQueries({ queryKey: ["sc-requests"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Comprador" description="Solicitações validadas (e as do TOTVS). Em aberto ficam até a compra efetivada, almoxarifado, cancelada ou recusada. Clique no número para tratar os itens e anexar o pedido de compras." />
      <CronogramaAviso history={eventsOpen} onHistoryChange={setEventsOpen} />
      <Tabs pageTabs value={tab} onValueChange={changeTab}>
        <TabsList>
          <TabsTrigger value="solicitacoes">Solicitações</TabsTrigger>
          <TabsTrigger value="recomendacao">Recomendação</TabsTrigger>
          <TabsTrigger value="aprovadores">Solicitantes</TabsTrigger>
          <TabsTrigger value="cronograma">Cronograma</TabsTrigger>
        </TabsList>
        <TabsContent value="solicitacoes" className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.25fr)_repeat(3,minmax(0,1fr))_minmax(0,1.5fr)]">
            <button {...focusProps("order")} className={cn("rounded-lg text-left disabled:cursor-default", ring("order"))}>
              <Tile label="Pedido de Compras pendente" value={noOrder.data && list.data ? pending.length : "—"} hot={pending.length > 0}
                sub={noOrder.error ? "Não foi possível carregar" : !noOrder.data || !list.data ? "Carregando..." : pending.length ? `SC com compra efetivada; ${itemsText(pendingItems)} sem pedido` : "Nenhuma SC com compra efetivada sem pedido"} />
            </button>
            {dueTile("late", "Atrasadas", "Em aberto com o prazo vencido", "text-destructive")}
            {dueTile("soon", "Vencem em 3 dias", "Em aberto, de hoje até 3 dias", "text-amber-600 dark:text-amber-400")}
            {dueTile("ok", "Dentro do prazo", "Em aberto, com mais de 3 dias", "text-emerald-700 dark:text-emerald-400")}
            <div className="panel p-4 sm:col-span-2 lg:col-span-1">
              <p className="text-sm text-muted-foreground">SCs em aberto por prioridade</p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {SC_PRIORITIES.map((p) => {
                  const name = p.value.split(" - ")[1]!;
                  return (
                    <button key={p.value} {...focusProps(p.value)} className={cn("flex flex-col items-center gap-1 rounded-md p-1 disabled:cursor-default", ring(p.value))}>
                      <span className={cn("flex h-9 w-9 items-center justify-center rounded-full text-lg font-medium", priorityClass(p.value))}>{list.data ? focusSets[p.value]!.rows.length : "—"}</span>
                      <span className="text-[11px] text-muted-foreground">{name.charAt(0) + name.slice(1).toLowerCase()}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="block text-xs">Mostrar</Label>
              <Select value={scope} onValueChange={(v) => { setFocus(""); setScope(v as typeof scope); }}>
                <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="abertas">Em aberto ({(list.data ?? []).filter((r) => !done(r)).length})</SelectItem>
                  <SelectItem value="concluidas">Compradas/encerradas ({(list.data ?? []).filter(done).length})</SelectItem>
                  <SelectItem value="todas">Todas ({(list.data ?? []).length})</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <StatusFilter value={status} onChange={(v) => { setFocus(""); setStatus(v); }} counts={statusCounts(scoped)} exclude={["EM PREPARAÇÃO"]} />
            <div className="ml-auto flex flex-wrap gap-2"><Button variant="outline" title="Eventos do Cronograma em que você participa" onClick={() => setEventsOpen(true)}><History className="h-4 w-4" /> Eventos</Button><ScReportButton /><ScColumnsButton {...columns} /></div>
          </div>
          <TotvsSyncBar canSync />
          {focused && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              Mostrando só as SCs {focused.text}.
              <Button size="sm" variant="outline" onClick={() => setFocus("")}>Ver todas</Button>
            </p>
          )}
          {list.isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> : (
            <ScTable rows={rows} clientName={clientName} linkFrom="comprador" extraCols={[orderCol]} layout={columns.prefs} actions={(r) => {
              const n = totals.get(r.id)?.quotes ?? 0;
              return (
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { setEdit(r); setForm({ status: r.status, notes: r.buyer_notes ?? "", date: r.status_at }); }}><Pencil className="h-3.5 w-3.5" /> Status</Button>
                  <Button size="icon" variant="ghost" className="relative h-7 w-7" title={n ? `${n} cotação(ões) · anexar mais` : "Anexar cotações"} aria-label="Anexar cotações" onClick={() => setAttachRow(r)}>
                    <Paperclip className={`h-4 w-4 ${n ? "text-primary" : "text-muted-foreground"}`} />
                    {n > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[9px] leading-tight text-primary-foreground">{n}</span>}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7" title="Mais ações" aria-label={`Mais ações de ${r.number}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem title="Devolver ao validador ou ao solicitante" onSelect={() => setReturning(r)}><Undo2 className="h-4 w-4" /> Devolver</DropdownMenuItem>
                      {r.stage === "compras" && !done(r) && <DropdownMenuItem className="text-destructive focus:text-destructive" title="Cancelar a SC inteira" onSelect={() => { setCancelling(r); setCancelReason(""); }}><Ban className="h-4 w-4" /> Cancelar</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            }} />
          )}
        </TabsContent>
        <TabsContent value="recomendacao" className="mt-4 space-y-4">
          <p className="text-sm text-muted-foreground">SCs com cotações anexadas. Abra para ver a melhor escolha de cada item (aba Recomendação de compras dentro da SC) e enviar ao aprovador.</p>
          <ScTable rows={recRows} clientName={clientName} linkFrom="comprador" extraCols={recCols(totals)} actions={(r) => (
            <Button size="sm" variant="outline" onClick={() => openRec(r.id)}><Eye className="h-3.5 w-3.5" /> Abrir</Button>
          )} endActions={(r) => (
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Cotações" onClick={() => setAttachRow(r)}><Paperclip className="h-4 w-4 text-primary" /></Button>
          )} />
        </TabsContent>
        <TabsContent value="aprovadores" className="mt-4"><ApproversPanel /></TabsContent>
        <TabsContent value="cronograma" className="mt-4"><CronogramaPanel /></TabsContent>
      </Tabs>
      <QuotesAttachDialog row={attachRow} onClose={() => setAttachRow(null)} onDone={(id) => openRec(id)} />
      <ReturnScDialog sc={returning} onClose={() => setReturning(null)} />
      <Dialog open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar a SC inteira</DialogTitle>
            <DialogDescription>{cancelling?.number}. A SC fica CANCELADA e sai das pendências; o motivo vai para as observações do comprador.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="cancel-notes">Motivo do cancelamento</Label>
            <Textarea id="cancel-notes" rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelling(null)}>Voltar</Button>
            <Button variant="destructive" disabled={cancelSc.isPending || !cancelReason.trim()} onClick={() => cancelSc.mutate()}>Cancelar SC</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Status da solicitação</DialogTitle>
            <DialogDescription>{edit?.number}. Ao mudar o status a data vira a de hoje; ajuste se a compra foi finalizada em outro dia.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v, date: v !== edit?.status ? todayISO() : edit?.status_at ?? f.date }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-80">{SC_STATUSES.map((s) => <SelectItem key={s.value} value={s.value}><Pill className={statusClass(s.value)}>{s.value}</Pill></SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="buyer-date">Data do status (ex.: dia em que a compra foi finalizada)</Label>
              <Input id="buyer-date" type="date" className="w-48" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="buyer-notes">Observação do comprador</Label>
              <Textarea id="buyer-notes" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button disabled={save.isPending} onClick={() => save.mutate()}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
