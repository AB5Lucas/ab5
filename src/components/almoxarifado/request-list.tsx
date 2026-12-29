import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Copy, ExternalLink, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PIN_VARS, usePinnedColumns } from "@/components/compras/pinned-columns";
import { RowMenu } from "@/components/compras/row-menu";
import { ScColumnsButton, useScColumns } from "@/components/compras/sc-columns";
import { ScFocusNote, ScIndicators, useScFocus } from "@/components/compras/sc-indicators";
import { ScrollTable } from "@/components/compras/scroll-table";
import { pinnedKeys } from "@/lib/sc-columns";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { AlmRequestForm, type ReqPrefill } from "./request-form";
import { almRpc, useAlmPerms, useAlmRequests, useAlmStatusDates, useWarehouses } from "./use-alm";
import { deadlinePill, REQ_DONE, reqStatusClass, reqStatusDot } from "./req-shared";
import { Pill, useClientsList, todayISO } from "@/components/compras/sc-shared";
import { brDate, priorityClass } from "@/lib/purchase-requests";
import { cn } from "@/lib/utils";
import { deadlineState, requestStatus } from "@/lib/almoxarifado";

const STATUSES = ["EM PREPARAÇÃO", "REQUISIÇÃO ENVIADA", "EM ATENDIMENTO", "AGUARDANDO SC", "SC GERADA", "ATENDIDA", "CANCELADA"];
const DELIVERY_LABEL: Record<string, string> = { ab5: "AB5", retirar: "Retirar" };
type TableCol<R> = ColumnDef<R> & { cell: (x: R) => ReactNode; className?: string };
type Scope = "minhas" | "copia";
/** Dia em Brasília de um horário gravado. */
const localDay = (ts: string) => new Date(ts).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

const LATE_RANK: Record<string, number> = { Atrasada: 0, "Vence hoje": 1, "Vence amanhã": 2, "No prazo": 3, Respondida: 4 };

/**
 * Lista das requisições. requisitante = as próprias (e as em cópia), com Nova e Copiar;
 * almoxarife = as enviadas aos almoxarifados pelos quais responde, atrasadas no topo e seletor de almoxarifado.
 */
export function AlmRequestList({ mode, onOpen }: { mode: "requisitante" | "almoxarife"; onOpen: (id: string) => void }) {
  const serving = mode === "almoxarife"; const perms = useAlmPerms(); const [wh, setWh] = useState("all");
  const { user } = useCurrentUser(); const uid = user?.id ?? "";
  const [creating, setCreating] = useState<{ prefill?: ReqPrefill } | null>(null);
  const [show, setShow] = useState<"abertas" | "concluidas" | "todas">("abertas");
  const [scope, setScope] = useState<Scope>("minhas");
  const [status, setStatus] = useState("all");
  const [filters, setFilters] = useState<ColumnFilters>({}); const [sort, setSort] = useState<ColumnSort>(null);
  const data = useAlmRequests(); const statusDates = useAlmStatusDates(); const columns = useScColumns(mode === "almoxarife" ? "almoxarife" : "requisicoes"); const navigate = useNavigate(); const qc = useQueryClient();
  const whs = useWarehouses(); const clients = useClientsList();
  const today = todayISO();
  const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name]));
  const cName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const read = useMemo(() => (data.data?.requests ?? []).map((r) => {
    const items = (data.data?.items ?? []).filter((i) => i.request_id === r.id);
    const waiting = !!r.sent_at && !r.cancelled && items.some((i) => i.status === "REQUISIÇÃO ENVIADA");
    // due_date: prazo que os indicadores contam. Já respondida (ou em preparação) não atrasa, como no Controle de prazo.
    return { r, items, status: requestStatus(items, r.cancelled, !!r.sent_at), dl: deadlineState(r.warehouse_due, today, waiting), priority: r.priority as string | null, due_date: waiting ? r.warehouse_due : null };
  }), [data.data, today]);
  type Row = (typeof read)[number];
  // Almoxarifados pelos quais a pessoa responde; gestão e acesso geral respondem por todos.
  const myWhs = (whs.data ?? []).filter((w) => perms.generalView || w.titular_id === uid || w.substitute_id === uid);
  const served = new Set(myWhs.map((w) => w.id));
  const all = serving
    ? read.filter((x) => x.r.sent_at && served.has(x.r.warehouse_id) && (wh === "all" || x.r.warehouse_id === wh))
      .sort((a, b) => LATE_RANK[a.dl]! - LATE_RANK[b.dl]! || a.r.warehouse_due.localeCompare(b.r.warehouse_due))
    : read.filter((x) => x.r.requester_id === uid || (x.r.sent_at && (x.r.observer_ids ?? []).includes(uid)));
  // Contagens do Mostrar: só o que a escolha de Acompanhar deixa ver.
  const pool = serving ? all : all.filter((x) => (x.r.requester_id === uid) === (scope === "minhas"));
  const done = (x: Row) => REQ_DONE.includes(x.status);
  const shownAll = all.filter((x) => show === "todas" || (show === "concluidas" ? done(x) : !done(x)));
  const mine = shownAll.filter((x) => x.r.requester_id === uid);
  const copied = shownAll.filter((x) => x.r.requester_id !== uid && (x.r.observer_ids ?? []).includes(uid));
  const scoped = serving ? shownAll : scope === "copia" ? copied : mine;
  const counts = new Map<string, number>(); for (const x of scoped) counts.set(x.status, (counts.get(x.status) ?? 0) + 1);
  // Indicadores: as REQs em aberto da tela; cada quadro, clicado, mostra só as suas.
  const focus = useScFocus(pool.filter((x) => !done(x)), "em aberto", {}, "REQs");
  const rows = focus.focused ? focus.focused.rows : scoped.filter((x) => status === "all" || x.status === status);
  const cli = (x: Row) => cName.get(x.r.client_id) ?? "";
  const delivery = (x: Row) => x.r.delivery_kind === "cliente" ? cli(x) || "Cliente" : x.r.delivery_kind === "outro" ? x.r.delivery_place ?? "Outro" : DELIVERY_LABEL[x.r.delivery_kind] ?? x.r.delivery_kind;

  // Copiar: abre a Nova requisição já preenchida com o cabeçalho e os itens (prazos ficam em branco).
  async function copy(x: Row) {
    const { data: items, error } = await supabase.from("alm_request_items").select("*").eq("request_id", x.r.id).neq("status", "CANCELADO").is("split_from", null).order("item_no");
    if (error) { toast.error(error.message); return; }
    setCreating({ prefill: { warehouse: x.r.warehouse_id, category: x.r.category, nature: x.r.nature, priority: x.r.priority, client: x.r.client_id, delivery: x.r.delivery_kind as ReqPrefill["delivery"],
      place: x.r.delivery_place ?? "", justification: x.r.justification, notes: x.r.notes ?? "", observers: x.r.observer_ids ?? [],
      items: (items ?? []).map((i) => ({ quantity: Number(i.quantity), unit: i.unit, description: i.description, notes: i.notes, work_id: i.work_id, cc_code: i.cc_code, budget: i.budget != null ? Number(i.budget) : null, photo_path: i.photo_path })) } });
  }

  // Ações da linha: Status abre a requisição (onde cada item é tratado); o resto fica no menu ⋯.
  const [ask, setAsk] = useState<{ kind: "send" | "delete" | "cancel"; x: Row } | null>(null); const [reason, setReason] = useState("");
  const act = useMutation({
    mutationFn: async () => {
      const _req = ask!.x.r.id;
      await (ask!.kind === "send" ? almRpc("alm_request_send", { _req }) : ask!.kind === "delete" ? almRpc("alm_request_delete_draft", { _req }) : almRpc("alm_request_cancel", { _req, _reason: reason }));
    },
    onSuccess: () => { toast.success(ask!.kind === "send" ? "Requisição enviada ao almoxarifado" : ask!.kind === "delete" ? "Rascunho excluído" : "Requisição cancelada"); setAsk(null); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => { for (const k of ["alm-requests", "alm-request"]) void qc.invalidateQueries({ queryKey: [k] }); },
  });
  const rowActions = (x: Row) => {
    const own = x.r.requester_id === uid, draft = !x.r.sent_at && !x.r.cancelled, w = (whs.data ?? []).find((v) => v.id === x.r.warehouse_id), scs = x.r.purchase_request_ids ?? [];
    const canServe = perms.generalEdit || perms.manager || w?.titular_id === uid || w?.substitute_id === uid;
    // Mesma regra da página da requisição: quem pediu só cancela antes de o almoxarife mexer em algum item.
    const canCancel = !!x.r.sent_at && !x.r.cancelled && !scs.length && !REQ_DONE.includes(x.status) && (serving ? canServe : own && x.items.every((i) => i.status === "REQUISIÇÃO ENVIADA"));
    const open = (kind: "send" | "delete" | "cancel") => { setReason(""); setAsk({ kind, x }); };
    return <div className="flex items-center gap-1">
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" title={draft ? "Abrir para editar" : serving ? "Abrir para tratar o status dos itens" : "Abrir para ver o status dos itens"} onClick={() => onOpen(x.r.id)}><Pencil className="h-3.5 w-3.5" /> {draft ? "Editar" : "Status"}</Button>
      {(!serving || canCancel || scs.length > 0) && <RowMenu of={x.r.number}>
        {!serving && own && draft && <DropdownMenuItem onSelect={() => open("send")}><Send className="h-4 w-4" /> Enviar ao Almoxarifado</DropdownMenuItem>}
        {!serving && <DropdownMenuItem onSelect={() => void copy(x)}><Copy className="h-4 w-4" /> Copiar para uma nova</DropdownMenuItem>}
        {scs.map((s, i) => <DropdownMenuItem key={s} onSelect={() => void navigate({ to: "/compras/solicitacoes/$id", params: { id: s } })}><ExternalLink className="h-4 w-4" /> Abrir SC gerada{scs.length > 1 ? ` ${i + 1}` : ""}</DropdownMenuItem>)}
        {!serving && own && draft && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => open("delete")}><Trash2 className="h-4 w-4" /> Excluir rascunho</DropdownMenuItem>}
        {canCancel && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => open("cancel")}><Ban className="h-4 w-4" /> Cancelar requisição</DropdownMenuItem>}
      </RowMenu>}
    </div>;
  };
  const day = (iso: string) => (iso.slice(0, 4) === today.slice(0, 4) ? brDate(iso).slice(0, 5) : brDate(iso));
  const created = (x: Row) => localDay(x.r.created_at); const sentDay = (x: Row) => (x.r.sent_at ? localDay(x.r.sent_at) : null);
  const statusAt = (x: Row) => localDay(statusDates.data?.get(x.r.id) ?? x.r.sent_at ?? x.r.created_at);

  type Col = TableCol<Row>;
  const cols: Col[] = [
    { key: "number", label: "Nº da requisição", values: (x) => [x.r.number], sort: (x) => x.r.number, className: "whitespace-nowrap font-medium",
      cell: (x) => <>
        <span className={cn("mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle", reqStatusDot(x.status))} title={x.status} aria-label={`Status: ${x.status}`} />
        <button type="button" className="text-primary hover:underline" onClick={() => onOpen(x.r.id)}>{x.r.number}</button>
      </> },
    { key: "date", label: "Criada / Enviada", className: "whitespace-nowrap", sort: (x) => x.r.created_at,
      values: (x) => [`Criada ${brDate(created(x))}`, sentDay(x) ? `Enviada ${brDate(sentDay(x)!)}` : "Não enviada"],
      cell: (x) => <div title={`Criada ${brDate(created(x))}${sentDay(x) ? `, enviada ${brDate(sentDay(x)!)}` : ""}`}><div>Criada {day(created(x))}</div><div className="text-muted-foreground">{sentDay(x) ? `Enviada ${day(sentDay(x)!)}` : "Não enviada"}</div></div> },
    { key: "status", label: "Status", values: (x) => [x.status], cell: (x) => <Pill className={cn("max-w-36 whitespace-normal", reqStatusClass(x.status))}>{x.status}</Pill> },
    { key: "status_at", label: "Data do status", values: (x) => [brDate(statusAt(x))], sort: statusAt, className: "whitespace-nowrap", cell: (x) => brDate(statusAt(x)) },
    { key: "requester", label: "Requisitante", values: (x) => [x.r.requester_name], className: "whitespace-nowrap", cell: (x) => x.r.requester_name },
    { key: "warehouse", label: "Almoxarifado", values: (x) => [whName.get(x.r.warehouse_id) ?? ""], cell: (x) => whName.get(x.r.warehouse_id) ?? "—" },
    { key: "category", label: "Categoria", values: (x) => [x.r.category ?? ""], cell: (x) => x.r.category ?? "—" },
    { key: "nature", label: "Natureza", values: (x) => [x.r.nature ?? ""], cell: (x) => x.r.nature ?? "—" },
    { key: "priority", label: "Prioridade", values: (x) => [x.r.priority ?? ""], cell: (x) => (x.r.priority ? <Pill className={priorityClass(x.r.priority)}>{x.r.priority}</Pill> : "—") },
    { key: "client", label: "Cliente", values: (x) => [cli(x)], cell: (x) => cli(x) || "—" },
    { key: "wdue", label: "Prazo Almoxarifado", values: (x) => [brDate(x.r.warehouse_due)], sort: (x) => x.r.warehouse_due, className: "whitespace-nowrap", cell: (x) => brDate(x.r.warehouse_due) },
    { key: "due", label: "Prazo dos itens", values: (x) => [brDate(x.r.items_due)], sort: (x) => x.r.items_due, className: "whitespace-nowrap", cell: (x) => brDate(x.r.items_due) },
    { key: "delivery", label: "Local de entrega", values: (x) => [delivery(x)], cell: (x) => delivery(x) },
    { key: "deadline", label: "Controle de prazo", values: (x) => [x.r.sent_at ? deadlinePill(x.dl).label : ""], cell: (x) => { if (!x.r.sent_at) return "—"; const d = deadlinePill(x.dl); return <Pill className={d.cls}>{d.label}</Pill>; } },
    { key: "scs", label: "SCs geradas", values: (x) => [String(x.r.purchase_request_ids?.length ?? 0)], className: "whitespace-nowrap",
      cell: (x) => (x.r.purchase_request_ids?.length ? x.r.purchase_request_ids.length : <span className="text-muted-foreground">—</span>) },
  ];
  // Colunas na ordem da tela (botão Colunas), fixas até Ações; null = Ações.
  const byKey = new Map(cols.map((c) => [c.key, c])); const pinned = pinnedKeys(columns.columns).filter((k) => !columns.prefs.hidden.includes(k));
  const slots: (Col | null)[] = [...pinned, ...columns.prefs.order.filter((k) => !columns.prefs.hidden.includes(k))].flatMap((k) => (k === "actions" ? [null] : byKey.get(k) ? [byKey.get(k)!] : []));
  const used = slots.filter((c): c is Col => !!c);
  const shown = applyColumnFilters(rows, used, filters, sort);
  const filtered = used.some((c) => filters[c.key]);
  const loading = data.isLoading || (serving && (perms.loading || whs.isLoading));
  return <div className="space-y-4">
    {serving
      ? <PageHeader title="Almoxarife" description="Requisições enviadas aos almoxarifados pelos quais você responde, com as atrasadas no topo. Clique no número para atender os itens e enviar ao validador o que precisa ser comprado." />
      : <PageHeader title="Requisições" description="Suas requisições ao almoxarifado. Em preparação, você edita à vontade; depois de Enviar ao Almoxarifado, acompanha por aqui o status de cada item e a SC gerada. Copiar, no menu ⋯, abre uma requisição nova igual." />}
    <ScIndicators focus={focus} ready={!loading && !!data.data} />
    <div className="flex flex-wrap items-end gap-3">
      {serving && <div className="space-y-1">
        <Label className="block text-xs">Almoxarifado</Label>
        <Select value={wh} onValueChange={(v) => { focus.clear(); setWh(v); }}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">Todos ({myWhs.length})</SelectItem>
            {myWhs.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>}
      <div className="space-y-1">
        <Label className="block text-xs">Mostrar</Label>
        <Select value={show} onValueChange={(v) => { focus.clear(); setShow(v as typeof show); }}>
          <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="abertas">Em aberto ({pool.filter((x) => !done(x)).length})</SelectItem>
            <SelectItem value="concluidas">Atendidas/encerradas ({pool.filter(done).length})</SelectItem>
            <SelectItem value="todas">Todas ({pool.length})</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {!serving && <div className="space-y-1">
        <Label className="block text-xs">Acompanhar</Label>
        <Select value={scope} onValueChange={(v) => { focus.clear(); setScope(v as Scope); }}>
          <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="minhas">Feitas por mim ({mine.length})</SelectItem>
            <SelectItem value="copia">Em cópia (observador) ({copied.length})</SelectItem>
          </SelectContent>
        </Select>
      </div>}
      <div className="space-y-1">
        <Label className="text-xs">Status</Label>
        <Select value={status} onValueChange={(v) => { focus.clear(); setStatus(v); }}>
          <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">Todos ({scoped.length})</SelectItem>
            {STATUSES.filter((s) => !serving || s !== "EM PREPARAÇÃO").map((s) => <SelectItem key={s} value={s}>{s} ({counts.get(s) ?? 0})</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="ml-auto flex flex-wrap gap-2"><ScColumnsButton {...columns} />
        {!serving && <Button onClick={() => setCreating({})}><Plus className="h-4 w-4" /> Nova</Button>}</div>
    </div>
    <ScFocusNote focus={focus} />
    {loading ? <p className="text-sm text-muted-foreground">Carregando...</p> : <div className="space-y-1">
      {filtered && <div className="flex items-center gap-2 text-xs text-muted-foreground">{shown.length} de {rows.length}
        <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setFilters({})}>Limpar filtros</Button></div>}
      <ReqTable pinned={pinned} slots={slots} shown={shown} actions={rowActions}
        head={(c, pin, className) => <FilterHead key={c.key} pin={pin} className={className} column={c} rows={rowsForColumn(rows, used, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />} />
    </div>}
    {ask && <Dialog open onOpenChange={(o) => !o && setAsk(null)}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle>{ask.kind === "send" ? "Enviar ao Almoxarifado" : ask.kind === "delete" ? "Excluir rascunho" : "Cancelar requisição"}</DialogTitle>
        <DialogDescription>{ask.x.r.number}. {ask.kind === "send" ? "Depois de enviada, a requisição não pode mais ser editada, só cancelada enquanto o almoxarife não tiver mexido em nenhum item."
          : ask.kind === "delete" ? "A requisição e os itens dela são apagados de vez." : "Todos os itens são cancelados. O motivo fica no histórico."}</DialogDescription></DialogHeader>
      {ask.kind === "cancel" && <Input placeholder="Motivo *" aria-label="Motivo do cancelamento" value={reason} onChange={(e) => setReason(e.target.value)} />}
      <DialogFooter><Button variant="outline" onClick={() => setAsk(null)}>Voltar</Button>
        <Button variant={ask.kind === "send" ? "default" : "destructive"} disabled={act.isPending || (ask.kind === "cancel" && !reason.trim())} onClick={() => act.mutate()}>{ask.kind === "send" ? "Enviar" : ask.kind === "delete" ? "Excluir" : "Cancelar requisição"}</Button></DialogFooter>
    </DialogContent></Dialog>}
    {creating && <AlmRequestForm prefill={creating.prefill} onClose={() => setCreating(null)} onCreated={onOpen} />}
  </div>;
}

/** Tabela com as colunas fixas até Ações. À parte da lista porque a posição delas é medida quando a tabela entra na tela. */
function ReqTable<R extends { r: { id: string } }>({ pinned, slots, shown, head, actions }: {
  pinned: string[]; slots: (TableCol<R> | null)[]; shown: R[]; head: (c: TableCol<R>, pin: number | undefined, className: string) => ReactNode; actions: (x: R) => ReactNode;
}) {
  const { pins, pinCls, box } = usePinnedColumns(pinned);
  const pin = (i: number) => (i < pins ? i : undefined);
  return <div ref={box}><ScrollTable className="panel">
    <Table className={cn("text-xs", PIN_VARS)}>
      <TableHeader><TableRow>{slots.map((c, i) => (c ? head(c, pin(i), pinCls(i)) : <TableHead key="actions" data-pin={pin(i)} className={pinCls(i)}>Ações</TableHead>))}</TableRow></TableHeader>
      <TableBody>{!shown.length
        ? <TableRow><TableCell colSpan={slots.length} className="text-center text-muted-foreground">Nenhuma requisição.</TableCell></TableRow>
        : shown.map((x) => <TableRow key={x.r.id} className="group">{slots.map((c, i) => (c
          ? <TableCell key={c.key} data-pin={pin(i)} className={cn(c.className, pinCls(i))}>{c.cell(x)}</TableCell>
          : <TableCell key="actions" data-pin={pin(i)} className={cn("whitespace-nowrap", pinCls(i))}>{actions(x)}</TableCell>))}</TableRow>)}
      </TableBody>
    </Table>
  </ScrollTable></div>;
}
