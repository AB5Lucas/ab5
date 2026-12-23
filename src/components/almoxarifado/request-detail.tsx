import { useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Ban, Pencil, Plus, Send, Trash2, Undo2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Pill, useClientsList, useScUsers, todayISO } from "@/components/compras/sc-shared";
import { itemStatusClass, pendingForSc, requestStatus, deadlineState } from "@/lib/almoxarifado";
import { FIXED_OBSERVERS, SC_CATEGORIES, SC_NATURES, SC_PRIORITIES, SC_UNITS, brDate, priorityClass, statusClass } from "@/lib/purchase-requests";
import { fmtQty } from "@/lib/almoxarifado-stock";
import { useAlmItems } from "@/components/almoxarifado/use-catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/search-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { UndoRedoButtons } from "@/components/compras/undo-redo";
import { useActionHistory, useUndoRedoKeys } from "@/hooks/use-action-history";
import { almRpc, useAlmPerms, useAlmRequest, useWarehouses } from "./use-alm";
import { useStock } from "./use-stock";
import { deadlinePill, PhotoCell, RATEIO, ReqObserversField, reqStatusClass, reqStatusDot, useClientCc } from "./req-shared";

const brDt = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
type Delivery = "ab5" | "cliente" | "retirar" | "outro";
type HeadForm = { warehouse: string; category: string; nature: string; priority: string; client: string; delivery: Delivery; place: string; warehouseDue: string; itemsDue: string; justification: string; notes: string; observers: string[] };
type NewItem = { quantity: string; unit: string; description: string; budget: string; notes: string; work_id: string; cc: string; photo_path: string | null };

// Larguras em px das colunas dos itens (a Descrição fica com o que sobrar): cabem na tela sem rolagem para o lado.
const WIDTHS: Record<string, number> = { no: 52, qty: 56, unit: 50, budget: 78, notes: 108, work: 118, cc: 80, photo: 54, status: 124, served: 196, restock: 62, actions: 224 };
const DRAFT_WIDTHS: Record<string, number> = { ...WIDTHS, qty: 72, unit: 76, budget: 100, notes: 200, work: 210, cc: 112, photo: 72, actions: 48 };
const AREA = "min-h-8 resize-none px-2 py-[7px] text-xs leading-4 [field-sizing:content]";

/**
 * Página da requisição no mesmo visual da página da SC. requisitante: edita só em rascunho e depois acompanha;
 * almoxarife: campos do requisitante travados, define status, quantidade atendida, repor estoque e a SC.
 */
export function AlmRequestDetail({ id, mode, onClose }: { id: string; mode: "requisitante" | "almoxarife"; onClose: () => void }) {
  const q = useAlmRequest(id); const qc = useQueryClient(); const whs = useWarehouses(); const users = useScUsers(); const clients = useClientsList();
  const perms = useAlmPerms(); const stock = useStock(); const catalog = useAlmItems();
  // Atendimento direto na coluna Atendida: quantidade e item do catálogo de cada linha antes de clicar em Almoxarifado.
  const [serve, setServe] = useState<Record<string, { qty: string; item: string }>>({});
  const [cancel, setCancel] = useState<{ id: string | null; reason: string } | null>(null);
  const [confirmSc, setConfirmSc] = useState(false); const [scNote, setScNote] = useState("");
  const [head, setHead] = useState<HeadForm | null>(null);
  const [delItem, setDelItem] = useState<NonNullable<typeof q.data>["items"][number] | null>(null);
  const [addItem, setAddItem] = useState<NewItem | null>(null);
  const [confirmSend, setConfirmSend] = useState(false); const [delDraft, setDelDraft] = useState(false);
  const [filters, setFilters] = useState<ColumnFilters>({}); const [sort, setSort] = useState<ColumnSort>(null);
  const r = q.data?.request;
  const cc = useClientCc(r?.client_id);
  const done = () => { for (const k of ["alm-request", "alm-requests", "alm-stock", "alm-movements", "alm-items"]) qc.invalidateQueries({ queryKey: [k] }); };
  async function scOutcome() {
    const { data } = await supabase.from("alm_events").select("action, after").eq("request_id", id).like("action", "SC gerada%").order("at", { ascending: false }).limit(1).maybeSingle();
    const after = (data?.after ?? {}) as { sc?: string; motivo?: string };
    if (data?.action === "SC gerada e enviada à validação") toast.success(`${after.sc ?? "SC"} gerada e enviada automaticamente ao validador.`);
    else toast.warning(`${after.sc ?? "SC"} ficou em rascunho do requisitante. Falta: ${after.motivo ?? "revisar a SC"}.`, { duration: 12000 });
  }
  const act = useMutation({ mutationFn: ({ fn, args }: { fn: string; args: Record<string, unknown>; ok?: string; after?: (d: unknown) => void }) => almRpc(fn, args),
    onSuccess: (d, v) => { v.after?.(d); done(); setCancel(null); setConfirmSc(false); setAddItem(null); setHead(null); setDelItem(null); setConfirmSend(false); setDelDraft(false); if (v.ok) toast.success(v.ok); if (v.fn === "alm_generate_sc") void scOutcome(); },
    onError: (e: Error) => { toast.error(e.message); done(); } });
  // Desfazer/refazer: cada ação gravada guarda como voltar. Item excluído e devolvido ganha id novo; ids aponta do antigo para o atual.
  const history = useActionHistory(); const ids = useRef(new Map<string, string>());
  const real = (x: string): string => { const n = ids.current.get(x); return n ? real(n) : x; };
  const run = async (fn: string, args: Record<string, unknown>) => { const d = await almRpc<unknown>(fn, args); done(); return d; };
  const step = (move: (n?: number) => Promise<void>) => (n = 1) => move(n).catch((e: Error) => { toast.error(e.message); done(); });
  const undo = step(history.undo); const redo = step(history.redo);
  const mine = !!r && perms.userId === r.requester_id;
  const wh = (whs.data ?? []).find((w) => w.id === r?.warehouse_id);
  const canServe = !!wh && (perms.userId === wh.titular_id || perms.userId === wh.substitute_id || perms.generalEdit || perms.manager);
  const draft = !!r && !r.sent_at && !r.cancelled;
  const editing = draft && mine && mode === "requisitante";
  const serving = !!r?.sent_at && !r.cancelled && canServe && mode === "almoxarife";
  useUndoRedoKeys({ ...history, undo, redo }, editing || serving);

  const back = <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft className="h-4 w-4" /> Voltar</Button>;
  if (q.isLoading) return <div className="space-y-4">{back}<p className="text-sm text-muted-foreground">Carregando...</p></div>;
  if (!r) return <div className="space-y-4">{back}<p className="text-sm text-muted-foreground">Requisição não encontrada ou sem acesso.</p></div>;
  // Aviso e link antigo levam a Requisições: quem atende (e não é o requisitante) vai para a aba Almoxarife.
  if (mode === "requisitante" && !mine && canServe) return <Navigate to="/almoxarifado/almoxarife" search={{ req: id }} replace />;
  const items = q.data?.items ?? [];
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const scItem = new Map((q.data?.scItems ?? []).map((s) => [s.id, s]));
  const scById = new Map((q.data?.scs ?? []).map((s) => [s.id, s]));
  const toSc = pendingForSc(items);
  const status = requestStatus(items, r.cancelled, !!r.sent_at);
  const open = !r.cancelled;
  // O requisitante cancela a requisição inteira só antes de o almoxarife mexer em algum item.
  const canCancel = !!r.sent_at && open && !r.purchase_request_ids.length && (serving || (mode === "requisitante" && mine && items.every((i) => i.status === "REQUISIÇÃO ENVIADA")));
  // Observadores fixos (cadeado): os mesmos da criação — fixos da SC e titular do almoxarifado, nunca o próprio requisitante.
  const fixedObs = (whId: string) => { const w = (whs.data ?? []).find((x) => x.id === whId);
    return [...FIXED_OBSERVERS, ...(w?.titular_id ? [w.titular_id] : [])].filter((u, k, a) => u !== r.requester_id && a.indexOf(u) === k); };
  const cName = (clients.data ?? []).find((c) => c.id === r.client_id)?.name ?? "—";
  const dl = deadlinePill(deadlineState(r.warehouse_due, todayISO(), open && items.some((i) => i.status === "REQUISIÇÃO ENVIADA")));
  const delivery = r.delivery_kind === "cliente" ? cName : r.delivery_kind === "outro" ? r.delivery_place ?? "Outro" : r.delivery_kind === "retirar" ? "Retirar" : "AB5";
  const created = new Date(r.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const headCols: [string, ReactNode][][] = [
    [["Data da requisição", brDate(r.created_at.slice(0, 10))], ["Horário", created], ["Requisitante", names.get(r.requester_id) ?? r.requester_name]],
    [["Categoria", r.category ?? "—"], ["Natureza da compra", r.nature ?? "—"], ["Prioridade", r.priority ? <Pill key="p" className={priorityClass(r.priority)}>{r.priority}</Pill> : "—"]],
    [["Cliente", cName], ["Almoxarifado", wh?.name ?? "—"], ["Local de entrega", delivery]],
    [["Prazo Almoxarifado", brDate(r.warehouse_due)], ["Prazo dos itens", brDate(r.items_due)],
      ["Controle de prazo / status", <span key="s" className="space-x-1">{r.sent_at && <Pill className={dl.cls}>{dl.label}</Pill>} <Pill className={reqStatusClass(status)}>{status}</Pill></span>]],
  ];
  const itemsTotal = items.filter((i) => i.status !== "CANCELADO").reduce((s, i) => s + Number(i.budget ?? 0), 0);
  const balanceOf = (item: string) => Number((stock.data ?? []).find((s) => s.warehouse_id === r.warehouse_id && s.item_id === item)?.qty ?? 0);
  const catalogOpts = (catalog.data ?? []).filter((i) => i.active).map((i) => ({ value: i.id, label: `${i.code ? `${i.code} · ` : ""}${i.name}`, hint: `saldo ${fmtQty(balanceOf(i.id))} ${i.unit}` }));
  type Item = (typeof items)[number];
  type Patch = Partial<{ quantity: number | null; unit: string; description: string; notes: string; budget: number | null; work_id: string; cc_code: string; photo_path: string }>;
  const nItem = (i: Item) => (draft ? items.indexOf(i) + 1 : i.item_no);
  // Rascunho: cada campo salva ao sair dele e entra no Desfazer.
  const saveEdit = (i: Item, what: string, patch: Patch) => {
    const was = Object.fromEntries(Object.keys(patch).map((k) => { const v = i[k as keyof Item]; return [k, k === "quantity" || k === "budget" ? (v == null ? null : Number(v)) : v ?? ""]; })) as Patch;
    if (Object.keys(patch).every((k) => was[k as keyof Patch] === patch[k as keyof Patch])) return;
    if ("quantity" in patch && !((patch.quantity ?? 0) > 0)) { toast.error("A quantidade deve ser maior que zero"); done(); return; }
    if (("unit" in patch && !patch.unit) || ("description" in patch && !patch.description)) { toast.error("Unidade e descrição são obrigatórias"); done(); return; }
    if (patch.budget != null && !(patch.budget > 0)) { toast.error("A verba deve ser maior que zero"); return; }
    act.mutate({ fn: "alm_item_edit", args: { _id: i.id, _p: patch }, after: () => history.push({ label: `Item ${nItem(i)}: ${what}`,
      undo: async () => { await run("alm_item_edit", { _id: real(i.id), _p: was }); }, redo: async () => { await run("alm_item_edit", { _id: real(i.id), _p: patch }); } }) });
  };
  const addArgs = (i: Item) => ({ _req: id, _i: { item_no: i.item_no, quantity: Number(i.quantity), unit: i.unit, description: i.description, notes: i.notes ?? "", work_id: i.work_id ?? "", cc_code: i.cc_code ?? "", photo_path: i.photo_path ?? "", budget: i.budget == null ? null : Number(i.budget) } });
  const removeItem = (i: Item) => { const args = addArgs(i); act.mutate({ fn: "alm_request_item_delete", args: { _id: i.id }, after: () => history.push({ label: `Excluir item ${nItem(i)}`,
    undo: async () => { ids.current.set(real(i.id), String(await run("alm_item_add", args))); }, redo: async () => { await run("alm_request_item_delete", { _id: real(i.id) }); } }) }); };
  const includeItem = (n: NewItem) => {
    const args = { _req: id, _i: { quantity: num(n.quantity), unit: n.unit, description: n.description, notes: n.notes, work_id: n.work_id === RATEIO ? "" : n.work_id, cc_code: n.cc, photo_path: n.photo_path ?? "", budget: n.budget.trim() ? num(n.budget) : null } };
    act.mutate({ fn: "alm_item_add", args, ok: "Item incluído", after: (d) => { const first = String(d); history.push({ label: `Incluir ${n.description.trim()}`,
      undo: async () => { await run("alm_request_item_delete", { _id: real(first) }); }, redo: async () => { ids.current.set(real(first), String(await run("alm_item_add", args))); } }); } });
  };
  const headArgs = (h: HeadForm) => ({ _req: id, _p: { warehouse_id: h.warehouse, category: h.category, nature: h.nature, priority: h.priority, client_id: h.client, delivery_kind: h.delivery, delivery_place: h.delivery === "outro" ? h.place : "", warehouse_due: h.warehouseDue, items_due: h.itemsDue,
    justification: h.justification, notes: h.notes, observer_ids: [...new Set([...fixedObs(h.warehouse), ...h.observers])].filter((u) => u !== r.requester_id) } });
  const headNow: HeadForm = { warehouse: r.warehouse_id, category: r.category ?? "", nature: r.nature ?? "", priority: r.priority ?? "", client: r.client_id ?? "", delivery: (r.delivery_kind as Delivery) ?? "ab5", place: r.delivery_place ?? "", warehouseDue: r.warehouse_due ?? "", itemsDue: r.items_due ?? "", justification: r.justification ?? "", notes: r.notes ?? "",
    observers: (r.observer_ids ?? []).filter((u) => !fixedObs(r.warehouse_id).includes(u)) };
  // Trocar o cliente limpa os serviços e CCs dos itens: os passos anteriores deixam de valer.
  const saveHead = (h: HeadForm) => { const before = headArgs(headNow), after = headArgs(h); act.mutate({ fn: "alm_request_update", args: after, ok: "Cabeçalho salvo", after: () => h.client !== headNow.client ? history.clear()
    : history.push({ label: "Editar cabeçalho", undo: async () => { await run("alm_request_update", before); }, redo: async () => { await run("alm_request_update", after); } }) }); };
  // Almoxarife: status do item. Desfazer reabre o item no banco (estorna a baixa do estoque e junta o saldo parcial).
  const setItem = (i: Item, label: string, p: Record<string, unknown>, ok?: string) => {
    const was = i.status; const args = { _id: i.id, _p: p };
    act.mutate({ fn: "alm_item_set", args, ...(ok ? { ok } : {}), after: () => history.push({ label: `Item ${i.item_no}: ${label}`,
      undo: async () => {
        if (!p["status"]) { await run("alm_item_set", { _id: i.id, _p: { restock: !p["restock"] } }); return; }
        await run("alm_item_reopen", { _id: i.id });
        if (was === "COMPRAR") await run("alm_item_set", { _id: i.id, _p: { status: "COMPRAR" } });
        else if (was === "ALMOXARIFADO") await run("alm_item_set", { _id: i.id, _p: { status: "ALMOXARIFADO", served_qty: Number(i.served_qty ?? i.quantity), restock: i.restock, item_id: i.item_id } });
      }, redo: async () => { await run("alm_item_set", args); } }) });
  };
  const serveOf = (i: Item) => serve[i.id] ?? { qty: String(i.quantity).replace(".", ","), item: i.item_id ?? "" };

  // Colunas com filtro e ordem no título, como nas listas. Em rascunho não há status nem atendimento.
  type Col = ColumnDef<Item> & { cell: (i: Item) => ReactNode };
  const qtyBr = (v: number | string) => Number(v).toLocaleString("pt-BR");
  const input = "h-8 px-2 text-xs";
  const cols: Col[] = [
    { key: "no", label: "Item", values: (i) => [String(nItem(i))], sort: nItem, cell: nItem },
    { key: "qty", label: "Qtd", values: (i) => [qtyBr(i.quantity)], sort: (i) => Number(i.quantity), cell: (i) => editing
      ? <Input key={`q${i.id}${i.quantity}`} className={input} inputMode="decimal" aria-label={`Quantidade do item ${nItem(i)}`} defaultValue={String(i.quantity).replace(".", ",")} onBlur={(e) => saveEdit(i, "quantidade", { quantity: num(e.target.value) })} /> : qtyBr(i.quantity) },
    { key: "unit", label: "Un.", values: (i) => [i.unit], cell: (i) => editing
      ? <Input key={`u${i.id}${i.unit}`} className={input} list="alm-units-d" aria-label={`Unidade do item ${nItem(i)}`} defaultValue={i.unit} onBlur={(e) => saveEdit(i, "unidade", { unit: e.target.value.toUpperCase().trim() })} /> : i.unit },
    { key: "desc", label: "Descrição", values: (i) => [i.description], cell: (i) => <>{editing
      ? <Textarea key={`d${i.id}${i.description}`} rows={1} aria-label={`Descrição do item ${nItem(i)}`} className={AREA} defaultValue={i.description} onBlur={(e) => saveEdit(i, "descrição", { description: e.target.value.trim() })} />
      : <span className={`whitespace-pre-wrap break-words ${i.status === "CANCELADO" ? "line-through" : ""}`}>{i.description}</span>}
      {i.split_from && <span className="block text-[11px] text-muted-foreground">saldo de atendimento parcial</span>}</> },
    { key: "budget", label: "Verba", values: (i) => [i.budget == null ? "" : brl(Number(i.budget))], sort: (i) => (i.budget == null ? null : Number(i.budget)), cell: (i) => editing
      ? <Input key={`b${i.id}${i.budget ?? ""}`} className={input} inputMode="decimal" placeholder="0,00" aria-label={`Verba do item ${nItem(i)}`} defaultValue={i.budget != null ? String(i.budget).replace(".", ",") : ""} onBlur={(e) => saveEdit(i, "verba", { budget: num(e.target.value) })} />
      : <><span className="tabular-nums">{brl(i.budget)}</span>{i.status === "COMPRAR" && i.budget == null && <span className="block text-[11px] text-destructive" title="Sem verba: a SC ficará em rascunho do requisitante">Sem verba</span>}</> },
    { key: "notes", label: "Observações", values: (i) => [i.notes ?? ""], cell: (i) => <>{editing
      ? <Textarea key={`n${i.id}${i.notes ?? ""}`} rows={1} aria-label={`Observações do item ${nItem(i)}`} className={AREA} defaultValue={i.notes ?? ""} onBlur={(e) => saveEdit(i, "observações", { notes: e.target.value.trim() })} />
      : <span className="whitespace-pre-wrap break-words">{i.notes || "—"}</span>}
      {i.cancel_reason && <span className="block text-[11px] text-destructive">{i.cancel_reason}</span>}</> },
    { key: "work", label: "Centro de custo", values: (i) => [cc.workText(i.work_id)], cell: (i) => editing
      ? <SearchSelect className="h-8 px-2 text-xs" value={i.work_id ?? RATEIO} onChange={(v) => saveEdit(i, "centro de custo", { work_id: v === RATEIO ? "" : v, cc_code: "" })} searchPlaceholder="Digite o pedido, serviço ou CC" options={cc.options} />
      : <span className="line-clamp-2" title={cc.workText(i.work_id)}>{cc.workText(i.work_id)}</span> },
    { key: "cc", label: "CC", values: (i) => [i.cc_code || cc.ccOf(i.work_id)], cell: (i) => editing
      ? <Input key={`c${i.id}${i.cc_code ?? ""}`} className={`${input} font-mono`} aria-label={`CC do item ${nItem(i)}`} defaultValue={i.cc_code ?? ""} placeholder={cc.ccOf(i.work_id)} title="CC automático; digite para trocar" onBlur={(e) => saveEdit(i, "CC", { cc_code: e.target.value.replace(/[^\w]/g, "") })} />
      : <span className="font-mono">{i.cc_code || cc.ccOf(i.work_id)}</span> },
    { key: "photo", label: "Foto", values: (i) => [i.photo_path ? "Com foto" : "Sem foto"], cell: (i) => <PhotoCell path={i.photo_path} editable={editing} onChange={(p) => saveEdit(i, "foto", { photo_path: p ?? "" })} /> },
    ...(draft ? [] : [
      { key: "status", label: "Status", values: (i) => [i.status], cell: (i) => { const sc = i.purchase_item_id ? scItem.get(i.purchase_item_id) : undefined; return <><Pill className={itemStatusClass(i.status)}>{i.status}</Pill>
        {sc && <span className="mt-1 block text-[11px] text-muted-foreground" title="Status do item na SC">{scById.get(sc.request_id)?.number}: <Pill className={statusClass(sc.status)}>{sc.status}</Pill></span>}</>; } },
      { key: "served", label: "Atendida", values: (i) => [i.served_qty == null ? "" : qtyBr(i.served_qty)], sort: (i) => (i.served_qty == null ? null : Number(i.served_qty)), cell: (i) => {
        if (!serving || i.purchase_item_id || !["REQUISIÇÃO ENVIADA", "COMPRAR"].includes(i.status)) return i.served_qty != null ? qtyBr(i.served_qty) : "—";
        const sv = serveOf(i), bal = sv.item ? balanceOf(sv.item) : 0, short = !!sv.item && (num(sv.qty) ?? 0) > bal;
        return <><div className="flex gap-1">
          <Input className={`${input} w-12 shrink-0`} inputMode="decimal" aria-label={`Quantidade atendida do item ${i.item_no}`} title="Quanto o almoxarifado entrega; menos que a pedida divide o item (o resto vira COMPRAR)" value={sv.qty} onChange={(e) => setServe((s) => ({ ...s, [i.id]: { ...sv, qty: e.target.value } }))} />
          <div className="min-w-0 flex-1" title="Item do catálogo que sai do estoque"><SearchSelect className="h-8 px-2 text-xs" value={sv.item} onChange={(v) => setServe((s) => ({ ...s, [i.id]: { ...sv, item: v } }))} searchPlaceholder="Código ou nome" options={[{ value: "", label: "Sem baixa", hint: "não mexe no estoque" }, ...catalogOpts]} /></div>
        </div>{sv.item && <span className={`block text-[11px] ${short ? "text-destructive" : "text-muted-foreground"}`}>{short ? `Saldo insuficiente: há ${fmtQty(bal)}` : `Saldo: ${fmtQty(bal)}`}</span>}</>; } },
      { key: "restock", label: "Repor", values: (i) => [i.status === "ALMOXARIFADO" ? (i.restock ? "Sim" : "Não") : ""], cell: (i) => i.status !== "ALMOXARIFADO" ? "—" : serving && !i.purchase_item_id
        ? <Switch checked={i.restock} disabled={act.isPending} aria-label={`Repor estoque do item ${i.item_no}`} title="Ligado: a quantidade entregue entra na próxima SC para repor o estoque" onCheckedChange={(v) => setItem(i, v ? "repor estoque" : "não repor estoque", { restock: v })} /> : i.restock ? "Sim" : "Não" },
    ] as Col[]),
  ];
  const hasActions = editing || serving;
  const widths = draft ? DRAFT_WIDTHS : WIDTHS;
  const shown = applyColumnFilters(items, cols, filters, sort);
  const filtered = Object.values(filters).some(Boolean);
  const actions = (i: Item) => {
    if (editing) return <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Excluir item ${nItem(i)}`} title="Excluir item" onClick={() => setDelItem(i)}><Trash2 className="h-4 w-4 text-destructive" /></Button>;
    if (i.purchase_item_id || i.status === "SC GERADA") return null;
    const sv = serveOf(i), n = num(sv.qty) ?? 0, asked = Number(i.quantity), fresh = i.status === "REQUISIÇÃO ENVIADA";
    // Lugares fixos: Almoxarifado · Comprar (ou Desfazer, depois de tratado) · Cancelar.
    return <div className="grid grid-cols-[6rem_5.25rem_1.5rem] items-center gap-1">
      <span>{(fresh || i.status === "COMPRAR") && <Button size="sm" variant="outline" className="h-8 w-full px-1 text-xs" disabled={act.isPending || !(n > 0) || n > asked || (!!sv.item && n > balanceOf(sv.item))}
        title={n > asked ? "A quantidade atendida passa da pedida" : "Atender pelo almoxarifado com a quantidade da coluna Atendida"}
        onClick={() => setItem(i, "Almoxarifado", { status: "ALMOXARIFADO", served_qty: n, restock: i.restock, item_id: sv.item || null }, n < asked ? "Atendido em parte: o resto ficou como COMPRAR" : "Atendido pelo almoxarifado")}>Almoxarifado</Button>}</span>
      {fresh ? <Button size="sm" variant="outline" className="h-8 w-full px-1 text-xs" disabled={act.isPending} onClick={() => setItem(i, "Comprar", { status: "COMPRAR" })}>Comprar</Button>
        : <Button size="sm" variant="ghost" className="h-8 w-full gap-1 px-1 text-xs" disabled={act.isPending} title="Volta o item para REQUISIÇÃO ENVIADA (e devolve ao estoque o que foi baixado)"
          onClick={() => act.mutate({ fn: "alm_item_reopen", args: { _id: i.id }, ok: `Item ${i.item_no} voltou para REQUISIÇÃO ENVIADA`, after: () => history.clear() })}><Undo2 className="h-3.5 w-3.5" /> Desfazer</Button>}
      <span>{(fresh || i.status === "COMPRAR") && <Button size="icon" variant="ghost" className="h-7 w-6" aria-label={`Cancelar item ${i.item_no}`} title="Cancelar item" onClick={() => setCancel({ id: i.id, reason: "" })}><X className="h-4 w-4 text-destructive" /></Button>}</span>
    </div>;
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      {back}
      <span className={`inline-block h-3 w-3 rounded-full ${reqStatusDot(status)}`} title={status} aria-label={`Status: ${status}`} />
      <h1 className="font-display text-xl font-semibold uppercase">{r.number}</h1>
      <div className="ml-auto flex flex-wrap gap-2">
        {hasActions && <UndoRedoButtons undoLabels={history.undoLabels} redoLabels={history.redoLabels} onUndo={(n) => void undo(n)} onRedo={(n) => void redo(n)} />}
        {editing && <Button variant="outline" size="sm" onClick={() => setHead(headNow)}><Pencil className="h-4 w-4" /> Editar cabeçalho</Button>}
        {editing && <Button variant="outline" size="sm" onClick={() => setDelDraft(true)}><Trash2 className="h-4 w-4" /> Excluir rascunho</Button>}
        {editing && <Button size="sm" disabled={!items.length || !!addItem} title={!items.length ? "Inclua ao menos um item" : addItem ? "Inclua ou cancele o item novo antes de enviar" : ""} onClick={() => setConfirmSend(true)}><Send className="h-4 w-4" /> Enviar ao Almoxarifado</Button>}
        {serving && <Button size="sm" disabled={!toSc.length} title={toSc.length ? "" : "Nenhum item novo para comprar ou repor"} onClick={() => { setScNote(""); setConfirmSc(true); }}><Send className="h-4 w-4" /> Enviar ao Validador ({toSc.length})</Button>}
        {canCancel && <Button variant="outline" size="sm" onClick={() => setCancel({ id: null, reason: "" })}><Ban className="h-4 w-4" /> Cancelar requisição</Button>}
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

    <div className="space-y-1">
    {filtered && <div className="flex items-center gap-2 text-xs text-muted-foreground">{shown.length} de {items.length} itens
      <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setFilters({})}>Limpar filtros</Button></div>}
    <div className="panel overflow-x-auto">
      <Table className={`table-fixed text-xs [&_td]:px-1.5 [&_td]:py-1.5 ${draft ? "min-w-[1080px]" : hasActions ? "min-w-[1290px]" : "min-w-[1080px]"}`}>
        <colgroup>{cols.map((c) => <col key={c.key} style={widths[c.key] ? { width: widths[c.key] } : undefined} />)}{hasActions && <col style={{ width: widths["actions"] }} />}</colgroup>
        <TableHeader><TableRow>{cols.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(items, cols, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />)}{hasActions && <TableHead>{draft ? "" : "Ações"}</TableHead>}</TableRow></TableHeader>
        <TableBody>
          {!shown.length && !addItem && <TableRow><TableCell colSpan={cols.length + 1} className="text-center text-muted-foreground">{items.length ? "Nenhum item com estes filtros." : "Nenhum item."}</TableCell></TableRow>}
          {shown.map((i) => <TableRow key={i.id} className={i.status === "CANCELADO" ? "text-muted-foreground" : undefined}>
            {cols.map((c) => <TableCell key={c.key}>{c.cell(i)}</TableCell>)}
            {hasActions && <TableCell>{actions(i)}</TableCell>}
          </TableRow>)}
          {addItem && <TableRow>
            <TableCell className="whitespace-nowrap text-muted-foreground">novo</TableCell>
            <TableCell><Input className="h-8 px-2 text-xs" inputMode="decimal" aria-label="Quantidade do item novo" value={addItem.quantity} onChange={(e) => setAddItem({ ...addItem, quantity: e.target.value })} /></TableCell>
            <TableCell><Input className="h-8 px-2 text-xs" list="alm-units-d" aria-label="Unidade do item novo" value={addItem.unit} onChange={(e) => setAddItem({ ...addItem, unit: e.target.value.toUpperCase() })} /></TableCell>
            <TableCell><Textarea rows={1} aria-label="Descrição do item novo" className={AREA} value={addItem.description} onChange={(e) => setAddItem({ ...addItem, description: e.target.value })} /></TableCell>
            <TableCell><Input className="h-8 px-2 text-xs" inputMode="decimal" placeholder="0,00" aria-label="Verba do item novo" value={addItem.budget} onChange={(e) => setAddItem({ ...addItem, budget: e.target.value })} /></TableCell>
            <TableCell><Textarea rows={1} aria-label="Observações do item novo" className={AREA} value={addItem.notes} onChange={(e) => setAddItem({ ...addItem, notes: e.target.value })} /></TableCell>
            <TableCell><SearchSelect className="h-8 px-2 text-xs" value={addItem.work_id} onChange={(v) => setAddItem({ ...addItem, work_id: v, cc: "" })} searchPlaceholder="Digite o pedido, serviço ou CC" options={cc.options} /></TableCell>
            <TableCell><Input className="h-8 px-2 font-mono text-xs" aria-label="CC do item novo" value={addItem.cc} placeholder={cc.ccOf(addItem.work_id)} title="CC automático; digite para trocar" onChange={(e) => setAddItem({ ...addItem, cc: e.target.value.replace(/[^\w]/g, "") })} /></TableCell>
            <TableCell><PhotoCell path={addItem.photo_path} editable onChange={(p) => setAddItem({ ...addItem, photo_path: p })} /></TableCell>
            <TableCell />
          </TableRow>}
          {addItem && <TableRow><TableCell colSpan={cols.length + 1}><div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={() => setAddItem(null)}>Cancelar</Button>
            <Button size="sm" disabled={act.isPending || !addItem.description.trim() || !((num(addItem.quantity) ?? 0) > 0) || !addItem.unit.trim() || (!!addItem.budget.trim() && !((num(addItem.budget) ?? 0) > 0))} onClick={() => includeItem(addItem)}>Incluir item</Button>
          </div></TableCell></TableRow>}
        </TableBody>
        <TableFooter><TableRow><TableCell colSpan={4} className="text-right">Verba dos itens</TableCell><TableCell className="tabular-nums">{brl(itemsTotal)}</TableCell><TableCell colSpan={cols.length - 5 + (hasActions ? 1 : 0)} /></TableRow></TableFooter>
      </Table>
      <datalist id="alm-units-d">{SC_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
    </div></div>
    {editing && !addItem && <Button variant="outline" size="sm" onClick={() => setAddItem({ quantity: "", unit: "UN", description: "", budget: "", notes: "", work_id: RATEIO, cc: "", photo_path: null })}><Plus className="h-4 w-4" /> Adicionar item</Button>}

    <details className="panel p-3 text-xs"><summary className="cursor-pointer font-medium">Histórico ({q.data?.events.length ?? 0})</summary><ul className="mt-2 space-y-1">{(q.data?.events ?? []).map((e) => <li key={e.id} className="border-b border-border pb-1"><span className="text-muted-foreground">{brDt(e.at)} · {names.get(e.actor_id ?? "") ?? "Sistema"}</span> — {e.action}{e.item_id && ` (item ${items.find((x) => x.id === e.item_id)?.item_no ?? "?"})`}
      {e.before != null && e.after != null && <span className="block text-muted-foreground">{changes(e.before, e.after)}</span>}</li>)}</ul></details>

    {head && <HeadDialog r={r} head={head} fixedObservers={fixedObs(head.warehouse)} setHead={setHead} clients={(clients.data ?? [])} warehouses={(whs.data ?? []).filter((w) => w.active || w.id === r.warehouse_id)} pending={act.isPending} onSave={() => saveHead(head)} />}
    {confirmSend && <Dialog open onOpenChange={(o) => !o && setConfirmSend(false)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Enviar ao Almoxarifado</DialogTitle><DialogDescription>{items.length} {items.length === 1 ? "item vai" : "itens vão"} para o almoxarifado {wh?.name ?? ""}. Depois de enviada, a requisição não pode mais ser editada, só cancelada enquanto o almoxarife não tiver mexido em nenhum item.</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" onClick={() => setConfirmSend(false)}>Voltar</Button><Button disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_request_send", args: { _req: id }, ok: "Requisição enviada ao almoxarifado", after: () => history.clear() })}><Send className="h-4 w-4" /> Enviar</Button></DialogFooter>
    </DialogContent></Dialog>}
    {delDraft && <Dialog open onOpenChange={(o) => !o && setDelDraft(false)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Excluir rascunho</DialogTitle><DialogDescription>{r.number} e os itens dela são apagados de vez.</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" onClick={() => setDelDraft(false)}>Voltar</Button><Button variant="destructive" disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_request_delete_draft", args: { _req: id }, ok: "Rascunho excluído", after: onClose })}><Trash2 className="h-4 w-4" /> Excluir</Button></DialogFooter>
    </DialogContent></Dialog>}
    {delItem && <Dialog open onOpenChange={(o) => !o && setDelItem(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Excluir item</DialogTitle><DialogDescription>O item sai da requisição. Dá para voltar atrás em Desfazer.</DialogDescription></DialogHeader>
      <p className="text-sm font-medium">{nItem(delItem)} · {qtyBr(delItem.quantity)} {delItem.unit} {delItem.description}</p>
      <DialogFooter><Button variant="outline" onClick={() => setDelItem(null)}>Voltar</Button><Button variant="destructive" disabled={act.isPending} onClick={() => removeItem(delItem)}><Trash2 className="h-4 w-4" /> Excluir</Button></DialogFooter>
    </DialogContent></Dialog>}
    {cancel && <Dialog open onOpenChange={(o) => !o && setCancel(null)}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{cancel.id ? "Cancelar item" : "Cancelar requisição"}</DialogTitle><DialogDescription>O motivo fica no histórico.</DialogDescription></DialogHeader>
      <Input placeholder="Motivo *" value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
      <DialogFooter><Button variant="destructive" disabled={!cancel.reason.trim() || act.isPending} onClick={() => { const it = items.find((x) => x.id === cancel.id);
        if (it) setItem(it, "Cancelar", { status: "CANCELADO", reason: cancel.reason }); else act.mutate({ fn: "alm_request_cancel", args: { _req: id, _reason: cancel.reason }, after: () => history.clear() }); }}>Cancelar</Button></DialogFooter></DialogContent></Dialog>}
    {confirmSc && <Dialog open onOpenChange={(o) => !o && setConfirmSc(false)}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Gerar SC</DialogTitle><DialogDescription>A SC é gerada em nome de {names.get(r.requester_id) ?? r.requester_name}, com o prazo dos itens. Se o requisitante tem validador e a SC já tem tudo o que o envio exige (como a verba), ela vai direto para a validação. Senão fica em rascunho do requisitante, e o aviso dele diz o que falta preencher.</DialogDescription></DialogHeader>
      <ul className="space-y-1 text-sm">{toSc.map((i) => <li key={i.id}>• {Number(i.status === "ALMOXARIFADO" ? i.served_qty : i.quantity).toLocaleString("pt-BR")} {i.unit} — {i.description}{i.status === "ALMOXARIFADO" && <span className="text-muted-foreground"> (Repor estoque)</span>} · {i.budget != null ? <span className="font-medium">{brl(Number(i.budget))}</span> : <span className="font-medium text-destructive">sem verba</span>}</li>)}</ul>
      {toSc.some((i) => i.budget == null) && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">{toSc.filter((i) => i.budget == null).length} item(ns) sem verba: a SC vai ficar em rascunho do requisitante até a verba ser preenchida (salvo natureza PROGRAMADA ou verba total na SC).</p>}
      <div className="space-y-1"><Label htmlFor="alm-sc-note">Observação para o validador (opcional)</Label>
        <Textarea id="alm-sc-note" rows={3} value={scNote} onChange={(e) => setScNote(e.target.value)} placeholder="Aparece nas Observações da SC, depois de “Gerada da requisição”" /></div>
      <DialogFooter><Button disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_generate_sc", args: { _req: id, _note: scNote.trim() || null }, after: () => history.clear() })}>{act.isPending ? "Gerando…" : "Gerar e enviar SC"}</Button></DialogFooter></DialogContent></Dialog>}
  </div>;
}

/** Editar cabeçalho no mesmo visual do cabeçalho da SC. */
function HeadDialog({ r, head, setHead, clients, warehouses, pending, onSave, fixedObservers }: { r: { number: string; requester_id: string }; head: HeadForm; fixedObservers: string[]; setHead: (h: HeadForm | null) => void; clients: { id: string; name: string }[]; warehouses: { id: string; name: string }[]; pending: boolean; onSave: () => void }) {
  const miss = [!head.category && "categoria", !head.nature && "natureza", !head.priority && "prioridade", !head.client && "cliente", head.delivery === "outro" && !head.place.trim() && "local de entrega", !head.justification.trim() && "justificativa"].filter(Boolean);
  const hMissing = miss.length ? `Preencha: ${miss.join(", ")}.` : !head.warehouseDue || !head.itemsDue ? "Informe os dois prazos" : head.itemsDue < head.warehouseDue ? "O prazo dos itens não pode ser antes do prazo do almoxarifado" : null;
  const hs = <K extends keyof HeadForm>(k: K, v: HeadForm[K]) => setHead({ ...head, [k]: v });
  const sel = (label: string, k: "category" | "nature" | "priority", options: readonly string[], render?: (v: string) => ReactNode) => <div className="space-y-1"><Label>{label}</Label>
    <Select value={head[k]} onValueChange={(v) => hs(k, v as never)}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
      <SelectContent className="max-h-72">{options.map((o) => <SelectItem key={o} value={o}>{render ? render(o) : o}</SelectItem>)}</SelectContent></Select></div>;
  return <Dialog open onOpenChange={(o) => !o && setHead(null)}><DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Editar {r.number}</DialogTitle><DialogDescription>A mudança fica no histórico. Trocar o cliente limpa o centro de custo e o CC dos itens.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label>Almoxarifado</Label><SearchSelect value={head.warehouse} onChange={(v) => hs("warehouse", v)} options={warehouses.map((w) => ({ value: w.id, label: w.name }))} placeholder="Selecione o almoxarifado" /></div>
      <div className="space-y-1"><Label>Categoria</Label><SearchSelect value={head.category} onChange={(v) => hs("category", v)} placeholder="Selecione" searchPlaceholder="Digite a categoria" options={SC_CATEGORIES.map((c) => ({ value: c, label: c }))} /></div>
      {sel("Natureza da compra", "nature", SC_NATURES)}
      {sel("Prioridade", "priority", SC_PRIORITIES.map((p) => p.value), (v) => <Pill className={priorityClass(v)}>{v}</Pill>)}
      <div className="space-y-1"><Label>Cliente</Label><SearchSelect value={head.client} onChange={(v) => hs("client", v)} options={clients.map((c) => ({ value: c.id, label: c.name }))} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente" /></div>
      <div className="space-y-1"><Label>Local de entrega</Label>
        <Select value={head.delivery} onValueChange={(v) => hs("delivery", v as Delivery)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ab5">AB5</SelectItem><SelectItem value="cliente">{clients.find((c) => c.id === head.client)?.name ?? "Cliente"}</SelectItem><SelectItem value="retirar">Retirar</SelectItem><SelectItem value="outro">Outro (escrever)</SelectItem></SelectContent></Select></div>
      {head.delivery === "outro" ? <div className="space-y-1"><Label htmlFor="almh-place">Endereço / local</Label><Input id="almh-place" value={head.place} onChange={(e) => hs("place", e.target.value)} /></div> : null}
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

const FIELD: Record<string, string> = { status: "Status", quantity: "Qtd", served_qty: "Atendida", restock: "Repor estoque", budget: "Verba", verba: "Verba", unit: "Un.", description: "Descrição", notes: "Observações", cc_code: "CC", work_id: "Centro de custo", photo_path: "Foto",
  quantidade: "Qtd", unidade: "Un.", descricao: "Descrição", observacoes: "Observações", cancel_reason: "Motivo", warehouse_id: "Almoxarifado", category: "Categoria", nature: "Natureza", priority: "Prioridade", client_id: "Cliente", delivery_kind: "Entrega", delivery_place: "Local de entrega",
  warehouse_due: "Prazo Almoxarifado", items_due: "Prazo dos itens", justification: "Justificativa", observer_ids: "Observadores" };
/** O que mudou num passo do histórico, só com os campos diferentes (códigos internos aparecem como "alterado"). */
function changes(before: unknown, after: unknown) {
  const b = (before ?? {}) as Record<string, unknown>, a = (after ?? {}) as Record<string, unknown>;
  const txt = (v: unknown) => (v == null || v === "" ? "—" : v === true ? "Sim" : v === false ? "Não" : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? brDate(String(v)) : String(v));
  return Object.keys(FIELD).filter((k) => JSON.stringify(b[k] ?? null) !== JSON.stringify(a[k] ?? null))
    .map((k) => (/_ids?$|_path$/.test(k) ? `${FIELD[k]} alterado` : `${FIELD[k]}: ${txt(b[k])} → ${txt(a[k])}`)).join(" · ") || "Sem mudança";
}
