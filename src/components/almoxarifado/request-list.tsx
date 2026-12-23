import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { AlmRequestForm, type ReqPrefill } from "./request-form";
import { useAlmPerms, useAlmRequests, useWarehouses } from "./use-alm";
import { deadlinePill, REQ_DONE, reqStatusClass, reqStatusDot } from "./req-shared";
import { Pill, useClientsList, todayISO } from "@/components/compras/sc-shared";
import { brDate, priorityClass } from "@/lib/purchase-requests";
import { cn } from "@/lib/utils";
import { deadlineState, requestStatus } from "@/lib/almoxarifado";

const STATUSES = ["EM PREPARAÇÃO", "REQUISIÇÃO ENVIADA", "EM ATENDIMENTO", "AGUARDANDO SC", "SC GERADA", "ATENDIDA", "CANCELADA"];
const DELIVERY_LABEL: Record<string, string> = { ab5: "AB5", retirar: "Retirar" };
type Scope = "minhas" | "copia";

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
  const data = useAlmRequests(); const whs = useWarehouses(); const clients = useClientsList();
  const today = todayISO();
  const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name]));
  const cName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const read = useMemo(() => (data.data?.requests ?? []).map((r) => {
    const items = (data.data?.items ?? []).filter((i) => i.request_id === r.id);
    return { r, status: requestStatus(items, r.cancelled, !!r.sent_at), dl: deadlineState(r.warehouse_due, today, !!r.sent_at && !r.cancelled && items.some((i) => i.status === "REQUISIÇÃO ENVIADA")) };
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
  const rows = scoped.filter((x) => status === "all" || x.status === status);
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

  type Col = ColumnDef<Row> & { cell: (x: Row) => ReactNode; className?: string };
  const cols: Col[] = [
    { key: "number", label: "Nº da requisição", values: (x) => [x.r.number], sort: (x) => x.r.number, className: "whitespace-nowrap font-medium",
      cell: (x) => <>
        <span className={cn("mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle", reqStatusDot(x.status))} title={x.status} aria-label={`Status: ${x.status}`} />
        <button type="button" className="text-primary hover:underline" onClick={() => onOpen(x.r.id)}>{x.r.number}</button>
      </> },
    { key: "date", label: "Data", values: (x) => [brDate(x.r.created_at.slice(0, 10))], sort: (x) => x.r.created_at, cell: (x) => brDate(x.r.created_at.slice(0, 10)) },
    { key: "status", label: "Status", values: (x) => [x.status], className: "whitespace-nowrap", cell: (x) => <Pill className={reqStatusClass(x.status)}>{x.status}</Pill> },
    ...(serving || scope === "copia" ? [{ key: "requester", label: "Requisitante", values: (x: Row) => [x.r.requester_name], className: "whitespace-nowrap", cell: (x: Row) => x.r.requester_name } as Col] : []),
    { key: "warehouse", label: "Almoxarifado", values: (x) => [whName.get(x.r.warehouse_id) ?? ""], className: "whitespace-nowrap", cell: (x) => whName.get(x.r.warehouse_id) ?? "—" },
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
  const shown = applyColumnFilters(rows, cols, filters, sort);
  const filtered = Object.keys(filters).some((k) => filters[k]);
  return <div className="space-y-4">
    {serving
      ? <PageHeader title="Almoxarife" description="Requisições enviadas aos almoxarifados pelos quais você responde, com as atrasadas no topo. Clique no número para atender os itens e enviar ao validador o que precisa ser comprado." />
      : <PageHeader title="Requisições" description="Suas requisições ao almoxarifado. Em preparação, você edita à vontade; depois de Enviar ao Almoxarifado, acompanha por aqui o status de cada item e a SC gerada. O botão de copiar abre uma requisição nova igual." />}
    <div className="flex flex-wrap items-end gap-3">
      {serving && <div className="space-y-1">
        <Label className="block text-xs">Almoxarifado</Label>
        <Select value={wh} onValueChange={setWh}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">Todos ({myWhs.length})</SelectItem>
            {myWhs.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>}
      <div className="space-y-1">
        <Label className="block text-xs">Mostrar</Label>
        <Select value={show} onValueChange={(v) => setShow(v as typeof show)}>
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
        <Select value={scope} onValueChange={(v) => setScope(v as Scope)}>
          <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="minhas">Feitas por mim ({mine.length})</SelectItem>
            <SelectItem value="copia">Em cópia (observador) ({copied.length})</SelectItem>
          </SelectContent>
        </Select>
      </div>}
      <div className="space-y-1">
        <Label className="text-xs">Status</Label>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">Todos ({scoped.length})</SelectItem>
            {STATUSES.filter((s) => !serving || s !== "EM PREPARAÇÃO").map((s) => <SelectItem key={s} value={s}>{s} ({counts.get(s) ?? 0})</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {!serving && <Button className="ml-auto" onClick={() => setCreating({})}><Plus className="h-4 w-4" /> Nova</Button>}
    </div>
    {data.isLoading || (serving && (perms.loading || whs.isLoading)) ? <p className="text-sm text-muted-foreground">Carregando...</p> : <div className="space-y-1">
      {filtered && <div className="flex items-center gap-2 text-xs text-muted-foreground">{shown.length} de {rows.length}
        <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setFilters({})}>Limpar filtros</Button></div>}
      <div className="panel overflow-x-auto">
        <Table className="text-xs">
          <TableHeader><TableRow>{cols.map((c) => <Fragment key={c.key}>
            <FilterHead column={c} rows={rowsForColumn(rows, cols, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />
            {!serving && c.key === "status" && <TableHead>Ações</TableHead>}</Fragment>)}</TableRow></TableHeader>
          <TableBody>{!shown.length
            ? <TableRow><TableCell colSpan={cols.length + 1} className="text-center text-muted-foreground">Nenhuma requisição.</TableCell></TableRow>
            : shown.map((x) => <TableRow key={x.r.id}>{cols.map((c) => <Fragment key={c.key}>
              <TableCell className={c.className}>{c.cell(x)}</TableCell>
              {/* Coluna Ações logo depois do Status, como nas Solicitações. */}
              {!serving && c.key === "status" && <TableCell className="whitespace-nowrap"><Button size="icon" variant="ghost" className="h-8 w-8" title="Copiar para uma requisição nova" aria-label="Copiar requisição" onClick={() => void copy(x)}><Copy className="h-4 w-4" /></Button></TableCell>}
            </Fragment>)}</TableRow>)}
          </TableBody>
        </Table>
      </div>
    </div>}
    {creating && <AlmRequestForm prefill={creating.prefill} onClose={() => setCreating(null)} onCreated={onOpen} />}
  </div>;
}
