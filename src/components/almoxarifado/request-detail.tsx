import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useClientsList, useScUsers } from "@/components/compras/sc-shared";
import { itemStatusClass, pendingForSc, requestStatus } from "@/lib/almoxarifado";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Pencil, Trash2 } from "lucide-react";
import { SearchSelect } from "@/components/search-select";
import { SC_CATEGORIES, SC_NATURES, SC_PRIORITIES } from "@/lib/purchase-requests";
import { AlmField, AlmSelect } from "./fields";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { almRpc, useAlmPerms, useAlmRequest, useWarehouses } from "./use-alm";
import { ItemPick } from "./stock-shared";
import { useStock } from "./use-stock";
import { fmtQty } from "@/lib/almoxarifado-stock";

const br = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const brDt = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Local de entrega: rótulo na tela ↔ valor gravado (o mesmo do formulário de criação).
const DELIVERY = { AB5: "ab5", Cliente: "cliente", Retirar: "retirar", Outro: "outro" } as const;
const deliveryLabel = (v: string) => (Object.keys(DELIVERY) as (keyof typeof DELIVERY)[]).find((k) => DELIVERY[k] === v) ?? "AB5";
type HeadForm = { category: string; nature: string; priority: string; client: string; delivery: string; place: string; warehouseDue: string; itemsDue: string; justification: string; notes: string };
type ItemForm = { id: string; quantity: string; unit: string; description: string; notes: string };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function AlmRequestDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useAlmRequest(id); const qc = useQueryClient(); const whs = useWarehouses(); const users = useScUsers(); const clients = useClientsList();
  const perms = useAlmPerms();
  const [serve, setServe] = useState<{ id: string; qty: string; restock: boolean; item: string } | null>(null);
  const stock = useStock();
  const [cancel, setCancel] = useState<{ id: string | null; reason: string } | null>(null);
  const [confirmSc, setConfirmSc] = useState(false);
  const [head, setHead] = useState<HeadForm | null>(null);
  const [editItem, setEditItem] = useState<ItemForm | null>(null);
  const [delItem, setDelItem] = useState<{ id: string; label: string } | null>(null);
  const [addItem, setAddItem] = useState<{ quantity: string; unit: string; description: string; budget: string } | null>(null);
  const done = () => { for (const k of ["alm-request", "alm-requests", "alm-stock", "alm-movements", "alm-items"]) qc.invalidateQueries({ queryKey: [k] }); };
  // Diz qual caminho a SC gerada tomou (último registro do histórico da requisição).
  async function scOutcome() {
    const { data } = await supabase.from("alm_events").select("action, after").eq("request_id", id).like("action", "SC gerada%").order("at", { ascending: false }).limit(1).maybeSingle();
    const after = (data?.after ?? {}) as { sc?: string; motivo?: string };
    if (data?.action === "SC gerada e enviada à validação") toast.success(`${after.sc ?? "SC"} gerada e enviada automaticamente ao validador.`);
    else toast.warning(`${after.sc ?? "SC"} ficou em rascunho do requisitante. Falta: ${after.motivo ?? "revisar a SC"}.`, { duration: 12000 });
  }
  const act = useMutation({ mutationFn: ({ fn, args }: { fn: string; args: Record<string, unknown> }) => almRpc(fn, args),
    onSuccess: (_d, v) => { done(); setServe(null); setCancel(null); setConfirmSc(false); setAddItem(null); setHead(null); setEditItem(null); setDelItem(null); if (v.fn === "alm_generate_sc") void scOutcome(); },
    onError: (e: Error) => toast.error(e.message) });
  const r = q.data?.request; const items = q.data?.items ?? [];
  if (!r) return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Requisição</DialogTitle><DialogDescription>{q.isLoading ? "Carregando…" : "Requisição não encontrada ou sem acesso."}</DialogDescription></DialogHeader></DialogContent></Dialog>;
  const wh = (whs.data ?? []).find((w) => w.id === r.warehouse_id);
  const canServe = !!wh && (perms.userId === wh.titular_id || perms.userId === wh.substitute_id || perms.generalEdit || perms.manager);
  const mine = perms.userId === r.requester_id;
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const scItem = new Map((q.data?.scItems ?? []).map((s) => [s.id, s]));
  const scById = new Map((q.data?.scs ?? []).map((s) => [s.id, s]));
  const toSc = pendingForSc(items);
  const status = requestStatus(items, r.cancelled);
  const open = !r.cancelled;
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[92dvh] max-w-5xl overflow-y-auto">
    <DialogHeader><DialogTitle>{r.number} · {status}</DialogTitle><DialogDescription>{wh?.name ?? "—"} · aberta em {brDt(r.created_at)} por {names.get(r.requester_id) ?? r.requester_name}</DialogDescription></DialogHeader>
    <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
      {[["Cliente", (clients.data ?? []).find((c) => c.id === r.client_id)?.name ?? "—"], ["Categoria", r.category], ["Natureza", r.nature], ["Prioridade", r.priority],
        ["Prazo Almoxarifado", br(r.warehouse_due)], ["Prazo dos itens", br(r.items_due)], ["Entrega", r.delivery_kind === "outro" ? r.delivery_place ?? "—" : r.delivery_kind.toUpperCase()],
        ["Observadores", r.observer_ids.map((o) => names.get(o) ?? "…").join(", ") || "—"], ["SCs geradas", ""]].map(([k, v]) => <div key={k}><p className="text-xs text-muted-foreground">{k}</p>
        {k === "SCs geradas" ? <div className="flex flex-wrap gap-2">{r.purchase_request_ids.length ? r.purchase_request_ids.map((s) => <Link key={s} to="/compras/solicitacoes/$id" params={{ id: s }} className="font-medium underline">{scById.get(s)?.number ?? "SC"}</Link>) : "—"}</div> : <p className="font-medium">{v}</p>}</div>)}
      <div className="sm:col-span-3"><p className="text-xs text-muted-foreground">Justificativa</p><p>{r.justification}</p>{r.notes && <p className="mt-1 text-muted-foreground">{r.notes}</p>}{r.cancelled && <p className="mt-1 text-destructive">Cancelada: {r.cancel_reason}</p>}</div>
      {open && (mine || canServe) && <div className="sm:col-span-3"><Button size="sm" variant="outline" onClick={() => setHead({ category: r.category ?? "", nature: r.nature ?? "", priority: r.priority ?? "", client: r.client_id ?? "", delivery: deliveryLabel(r.delivery_kind), place: r.delivery_place ?? "", warehouseDue: r.warehouse_due ?? "", itemsDue: r.items_due ?? "", justification: r.justification ?? "", notes: r.notes ?? "" })}><Pencil className="h-3.5 w-3.5" /> Editar cabeçalho</Button></div>}
    </div>
    <div className="overflow-x-auto rounded-md border border-border"><Table className="text-xs"><TableHeader><TableRow>{["Item", "Qtd", "Un.", "Descrição", "Verba", "Observações", "Status", "Atendida", "Repor estoque", "Ações"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{items.map((i) => { const sc = i.purchase_item_id ? scItem.get(i.purchase_item_id) : undefined; const locked = !!i.purchase_item_id || i.status === "CANCELADO";
        return <TableRow key={i.id}>
          <TableCell>{i.item_no}</TableCell><TableCell>{Number(i.quantity).toLocaleString("pt-BR")}</TableCell><TableCell>{i.unit}</TableCell>
          <TableCell className="min-w-48">{i.description}{i.split_from && <span className="block text-muted-foreground">saldo de atendimento parcial</span>}</TableCell>
          <TableCell className="min-w-28">{open && !locked && (mine || canServe)
            ? <Input key={`${i.id}-${i.budget ?? ""}`} type="number" min="0" step="0.01" defaultValue={i.budget ?? ""} aria-label={`Verba do item ${i.item_no}`}
                className={`h-8 w-28 ${i.status === "COMPRAR" && i.budget == null ? "border-destructive bg-destructive/10" : ""}`} title={i.status === "COMPRAR" && i.budget == null ? "Sem verba: a SC ficará em rascunho" : ""}
                onBlur={(e) => { const v = e.target.value.trim(); const n = v ? Number(v) : null; if ((n ?? null) === (i.budget == null ? null : Number(i.budget))) return; if (n != null && !(n > 0)) { toast.error("A verba deve ser maior que zero"); return; } act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { budget: n } } }); }} />
            : i.budget != null ? brl(Number(i.budget)) : <span className={i.status === "COMPRAR" ? "text-destructive" : "text-muted-foreground"}>—</span>}
            {i.status === "COMPRAR" && i.budget == null && <span className="mt-0.5 block text-destructive">Sem verba</span>}</TableCell>
          <TableCell className="min-w-32 text-muted-foreground">{i.notes ?? ""}{i.cancel_reason && <span className="block text-destructive">{i.cancel_reason}</span>}</TableCell>
          <TableCell><span className={`whitespace-nowrap rounded px-2 py-0.5 ${itemStatusClass(i.status)}`}>{i.status}</span>{sc && <span className="mt-1 block whitespace-nowrap text-muted-foreground" title="Status do item na SC">{scById.get(sc.request_id)?.number}: {sc.status}</span>}</TableCell>
          <TableCell>{i.served_qty != null ? Number(i.served_qty).toLocaleString("pt-BR") : "—"}</TableCell>
          <TableCell>{i.status === "ALMOXARIFADO" ? <Switch checked={i.restock} disabled={!canServe || locked || !open} aria-label="Repor estoque" onCheckedChange={(v) => act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { restock: v } } })} /> : "—"}</TableCell>
          <TableCell className="whitespace-nowrap">{open && !locked && <div className="flex gap-1">
            {(canServe || mine) && i.status !== "ALMOXARIFADO" && <Button size="sm" variant="ghost" aria-label={`Editar item ${i.item_no}`} title="Editar quantidade, unidade, descrição e observações" onClick={() => setEditItem({ id: i.id, quantity: String(i.quantity), unit: i.unit, description: i.description, notes: i.notes ?? "" })}><Pencil className="h-3.5 w-3.5" /></Button>}
            {canServe && <Button size="sm" variant="outline" onClick={() => setServe({ id: i.id, qty: String(i.quantity), restock: i.restock, item: (i as { item_id?: string | null }).item_id ?? "" })}>Almoxarifado</Button>}
            {canServe && i.status !== "COMPRAR" && <Button size="sm" variant="outline" onClick={() => act.mutate({ fn: "alm_item_set", args: { _id: i.id, _p: { status: "COMPRAR" } } })}>Comprar</Button>}
            {(canServe || mine) && <Button size="sm" variant="ghost" onClick={() => setCancel({ id: i.id, reason: "" })}>Cancelar</Button>}
            {mine && i.status !== "ALMOXARIFADO" && !items.some((x) => x.split_from === i.id) && items.some((x) => x.id !== i.id && x.status !== "CANCELADO") &&
              <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Excluir item ${i.item_no}`} title="Excluir item" onClick={() => setDelItem({ id: i.id, label: `${i.item_no} · ${Number(i.quantity).toLocaleString("pt-BR")} ${i.unit} ${i.description}` })}><Trash2 className="h-3.5 w-3.5" /></Button>}
          </div>}
          {open && mine && i.status === "CANCELADO" && !i.purchase_item_id && !items.some((x) => x.split_from === i.id) && items.some((x) => x.id !== i.id) &&
            <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Excluir item ${i.item_no}`} title="Excluir item" onClick={() => setDelItem({ id: i.id, label: `${i.item_no} · ${Number(i.quantity).toLocaleString("pt-BR")} ${i.unit} ${i.description}` })}><Trash2 className="h-3.5 w-3.5" /></Button>}
          </TableCell>
        </TableRow>; })}</TableBody></Table></div>
    {open && (mine || canServe) && (addItem ? <div className="grid gap-2 sm:grid-cols-[5rem_5rem_minmax(0,1fr)_auto_auto] sm:items-center">
      <Input type="number" placeholder="Qtd" value={addItem.quantity} onChange={(e) => setAddItem({ ...addItem, quantity: e.target.value })} />
      <Input placeholder="Un." value={addItem.unit} onChange={(e) => setAddItem({ ...addItem, unit: e.target.value.toUpperCase() })} />
      <Input placeholder="Descrição" value={addItem.description} onChange={(e) => setAddItem({ ...addItem, description: e.target.value })} />
      <Input type="number" min="0" step="0.01" placeholder="Verba (R$)" aria-label="Verba (R$)" value={addItem.budget} onChange={(e) => setAddItem({ ...addItem, budget: e.target.value })} />
      <Button size="sm" disabled={!addItem.description.trim() || !(Number(addItem.quantity) > 0) || !addItem.unit.trim() || (!!addItem.budget.trim() && !(Number(addItem.budget) > 0))} onClick={() => act.mutate({ fn: "alm_item_add", args: { _req: id, _i: { ...addItem, quantity: Number(addItem.quantity), budget: addItem.budget.trim() ? Number(addItem.budget) : null } } })}>Incluir</Button>
      <Button size="sm" variant="ghost" onClick={() => setAddItem(null)}>Cancelar</Button></div>
      : <Button size="sm" variant="outline" className="w-fit" onClick={() => setAddItem({ quantity: "", unit: "UN", description: "", budget: "" })}>Incluir item</Button>)}
    <details className="text-xs"><summary className="cursor-pointer font-medium">Histórico ({q.data?.events.length ?? 0})</summary><ul className="mt-2 space-y-1">{(q.data?.events ?? []).map((e) => <li key={e.id} className="border-b border-border pb-1"><span className="text-muted-foreground">{brDt(e.at)} · {names.get(e.actor_id ?? "") ?? "Sistema"}</span> — {e.action}{e.item_id && ` (item ${items.find((x) => x.id === e.item_id)?.item_no ?? "?"})`}
      {e.before != null && <span className="block text-muted-foreground">antes: {summary(e.before)} → depois: {summary(e.after)}</span>}</li>)}</ul></details>
    <DialogFooter className="gap-2">
      {open && (mine || canServe) && !r.purchase_request_ids.length && <Button variant="ghost" onClick={() => setCancel({ id: null, reason: "" })}>Cancelar requisição</Button>}
      <Button variant="outline" onClick={onClose}>Fechar</Button>
      {open && (mine || canServe) && <Button disabled={!toSc.length} title={toSc.length ? "" : "Nenhum item novo para comprar ou repor"} onClick={() => setConfirmSc(true)}>Enviar ao Validador ({toSc.length})</Button>}
    </DialogFooter>

    {head && (() => { const hMissing = !head.category || !head.nature || !head.priority || !head.client || !head.justification.trim() ? "Preencha os campos obrigatórios (*)"
        : head.delivery === "Outro" && !head.place.trim() ? "Informe o endereço / local" : !head.warehouseDue || !head.itemsDue ? "Informe os dois prazos" : head.itemsDue < head.warehouseDue ? "O prazo dos itens não pode ser antes do prazo do almoxarifado" : null;
      const hs = (k: keyof HeadForm, v: string) => setHead({ ...head, [k]: v });
      return <Dialog open onOpenChange={(o) => !o && setHead(null)}><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Editar cabeçalho · {r.number}</DialogTitle><DialogDescription>A mudança fica no histórico. SCs já geradas não mudam.</DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <AlmField label="Categoria *"><AlmSelect id="almh-category" value={head.category} onChange={(v) => hs("category", v)} options={SC_CATEGORIES} /></AlmField>
          <AlmField label="Natureza da compra *"><AlmSelect id="almh-nature" value={head.nature} onChange={(v) => hs("nature", v)} options={SC_NATURES} /></AlmField>
          <AlmField label="Prioridade *"><AlmSelect id="almh-priority" value={head.priority} onChange={(v) => hs("priority", v)} options={SC_PRIORITIES.map((p) => p.value)} /></AlmField>
          <AlmField label="Cliente *" id="almh-client"><SearchSelect id="almh-client" value={head.client} onChange={(v) => hs("client", v)} options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente" /></AlmField>
          <AlmField label="Local de entrega *"><AlmSelect id="almh-delivery" value={head.delivery} onChange={(v) => hs("delivery", v)} options={Object.keys(DELIVERY)} /></AlmField>
          {head.delivery === "Outro" ? <AlmField label="Endereço / local *" id="almh-place"><Input id="almh-place" value={head.place} onChange={(e) => hs("place", e.target.value)} /></AlmField> : <div />}
          <AlmField label="Data prazo Almoxarifado *" id="almh-due"><Input id="almh-due" type="date" value={head.warehouseDue} onChange={(e) => hs("warehouseDue", e.target.value)} /></AlmField>
          <AlmField label="Data prazo dos itens *" id="almh-items-due"><Input id="almh-items-due" type="date" min={head.warehouseDue || undefined} value={head.itemsDue} onChange={(e) => hs("itemsDue", e.target.value)} /></AlmField>
          <div className="sm:col-span-2"><AlmField label="Justificativa *" id="almh-just"><Textarea id="almh-just" value={head.justification} onChange={(e) => hs("justification", e.target.value)} /></AlmField></div>
          <div className="sm:col-span-2"><AlmField label="Observações" id="almh-notes"><Textarea id="almh-notes" value={head.notes} onChange={(e) => hs("notes", e.target.value)} /></AlmField></div>
        </div>
        <DialogFooter className="items-center gap-2">{hMissing && <span className="mr-auto text-xs text-muted-foreground">{hMissing}</span>}<Button variant="outline" onClick={() => setHead(null)}>Cancelar</Button>
          <Button disabled={!!hMissing || act.isPending} onClick={() => act.mutate({ fn: "alm_request_update", args: { _req: id, _p: { category: head.category, nature: head.nature, priority: head.priority, client_id: head.client, delivery_kind: DELIVERY[head.delivery as keyof typeof DELIVERY], delivery_place: head.place, warehouse_due: head.warehouseDue, items_due: head.itemsDue, justification: head.justification, notes: head.notes } } })}>Salvar</Button></DialogFooter>
      </DialogContent></Dialog>; })()}
    {editItem && <Dialog open onOpenChange={(o) => !o && setEditItem(null)}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Editar item</DialogTitle><DialogDescription>A mudança fica no histórico. A verba continua na coluna Verba.</DialogDescription></DialogHeader>
      <div className="grid gap-2 sm:grid-cols-[6rem_6rem_minmax(0,1fr)]">
        <AlmField label="Qtd *"><Input type="number" min="0" step="any" value={editItem.quantity} onChange={(e) => setEditItem({ ...editItem, quantity: e.target.value })} /></AlmField>
        <AlmField label="Un. *"><Input value={editItem.unit} onChange={(e) => setEditItem({ ...editItem, unit: e.target.value.toUpperCase() })} /></AlmField>
        <AlmField label="Descrição *"><Input value={editItem.description} onChange={(e) => setEditItem({ ...editItem, description: e.target.value })} /></AlmField>
        <div className="sm:col-span-3"><AlmField label="Observações do item"><Input value={editItem.notes} onChange={(e) => setEditItem({ ...editItem, notes: e.target.value })} /></AlmField></div>
      </div>
      <DialogFooter><Button variant="outline" onClick={() => setEditItem(null)}>Cancelar</Button><Button disabled={!(Number(editItem.quantity) > 0) || !editItem.unit.trim() || !editItem.description.trim() || act.isPending} onClick={() => act.mutate({ fn: "alm_item_edit", args: { _id: editItem.id, _p: { quantity: Number(editItem.quantity), unit: editItem.unit, description: editItem.description, notes: editItem.notes } } })}>Salvar</Button></DialogFooter>
    </DialogContent></Dialog>}
    {delItem && <Dialog open onOpenChange={(o) => !o && setDelItem(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Excluir item</DialogTitle><DialogDescription>O item sai da requisição; o histórico guarda o que foi excluído.</DialogDescription></DialogHeader>
      <p className="text-sm font-medium">{delItem.label}</p>
      <DialogFooter><Button variant="outline" onClick={() => setDelItem(null)}>Voltar</Button><Button variant="destructive" disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_request_item_delete", args: { _id: delItem.id } })}><Trash2 className="h-4 w-4" /> Excluir</Button></DialogFooter>
    </DialogContent></Dialog>}
    {serve && <Dialog open onOpenChange={(o) => !o && setServe(null)}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Atender pelo almoxarifado</DialogTitle><DialogDescription>Quantidade menor que a pedida divide o item: o saldo fica como COMPRAR.</DialogDescription></DialogHeader>
      <Input type="number" min="0" step="any" value={serve.qty} onChange={(e) => setServe({ ...serve, qty: e.target.value })} aria-label="Quantidade atendida" />
      <ItemPick label="Item do catálogo (baixa no estoque)" value={serve.item} onChange={(v) => setServe({ ...serve, item: v })} warehouseId={r.warehouse_id} />
      {(() => { const bal = Number((stock.data ?? []).find((s) => s.warehouse_id === r.warehouse_id && s.item_id === serve.item)?.qty ?? 0);
        return !serve.item ? <p className="text-xs text-muted-foreground">Sem item do catálogo, o atendimento não baixa o estoque.</p>
          : Number(serve.qty) > bal ? <p className="text-xs text-destructive">Saldo insuficiente no {wh?.name}: há {fmtQty(bal)}. Atenda menos (o resto vira COMPRAR) ou lance a entrada antes.</p>
          : <p className="text-xs text-muted-foreground">Sai do saldo ({fmtQty(bal)}) ao custo médio, no cliente da requisição e no serviço do item.</p>; })()}
      <label className="flex items-center gap-2 text-sm"><Switch checked={serve.restock} onCheckedChange={(v) => setServe({ ...serve, restock: v })} />Repor estoque (entra na SC)</label>
      <DialogFooter><Button disabled={!(Number(serve.qty) > 0) || act.isPending} onClick={() => act.mutate({ fn: "alm_item_set", args: { _id: serve.id, _p: { status: "ALMOXARIFADO", served_qty: Number(serve.qty), restock: serve.restock, item_id: serve.item || null } } })}>Confirmar</Button></DialogFooter></DialogContent></Dialog>}
    {cancel && <Dialog open onOpenChange={(o) => !o && setCancel(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{cancel.id ? "Cancelar item" : "Cancelar requisição"}</DialogTitle><DialogDescription>O motivo fica no histórico.</DialogDescription></DialogHeader>
      <Input placeholder="Motivo *" value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
      <DialogFooter><Button variant="destructive" disabled={!cancel.reason.trim() || act.isPending} onClick={() => act.mutate(cancel.id ? { fn: "alm_item_set", args: { _id: cancel.id, _p: { status: "CANCELADO", reason: cancel.reason } } } : { fn: "alm_request_cancel", args: { _req: id, _reason: cancel.reason } })}>Cancelar</Button></DialogFooter></DialogContent></Dialog>}
    {confirmSc && <Dialog open onOpenChange={(o) => !o && setConfirmSc(false)}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Gerar SC</DialogTitle><DialogDescription>A SC é gerada em nome de {names.get(r.requester_id) ?? r.requester_name}, com o prazo dos itens. Se o requisitante tem validador e a SC já tem tudo o que o envio exige (como a verba), ela vai direto para a validação. Senão fica em rascunho do requisitante, e o aviso dele diz o que falta preencher.</DialogDescription></DialogHeader>
      <ul className="space-y-1 text-sm">{toSc.map((i) => <li key={i.id}>• {Number(i.status === "ALMOXARIFADO" ? i.served_qty : i.quantity).toLocaleString("pt-BR")} {i.unit} — {i.description}{i.status === "ALMOXARIFADO" && <span className="text-muted-foreground"> (Repor estoque)</span>} · {i.budget != null ? <span className="font-medium">{brl(Number(i.budget))}</span> : <span className="font-medium text-destructive">sem verba</span>}</li>)}</ul>
      {toSc.some((i) => i.budget == null) && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">{toSc.filter((i) => i.budget == null).length} item(ns) sem verba: a SC vai ficar em rascunho do requisitante até a verba ser preenchida (salvo natureza PROGRAMADA ou verba total na SC).</p>}
      <DialogFooter><Button disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_generate_sc", args: { _req: id } })}>{act.isPending ? "Gerando…" : "Gerar e enviar SC"}</Button></DialogFooter></DialogContent></Dialog>}
  </DialogContent></Dialog>;
}

function summary(v: unknown) {
  if (!v || typeof v !== "object") return "—";
  const o = v as Record<string, unknown>;
  return ["status", "quantity", "served_qty", "budget", "verba", "restock", "cancel_reason", "sc", "itens", "motivo", "quantidade", "unidade", "descricao", "observacoes",
    "category", "nature", "priority", "client_id", "delivery_kind", "delivery_place", "warehouse_due", "items_due", "justification", "notes", "observer_ids", "motivo do cancelamento"].filter((k) => k in o && o[k] != null).map((k) => `${k}: ${String(o[k])}`).join(", ") || "—";
}
