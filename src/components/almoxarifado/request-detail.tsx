import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Ban, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Pill, useClientsList, useScUsers, todayISO } from "@/components/compras/sc-shared";
import { itemStatusClass, pendingForSc, requestStatus, deadlineState } from "@/lib/almoxarifado";
import { FIXED_OBSERVERS, SC_CATEGORIES, SC_NATURES, SC_PRIORITIES, SC_UNITS, brDate, priorityClass, statusClass } from "@/lib/purchase-requests";
import { fmtQty } from "@/lib/almoxarifado-stock";
import { useAlmItems } from "@/components/epi/use-epi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/search-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { almRpc, useAlmPerms, useAlmRequest, useWarehouses } from "./use-alm";
import { useStock } from "./use-stock";
import { deadlinePill, PhotoCell, RATEIO, ReqObserversField, reqStatusClass, reqStatusDot, useClientCc } from "./req-shared";

const brDt = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
type Delivery = "ab5" | "cliente" | "retirar" | "outro";
type HeadForm = { category: string; nature: string; priority: string; client: string; delivery: Delivery; place: string; warehouseDue: string; itemsDue: string; justification: string; notes: string; observers: string[] };
type NewItem = { quantity: string; unit: string; description: string; budget: string; notes: string; work_id: string; cc: string; photo_path: string | null };

/** Página da requisição no mesmo visual da página da SC: cabeçalho em colunas e itens em tabela editável. */
export function AlmRequestDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useAlmRequest(id); const qc = useQueryClient(); const whs = useWarehouses(); const users = useScUsers(); const clients = useClientsList();
  const perms = useAlmPerms(); const stock = useStock(); const catalog = useAlmItems();
  // Atendimento direto na coluna Atendida: quantidade e item do catálogo de cada linha antes de clicar em Almoxarifado.
  const [serve, setServe] = useState<Record<string, { qty: string; item: string }>>({});
  const [cancel, setCancel] = useState<{ id: string | null; reason: string } | null>(null);
  const [confirmSc, setConfirmSc] = useState(false); const [scNote, setScNote] = useState("");
  const [head, setHead] = useState<HeadForm | null>(null);
  const [delItem, setDelItem] = useState<{ id: string; label: string } | null>(null);
  const [addItem, setAddItem] = useState<NewItem | null>(null);
  const r = q.data?.request;
  const cc = useClientCc(r?.client_id);
  const done = () => { for (const k of ["alm-request", "alm-requests", "alm-stock", "alm-movements", "alm-items"]) qc.invalidateQueries({ queryKey: [k] }); };
  async function scOutcome() {
    const { data } = await supabase.from("alm_events").select("action, after").eq("request_id", id).like("action", "SC gerada%").order("at", { ascending: false }).limit(1).maybeSingle();
    const after = (data?.after ?? {}) as { sc?: string; motivo?: string };
    if (data?.action === "SC gerada e enviada à validação") toast.success(`${after.sc ?? "SC"} gerada e enviada automaticamente ao validador.`);
    else toast.warning(`${after.sc ?? "SC"} ficou em rascunho do requisitante. Falta: ${after.motivo ?? "revisar a SC"}.`, { duration: 12000 });
  }
  const act = useMutation({ mutationFn: ({ fn, args }: { fn: string; args: Record<string, unknown>; ok?: string }) => almRpc(fn, args),
    onSuccess: (_d, v) => { done(); setCancel(null); setConfirmSc(false); setAddItem(null); setHead(null); setDelItem(null); if (v.ok) toast.success(v.ok); if (v.fn === "alm_generate_sc") void scOutcome(); },
    onError: (e: Error) => { toast.error(e.message); done(); } });

  const back = <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft className="h-4 w-4" /> Voltar</Button>;
  if (q.isLoading) return <div className="space-y-4">{back}<p className="text-sm text-muted-foreground">Carregando...</p></div>;
  if (!r) return <div className="space-y-4">{back}<p className="text-sm text-muted-foreground">Requisição não encontrada ou sem acesso.</p></div>;
  const items = q.data?.items ?? [];
  const wh = (whs.data ?? []).find((w) => w.id === r.warehouse_id);
  const canServe = !!wh && (perms.userId === wh.titular_id || perms.userId === wh.substitute_id || perms.generalEdit || perms.manager);
  const mine = perms.userId === r.requester_id;
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const scItem = new Map((q.data?.scItems ?? []).map((s) => [s.id, s]));
  const scById = new Map((q.data?.scs ?? []).map((s) => [s.id, s]));
  const toSc = pendingForSc(items);
  const status = requestStatus(items, r.cancelled);
  const open = !r.cancelled;
  const canEdit = open && (mine || canServe);
  // Observadores fixos (cadeado): os mesmos da criação — fixos da SC e titular do almoxarifado, nunca o próprio requisitante.
  const fixedObs = [...FIXED_OBSERVERS, ...(wh?.titular_id ? [wh.titular_id] : [])].filter((u, k, a) => u !== r.requester_id && a.indexOf(u) === k);
  const cName = (clients.data ?? []).find((c) => c.id === r.client_id)?.name ?? "—";
  const dl = deadlinePill(deadlineState(r.warehouse_due, todayISO(), open && items.some((i) => i.status === "REQUISIÇÃO ENVIADA")));
  const delivery = r.delivery_kind === "cliente" ? cName : r.delivery_kind === "outro" ? r.delivery_place ?? "Outro" : r.delivery_kind === "retirar" ? "Retirar" : "AB5";
  const created = new Date(r.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const headCols: [string, ReactNode][][] = [
    [["Data da requisição", brDate(r.created_at.slice(0, 10))], ["Horário", created], ["Requisitante", names.get(r.requester_id) ?? r.requester_name]],
    [["Categoria", r.category ?? "—"], ["Natureza da compra", r.nature ?? "—"], ["Prioridade", r.priority ? <Pill key="p" className={priorityClass(r.priority)}>{r.priority}</Pill> : "—"]],
    [["Cliente", cName], ["Almoxarifado", wh?.name ?? "—"], ["Local de entrega", delivery]],
    [["Prazo Almoxarifado", brDate(r.warehouse_due)], ["Prazo dos itens", brDate(r.items_due)],
      ["Controle de prazo / status", <span key="s" className="space-x-1"><Pill className={dl.cls}>{dl.label}</Pill> <Pill className={reqStatusClass(status)}>{status}</Pill></span>]],
  ];
  const itemsTotal = items.filter((i) => i.status !== "CANCELADO").reduce((s, i) => s + Number(i.budget ?? 0), 0);
  const balanceOf = (item: string) => Number((stock.data ?? []).find((s) => s.warehouse_id === r.warehouse_id && s.item_id === item)?.qty ?? 0);
  const catalogOpts = (catalog.data ?? []).filter((i) => i.active).map((i) => ({ value: i.id, label: `${i.code ? `${i.code} · ` : ""}${i.name}`, hint: `saldo ${fmtQty(balanceOf(i.id))} ${i.unit}` }));
  // Edita qtd/un./descrição/observações direto na linha (salva ao sair do campo, como na SC).
  const saveEdit = (i: (typeof items)[number], patch: Partial<{ quantity: number; unit: string; description: string; notes: string }>) => {
    const next = { quantity: Number(i.quantity), unit: i.unit, description: i.description, notes: i.notes ?? "", ...patch };
    if (next.quantity === Number(i.quantity) && next.unit === i.unit && next.description === i.description && next.notes === (i.notes ?? "")) return;
    if (!(next.quantity > 0) || !next.unit.trim() || !next.description.trim()) { toast.error("Quantidade, unidade e descrição são obrigatórias"); done(); return; }
    act.mutate({ fn: "alm_item_edit", args: { _id: i.id, _p: next } });
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      {back}
      <span className={`inline-block h-3 w-3 rounded-full ${reqStatusDot(status)}`} title={status} aria-label={`Status: ${status}`} />
      <h1 className="font-display text-xl font-semibold uppercase">{r.number}</h1>
      <div className="ml-auto flex flex-wrap gap-2">
        {canEdit && <Button variant="outline" size="sm" onClick={() => setHead({ category: r.category ?? "", nature: r.nature ?? "", priority: r.priority ?? "", client: r.client_id ?? "", delivery: (r.delivery_kind as Delivery) ?? "ab5", place: r.delivery_place ?? "", warehouseDue: r.warehouse_due ?? "", itemsDue: r.items_due ?? "", justification: r.justification ?? "", notes: r.notes ?? "", observers: r.observer_ids ?? [] })}><Pencil className="h-4 w-4" /> Editar cabeçalho</Button>}
        {canEdit && <Button size="sm" disabled={!toSc.length} title={toSc.length ? "" : "Nenhum item novo para comprar ou repor"} onClick={() => { setScNote(""); setConfirmSc(true); }}><Send className="h-4 w-4" /> Enviar ao Validador ({toSc.length})</Button>}
        {canEdit && !r.purchase_request_ids.length && <Button variant="outline" size="sm" onClick={() => setCancel({ id: null, reason: "" })}><Ban className="h-4 w-4" /> Cancelar requisição</Button>}
      </div>
    </div>

    <div className="panel p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-border pb-2">
        <span className="text-sm font-semibold">Ab5 Indústria e Comércio LTDA</span>
        <span className="font-display text-sm">Requisição de materiais</span>
      </div>
      <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-border">
        {headCols.map((col, i) => <dl key={i} className="space-y-2 lg:pl-4 lg:first:pl-0">{col.map(([k, v]) => <div key={k}><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>)}
      </div>
      {r.justification && <p className="mt-3 rounded-md bg-muted p-2 text-xs"><b>Justificativa:</b> {r.justification}</p>}
      {r.notes && <p className="mt-3 rounded-md bg-muted p-2 text-xs"><b>Observações:</b> {r.notes}</p>}
      {r.cancelled && <p className="mt-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive"><b>Cancelada</b> · {r.cancel_reason}</p>}
      <p className="mt-2 text-xs text-muted-foreground"><b>Observadores:</b> {r.observer_ids.map((o) => names.get(o) ?? "…").join(", ") || "—"}</p>
      <p className="mt-1 text-xs text-muted-foreground"><b>SCs geradas:</b> {r.purchase_request_ids.length ? r.purchase_request_ids.map((s, k) => <span key={s}>{k > 0 && ", "}<Link to="/compras/solicitacoes/$id" params={{ id: s }} className="font-medium text-primary hover:underline">{scById.get(s)?.number ?? "SC"}</Link></span>) : "—"}</p>
    </div>

    <div className="panel overflow-x-auto">
      <Table className="text-sm">
        <TableHeader><TableRow>{["Item", "Qtd", "Un. medida", "Descrição", "Verba (R$)", "Observações", "Centro de custo", "CC", "Foto", "Status", "Atendida", "Repor estoque", "Ações"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {!items.length && <TableRow><TableCell colSpan={13} className="text-center text-muted-foreground">Nenhum item.</TableCell></TableRow>}
          {items.map((i) => {
            const sc = i.purchase_item_id ? scItem.get(i.purchase_item_id) : undefined;
            const locked = !!i.purchase_item_id || i.status === "CANCELADO";
            const ed = open && !locked && (mine || canServe) && i.status !== "ALMOXARIFADO";
            const pending = open && !locked && canServe && i.status !== "ALMOXARIFADO";
            const sv = serve[i.id] ?? { qty: String(i.quantity).replace(".", ","), item: i.item_id ?? "" };
            const svQty = num(sv.qty) ?? 0;
            const bal = sv.item ? balanceOf(sv.item) : 0;
            const canDelete = open && mine && !i.purchase_item_id && !items.some((x) => x.split_from === i.id) && items.some((x) => x.id !== i.id && x.status !== "CANCELADO") && i.status !== "ALMOXARIFADO";
            return <TableRow key={i.id} className={i.status === "CANCELADO" ? "text-muted-foreground" : undefined}>
              <TableCell className="whitespace-nowrap">{i.item_no}</TableCell>
              <TableCell>{ed ? <Input key={`q${i.id}${i.quantity}`} className="h-8 min-w-14 text-sm" inputMode="decimal" aria-label={`Quantidade do item ${i.item_no}`} defaultValue={String(i.quantity).replace(".", ",")} onBlur={(e) => saveEdit(i, { quantity: num(e.target.value) ?? 0 })} /> : Number(i.quantity).toLocaleString("pt-BR")}</TableCell>
              <TableCell>{ed ? <Input key={`u${i.id}${i.unit}`} className="h-8 min-w-20 text-sm" list="alm-units-d" aria-label={`Unidade do item ${i.item_no}`} defaultValue={i.unit} onBlur={(e) => saveEdit(i, { unit: e.target.value.toUpperCase().trim() })} /> : i.unit}</TableCell>
              <TableCell className="min-w-56">{ed
                ? <Textarea key={`d${i.id}${i.description}`} rows={1} aria-label={`Descrição do item ${i.item_no}`} className="min-h-8 resize-none py-[5px] text-sm leading-5 [field-sizing:content]" defaultValue={i.description} onBlur={(e) => saveEdit(i, { description: e.target.value.trim() })} />
                : <span className={`whitespace-pre-wrap break-words ${i.status === "CANCELADO" ? "line-through" : ""}`}>{i.description}</span>}
                {i.split_from && <span className="block text-[11px] text-muted-foreground">saldo de atendimento parcial</span>}</TableCell>
              <TableCell className="min-w-28">{open && !locked && (mine || canServe)
                ? <Input key={`b${i.id}${i.budget ?? ""}`} className={`h-8 min-w-24 text-sm ${i.status === "COMPRAR" && i.budget == null ? "border-destructive bg-destructive/10" : ""}`} inputMode="decimal" placeholder="0,00" aria-label={`Verba do item ${i.item_no}`}
                    title={i.status === "COMPRAR" && i.budget == null ? "Sem verba: a SC ficará em rascunho" : ""} defaultValue={i.budget != null ? String(i.budget).replace(".", ",") : ""}
                    onBlur={(e) => { const n = num(e.target.value); if ((n ?? null) === (i.budget == null ? null : Number(i.budget))) return; if (n != null && !(n > 0)) { toast.error("A verba deve ser maior que zero"); return; } act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { budget: n } } }); }} />
                : <span className="whitespace-nowrap">{brl(i.budget)}</span>}
                {i.status === "COMPRAR" && i.budget == null && <span className="mt-0.5 block text-[11px] text-destructive">Sem verba</span>}</TableCell>
              <TableCell className="min-w-44">{ed
                ? <Textarea key={`n${i.id}${i.notes ?? ""}`} rows={1} aria-label={`Observações do item ${i.item_no}`} className="min-h-8 resize-none py-[5px] text-sm leading-5 [field-sizing:content]" defaultValue={i.notes ?? ""} onBlur={(e) => saveEdit(i, { notes: e.target.value.trim() })} />
                : <span className="whitespace-pre-wrap break-words">{i.notes || "—"}</span>}
                {i.cancel_reason && <span className="block text-[11px] text-destructive">{i.cancel_reason}</span>}</TableCell>
              <TableCell className="whitespace-nowrap">{cc.workText(i.work_id)}</TableCell>
              <TableCell className="whitespace-nowrap font-mono">{i.cc_code || cc.ccOf(i.work_id)}</TableCell>
              <TableCell><PhotoCell path={i.photo_path} editable={false} /></TableCell>
              <TableCell><Pill className={itemStatusClass(i.status)}>{i.status}</Pill>
                {sc && <span className="mt-1 block whitespace-nowrap text-[11px] text-muted-foreground" title="Status do item na SC">{scById.get(sc.request_id)?.number}: <Pill className={statusClass(sc.status)}>{sc.status}</Pill></span>}</TableCell>
              <TableCell className="min-w-52">{pending ? <div className="space-y-1">
                  <Input className="h-8 w-24 text-sm" inputMode="decimal" aria-label={`Quantidade atendida do item ${i.item_no}`} title="Quantidade que o almoxarifado entrega; menos que a pedida divide o item (o resto vira COMPRAR)"
                    value={sv.qty} onChange={(e) => setServe((s) => ({ ...s, [i.id]: { ...sv, qty: e.target.value } }))} />
                  <SearchSelect className="h-8" value={sv.item} onChange={(v) => setServe((s) => ({ ...s, [i.id]: { ...sv, item: v } }))} placeholder="Item do catálogo (baixa)" searchPlaceholder="Código ou nome"
                    options={[{ value: "", label: "Sem baixa no estoque" }, ...catalogOpts]} />
                  {sv.item ? <span className={`block text-[11px] ${svQty > bal ? "text-destructive" : "text-muted-foreground"}`}>{svQty > bal ? `Saldo insuficiente: há ${fmtQty(bal)}` : `Saldo ${fmtQty(bal)} no ${wh?.name ?? "almoxarifado"}`}</span>
                    : <span className="block text-[11px] text-muted-foreground">Sem item do catálogo, não baixa o estoque</span>}
                </div>
                : i.served_qty != null ? Number(i.served_qty).toLocaleString("pt-BR") : "—"}</TableCell>
              <TableCell>{i.status === "ALMOXARIFADO" ? <Switch checked={i.restock} disabled={!canServe || locked || !open} aria-label="Repor estoque" onCheckedChange={(v) => act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { restock: v } } })} /> : "—"}</TableCell>
              <TableCell className="whitespace-nowrap">
                {/* Cada ação tem um lugar fixo: o botão que não se aplica deixa o espaço vazio e as colunas ficam alinhadas. */}
                {open && <div className="grid grid-cols-[7.5rem_5.5rem_5rem_1.75rem] items-center gap-1">
                  <span>{pending && <Button size="sm" variant="outline" className="w-full" disabled={act.isPending || !(svQty > 0) || svQty > Number(i.quantity) || (!!sv.item && svQty > bal)}
                    title={svQty > Number(i.quantity) ? "A quantidade atendida passa da pedida" : "Atender pelo almoxarifado com a quantidade da coluna Atendida"}
                    onClick={() => act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { status: "ALMOXARIFADO", served_qty: svQty, restock: i.restock, item_id: sv.item || null } }, ok: svQty < Number(i.quantity) ? "Atendido em parte: o resto ficou como COMPRAR" : "Atendido pelo almoxarifado" })}>Almoxarifado</Button>}</span>
                  <span>{!locked && canServe && i.status !== "COMPRAR" && i.status !== "ALMOXARIFADO" && <Button size="sm" variant="outline" className="w-full" disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { status: "COMPRAR" } } })}>Comprar</Button>}</span>
                  <span>{!locked && (canServe || mine) && <Button size="sm" variant="ghost" className="w-full" onClick={() => setCancel({ id: i.id, reason: "" })}>Cancelar</Button>}</span>
                  <span>{(canDelete || (mine && i.status === "CANCELADO" && !i.purchase_item_id && !items.some((x) => x.split_from === i.id) && items.some((x) => x.id !== i.id))) &&
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Excluir item ${i.item_no}`} title="Excluir item" onClick={() => setDelItem({ id: i.id, label: `${i.item_no} · ${Number(i.quantity).toLocaleString("pt-BR")} ${i.unit} ${i.description}` })}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</span>
                </div>}
              </TableCell>
            </TableRow>;
          })}
          {addItem && <TableRow>
            <TableCell className="whitespace-nowrap text-muted-foreground">novo</TableCell>
            <TableCell><Input className="h-8 min-w-14 text-sm" inputMode="decimal" aria-label="Quantidade do item novo" value={addItem.quantity} onChange={(e) => setAddItem({ ...addItem, quantity: e.target.value })} /></TableCell>
            <TableCell><Input className="h-8 min-w-20 text-sm" list="alm-units-d" aria-label="Unidade do item novo" value={addItem.unit} onChange={(e) => setAddItem({ ...addItem, unit: e.target.value.toUpperCase() })} /></TableCell>
            <TableCell className="min-w-56"><Textarea rows={1} aria-label="Descrição do item novo" className="min-h-8 resize-none py-[5px] text-sm leading-5 [field-sizing:content]" value={addItem.description} onChange={(e) => setAddItem({ ...addItem, description: e.target.value })} /></TableCell>
            <TableCell><Input className="h-8 min-w-24 text-sm" inputMode="decimal" placeholder="0,00" aria-label="Verba do item novo" value={addItem.budget} onChange={(e) => setAddItem({ ...addItem, budget: e.target.value })} /></TableCell>
            <TableCell className="min-w-44"><Textarea rows={1} aria-label="Observações do item novo" className="min-h-8 resize-none py-[5px] text-sm leading-5 [field-sizing:content]" value={addItem.notes} onChange={(e) => setAddItem({ ...addItem, notes: e.target.value })} /></TableCell>
            <TableCell className="min-w-52"><SearchSelect className="h-8" value={addItem.work_id} onChange={(v) => setAddItem({ ...addItem, work_id: v, cc: "" })} searchPlaceholder="Digite o pedido, serviço ou CC" options={cc.options} /></TableCell>
            <TableCell><Input className="h-8 w-28 font-mono" aria-label="CC do item novo" value={addItem.cc} placeholder={cc.ccOf(addItem.work_id)} title="CC automático; digite para trocar" onChange={(e) => setAddItem({ ...addItem, cc: e.target.value.replace(/[^\w]/g, "") })} /></TableCell>
            <TableCell><PhotoCell path={addItem.photo_path} editable onChange={(p) => setAddItem({ ...addItem, photo_path: p })} /></TableCell>
            <TableCell colSpan={3} />
            <TableCell className="whitespace-nowrap"><div className="flex gap-1">
              <Button size="sm" disabled={act.isPending || !addItem.description.trim() || !((num(addItem.quantity) ?? 0) > 0) || !addItem.unit.trim() || (!!addItem.budget.trim() && !((num(addItem.budget) ?? 0) > 0))}
                onClick={() => act.mutate({ fn: "alm_item_add", args: { _req: id, _i: { quantity: num(addItem.quantity), unit: addItem.unit, description: addItem.description, notes: addItem.notes,
                  work_id: addItem.work_id === RATEIO ? "" : addItem.work_id, cc_code: addItem.cc, photo_path: addItem.photo_path ?? "", budget: addItem.budget.trim() ? num(addItem.budget) : null } }, ok: "Item incluído" })}>Incluir</Button>
              <Button size="sm" variant="ghost" onClick={() => setAddItem(null)}>Cancelar</Button></div></TableCell>
          </TableRow>}
        </TableBody>
        <TableFooter><TableRow><TableCell colSpan={4} className="text-right">Verba dos itens</TableCell><TableCell className="tabular-nums">{brl(itemsTotal)}</TableCell><TableCell colSpan={8} /></TableRow></TableFooter>
      </Table>
      <datalist id="alm-units-d">{SC_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
    </div>
    {canEdit && !addItem && <Button variant="outline" size="sm" onClick={() => setAddItem({ quantity: "", unit: "UN", description: "", budget: "", notes: "", work_id: RATEIO, cc: "", photo_path: null })}><Plus className="h-4 w-4" /> Adicionar item</Button>}

    <details className="panel p-3 text-xs"><summary className="cursor-pointer font-medium">Histórico ({q.data?.events.length ?? 0})</summary><ul className="mt-2 space-y-1">{(q.data?.events ?? []).map((e) => <li key={e.id} className="border-b border-border pb-1"><span className="text-muted-foreground">{brDt(e.at)} · {names.get(e.actor_id ?? "") ?? "Sistema"}</span> — {e.action}{e.item_id && ` (item ${items.find((x) => x.id === e.item_id)?.item_no ?? "?"})`}
      {e.before != null && <span className="block text-muted-foreground">antes: {summary(e.before)} → depois: {summary(e.after)}</span>}</li>)}</ul></details>

    {head && <HeadDialog r={r} head={head} fixedObservers={fixedObs} setHead={setHead} clients={(clients.data ?? [])} pending={act.isPending}
      onSave={() => act.mutate({ fn: "alm_request_update", args: { _req: id, _p: { category: head.category, nature: head.nature, priority: head.priority, client_id: head.client, delivery_kind: head.delivery, delivery_place: head.delivery === "outro" ? head.place : "", warehouse_due: head.warehouseDue, items_due: head.itemsDue, justification: head.justification, notes: head.notes, observer_ids: [...new Set([...fixedObs, ...head.observers])].filter((u) => u !== r.requester_id) } }, ok: "Cabeçalho salvo" })} />}
    {delItem && <Dialog open onOpenChange={(o) => !o && setDelItem(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Excluir item</DialogTitle><DialogDescription>O item sai da requisição; o histórico guarda o que foi excluído.</DialogDescription></DialogHeader>
      <p className="text-sm font-medium">{delItem.label}</p>
      <DialogFooter><Button variant="outline" onClick={() => setDelItem(null)}>Voltar</Button><Button variant="destructive" disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_request_item_delete", args: { _id: delItem.id } })}><Trash2 className="h-4 w-4" /> Excluir</Button></DialogFooter>
    </DialogContent></Dialog>}
    {cancel && <Dialog open onOpenChange={(o) => !o && setCancel(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{cancel.id ? "Cancelar item" : "Cancelar requisição"}</DialogTitle><DialogDescription>O motivo fica no histórico.</DialogDescription></DialogHeader>
      <Input placeholder="Motivo *" value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
      <DialogFooter><Button variant="destructive" disabled={!cancel.reason.trim() || act.isPending} onClick={() => act.mutate(cancel.id ? { fn: "alm_item_set", args: { _id: cancel.id, _p: { status: "CANCELADO", reason: cancel.reason } } } : { fn: "alm_request_cancel", args: { _req: id, _reason: cancel.reason } })}>Cancelar</Button></DialogFooter></DialogContent></Dialog>}
    {confirmSc && <Dialog open onOpenChange={(o) => !o && setConfirmSc(false)}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Gerar SC</DialogTitle><DialogDescription>A SC é gerada em nome de {names.get(r.requester_id) ?? r.requester_name}, com o prazo dos itens. Se o requisitante tem validador e a SC já tem tudo o que o envio exige (como a verba), ela vai direto para a validação. Senão fica em rascunho do requisitante, e o aviso dele diz o que falta preencher.</DialogDescription></DialogHeader>
      <ul className="space-y-1 text-sm">{toSc.map((i) => <li key={i.id}>• {Number(i.status === "ALMOXARIFADO" ? i.served_qty : i.quantity).toLocaleString("pt-BR")} {i.unit} — {i.description}{i.status === "ALMOXARIFADO" && <span className="text-muted-foreground"> (Repor estoque)</span>} · {i.budget != null ? <span className="font-medium">{brl(Number(i.budget))}</span> : <span className="font-medium text-destructive">sem verba</span>}</li>)}</ul>
      {toSc.some((i) => i.budget == null) && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">{toSc.filter((i) => i.budget == null).length} item(ns) sem verba: a SC vai ficar em rascunho do requisitante até a verba ser preenchida (salvo natureza PROGRAMADA ou verba total na SC).</p>}
      <div className="space-y-1"><Label htmlFor="alm-sc-note">Observação para o validador (opcional)</Label>
        <Textarea id="alm-sc-note" rows={3} value={scNote} onChange={(e) => setScNote(e.target.value)} placeholder="Aparece nas Observações da SC, depois de “Gerada da requisição”" /></div>
      <DialogFooter><Button disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_generate_sc", args: { _req: id, _note: scNote.trim() || null } })}>{act.isPending ? "Gerando…" : "Gerar e enviar SC"}</Button></DialogFooter></DialogContent></Dialog>}
  </div>;
}

/** Editar cabeçalho no mesmo visual do cabeçalho da SC. */
function HeadDialog({ r, head, setHead, clients, pending, onSave, fixedObservers }: { r: { number: string; requester_id: string }; head: HeadForm; fixedObservers: string[]; setHead: (h: HeadForm | null) => void; clients: { id: string; name: string }[]; pending: boolean; onSave: () => void }) {
  const miss = [!head.category && "categoria", !head.nature && "natureza", !head.priority && "prioridade", !head.client && "cliente", head.delivery === "outro" && !head.place.trim() && "local de entrega", !head.justification.trim() && "justificativa"].filter(Boolean);
  const hMissing = miss.length ? `Preencha: ${miss.join(", ")}.` : !head.warehouseDue || !head.itemsDue ? "Informe os dois prazos" : head.itemsDue < head.warehouseDue ? "O prazo dos itens não pode ser antes do prazo do almoxarifado" : null;
  const hs = <K extends keyof HeadForm>(k: K, v: HeadForm[K]) => setHead({ ...head, [k]: v });
  const sel = (label: string, k: "category" | "nature" | "priority", options: readonly string[], render?: (v: string) => ReactNode) => <div className="space-y-1"><Label>{label}</Label>
    <Select value={head[k]} onValueChange={(v) => hs(k, v as never)}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
      <SelectContent className="max-h-72">{options.map((o) => <SelectItem key={o} value={o}>{render ? render(o) : o}</SelectItem>)}</SelectContent></Select></div>;
  return <Dialog open onOpenChange={(o) => !o && setHead(null)}><DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Editar {r.number}</DialogTitle><DialogDescription>A mudança fica no histórico. SCs já geradas não mudam.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label>Categoria</Label><SearchSelect value={head.category} onChange={(v) => hs("category", v)} placeholder="Selecione" searchPlaceholder="Digite a categoria" options={SC_CATEGORIES.map((c) => ({ value: c, label: c }))} /></div>
      {sel("Natureza da compra", "nature", SC_NATURES)}
      {sel("Prioridade", "priority", SC_PRIORITIES.map((p) => p.value), (v) => <Pill className={priorityClass(v)}>{v}</Pill>)}
      <div className="space-y-1"><Label>Cliente</Label><SearchSelect value={head.client} onChange={(v) => hs("client", v)} options={clients.map((c) => ({ value: c.id, label: c.name }))} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente" /></div>
      <div className="space-y-1"><Label>Local de entrega</Label>
        <Select value={head.delivery} onValueChange={(v) => hs("delivery", v as Delivery)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ab5">AB5</SelectItem><SelectItem value="cliente">{clients.find((c) => c.id === head.client)?.name ?? "Cliente"}</SelectItem><SelectItem value="retirar">Retirar</SelectItem><SelectItem value="outro">Outro (escrever)</SelectItem></SelectContent></Select></div>
      {head.delivery === "outro" ? <div className="space-y-1"><Label htmlFor="almh-place">Endereço / local</Label><Input id="almh-place" value={head.place} onChange={(e) => hs("place", e.target.value)} /></div> : <div className="hidden sm:block" />}
      <div className="space-y-1"><Label htmlFor="almh-due">Data prazo Almoxarifado</Label><Input id="almh-due" type="date" value={head.warehouseDue} onChange={(e) => hs("warehouseDue", e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="almh-items-due">Data prazo dos itens</Label><Input id="almh-items-due" type="date" min={head.warehouseDue || undefined} value={head.itemsDue} onChange={(e) => hs("itemsDue", e.target.value)} /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="almh-just">Justificativa <span className="text-destructive">*</span></Label><Textarea id="almh-just" rows={3} value={head.justification} onChange={(e) => hs("justification", e.target.value)} /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="almh-notes">Observações</Label><Textarea id="almh-notes" rows={3} value={head.notes} onChange={(e) => hs("notes", e.target.value)} /></div>
    </div>
    <ReqObserversField value={head.observers.filter((u) => u !== r.requester_id && !fixedObservers.includes(u))} onChange={(v) => hs("observers", v)} fixed={fixedObservers} />
    <DialogFooter className="items-center gap-2">{hMissing && <span className="mr-auto text-xs text-muted-foreground">{hMissing}</span>}<Button variant="outline" onClick={() => setHead(null)}>Cancelar</Button>
      <Button disabled={!!hMissing || pending} onClick={onSave}>Salvar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function summary(v: unknown) {
  if (!v || typeof v !== "object") return "—";
  const o = v as Record<string, unknown>;
  return ["status", "quantity", "served_qty", "budget", "verba", "restock", "cancel_reason", "sc", "itens", "motivo", "quantidade", "unidade", "descricao", "observacoes",
    "category", "nature", "priority", "client_id", "delivery_kind", "delivery_place", "warehouse_due", "items_due", "justification", "notes", "observer_ids", "motivo do cancelamento"].filter((k) => k in o && o[k] != null).map((k) => `${k}: ${String(o[k])}`).join(", ") || "—";
}
