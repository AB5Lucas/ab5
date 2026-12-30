import { ScrollTable } from "@/components/compras/scroll-table";
import { useEffect, useMemo, useRef, useState } from "react";
import { NOTIF_KEY } from "@/hooks/use-notifications";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { fetchPurchaseOrderPdf, linkPurchaseOrderFiles } from "@/lib/purchase-orders.functions";
import { orderFileMissing, canEditPurchaseOrder, orderFilePaths, splitOrders } from "@/lib/purchase-orders";
import { toast } from "sonner";
import { ArrowLeft, Ban, Link2, Camera, Check, Download, Eye, History, RefreshCw, Undo2, FileText, Image as ImageIcon, Paperclip, Pencil, Plus, Save, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAccess, useUserAccess } from "@/hooks/use-access";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect } from "@/components/search-select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pill, ScHeaderDialog, ScRemoveDialog, todayISO, useClientsList, useScRemove, useScUsers, type ScRow } from "@/components/compras/sc-shared";
import {
  SC_CATEGORIES, SC_ITEM_STATUSES, SC_NATURES, SC_PRIORITIES, SC_UNITS, itemStatusClass, STAGE_LABEL, brDate, brl, budgetMissing, deadlineControl, deliveryLabel, priorityClass, statusClass, statusDot, type ScStage, SC_DONE_STATUSES, scValidationPerms } from "@/lib/purchase-requests";
import type { Tables } from "@/integrations/supabase/types";
import { useEditHistory } from "@/hooks/use-edit-history";
import { UndoRedoButtons } from "@/components/compras/undo-redo";
import { ScImportButtons, type ScImportItem } from "@/components/compras/sc-import-dialog";
import { PastePrint } from "@/components/compras/paste-print";
import { TotvsLock, useCcNames } from "@/components/compras/totvs";
import { useActionHistory, useUndoRedoKeys } from "@/hooks/use-action-history";
import { QuotesAttachDialog } from "@/components/compras/quotes";
import { ReturnScDialog } from "@/components/compras/return-dialog";
import { RecommendationView, useFaPerms } from "@/components/compras/recommendation-view";
import { BackToSearch, ScReadOnly, useScRead } from "@/components/compras/sc-readonly";
import { exportScPdf, exportScXlsx, scExportFileBase, type ScExportHeader, type ScExportRow } from "@/lib/sc-export";

const SC_FROM = ["solicitacoes", "validacao", "comprador", "aprovador"] as const;
type ScFrom = (typeof SC_FROM)[number];

export const Route = createFileRoute("/_authenticated/compras/solicitacoes/$id")({
  head: () => ({ meta: [{ title: "Solicitação de Compra | AB5 Hub" }, { name: "description", content: "Itens da solicitação de compra (modelo FR-CPS-SC)." }, { property: "og:title", content: "Solicitação de Compra | AB5 Hub" }, { property: "og:description", content: "Consulta e acompanhamento dos itens da solicitação de compra." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  // Aberta pelo número = só visualizar; ?edit=1 (lápis em Ações) abre já em edição.
  // ?tab=recomendacao abre direto na Recomendação de compras (comprador).
  // ?from= tela de origem, que decide as abas em qualquer status: solicitacoes/validacao = só Solicitação;
  // comprador = Solicitação + Recomendação; aprovador = só Recomendação. Sem origem (ex.: notificação), regra antiga.
  // ?pesquisa= aberta do resultado da pesquisa: "Voltar para a pesquisa"; de outra pessoa (sem cópia), só ver e copiar.
  validateSearch: (s: Record<string, unknown>): { edit?: boolean; tab?: "recomendacao"; from?: ScFrom; pesquisa?: boolean } => ({
    ...(s["pesquisa"] === true || s["pesquisa"] === "true" ? { pesquisa: true } : {}),
    ...(typeof s["from"] === "string" && (SC_FROM as readonly string[]).includes(s["from"]) ? { from: s["from"] as ScFrom } : {}),
    ...(s["edit"] === true || s["edit"] === 1 || s["edit"] === "1" || s["edit"] === "true" ? { edit: true } : {}),
    ...(s["tab"] === "recomendacao" ? { tab: "recomendacao" as const } : {}),
  }),
  component: Entry,
});

const SEARCH_HOME = { solicitacoes: "/compras/solicitacoes", validacao: "/compras/solicitacoes", comprador: "/compras/comprador", aprovador: "/compras/aprovacao-compra" } as const;
function Entry() {
  const { id } = Route.useParams();
  const { pesquisa, from } = Route.useSearch();
  const navigate = useNavigate();
  const read = useScRead(id, !!pesquisa);
  if (!pesquisa) return <Page key={id} />;
  if (read.isLoading) return <p className="text-sm text-muted-foreground">Carregando...</p>;
  const back = <BackToSearch to={SEARCH_HOME[from ?? "solicitacoes"]} />;
  if (!read.data) return <div className="space-y-2">{back}<p className="text-sm text-muted-foreground">{read.error ? `Não foi possível abrir: ${read.error.message}` : "Solicitação não encontrada."}</p></div>;
  if (read.data.own) return <Page key={id} />;
  return <ScReadOnly data={read.data} back={back} onOpenNormal={() => void navigate({ to: "/compras/solicitacoes/$id", params: { id }, search: from ? { from } : {} })} />;
}

type Item = Tables<"purchase_request_items">;
type Draft = { _k?: string; id?: string; quantity: string; unit: string; description: string; budget: string; notes: string; work_id: string; cc: string; photo_path: string | null; quote_path: string | null; link: string };
const RATEIO = "__rateio__";
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
let draftSeq = 0;
const newKey = () => `d${++draftSeq}`;
const toDraft = (i: Item): Draft => ({
  _k: newKey(), id: i.id, quantity: String(i.quantity).replace(".", ","), unit: i.unit, description: i.description, budget: i.budget == null ? "" : String(i.budget).replace(".", ","),
  notes: i.notes ?? "", work_id: i.work_id ?? RATEIO, cc: i.cc_code ?? "", photo_path: i.photo_path, quote_path: i.quote_path, link: i.link_url ?? "",
});
const emptyDraft = (): Draft => ({ _k: newKey(), quantity: "", unit: "UN", description: "", budget: "", notes: "", work_id: RATEIO, cc: "", photo_path: null, quote_path: null, link: "" });
const isBlank = (x: Draft) => !x.id && !x.description.trim() && !x.quantity.trim() && !x.budget.trim() && !x.notes.trim() && !x.photo_path && !x.quote_path && !x.link;
/** Estado em edição na página (desfazer/refazer): linhas de itens e verba total. */
type Snap = { rows: Draft[]; total: string };
const FIELD_LABEL: Record<string, string> = {
  quantity: "Qtd", unit: "Un. medida", description: "Descrição", budget: "Verba", notes: "Observações", work_id: "Centro de custo", cc: "CC",
  photo_path: "Foto", quote_path: "Cotação", link: "Link de referência",
};

/**
 * Página da solicitação (modelo FR-CPS-SC): cabeçalho já preenchido pelo controle e a tabela de itens
 * (qtd, unidade, descrição, verba, observações, centro de custo = serviço do cliente ou rateio geral, foto).
 * O solicitante edita enquanto a SC está com ele; o comprador trata status e pedido de cada item.
 */
function Page() {
  const { id } = Route.useParams();
  const { user, role } = useCurrentUser();
  // Diretoria / administração do sistema (perfil administrador): valida, edita em validação e age como comprador.
  const isAdmin = role === "admin";
  const { canAccess } = useAccess();
  // "Compra direta" (Acessos › Outras permissões, @compra-direta; ou administrador): marca COMPRADO a partir de qualquer
  // status, sem esperar o APROVADO da aprovação de compras, e então lança o pedido.
  const userAccess = useUserAccess(user?.id);
  const directBuy = isAdmin || !!userAccess.data?.some((a) => a.path === "@compra-direta" && a.allowed);
  const qc = useQueryClient();
  const req = useQuery({
    queryKey: ["sc-request", id],
    queryFn: async () => (await supabase.from("purchase_requests").select("*").eq("id", id).maybeSingle()).data as ScRow | null,
    // Solicitante com a SC em validação: relê para saber se o validador abriu (bloqueia o "Puxar de volta").
    refetchInterval: (q) => ((q.state.data as ScRow | null)?.stage === "aprovacao" ? 15_000 : false),
  });
  const items = useQuery({
    queryKey: ["sc-items", id],
    queryFn: async () => ((await supabase.from("purchase_request_items").select("*").eq("request_id", id).order("item_no")).data ?? []) as Item[],
  });
  const r = req.data;
  const clients = useClientsList();
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const users = useScUsers();
  const userName = useMemo(() => new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"])), [users.data]);
  const prefix = useQuery({
    queryKey: ["sc-client-prefix", r?.client_id],
    enabled: !!r?.client_id,
    queryFn: async () => (await supabase.from("clients").select("cc_prefix").eq("id", r!.client_id!).maybeSingle()).data?.cc_prefix ?? null,
  });
  // CC como na coluna CC de Serviços (prefixo do cliente + sufixo do serviço); rateio geral = prefixo + 999.
  const ccOf = (workId: string) => {
    const p = prefix.data;
    if (!p) return "—";
    if (workId === RATEIO) return `${p}999`;
    const w = (works.data ?? []).find((x) => x.id === workId);
    return w?.cc_suffix ? `${p}${w.cc_suffix}` : "—";
  };
  const works = useQuery({
    queryKey: ["sc-works", r?.client_id],
    enabled: !!r?.client_id,
    queryFn: async () => (await supabase.from("works").select("id, name, cc_suffix, active, order_number").eq("client_id", r!.client_id!).order("name")).data ?? [],
  });
  // Serviço com o nº do pedido antes ("4502503659 - Andaimes Engenharia Klaus"); vários pedidos: o primeiro e "…".
  const workLabel = (w: { name: string; order_number: string | null }) => {
    const orders = (w.order_number ?? "").split(/[\s\/;,]+/).filter(Boolean);
    return orders.length ? `${orders[0]}${orders.length > 1 ? "…" : ""} - ${w.name}` : w.name;
  };
  const workName = useMemo(() => new Map((works.data ?? []).map((w) => [w.id, workLabel(w)])), [works.data]);
  const isDraftOwner = !!r && r.requester_id === user?.id && r.stage === "rascunho";
  // Emergência: administrador envia/edita o rascunho de outro solicitante.
  const canSendDraft = !!r && r.stage === "rascunho" && (r.requester_id === user?.id || isAdmin);
  // O validador (gestor ou substituto) também pode editar a SC enquanto ela está com ele, antes de validar.
  // Marcelo e Compradores validam, devolvem e editam qualquer SC em validação; comprador fora da obra escreve observação.
  const valPerms = scValidationPerms({ uid: user?.id ?? "", isAdmin, isBuyer: canAccess("/compras/comprador") });
  const isValidator = !!r && !!user?.id && valPerms.canValidate(r);
  const canValidate = isValidator;
  const { edit: editParam, tab: tabParam, from: fromParam, pesquisa } = Route.useSearch();
  const [editMode, setEditMode] = useState(!!editParam);
  const canEdit = canSendDraft || isValidator;
  const editable = canEdit && editMode;
  // Abrir a SC marca como lidas as notificações dela (RLS: só as da própria pessoa).
  useEffect(() => {
    void supabase.from("notifications").update({ read_at: new Date().toISOString() } as never).eq("entity_id", id).is("read_at", null)
      .then(() => qc.invalidateQueries({ queryKey: NOTIF_KEY }));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // SC do TOTVS: abrir tira o destaque de "novo"/"alterado no TOTVS" no banco (nesta tela o destaque continua até sair).
  const hasTotvsFlags = (items.data ?? []).some((i) => i.totvs_flag === "novo" || i.totvs_flag === "alterado");
  useEffect(() => {
    if (hasTotvsFlags) void supabase.rpc("totvs_seen" as never, { _req: id } as never);
  }, [hasTotvsFlags, id]);
  const totvsCc = useCcNames((items.data ?? []).filter((i) => i.totvs_item).map((i) => i.cc_code));
  // Validador com a SC aberta: avisa o banco a cada 30 s (vale 90 s); enquanto isso o solicitante não puxa de volta.
  useEffect(() => {
    if (!isValidator) return;
    const ping = (open: boolean) => { void supabase.rpc("purchase_request_validator_open", { _id: id, _open: open }); };
    ping(true);
    const t = setInterval(() => ping(true), 30_000);
    return () => { clearInterval(t); ping(false); };
  }, [isValidator, id]);
  const isRequesterWaiting = !!r && r.requester_id === user?.id && r.stage === "aprovacao";
  const openBy = r?.validator_open_by && r.validator_open_at && Date.now() - new Date(r.validator_open_at).getTime() < 90_000 && r.validator_open_by !== user?.id
    ? r.validator_open_by : null;
  const recall = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("purchase_request_recall", { _id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("SC puxada de volta. Agora você pode editar e enviar de novo."); setEditMode(true);
      qc.invalidateQueries({ queryKey: ["sc-request", id] }); qc.invalidateQueries({ queryKey: ["sc-requests"] }); qc.invalidateQueries({ queryKey: ["menu-badges"] });
    },
    onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["sc-request", id] }); },
  });
  const isBuyer = !!r && r.stage === "compras" && (isAdmin || canAccess("/compras/comprador"));
  // Comprador: aba Recomendação de compras, cotações, edição do cabeçalho (com histórico) e desfazer/refazer.
  const [scTab, setScTab] = useState<"itens" | "recomendacao">(tabParam === "recomendacao" ? "recomendacao" : "itens");
  const [attachOpen, setAttachOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const buyerHistory = useActionHistory();
  // Aprovador com a SC em aprovação: só a Recomendação de compras (com status por item e resumo da IA), sem a aba Solicitação.
  const faGestorIds = useQuery({
    queryKey: ["fa-gestor-ids", user?.id],
    enabled: !!user?.id && !!r?.fa_state,
    queryFn: async () => new Set(((await supabase.rpc("purchase_fa_my_gestor_ids" as never)).data as unknown as string[] | null) ?? []),
  });
  const faIsGestor = !!faGestorIds.data?.has(id);
  const faPerms = useFaPerms();
  // Também depois da aprovação: quem aprova (alçada Executiva/Operacional/Compartilhada, gestor da SC ou quem decidiu)
  // continua vendo só a Recomendação. Recusada volta ao comprador refazer (aí as abas voltam).
  const isApproverOfSc = !!r && !!user?.id && (!!faPerms.data?.exec || !!faPerms.data?.oper || !!faPerms.data?.shared || faIsGestor
    || r.fa_decided_by === user.id || r.fa_partial_by === user.id);
  // Na própria SC o solicitante vê a Solicitação normal (só vira tela de aprovação se ele mesmo tiver de decidir agora).
  const ownSc = !!r && r.requester_id === user?.id && !faPerms.data?.decide.has(id);
  const approverView = !!r && (fromParam === "aprovador" ? true
    : fromParam ? false
    : !ownSc && r.stage === "compras" && ((r.fa_state === "em_aprovacao" && (!!faPerms.data?.decide.has(id) || isApproverOfSc))
      || (r.fa_state === "aprovada" && isApproverOfSc)));
  // Aberta por Solicitações/Validação: só a aba Solicitação, mesmo para quem também compra.
  const showRecTab = isBuyer && fromParam !== "solicitacoes" && fromParam !== "validacao";
  useUndoRedoKeys(buyerHistory, isBuyer && !editMode && !approverView);
  const buyerCanEdit = isBuyer && r?.fa_state !== "em_aprovacao";
  const headerEdits = useQuery({
    queryKey: ["sc-header-edits", id],
    enabled: !!r && (r.stage === "compras" || !!r.totvs_number),
    queryFn: async () => (await supabase.from("purchase_request_edits" as never).select("*").eq("request_id", id).order("edited_at", { ascending: false })).data as unknown as
      { id: string; field: string; old_value: string | null; new_value: string | null; edited_by: string | null; edited_at: string }[] ?? [],
  });
  const rpcBuyerEdit = async (field: string, value: string | null) => {
    const { error } = await supabase.rpc("purchase_request_buyer_edit" as never, { _id: id, _field: field, _value: value ?? "" } as never);
    if (error) { toast.error(error.message); throw error; }
    await Promise.all([qc.invalidateQueries({ queryKey: ["sc-request", id] }), qc.invalidateQueries({ queryKey: ["sc-header-edits", id] }), qc.invalidateQueries({ queryKey: ["sc-rec", id] })]);
  };
  const buyerEdit = async (field: string, label: string, before: string | null, after: string | null) => {
    if ((before ?? "") === (after ?? "")) return;
    try {
      await rpcBuyerEdit(field, after);
      buyerHistory.push({ label: `${label}: ${after ?? "—"}`, undo: () => rpcBuyerEdit(field, before), redo: () => rpcBuyerEdit(field, after) });
    } catch { /* aviso já mostrado */ }
  };

  const [rows, setRows] = useState<Draft[]>([]);
  // Filtro por coluna (como no Excel) na tabela de itens da aba Solicitação.
  const [itemFilters, setItemFilters] = useState<ColumnFilters>({});
  const [itemSort, setItemSort] = useState<ColumnSort>(null);
  // Status que o Comprador pode escolher: sem APROVADO e RECUSADO (decisão do Aprovador); o atual sempre aparece.
  const buyerStatusOptions = (cur: string) => SC_ITEM_STATUSES.filter((s) => (s !== "APROVADO" && s !== "RECUSADO") || s === cur);
  type IRow = { x: Draft; i: number };
  const savedStatus = (x: Draft) => (x.id ? (items.data ?? []).find((it) => it.id === x.id) : undefined);
  // Item do TOTVS: o nº do item no TOTVS (0013 = 13); os demais, a posição na tabela.
  const itemNo = (x: Draft, i: number) => { const t = savedStatus(x)?.totvs_item; return t ? Number(t) : i + 1; };
  const itemCols: ColumnDef<IRow>[] = [
    { key: "item", label: "Item", values: ({ x, i }) => [String(itemNo(x, i))], sort: ({ x, i }) => itemNo(x, i) },
    { key: "qty", label: "Qtd", values: ({ x }) => [String(x.quantity ?? "")], sort: ({ x }) => num(x.quantity) },
    { key: "unit", label: "Un. medida", values: ({ x }) => [x.unit ?? ""] },
    { key: "desc", label: "Descrição", values: ({ x }) => [x.description ?? ""] },
    { key: "budget", label: "Verba (R$)", values: ({ x }) => [num(x.budget) != null ? brl(num(x.budget)) : ""], sort: ({ x }) => num(x.budget) },
    { key: "notes", label: "Observações", values: ({ x }) => [x.notes ?? ""] },
    { key: "work", label: "Centro de custo", values: ({ x }) => [workText(x)] },
    { key: "cc", label: "CC", values: ({ x }) => [x.cc || ccOf(x.work_id)] },
    { key: "photo", label: "Foto", values: ({ x }) => [x.photo_path ? "Com foto" : "Sem foto"] },
    { key: "status", label: "Status", values: ({ x }) => [savedStatus(x)?.status ?? ""] },
    { key: "order", label: "Pedido de compras AB5", values: ({ x }) => [savedStatus(x)?.order_number ?? ""] },
  ];
  // Centro de custo: do serviço escolhido; no item do TOTVS, o nome do CC no cadastro (ou "CC não cadastrado").
  function workText(x: Draft) {
    const sv = savedStatus(x);
    if (sv?.totvs_item && (x.work_id === RATEIO || !workName.get(x.work_id))) return sv.cc_code ? totvsCc.data?.get(sv.cc_code)?.label ?? "CC não cadastrado" : "—";
    return x.work_id === RATEIO ? "Rateio geral" : workName.get(x.work_id) ?? "";
  }
  const indexedRows: IRow[] = rows.map((x, i) => ({ x, i }));
  const shownRows = applyColumnFilters(indexedRows, itemCols, itemFilters, itemSort);
  const [total, setTotal] = useState("");
  // Desfazer/refazer (Ctrl+Z / Ctrl+Y): só o rascunho em edição na tela; nada vai ao banco até Salvar itens.
  const history = useEditHistory<Snap>(500);
  const snapRef = useRef<Snap>({ rows, total });
  snapRef.current = { rows, total };
  const apply = (next: Snap, label: string, key?: string) => {
    history.push(snapRef.current, label, key);
    snapRef.current = next;
    setRows(next.rows); setTotal(next.total); setDirty(true);
  };
  const restore = (snap: Snap | null) => {
    if (!snap) return;
    snapRef.current = snap;
    setRows(snap.rows); setTotal(snap.total); setDirty(true);
  };
  const undo = (steps = 1) => restore(history.undo(snapRef.current, steps));
  const redo = (steps = 1) => restore(history.redo(snapRef.current, steps));
  const [dirty, setDirty] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [removing, setRemoving] = useState<ScRow | null>(null);
  const navigate = useNavigate();
  const router = useRouter();
  // Validador (gestor ou substituto) valida ou devolve aqui mesmo, como na aba Validação.
  const [deciding, setDeciding] = useState<boolean | null>(null);
  const [decNotes, setDecNotes] = useState("");
  const decNotesRequired = !!r && valPerms.notesRequired(r);
  const decide = useMutation({
    mutationFn: async () => {
      await settleAuto();
      if (deciding) await saveItems(); // validador editou os itens: salva antes de validar
      const { error } = await supabase.rpc("purchase_request_decide", { _id: id, _approve: !!deciding, _notes: decNotes });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(deciding ? "Validada e enviada para o Comprador" : "Devolvida ao solicitante");
      setDeciding(null); setDecNotes("");
      qc.invalidateQueries({ queryKey: ["sc-request", id] }); qc.invalidateQueries({ queryKey: ["sc-requests"] }); qc.invalidateQueries({ queryKey: ["menu-badges"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useScRemove(() => { const wasDraft = removing?.stage === "rascunho"; setRemoving(null); if (wasDraft) navigate({ to: "/compras/solicitacoes" }); });
  useEffect(() => {
    if (!items.data || !r) return;
    // Com alterações ainda não gravadas (salvamento automático pendente), não troca o que está na tela.
    if (dirtyRef.current && editable) return;
    dbIds.current = new Set(items.data.map((i) => i.id));
    setRows(items.data.length ? items.data.map(toDraft) : editable ? [emptyDraft()] : []);
    setTotal(r.total_budget == null ? "" : String(r.total_budget).replace(".", ","));
    setDirty(false);
    history.clear(); // recarregou (salvou, enviou ou saiu da edição): começa um histórico novo
  }, [items.data, r?.id, r?.total_budget, editable]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (i: number, patch: Partial<Draft>) => {
    const fields = Object.keys(patch);
    const label = `${fields.map((f) => FIELD_LABEL[f] ?? f).filter((v, k, a) => a.indexOf(v) === k).join(", ")} (item ${i + 1})`;
    const cur = snapRef.current;
    apply({ ...cur, rows: cur.rows.map((x, j) => (j === i ? { ...x, ...patch } : x)) }, label, `row:${i}:${fields.join(",")}`);
  };
  const addRow = () => apply({ ...snapRef.current, rows: [...snapRef.current.rows, emptyDraft()] }, "Adicionar item");
  const removeRow = (i: number) => apply({ ...snapRef.current, rows: snapRef.current.rows.filter((_, j) => j !== i) }, `Tirar item ${i + 1}`);
  const setTotalField = (v: string) => apply({ ...snapRef.current, total: v }, "Verba total", "total");
  const importRows = (list: ScImportItem[]) => {
    const kept = snapRef.current.rows.filter((x) => !isBlank(x));
    apply({ ...snapRef.current, rows: [...kept, ...list.map((it) => ({ ...emptyDraft(), ...it }))] }, `Importar planilha (${list.length} itens)`);
  };
  // Atalhos na página inteira (também com o foco num campo); quadros abertos (cabeçalho, prévia, listas) ficam de fora.
  const keyRef = useRef({ undo, redo });
  keyRef.current = { undo, redo };
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const isUndo = k === "z" && !e.shiftKey;
      const isRedo = k === "y" || (k === "z" && e.shiftKey);
      if (!isUndo && !isRedo) return;
      const t = e.target as Element | null;
      if (t?.closest?.("[role=dialog], [role=alertdialog], [data-radix-popper-content-wrapper]")) return;
      e.preventDefault();
      if (isUndo) keyRef.current.undo(); else keyRef.current.redo();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editable]);
  const itemsTotal = rows.reduce((s, x) => s + (num(x.budget) ?? 0), 0);

  // Itens gravados no banco (para saber o que apagar sem depender da leitura, que fica velha entre salvamentos automáticos).
  const dbIds = useRef<Set<string>>(new Set());
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  /**
   * Grava itens e verba total. Manual (Enviar/Validar): confere tudo e recusa item incompleto.
   * Automático (enquanto digita, como o Office): grava só o que está completo e não mexe no item pela metade;
   * devolve o id dos itens novos para a tela (pela chave _k da linha).
   */
  const saveItems = async (opt?: { auto?: boolean; snap?: Snap }) => {
    const auto = !!opt?.auto;
    const src = opt?.snap ?? snapRef.current;
    const filled = src.rows.filter((x) => x.description.trim() || x.quantity.trim());
    if (!auto) for (const [i, x] of filled.entries()) {
      if (!x.description.trim()) throw new Error(`Item ${i + 1}: escreva a descrição.`);
      if (!(num(x.quantity)! > 0)) throw new Error(`Item ${i + 1}: informe a quantidade.`);
    }
    const complete = (x: Draft) => !!x.description.trim() && num(x.quantity)! > 0;
    // Mantém no banco: itens preenchidos (e, no automático, os pela metade que já existiam).
    const keep = new Set(filled.filter((x) => x.id).map((x) => x.id!));
    const remove = [...dbIds.current].filter((dbId) => !keep.has(dbId));
    if (remove.length) {
      const { error } = await supabase.from("purchase_request_items").delete().in("id", remove);
      if (error) throw error;
      for (const x of remove) dbIds.current.delete(x);
    }
    const inserted = new Map<string, string>();
    for (const [i, x] of filled.entries()) {
      if (auto && !complete(x)) continue;
      const payload = {
        request_id: id, item_no: i + 1, quantity: num(x.quantity)!, unit: x.unit.trim() || "UN", description: x.description.trim(),
        budget: num(x.budget), notes: x.notes.trim() || null, work_id: x.work_id === RATEIO ? null : x.work_id, cc_code: x.cc.trim() || null, photo_path: x.photo_path, quote_path: x.quote_path, link_url: x.link.trim() || null,
      };
      if (x.id) {
        const { error } = await supabase.from("purchase_request_items").update(payload).eq("id", x.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("purchase_request_items").insert(payload).select("id").single();
        if (error) throw error;
        dbIds.current.add(data.id);
        if (x._k) inserted.set(x._k, data.id);
      }
    }
    const { error } = await supabase.from("purchase_requests").update({ total_budget: num(src.total) }).eq("id", id);
    if (error) throw error;
    return inserted;
  };

  // Salvamento automático: 1,2 s depois da última alteração, um de cada vez (o seguinte espera o anterior).
  const [autoState, setAutoState] = useState<{ status: "idle" | "saving" | "saved" | "error"; at?: Date; msg?: string }>({ status: "idle" });
  const autoRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; running: Promise<void> | null; again: boolean }>({ timer: null, running: null, again: false });
  const runAuto = (): Promise<void> => {
    const a = autoRef.current;
    if (a.timer) { clearTimeout(a.timer); a.timer = null; }
    if (a.running) { a.again = true; return a.running; }
    const snap = snapRef.current;
    setAutoState({ status: "saving" });
    a.running = (async () => {
      try {
        const inserted = await saveItems({ auto: true, snap });
        // Nada mudou na tela durante a gravação = tudo salvo (snapRef troca a cada alteração).
        const unchanged = snapRef.current === snap;
        if (inserted.size) {
          const patched = { ...snapRef.current, rows: snapRef.current.rows.map((x) => (!x.id && x._k && inserted.has(x._k) ? { ...x, id: inserted.get(x._k)! } : x)) };
          snapRef.current = patched;
          setRows(patched.rows);
        }
        // Item pela metade (sem descrição ou quantidade) ainda não foi gravado: continua "não salvo".
        const pending = snap.rows.some((x) => (x.description.trim() || x.quantity.trim()) && !(x.description.trim() && num(x.quantity)! > 0));
        if (unchanged && !pending) setDirty(false);
        setAutoState(pending ? { status: "idle" } : { status: "saved", at: new Date() });
        qc.invalidateQueries({ queryKey: ["sc-requests"] });
      } catch (e) {
        setAutoState({ status: "error", msg: (e as Error).message });
      } finally {
        a.running = null;
        if (a.again) { a.again = false; void runAuto(); }
      }
    })();
    return a.running;
  };
  /** Espera o salvamento automático terminar (antes de Enviar/Validar gravarem do jeito completo). */
  const settleAuto = async () => {
    const a = autoRef.current;
    if (a.timer) { clearTimeout(a.timer); a.timer = null; }
    a.again = false;
    while (a.running) await a.running;
  };
  useEffect(() => {
    if (!editable || !dirty) return;
    const a = autoRef.current;
    if (a.timer) clearTimeout(a.timer);
    a.timer = setTimeout(() => { a.timer = null; void runAuto(); }, 1200);
  }, [rows, total, dirty, editable]); // eslint-disable-line react-hooks/exhaustive-deps
  // Saindo da página com alteração pendente: grava na hora; fechando a aba no meio da gravação, o navegador pergunta.
  const flushRef = useRef(() => {});
  flushRef.current = () => { if (dirtyRef.current && editable) void runAuto(); };
  useEffect(() => () => flushRef.current(), []);
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => { if (dirtyRef.current || autoRef.current.running) { flushRef.current(); e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["sc-items", id] }); qc.invalidateQueries({ queryKey: ["sc-request", id] }); qc.invalidateQueries({ queryKey: ["sc-requests"] }); };
  const save = useMutation({ mutationFn: async () => { await settleAuto(); await saveItems(); }, onSuccess: () => { toast.success("Itens salvos"); setDirty(false); dirtyRef.current = false; setAutoState({ status: "saved", at: new Date() }); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const send = useMutation({
    mutationFn: async () => {
      await settleAuto();
      const filled = rows.filter((x) => x.description.trim() || x.quantity.trim());
      if (r!.system !== "TOTVS" && budgetMissing(r!.nature, num(total), filled.map((x) => num(x.budget)))) throw new Error("Informe a verba de cada item ou a verba total (só a natureza PROGRAMADA dispensa).");
      await saveItems();
      const { data, error } = await supabase.rpc("purchase_request_send", { _id: id });
      if (error) throw error;
      return data;
    },
    onSuccess: (to) => { toast.success(to === "compras" ? "Enviada direto para o Comprador" : "Enviada para o validador"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const setItem = useMutation({
    mutationFn: async ({ item, status, order, date }: { item: string; status: string; order: string; date?: string }) => {
      const { error } = await supabase.rpc("purchase_item_set", { _item: item, _status: status, _order: order, ...(date ? { _date: date } : {}) });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      const prevItem = (items.data ?? []).find((it) => it.id === v.item);
      if (prevItem?.totvs_item && v.status === "CANCELADO" && prevItem.status !== "CANCELADO") {
        toast.warning(`Item ${Number(prevItem.totvs_item)} cancelado no Hub. Cancele também no TOTVS (SC ${r?.totvs_number ?? ""}), senão a próxima leitura continua trazendo o item.`, { duration: 10_000 });
      } else toast.success("Item atualizado");
      qc.invalidateQueries({ queryKey: ["sc-items", id] });
      // Procura o arquivo quando o nº muda ou ainda não há arquivo ligado.
      const prev = (items.data ?? []).find((it) => it.id === v.item);
      if (!v.date && v.order.trim() && (prev?.order_number !== v.order.trim() || !prev?.order_file_path)) findOrder.mutate(v.item);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // Pedido de compras: ao digitar o nº, o sistema procura o PDF na pasta 04 COMPRAS/02 PEDIDOS DE COMPRAS/<ano> do SharePoint.
  const linkOrder = useServerFn(linkPurchaseOrderFiles);
  // Uma procura por vez (scope), e cada uma já resolve todos os itens da SC que estão sem o arquivo.
  const findOrder = useMutation({
    scope: { id: `sc-orders-${id}` },
    mutationFn: (item: string) => linkOrder({ data: { request: id, items: [item] } }),
    onSuccess: (file) => {
      qc.invalidateQueries({ queryKey: ["sc-items", id] });
      if (file.missing.length) toast.warning(`Pedido ainda não está na pasta de pedidos de compras: ${file.missing.join(", ")}. O HUB continua procurando enquanto esta SC estiver aberta.`);
      if (file.found.length) toast.success(`Pedido encontrado: ${file.found.join(", ")}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // Procura sozinho ao abrir a SC e a cada minuto, enquanto houver item com pedido e sem o PDF (ele pode chegar à pasta depois do nº).
  const noFile = isBuyer ? (items.data ?? []).filter((i) => !i.totvs_item && orderFileMissing(i.order_number, i.order_file_path)).map((i) => `${i.id}:${i.order_number}`).join(",") : "";
  const autoFind = useQuery({
    queryKey: ["sc-order-files", id, noFile], enabled: !!noFile && !findOrder.isPending, refetchInterval: 60_000, retry: false, gcTime: 0,
    queryFn: async () => {
      const file = await linkOrder({ data: { request: id } });
      if (file.linked) {
        qc.invalidateQueries({ queryKey: ["sc-items", id] });
        toast.success(`Pedido encontrado: ${file.found.join(", ")}`);
      }
      return file;
    },
  });
  const finding = findOrder.isPending || autoFind.isFetching;
  const [orders, setOrders] = useState<Record<string, string>>({});
  // PDF do pedido: o app busca no SharePoint e mostra aqui (quem não tem acesso à pasta também vê); nada fica gravado.
  const getOrderPdf = useServerFn(fetchPurchaseOrderPdf);
  const [orderPdf, setOrderPdf] = useState<{ loading: boolean; name?: string; url?: string }>({ loading: false });
  const openOrder = async (item: string, index: number) => {
    setOrderPdf({ loading: true });
    const t = toast.loading("Buscando o pedido…");
    try {
      const f = await getOrderPdf({ data: { item, index } });
      const bin = Uint8Array.from(atob(f.base64), (ch) => ch.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bin], { type: "application/pdf" }));
      setOrderPdf({ loading: false, name: f.name, url });
      toast.dismiss(t);
    } catch (e) {
      setOrderPdf({ loading: false });
      toast.error((e as Error).message, { id: t });
    }
  };
  const closeOrderPdf = () => setOrderPdf((o) => { if (o.url) URL.revokeObjectURL(o.url); return { loading: false }; });

  const putFile = async (file: File) => {
    const path = `${id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
    const { error } = await supabase.storage.from("purchase-photos").upload(path, file);
    if (error) { toast.error(error.message); return null; }
    return path;
  };
  const upload = async (i: number, file: File) => {
    const path = await putFile(file);
    if (!path) return;
    change(i, { photo_path: path });
    toast.success("Foto anexada (salve os itens)");
  };

  // Cotação ou orçamento (foto ou PDF) da verba do item, ou da verba total (i = -1).
  const uploadQuote = async (i: number, file: File) => {
    const path = await putFile(file);
    if (!path) return;
    if (i < 0) {
      const { error } = await supabase.from("purchase_requests").update({ quote_path: path }).eq("id", id);
      if (error) { toast.error(error.message); return; }
      refresh();
      toast.success("Cotação anexada");
      return;
    }
    change(i, { quote_path: path });
    toast.success("Cotação anexada (salve os itens)");
  };
  // Miniaturas das fotos dos itens: um link assinado por foto do bucket (PDF e link externo ficam sem miniatura).
  const thumbPaths = useMemo(() => [...new Set(rows.map((x) => x.photo_path).filter((p): p is string => !!p && !/^https?:\/\//.test(p) && !/\.pdf($|\?)/i.test(p)))].sort(), [rows]);
  const thumbs = useQuery({
    queryKey: ["sc-thumbs", thumbPaths],
    enabled: thumbPaths.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => new Map(((await supabase.storage.from("purchase-photos").createSignedUrls(thumbPaths, 3600)).data ?? []).filter((d) => d.signedUrl).map((d) => [d.path ?? "", d.signedUrl])),
  });
  const thumbOf = (p: string | null) => !p ? null : /^https?:\/\//.test(p) && /\.(png|jpe?g|webp|gif)($|\?)/i.test(p) ? p : thumbs.data?.get(p) ?? null;
  // Print da SC do TOTVS: prévia (link assinado) e troca colando outro (grava no mesmo bucket/coluna).
  const printUrl = useQuery({
    queryKey: ["sc-print-url", r?.photo_path],
    enabled: !!r?.photo_path && !/^https?:\/\//.test(r?.photo_path ?? ""),
    staleTime: 5 * 60_000,
    queryFn: async () => (await supabase.storage.from("purchase-photos").createSignedUrl(r!.photo_path!, 120)).data?.signedUrl ?? null,
  });
  const savePrint = useMutation({
    mutationFn: async (file: File) => {
      const path = `totvs/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const up = await supabase.storage.from("purchase-photos").upload(path, file);
      if (up.error) throw up.error;
      const { error } = await supabase.from("purchase_requests").update({ photo_path: path }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Print da solicitação trocado"); qc.invalidateQueries({ queryKey: ["sc-request", id] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Foto abre num quadro na própria tela (não em outra aba).
  const [photoView, setPhotoView] = useState<{ url: string; pdf: boolean } | null>(null);
  const openPhoto = async (path: string) => {
    const pdf = /\.pdf($|\?)/i.test(path);
    if (/^https?:\/\//.test(path)) { setPhotoView({ url: path, pdf }); return; } // arquivo do SharePoint
    const { data, error } = await supabase.storage.from("purchase-photos").createSignedUrl(path, 60);
    if (error || !data) { toast.error(error?.message ?? "Foto indisponível"); return; }
    setPhotoView({ url: data.signedUrl, pdf });
  };

  if (req.isLoading) return <p className="text-sm text-muted-foreground">Carregando...</p>;
  if (!r) return <p className="text-sm text-muted-foreground">Solicitação não encontrada ou sem acesso.</p>;
  const dl = deadlineControl(r, todayISO());
  const cName = r.client_id ? clientName.get(r.client_id) ?? "—" : "—";
  // Cabeçalho em colunas, como o modelo FR-CPS-SC: quem/quando · o quê · para onde/quando entregar · andamento.
  const created = new Date(r.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const headCols: [string, React.ReactNode][][] = [
    [["Data da SC", brDate(r.request_date)], ["Horário", created], ["Requisitante", r.requester_name]],
    [
      ["Categoria", buyerCanEdit ? <InlineSelect key="c" value={r.category} options={SC_CATEGORIES} onChange={(v) => void buyerEdit("category", "Categoria", r.category, v)} /> : r.category ?? "—"],
      ["Natureza da compra", buyerCanEdit ? <InlineSelect key="n" value={r.nature} options={SC_NATURES} onChange={(v) => void buyerEdit("nature", "Natureza", r.nature, v)} /> : r.nature ?? "—"],
      ["Prioridade", buyerCanEdit
        ? <InlineSelect key="p" value={r.priority} options={SC_PRIORITIES.map((p) => p.value)} render={(v) => <Pill className={priorityClass(v)}>{v}</Pill>} onChange={(v) => void buyerEdit("priority", "Prioridade", r.priority, v)} />
        : r.priority ? <Pill key="p" className={priorityClass(r.priority)}>{r.priority}</Pill> : "—"],
    ],
    [["Cliente", cName], ["Prazo de entrega", brDate(r.due_date)], ["Local de entrega", deliveryLabel(r, cName)]],
    [
      ["Envio", r.sent_at ? new Date(r.sent_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "não enviado"],
      ["Controle de prazo", <Pill key="d" className={dl.cls}>{dl.label}</Pill>],
      ["Etapa / status", <span key="s" className="space-x-1">{STAGE_LABEL[r.stage as ScStage]} <Pill className={statusClass(r.status)}>{r.status}</Pill> <span className="text-xs text-muted-foreground">{brDate(r.status_at)}</span></span>],
    ],
  ];
  // Exportar a SC para conferência (PDF ou Excel), com a coluna "Conferência / observação" em branco. Todos os níveis.
  const exportSc = async (kind: "pdf" | "xlsx") => {
    const head: ScExportHeader = {
      title: `Solicitação de compra ${r.number}`,
      lines: [
        ["Requisitante", r.requester_name ?? "—"], ["Data da SC", brDate(r.request_date)], ["Cliente", cName],
        ["Categoria", r.category ?? "—"], ["Natureza", r.nature ?? "—"], ["Prioridade", r.priority ?? "—"],
        ["Prazo de entrega", brDate(r.due_date)], ["Local de entrega", deliveryLabel(r, cName)], ["Status", `${r.status} ${brDate(r.status_at)}`.trim()],
        ["Verba total", brl(r.total_budget)],
      ],
      justification: r.justification ?? "",
    };
    const out: ScExportRow[] = indexedRows.map(({ x, i }) => {
      const sv = savedStatus(x);
      return {
        item: String(itemNo(x, i)), qty: String(x.quantity ?? ""), unit: x.unit ?? "", description: x.description ?? "",
        budget: num(x.budget) != null ? brl(num(x.budget)) : "", notes: x.notes ?? "", work: workText(x), cc: x.cc || ccOf(x.work_id),
        status: sv?.status ?? "", statusAt: sv?.status_at ? brDate(sv.status_at) : "", order: sv?.order_number ?? "",
      };
    });
    try {
      const base = scExportFileBase(r.number);
      if (kind === "pdf") await exportScPdf(head, out, `${base}.pdf`);
      else await exportScXlsx(head, out, `${base}.xlsx`);
    } catch (e) { toast.error(`Não foi possível exportar: ${e instanceof Error ? e.message : String(e)}`); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* Volta para a tela de onde veio (Solicitações, Validação ou Comprador); aberta direto, vai para Solicitações. */}
        {pesquisa ? <BackToSearch to={SEARCH_HOME[fromParam ?? "solicitacoes"]} /> : <Button variant="ghost" size="sm" onClick={() => (router.history.canGoBack() ? router.history.back() : navigate({ to: "/compras/solicitacoes" }))}>
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Button>}
        <span className={`inline-block h-3 w-3 rounded-full ${statusDot(r.status)}`} title={r.status} aria-label={`Status: ${r.status}`} />
        <h1 className="font-display text-xl font-semibold uppercase">{r.number}</h1>
        {r.totvs_number && <Pill className="bg-muted text-foreground" title="Número da SC no TOTVS">TOTVS · SC {r.totvs_number}</Pill>}
        {r.totvs_waiting && <Pill className="bg-amber-200 text-amber-950 dark:bg-amber-900/60 dark:text-amber-100" title="O número ainda não apareceu na planilha do TOTVS; os itens entram sozinhos na próxima leitura em que aparecer">Aguardando TOTVS</Pill>}
        <div className="ml-auto flex gap-2">
          {isBuyer && <UndoRedoButtons undoLabels={buyerHistory.undoLabels} redoLabels={buyerHistory.redoLabels} onUndo={(n) => void buyerHistory.undo(n)} onRedo={(n) => void buyerHistory.redo(n)} />}
          {buyerCanEdit && <Button variant="outline" size="sm" onClick={() => setAttachOpen(true)}><Paperclip className="h-4 w-4" /> Cotações</Button>}
          {buyerCanEdit && !approverView && <Button variant="outline" size="sm" title="Devolver ao validador ou ao solicitante" onClick={() => setReturning(true)}><Undo2 className="h-4 w-4" /> Devolver</Button>}
          {canEdit && !editMode && <Button variant="outline" size="sm" onClick={() => setEditMode(true)}><Pencil className="h-4 w-4" /> Editar</Button>}
          {editable && <UndoRedoButtons undoLabels={history.undoLabels} redoLabels={history.redoLabels} onUndo={undo} onRedo={redo} />}
          {editable && <Button variant="outline" size="sm" onClick={() => setEditingHeader(true)}><Pencil className="h-4 w-4" /> Editar cabeçalho</Button>}
          {editable && <AutoSaveStatus state={autoState} dirty={dirty} onRetry={() => save.mutate()} />}
          {canSendDraft && <Button size="sm" disabled={send.isPending} onClick={() => send.mutate()}><Send className="h-4 w-4" /> Enviar</Button>}
          {isDraftOwner && <Button variant="ghost" size="sm" onClick={() => setRemoving(r)}><Trash2 className="h-4 w-4 text-destructive" /> Apagar</Button>}
          {canValidate && (
            <>
              <Button size="sm" onClick={() => setDeciding(true)}><Check className="h-4 w-4" /> Validar</Button>
              <Button variant="outline" size="sm" onClick={() => setDeciding(false)}><Undo2 className="h-4 w-4" /> Devolver</Button>
            </>
          )}
          {isRequesterWaiting && (
            <Button variant="outline" size="sm" disabled={!!openBy || recall.isPending} onClick={() => recall.mutate()}
              title={openBy ? "Bloqueada: aberta para o validador" : "Volta para você editar; depois envie de novo"}>
              <Undo2 className="h-4 w-4" /> Puxar de volta
            </Button>
          )}
          {r.requester_id === user?.id && (r.stage === "aprovacao" || r.stage === "compras") && !SC_DONE_STATUSES.includes(r.status) && <Button variant="outline" size="sm" onClick={() => setRemoving(r)}><Ban className="h-4 w-4" /> Cancelar SC</Button>}
        </div>
      </div>

      {isRequesterWaiting && openBy && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <b>Solicitação bloqueada</b>: está aberta para o Validador <b>{userName.get(openBy) ?? "—"}</b>. Você poderá puxar de volta quando ele fechar.
        </div>
      )}

      <div className="panel p-4">
        <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-border pb-2">
          <span className="text-sm font-semibold">Ab5 Indústria e Comércio LTDA</span>
          <span className="flex items-center gap-2">
            <span className="font-display text-sm">Solicitação de compras</span>
            {(r.stage === "compras" || !!r.totvs_number) && <EditHistory edits={headerEdits.data ?? []} userName={userName} />}
          </span>
        </div>
        <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-border">
          {headCols.map((col, i) => (
            <dl key={i} className="space-y-2 lg:pl-4 lg:first:pl-0">
              {col.map(([k, v]) => <div key={k}><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
          ))}
        </div>
        {r.system === "TOTVS" && (r.work_id || r.cc_code) && (
          <p className="mt-3 rounded-md bg-muted p-2 text-xs">
            <b>Centro de custo:</b> {r.work_id ? workName.get(r.work_id) ?? "—" : "Rateio geral do cliente"} · <b>CC:</b> <span className="font-mono">{r.cc_code || ccOf(r.work_id ?? RATEIO)}</span>
          </p>
        )}
        {r.justification && <p className="mt-3 rounded-md bg-muted p-2 text-xs"><b>Justificativa:</b> {r.justification}</p>}
        {r.notes && <p className="mt-3 rounded-md bg-muted p-2 text-xs"><b>Observações:</b> {r.notes}</p>}
        {r.return_notes && (r.stage === "rascunho" || (r.stage === "aprovacao" && r.return_notes.startsWith("Comprador (ao validador)"))) && <p className="mt-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive"><b>Devolvida</b> · {r.return_notes}</p>}
        {r.approver_notes && r.stage !== "rascunho" && <p className="mt-2 rounded-md bg-muted p-2 text-xs"><b>Validador:</b> {r.approver_notes}</p>}
        {r.system === "TOTVS" && canSendDraft && editMode ? (
          // Rascunho do TOTVS (ex.: devolvido): o print (opcional) só se troca colando.
          <div className="mt-3 max-w-xl space-y-1">
            <Label className="block">Print da solicitação (opcional)</Label>
            <PastePrint file={null} currentUrl={printUrl.data ?? null} disabled={savePrint.isPending} onPaste={(f) => savePrint.mutate(f)} />
          </div>
        ) : r.photo_path && <Button variant="outline" size="sm" className="mt-2" onClick={() => openPhoto(r.photo_path!)}><ImageIcon className="h-4 w-4" /> Print da SC do TOTVS</Button>}
        <p className="mt-2 text-xs text-muted-foreground"><b>Observadores:</b> {(r.observer_ids ?? []).map((u) => userName.get(u) ?? "…").join(", ") || "—"}</p>
        {r.buyer_notes && <p className="mt-2 rounded-md bg-muted p-2 text-xs"><b>Comprador:</b> {r.buyer_notes}</p>}
      </div>

      {showRecTab && !approverView && (
        <div className="inline-flex h-9 items-center rounded-lg bg-muted p-1 text-sm text-muted-foreground" role="tablist">
          {([["itens", "Solicitação"], ["recomendacao", "Recomendação de compras"]] as const).map(([v, l]) => (
            <button key={v} type="button" role="tab" aria-selected={scTab === v} onClick={() => setScTab(v)}
              className={`rounded-md px-3 py-1 transition-colors ${scTab === v ? "bg-background font-medium text-foreground shadow-sm" : "hover:text-foreground"}`}>{l}</button>
          ))}
        </div>
      )}
      {approverView ? (
        <RecommendationView requestId={id} mode="aprovacao" embedded isGestor={faIsGestor} />
      ) : showRecTab && scTab === "recomendacao" ? (
        <RecommendationView requestId={id} mode="comprador" embedded history={buyerHistory} />
      ) : (
      <>
      <ScrollTable className="panel">
        <Table className="text-sm">
          <TableHeader>
            <TableRow>
              {itemCols.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(indexedRows, itemCols, itemFilters, c.key)} filters={itemFilters} setFilters={setItemFilters} sort={itemSort} setSort={setItemSort} />)}
              {editable && <TableHead className="w-8" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {!rows.length && <TableRow><TableCell colSpan={12} className="text-center text-muted-foreground">Nenhum item.</TableCell></TableRow>}
            {rows.length > 0 && !shownRows.length && <TableRow><TableCell colSpan={12} className="text-center text-muted-foreground">Nenhum item com esses filtros.</TableCell></TableRow>}
            {shownRows.map(({ x, i }) => {
              const saved = x.id ? (items.data ?? []).find((it) => it.id === x.id) : undefined;
              // Item do TOTVS: qtd, unidade, descrição, observações, CC e pedido só mudam pelo TOTVS (cadeado).
              const tv = saved?.totvs_item ? saved : undefined;
              const ed = editable && !tv;
              const flag = tv?.totvs_flag;
              const ccLabel = tv?.cc_code ? totvsCc.data?.get(tv.cc_code)?.label : undefined;
              return (
                <TableRow key={x.id ?? `new-${i}`} className={flag === "alterado" ? "bg-yellow-100/70 dark:bg-yellow-900/30" : flag === "removido" ? "text-muted-foreground line-through" : undefined}
                  title={flag === "alterado" ? "Alterado no TOTVS" : flag === "removido" ? "Removido no TOTVS: o Comprador decide se cancela o item" : undefined}>
                  <TableCell className="whitespace-nowrap">
                    {itemNo(x, i)}
                    {tv && <span className="ml-1 inline-flex items-center gap-0.5 align-middle" title={`Vem do TOTVS${tv.totvs_product ? ` · código ${tv.totvs_product}` : ""}${tv.totvs_issued_on ? ` · lançado em ${brDate(tv.totvs_issued_on)}` : ""}${tv.totvs_requester ? ` · ${tv.totvs_requester}` : ""}`}><TotvsLock /></span>}
                    {flag === "novo" && <Pill className="ml-1 bg-primary text-primary-foreground no-underline">novo</Pill>}
                    {flag === "alterado" && <Pill className="ml-1 bg-yellow-300 text-yellow-950">alterado no TOTVS</Pill>}
                    {flag === "removido" && <Pill className="ml-1 bg-zinc-800 text-white">removido no TOTVS</Pill>}
                    {tv?.totvs_product && <span className="block font-mono text-[11px] text-muted-foreground no-underline">{tv.totvs_product}</span>}
                  </TableCell>
                  <TableCell>{ed ? <Input className="h-8 min-w-14 text-sm" inputMode="decimal" value={x.quantity} onChange={(e) => change(i, { quantity: e.target.value })} /> : x.quantity}</TableCell>
                  <TableCell>
                    {ed ? (
                      <>
                        <Input className="h-8 min-w-20 text-sm" list="sc-units" value={x.unit} onChange={(e) => change(i, { unit: e.target.value.toUpperCase() })} />
                        <datalist id="sc-units">{SC_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
                      </>
                    ) : x.unit}
                  </TableCell>
                  <TableCell>{ed
                    // A descrição quebra em várias linhas e a caixa cresce com o texto.
                    ? <Textarea rows={1} className="min-h-8 resize-none py-1.5 text-sm [field-sizing:content]" value={x.description} onChange={(e) => change(i, { description: e.target.value })} />
                    : <span className="whitespace-pre-wrap break-words">{x.description}</span>}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {editable ? <Input className="h-8 min-w-24 text-sm" inputMode="decimal" placeholder="0,00" value={x.budget} onChange={(e) => change(i, { budget: e.target.value })} /> : <span className="whitespace-nowrap">{brl(num(x.budget))}</span>}
                      {x.quote_path && !editable && <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="Ver cotação/orçamento" onClick={() => openPhoto(x.quote_path!)}><FileText className="h-4 w-4 text-primary" /></Button>}
                      {editable && (
                        <AttachMenu path={x.quote_path} accept="image/*,application/pdf" icon={Paperclip} what="cotação ou orçamento (foto ou PDF)"
                          onView={() => openPhoto(x.quote_path!)} onPick={(f) => void uploadQuote(i, f)} onRemove={() => change(i, { quote_path: null })} />
                      )}
                      <ItemLink value={x.link} editable={editable} onChange={(v) => change(i, { link: v })} />
                    </div>
                  </TableCell>
                  <TableCell>{ed
                    ? <Textarea rows={1} className="min-h-8 resize-none py-1.5 text-sm [field-sizing:content]" value={x.notes} onChange={(e) => change(i, { notes: e.target.value })} />
                    : <span className="whitespace-pre-wrap break-words">{x.notes || "—"}</span>}</TableCell>
                  <TableCell>
                    {tv ? (
                      tv.cc_code && !ccLabel && !tv.work_id ? <span className="font-medium text-destructive">CC não cadastrado</span> : workText(x) || "—"
                    ) : editable ? (
                      <SearchSelect className="h-8" value={x.work_id} onChange={(v) => change(i, { work_id: v, cc: "" })} searchPlaceholder="Digite o pedido, serviço ou CC"
                        options={[{ value: RATEIO, label: "Rateio geral do cliente" },
                          ...(works.data ?? []).filter((w) => w.active || w.id === x.work_id).map((w) => ({ value: w.id, label: workLabel(w), hint: [w.order_number, ccOf(w.id)].filter((v) => v && v !== "—").join(" ") }))]} />
                    ) : x.work_id === RATEIO ? "Rateio geral" : workName.get(x.work_id) ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono">
                    {ed ? (
                      <Input className="h-8 w-28 font-mono" value={x.cc} placeholder={ccOf(x.work_id)} title="CC automático; digite para trocar"
                        onChange={(e) => change(i, { cc: e.target.value.replace(/[^\w]/g, "") })} />
                    ) : x.cc || ccOf(x.work_id)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {x.photo_path && thumbOf(x.photo_path) &&
                        <button type="button" className="h-12 w-12 shrink-0 overflow-hidden rounded border hover:ring-2 hover:ring-primary" title="Ver foto" aria-label={`Ver foto do item ${i + 1}`} onClick={() => openPhoto(x.photo_path!)}>
                          <img src={thumbOf(x.photo_path)!} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </button>}
                      {x.photo_path && !thumbOf(x.photo_path) && !editable && <Button variant="ghost" size="icon" className="h-7 w-7" title="Ver foto" onClick={() => openPhoto(x.photo_path!)}><ImageIcon className="h-4 w-4" /></Button>}
                      {editable && (
                        <AttachMenu path={x.photo_path} accept="image/*" icon={Camera} what="foto"
                          onView={() => openPhoto(x.photo_path!)} onPick={(f) => void upload(i, f)} onRemove={() => change(i, { photo_path: null })} />
                      )}
                      {!x.photo_path && !editable && <span className="text-muted-foreground">—</span>}
                    </div>
                  </TableCell>
                  <TableCell>
                    {isBuyer && saved ? (
                      <div className="space-y-1">
                        <Select value={saved.status} onValueChange={(v) => setItem.mutate({ item: saved.id, status: v, order: orders[saved.id] ?? saved.order_number ?? "" })}>
                          <SelectTrigger className={`h-8 w-44 ${itemStatusClass(saved.status)}`}><SelectValue /></SelectTrigger>
                          <SelectContent>{buyerStatusOptions(saved.status).map((s) => (
                            // APROVADO/RECUSADO vêm só do Aprovador (aparecem apenas como o status atual); COMPRADO só a partir de APROVADO
                            // (quem tem "compra direta" marca COMPRADO de qualquer status).
                            <SelectItem key={s} value={s} disabled={s !== saved.status && s === "COMPRADO" && saved.status !== "APROVADO" && !directBuy}>
                              <Pill className={itemStatusClass(s)}>{s}</Pill></SelectItem>))}</SelectContent>
                        </Select>
                        {/* Data real do status (pode ter acontecido em outro dia). */}
                        <Input type="date" className="h-7 w-44 text-xs" aria-label="Data do status" title="Data real do status"
                          value={saved.status_at ?? ""}
                          onChange={(e) => e.target.value && setItem.mutate({ item: saved.id, status: saved.status, order: orders[saved.id] ?? saved.order_number ?? "", date: e.target.value })} />
                      </div>
                    ) : (
                      <span className="whitespace-nowrap">
                        {saved?.status || r.stage !== "rascunho"
                          ? <Pill className={itemStatusClass(saved?.status ?? "SOLICITAÇÃO ENVIADA")}>{saved?.status ?? "SOLICITAÇÃO ENVIADA"}</Pill>
                          : "—"}
                        {saved?.status_at && <span className="block text-[11px] text-muted-foreground">{brDate(saved.status_at)}</span>}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {tv ? (
                      // Pedido do item do TOTVS: vem só da planilha (com o item do pedido).
                      <span className="whitespace-nowrap">{tv.order_number ? `${tv.order_number}${tv.totvs_order_item ? ` / ${tv.totvs_order_item}` : ""}` : "—"}</span>
                    ) : isBuyer && saved ? (
                      // A aprovação libera o primeiro pedido; um pedido já salvo continua editável.
                      <Input className="h-8" value={orders[saved.id] ?? saved.order_number ?? ""} onChange={(e) => setOrders((o) => ({ ...o, [saved.id]: e.target.value }))}
                        disabled={!canEditPurchaseOrder(saved.status, saved.order_number)} title={!canEditPurchaseOrder(saved.status, saved.order_number) ? "O pedido de compras só pode ser lançado com o item COMPRADO" : undefined}
                        onBlur={() => { const v = orders[saved.id]; if (v !== undefined && v !== (saved.order_number ?? "")) setItem.mutate({ item: saved.id, status: saved.status, order: v }); }} />
                    ) : saved?.order_number ?? "—"}
                    {saved && (saved.order_file_path || (isBuyer && saved.order_number)) && (
                      <div className="mt-1 flex items-center gap-1">
                        {(() => {
                          const files = orderFilePaths(saved.order_file_path);
                          const many = splitOrders(saved.order_number).length > 1 || files.length > 1;
                          return files.map((url, k) => url && (
                            <Button key={k} variant="ghost" size="sm" className="h-7 px-2" title={`Abrir o pedido de compras ${splitOrders(saved.order_number)[k] ?? ""}`} disabled={orderPdf.loading} onClick={() => void openOrder(saved.id, k)}>
                              <FileText className="h-4 w-4 text-primary" /> {many ? `Pedido ${k + 1}` : "Pedido"}
                            </Button>
                          ));
                        })()}
                        {isBuyer && saved.order_number && (
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={finding} title="Procurar de novo na pasta de pedidos de compras"
                            onClick={() => findOrder.mutate(saved.id)}>
                            <RefreshCw className={`h-3.5 w-3.5 ${finding && (findOrder.isPending || !saved.order_file_path) ? "animate-spin" : ""}`} /> {saved.order_file_path ? "" : finding ? "Procurando..." : "Procurar"}
                          </Button>
                        )}
                      </div>
                    )}
                  </TableCell>
                  {editable && (
                    <TableCell>
                      {!tv && (
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Tirar item" onClick={() => removeRow(i)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={4} className="text-right">Verba dos itens</TableCell>
              <TableCell className="tabular-nums">{brl(itemsTotal)}</TableCell>
              <TableCell colSpan={editable ? 7 : 6} />
            </TableRow>
          </TableFooter>
        </Table>
      </ScrollTable>

      <div className="flex flex-wrap items-end gap-4">
        {editable && <Button variant="outline" size="sm" onClick={addRow}><Plus className="h-4 w-4" /> Adicionar item</Button>}
        {editable && (
          <ScImportButtons works={(works.data ?? []).filter((w) => w.active)} workLabel={(wid) => workName.get(wid) ?? "—"} onImport={importRows} />
        )}
        <div className="space-y-1">
          <Label htmlFor="sc-total" className="text-xs">Verba (R$) total</Label>
          {editable
            ? <Input id="sc-total" className="w-44" inputMode="decimal" placeholder="0,00" value={total} onChange={(e) => setTotalField(e.target.value)} />
            : <p className="text-sm font-medium">{brl(r.total_budget)}</p>}
        </div>
        <div className="flex items-center gap-1">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" title="Baixar a SC com uma coluna para conferir o recebimento"><Download className="h-4 w-4" /> Exportar</Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-1" align="start">
              <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => void exportSc("pdf")}><FileText className="h-4 w-4" /> PDF para conferência</Button>
              <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => void exportSc("xlsx")}><FileText className="h-4 w-4" /> Planilha (Excel)</Button>
            </PopoverContent>
          </Popover>
          {r.quote_path && <Button variant="outline" size="sm" onClick={() => openPhoto(r.quote_path!)}><FileText className="h-4 w-4" /> Cotação/Orçamento</Button>}
          {editable && (
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input px-3 text-sm hover:bg-accent" title="Foto ou PDF">
              <Paperclip className="h-4 w-4" /> {r.quote_path ? "Trocar Cotação/Orçamento" : "Cotação/Orçamento"}
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadQuote(-1, f); e.target.value = ""; }} />
            </label>
          )}
        </div>
        {editable && (
          <p className="text-xs text-muted-foreground">
            {(r.nature ?? "").toUpperCase() === "PROGRAMADA" ? "Natureza PROGRAMADA: a verba não é obrigatória." : "Obrigatório: a verba de cada item ou a verba total."}
          </p>
        )}
      </div>

      </>
      )}
      <ReturnScDialog sc={returning && r ? { id: r.id, number: r.number } : null} onClose={() => setReturning(false)} onDone={() => navigate({ to: "/compras/comprador" })} />
      {attachOpen && <QuotesAttachDialog row={r} onClose={() => setAttachOpen(false)} onDone={() => { setScTab("recomendacao"); void qc.invalidateQueries({ queryKey: ["sc-rec", id] }); }} />}

      <Dialog open={deciding !== null} onOpenChange={(o) => { if (!o) { setDeciding(null); setDecNotes(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deciding ? "Validar solicitação" : "Devolver ao solicitante"}</DialogTitle>
            <DialogDescription>{r.number}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="dec-notes">{deciding ? (decNotesRequired ? "Observação (obrigatória)" : "Observação (opcional)") : "Motivo da devolução"}</Label>
            {deciding && decNotesRequired && <p className="text-xs text-muted-foreground">Você não é gestor desta obra: explique por que está validando.</p>}
            <Textarea id="dec-notes" rows={3} value={decNotes} onChange={(e) => setDecNotes(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeciding(null)}>Cancelar</Button>
            <Button disabled={decide.isPending || ((!deciding || decNotesRequired) && !decNotes.trim())} onClick={() => decide.mutate()}>{deciding ? "Validar" : "Devolver"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ScHeaderDialog open={editingHeader} onOpenChange={setEditingHeader} editing={r} />
      <ScRemoveDialog row={removing} onClose={() => setRemoving(null)} pending={remove.isPending} onConfirm={(x) => remove.mutate(x)} />
      <Dialog open={!!orderPdf.url} onOpenChange={(o) => !o && closeOrderPdf()}>
        <DialogContent className="flex h-[92vh] w-[96vw] max-w-[96vw] flex-col">
          <DialogHeader><DialogTitle className="truncate pr-8">{orderPdf.name ?? "Pedido de compras"}</DialogTitle></DialogHeader>
          {orderPdf.url && <iframe title="Pedido de compras" src={orderPdf.url} className="min-h-0 w-full flex-1 rounded border" />}
          <div className="flex justify-end gap-2">
            {orderPdf.url && <Button asChild variant="outline"><a href={orderPdf.url} download={orderPdf.name ?? "pedido.pdf"}><Download className="h-4 w-4" /> Baixar</a></Button>}
            <Button onClick={closeOrderPdf}>Fechar</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!photoView} onOpenChange={(o) => !o && setPhotoView(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader><DialogTitle>Foto</DialogTitle><DialogDescription className="sr-only">Foto anexada à solicitação</DialogDescription></DialogHeader>
          {photoView && (photoView.pdf
            ? <iframe title="Arquivo" src={photoView.url} className="h-[75vh] w-full rounded-md border" />
            : <img src={photoView.url} alt="Foto da solicitação" className="mx-auto max-h-[75vh] w-auto rounded-md object-contain" />)}
          <DialogFooter>
            {photoView && <Button variant="outline" asChild><a href={photoView.url} target="_blank" rel="noopener noreferrer"><Download className="h-4 w-4" /> Abrir em outra aba</a></Button>}
            <Button onClick={() => setPhotoView(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Link de referência do produto (ex.: anúncio): ícone ao lado do clipe; editando abre um campo, senão abre o link. */
/** Clipe/câmera do item: sem arquivo abre a escolha; com arquivo abre um quadro com Visualizar, Trocar e Remover (como no Excel). */
function AttachMenu({ path, accept, icon: Icon, what, onView, onPick, onRemove }: {
  path: string | null; accept: string; icon: typeof Paperclip; what: string;
  onView: () => void; onPick: (f: File) => void; onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pick = () => { setOpen(false); input.current?.click(); };
  const file = <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />;
  if (!path) {
    return (
      <button type="button" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-accent" title={`Anexar ${what}`} onClick={pick}>
        <Icon className="h-4 w-4 text-muted-foreground" />{file}
      </button>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-accent" title={`${what[0]!.toUpperCase()}${what.slice(1)} anexada`}>
          <Icon className="h-4 w-4 text-primary" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-44 p-1" align="start">
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => { setOpen(false); onView(); }}><Eye className="h-4 w-4" /> Visualizar</Button>
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={pick}><RefreshCw className="h-4 w-4" /> Trocar</Button>
        <Button variant="ghost" size="sm" className="w-full justify-start text-destructive" onClick={() => { setOpen(false); onRemove(); }}><Trash2 className="h-4 w-4" /> Remover</Button>
      </PopoverContent>
      {file}
    </Popover>
  );
}

/** Links de referência do item: vários, guardados no mesmo campo (um por linha). */
const splitLinks = (v: string) => v.split(/[\n\s]+/).map((x) => x.trim()).filter(Boolean);
const linkHref = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);
const linkLabel = (v: string) => { try { return new URL(linkHref(v)).hostname.replace(/^www\./, ""); } catch { return v; } };

function ItemLink({ value, editable, onChange }: { value: string; editable: boolean; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<string[]>([]);
  const links = splitLinks(value);
  const count = links.length;
  const icon = (
    <span className="relative inline-flex">
      <Link2 className={`h-4 w-4 ${count ? "text-primary" : "text-muted-foreground"}`} />
      {count > 1 && <span className="absolute -right-2 -top-1.5 rounded-full bg-primary px-1 text-[9px] leading-tight text-primary-foreground">{count}</span>}
    </span>
  );
  if (!editable && !count) return null;
  if (!editable && count === 1) {
    return (
      <a href={linkHref(links[0]!)} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-accent" title={`Abrir link de referência: ${links[0]}`}>
        {icon}
      </a>
    );
  }
  const save = () => { onChange(drafts.map((d) => d.trim()).filter(Boolean).join("\n")); setOpen(false); };
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setDrafts(count ? [...links] : [""]); }}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-accent"
          title={count ? `Links de referência (${count}):\n${links.join("\n")}` : "Incluir links de referência do produto"}>
          {icon}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-96 space-y-2" align="start">
        <Label>Links de referência do produto</Label>
        {!editable ? (
          <ul className="space-y-1 text-sm">
            {links.map((l, i) => (
              <li key={i} className="truncate"><a href={linkHref(l)} target="_blank" rel="noopener noreferrer" className="text-primary underline" title={l}>{linkLabel(l)}</a></li>
            ))}
          </ul>
        ) : (
          <>
            {drafts.map((d, i) => (
              <div key={i} className="flex items-center gap-1">
                <Input autoFocus={i === drafts.length - 1} placeholder="https://…" value={d}
                  onChange={(e) => setDrafts((ds) => ds.map((x, j) => (j === i ? e.target.value : x)))}
                  onPaste={(e) => {
                    const parts = splitLinks(e.clipboardData.getData("text"));
                    if (parts.length > 1) { e.preventDefault(); setDrafts((ds) => { const next = [...ds.slice(0, i), ...parts, ...ds.slice(i + 1)].filter((x) => x.trim()); return next.length ? next : [""]; }); }
                  }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (d.trim()) setDrafts((ds) => [...ds, ""]); else save(); } }} />
                {d.trim() && <a href={linkHref(d.trim())} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-accent" title="Abrir"><Eye className="h-4 w-4" /></a>}
                <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" title="Remover este link"
                  onClick={() => setDrafts((ds) => (ds.length > 1 ? ds.filter((_, j) => j !== i) : [""]))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <div className="flex justify-between gap-2">
              <Button size="sm" variant="outline" onClick={() => setDrafts((ds) => [...ds, ""])}><Plus className="h-4 w-4" /> Adicionar link</Button>
              <Button size="sm" onClick={save}>OK</Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Campo do cabeçalho que o comprador edita na hora (grava pela função com histórico). */
function InlineSelect({ value, options, onChange, render }: { value: string | null; options: readonly string[]; onChange: (v: string) => void; render?: (v: string) => React.ReactNode }) {
  return (
    <Select value={value ?? ""} onValueChange={(v) => { if (v !== value) onChange(v); }}>
      <SelectTrigger className="h-7 w-full max-w-60 text-xs"><SelectValue placeholder="—">{value ? (render ? render(value) : value) : "—"}</SelectValue></SelectTrigger>
      <SelectContent className="max-h-72">{options.map((o) => <SelectItem key={o} value={o}>{render ? render(o) : o}</SelectItem>)}</SelectContent>
    </Select>
  );
}

const EDIT_FIELD: Record<string, string> = { category: "Categoria", nature: "Natureza da compra", priority: "Prioridade", due_date: "Prazo de entrega" };
/** Reloginho do cabeçalho: histórico das edições feitas pelo comprador. */
function EditHistory({ edits, userName }: { edits: { id: string; field: string; old_value: string | null; new_value: string | null; edited_by: string | null; edited_at: string }[]; userName: Map<string, string> }) {
  const fmt = (f: string, v: string | null) => (v == null ? "—" : f === "due_date" ? brDate(v) : v);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="relative inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-muted" title="Histórico de edições do cabeçalho" aria-label="Histórico de edições">
          <History className="h-4 w-4 text-muted-foreground" />
          {edits.length > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[9px] leading-tight text-primary-foreground">{edits.length}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="border-b border-border px-3 py-2 text-sm font-medium">Histórico de edições</div>
        <div className="max-h-80 overflow-y-auto p-2 text-xs">
          {!edits.length && <p className="p-2 text-muted-foreground">Nenhuma edição.</p>}
          {edits.map((e) => (
            <div key={e.id} className="border-b border-border/60 px-1 py-1.5 last:border-0">
              <div className="flex justify-between gap-2 text-muted-foreground">
                <span>{new Date(e.edited_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
                <span className="truncate">{e.edited_by ? userName.get(e.edited_by) ?? "—" : e.field.startsWith("Planilha TOTVS") ? "Planilha TOTVS" : "—"}</span>
              </div>
              {e.field.startsWith("Planilha TOTVS")
                ? <div><b>{e.field.replace(/^Planilha TOTVS · ?/, "") || "SC"}:</b> {e.old_value && <><span className="line-through opacity-60">{e.old_value}</span> → </>}<span className="font-medium">{e.new_value}</span></div>
                : <div><b>{EDIT_FIELD[e.field] ?? e.field}:</b> <span className="line-through opacity-60">{fmt(e.field, e.old_value)}</span> → <span className="font-medium">{fmt(e.field, e.new_value)}</span></div>}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Situação do salvamento automático dos itens (como o Office): Salvando… / Salvo às hh:mm / erro com Tentar de novo. */
function AutoSaveStatus({ state, dirty, onRetry }: { state: { status: "idle" | "saving" | "saved" | "error"; at?: Date; msg?: string }; dirty: boolean; onRetry: () => void }) {
  const hm = (d?: Date) => (d ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
  if (state.status === "error") {
    return (
      <span className="flex items-center gap-2 text-xs text-destructive" title={state.msg}>
        Não salvo{state.msg ? `: ${state.msg}` : ""}
        <Button variant="outline" size="sm" className="h-7" onClick={onRetry}><Save className="h-3.5 w-3.5" /> Tentar de novo</Button>
      </span>
    );
  }
  const text = state.status === "saving" ? "Salvando…" : dirty ? "Item incompleto ou alteração ainda não salva" : state.status === "saved" ? `Salvo às ${hm(state.at)}` : "Salvamento automático ligado";
  return (
    <span className="flex items-center gap-1.5 self-center text-xs text-muted-foreground" aria-live="polite">
      {state.status === "saving" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{text}
    </span>
  );
}
