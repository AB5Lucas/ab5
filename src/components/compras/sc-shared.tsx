import { ScrollTable } from "@/components/compras/scroll-table";
import { PIN_VARS, usePinnedColumns } from "@/components/compras/pinned-columns";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { useCurrentUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect } from "@/components/search-select";
import { Download, Lock, Send, X } from "lucide-react";
import { PastePrint } from "@/components/compras/paste-print";
import { TotvsLookupField, type TotvsLookup } from "@/components/compras/totvs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import {
  FIXED_OBSERVERS, SC_CATEGORIES, SC_NATURES, SC_PRIORITIES, SC_STATUSES, SC_SYSTEMS, STAGE_LABEL, brDate, deadlineControl, deliveryLabel,
  priorityClass, statusClass, statusDot, type ScStage,
} from "@/lib/purchase-requests";
import { SC_PINNED, type ScColumnPrefs } from "@/lib/sc-columns";
import { packFilters, saveSearchView, searchView, unpackFilters, type SearchScreen } from "@/components/compras/sc-search-store";
import { FoundItems } from "@/components/compras/sc-search";
import type { ScFound } from "@/lib/sc-search";
import type { Tables } from "@/integrations/supabase/types";

export type ScRow = Tables<"purchase_requests">;
export const todayISO = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

export function useClientsList() {
  return useQuery({
    queryKey: ["sc-clients"],
    staleTime: 10 * 60_000,
    queryFn: async () => (await supabase.from("clients").select("id, name").order("name")).data ?? [],
  });
}

/** SCs visíveis ao usuário (a RLS decide: as próprias, as que ele aprova, as de Compras para o comprador). */
export function useScRequests(key: string, filter: (q: any) => any) {
  return useQuery({
    queryKey: ["sc-requests", key],
    queryFn: () => fetchAll<ScRow>((a, b) => filter(supabase.from("purchase_requests").select("*")).order("created_at", { ascending: false }).range(a, b)),
  });
}

export function Pill({ children, className, title }: { children: ReactNode; className?: string; title?: string | undefined }) {
  return <span title={title} className={cn("inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium", className)}>{children}</span>;
}

/** Filtro de status como a coluna AA da planilha (com "Todos"). */
export function StatusFilter({ value, onChange, counts, exclude = [] }: { value: string; onChange: (v: string) => void; counts: Map<string, number>; exclude?: string[] }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">Status</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-80">
          <SelectItem value="all">Todos ({[...counts.values()].reduce((s, n) => s + n, 0)})</SelectItem>
          {SC_STATUSES.filter((s) => !exclude.includes(s.value)).map((s) => <SelectItem key={s.value} value={s.value}>{s.value} ({counts.get(s.value) ?? 0})</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Tabela de controle (mesmas colunas da aba CONTROLE DE SC que o sistema usa); cada título filtra/ordena como no Excel. */
export type ScExtraCol = ColumnDef<ScRow> & { cell: (r: ScRow) => ReactNode; className?: string };
export function ScTable({ rows, clientName, actions, showRequester = true, extraCols = [], endActions, linkFrom, layout, found, stateKey }: {
  /** Resultado da pesquisa: itens que corresponderam abaixo do número, e a SC aberta com "Voltar para a pesquisa". */
  found?: Map<string, ScFound<ScRow>>;
  /** Guarda filtros de coluna, ordenação e rolagem da pesquisa desta tela. */
  stateKey?: SearchScreen;
  /** Colunas na ordem escolhida (botão Colunas), fixas até Ações, com Criada/Enviada juntas, status em até duas linhas e o tipo ao lado do número. */
  layout?: ScColumnPrefs;
  /** Origem passada ao abrir a SC (ex.: "comprador"). */
  linkFrom?: "solicitacoes" | "validacao" | "comprador" | "aprovador";
  rows: ScRow[]; clientName: Map<string, string>; actions?: (r: ScRow) => ReactNode; showRequester?: boolean;
  /** Colunas a mais depois do Status (ex.: melhor escolha × verba na Recomendação). */
  extraCols?: ScExtraCol[];
  /** Botões no fim da linha (ex.: clipe das cotações no Comprador). */
  endActions?: (r: ScRow) => ReactNode;
}) {
  const today = todayISO();
  const [filters, setF] = useState<ColumnFilters>(() => (stateKey ? unpackFilters(searchView(stateKey).filters) : {}));
  const [sort, setS] = useState<ColumnSort>(() => (stateKey ? searchView(stateKey).sort ?? null : null));
  const setFilters = (f: ColumnFilters) => { setF(f); if (stateKey) saveSearchView(stateKey, { filters: packFilters(f) }); };
  const setSort = (v: ColumnSort) => { setS(v); if (stateKey) saveSearchView(stateKey, { sort: v }); };
  const cli = (r: ScRow) => (r.client_id ? clientName.get(r.client_id) ?? "" : "");
  type Col = ColumnDef<ScRow> & { cell: (r: ScRow, dl: ReturnType<typeof deadlineControl>) => ReactNode; className?: string };
  const cols: Col[] = [
    // O nº da SC do TOTVS também entra na busca do filtro ("TOTVS 000037").
    { key: "number", label: "Nº da solicitação", values: (r) => [r.number, ...(r.totvs_number && !r.number.endsWith(r.totvs_number) ? [`TOTVS ${r.totvs_number}`] : [])], sort: (r) => r.number, className: "whitespace-nowrap font-medium",
      cell: (r) => <>
        <span className={cn("mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle", statusDot(r.status))} title={r.status} aria-label={`Status: ${r.status}`} />
        <Link to="/compras/solicitacoes/$id" params={{ id: r.id }} search={found ? { from: linkFrom === "aprovador" && !r.fa_state ? "solicitacoes" : linkFrom ?? "solicitacoes", pesquisa: true } : linkFrom ? { from: linkFrom } : {}} className="text-primary hover:underline">{r.number}</Link>
        {r.totvs_number && !r.number.endsWith(r.totvs_number) && <span className="block text-[11px] font-normal text-muted-foreground">TOTVS · SC {r.totvs_number}</span>}
        {r.totvs_waiting && <span className="block text-[11px] font-normal text-amber-700 dark:text-amber-300">Aguardando TOTVS</span>}
        {found && <FoundItems found={found.get(r.id)} />}
      </> },
    { key: "date", label: "Data", values: (r) => [brDate(r.request_date)], sort: (r) => r.request_date, cell: (r) => brDate(r.request_date) },
    { key: "status", label: "Status", values: (r) => [r.status], className: "whitespace-nowrap",
      cell: (r) => <Pill className={statusClass(r.status)}>{r.status}</Pill> },
    ...extraCols.map((c) => ({ ...c, cell: (r: ScRow) => c.cell(r) }) as Col),
    ...(showRequester ? [{ key: "requester", label: "Solicitante", values: (r: ScRow) => [r.requester_name], className: "whitespace-nowrap", cell: (r: ScRow) => r.requester_name } as Col] : []),
    { key: "system", label: "Tipo", values: (r) => [r.system], cell: (r) => r.system },
    { key: "category", label: "Categoria", values: (r) => [r.category ?? ""], cell: (r) => r.category ?? "—" },
    { key: "nature", label: "Natureza", values: (r) => [r.nature ?? ""], cell: (r) => r.nature ?? "—" },
    { key: "priority", label: "Prioridade", values: (r) => [r.priority ?? ""], cell: (r) => (r.priority ? <Pill className={priorityClass(r.priority)}>{r.priority}</Pill> : "—") },
    { key: "client", label: "Cliente", values: (r) => [cli(r)], cell: (r) => cli(r) || "—" },
    { key: "due", label: "Prazo", values: (r) => [brDate(r.due_date)], sort: (r) => r.due_date, cell: (r) => brDate(r.due_date) },
    { key: "delivery", label: "Local de entrega", values: (r) => [deliveryLabel(r, cli(r) || null)], cell: (r) => deliveryLabel(r, cli(r) || null) },
    { key: "sent", label: "Envio", values: (r) => [r.sent_at ? brDate(r.sent_at.slice(0, 10)) : "não enviado"], sort: (r) => r.sent_at, className: "whitespace-nowrap",
      cell: (r) => (r.sent_at ? brDate(r.sent_at.slice(0, 10)) : <span className="text-muted-foreground">não enviado</span>) },
    { key: "deadline", label: "Controle de prazo", values: (r) => [deadlineControl(r, today).label], cell: (_r, dl) => <Pill className={dl.cls}>{dl.label}</Pill> },
    { key: "stage", label: "Etapa", values: (r) => [STAGE_LABEL[r.stage as ScStage] ?? r.stage], className: "whitespace-nowrap",
      cell: (r) => <>
        {STAGE_LABEL[r.stage as ScStage] ?? r.stage}
        {r.return_notes && (r.stage === "rascunho" || (r.stage === "aprovacao" && r.return_notes.startsWith("Comprador (ao validador)"))) && <div className="max-w-56 truncate text-[11px] text-destructive">devolvida · {r.return_notes}</div>}
      </> },
    { key: "status_at", label: "Data do status", values: (r) => [r.status_at ? brDate(r.status_at) : ""], sort: (r) => r.status_at, className: "whitespace-nowrap",
      cell: (r) => (r.status_at ? brDate(r.status_at) : "—") },
    { key: "buyer", label: "Obs. comprador", values: (r) => [r.buyer_notes ?? ""], className: "max-w-48 truncate", cell: (r) => r.buyer_notes ?? "—" },
  ];
  const byKey = new Map(cols.map((c) => [c.key, c]));
  if (layout) {
    const num = byKey.get("number")!, type = (r: ScRow) => (r.system === "TOTVS" ? "TOTVS" : "PLAN");
    byKey.set("number", { ...num, values: (r) => [...num.values(r), `Tipo ${type(r)}`], cell: (r, dl) => (
      <div className="flex items-center gap-2"><div>{num.cell(r, dl)}</div><Pill className="ml-auto bg-muted px-1 text-[10px] text-muted-foreground" title={`Tipo: ${r.system}`}>{type(r)}</Pill></div>) });
    byKey.set("status", { ...byKey.get("status")!, cell: (r) => <Pill className={cn("max-w-36 whitespace-normal", statusClass(r.status))}>{r.status}</Pill> });
    const day = (iso: string) => (iso.slice(0, 4) === today.slice(0, 4) ? brDate(iso).slice(0, 5) : brDate(iso));
    const sent = (r: ScRow) => r.sent_at?.slice(0, 10);
    byKey.set("date", { key: "date", label: "Criada / Enviada", className: "whitespace-nowrap", sort: (r) => r.request_date,
      values: (r) => [`Criada ${brDate(r.request_date)}`, sent(r) ? `Enviada ${brDate(sent(r)!)}` : "Não enviada"],
      cell: (r) => <div title={`Criada ${brDate(r.request_date)}${sent(r) ? `, enviada ${brDate(sent(r)!)}` : ""}`}><div>Criada {day(r.request_date)}</div><div className="text-muted-foreground">{sent(r) ? `Enviada ${day(sent(r)!)}` : "Não enviada"}</div></div> });
  }
  // Colunas na ordem da tela; null = Ações. Sem layout, Ações vem depois do Status.
  const slots: (Col | null)[] = layout
    ? [...SC_PINNED, ...layout.order].filter((k) => !layout.hidden.includes(k)).flatMap((k) => (k === "actions" ? [null] : byKey.get(k) ? [byKey.get(k)!] : []))
    : cols.flatMap((c) => (actions && c.key === "status" ? [c, null] : [c]));
  const used = slots.filter((c): c is Col => !!c);
  const { pins, pinCls, box } = usePinnedColumns(layout ? slots.slice(0, slots.findIndex((c) => !c) + 1).map((c) => c?.key ?? "actions") : []);
  const shown = applyColumnFilters(rows, used, filters, sort);
  const filtered = used.some((c) => filters[c.key]);
  // Pesquisa: ao abrir uma SC guarda a posição; ao voltar, a tabela e a página ficam onde estavam.
  const inner = () => box.current?.querySelector<HTMLElement>("[data-scroll-table]");
  const keepScroll = () => { const b = inner(); if (stateKey && b) saveSearchView(stateKey, { scroll: { page: window.scrollY, top: b.scrollTop, left: b.scrollLeft } }); };
  useLayoutEffect(() => {
    const pos = stateKey && searchView(stateKey).scroll;
    if (!pos) return;
    const back = () => { window.scrollTo(0, pos.page); inner()?.scrollTo(pos.left, pos.top); };
    back();
    const t = requestAnimationFrame(back);
    return () => cancelAnimationFrame(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-1">
      {filtered && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {shown.length} de {rows.length}
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setFilters({})}>Limpar filtros</Button>
        </div>
      )}
      <div ref={box} onClickCapture={stateKey ? keepScroll : undefined}><ScrollTable className="panel">
        <Table className={cn("text-xs", pins > 0 && PIN_VARS)}>
          <TableHeader>
            <TableRow>
              {slots.map((c, i) => (c
                ? <FilterHead key={c.key} pin={i < pins ? i : undefined} className={pinCls(i)} column={c} rows={rowsForColumn(rows, used, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />
                : <TableHead key="actions" data-pin={i < pins ? i : undefined} className={pinCls(i)}>Ações</TableHead>))}
              {endActions && <TableHead className="w-10" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {!shown.length ? (
              <TableRow><TableCell colSpan={slots.length + 1} className="text-center text-muted-foreground">Nenhuma solicitação.</TableCell></TableRow>
            ) : shown.map((r) => {
              const dl = deadlineControl(r, today);
              return (
                <TableRow key={r.id} className={pins ? "group" : undefined}>
                  {slots.map((c, i) => (c
                    ? <TableCell key={c.key} data-pin={i < pins ? i : undefined} className={cn(c.className, pinCls(i))} title={c.key === "buyer" ? r.buyer_notes ?? undefined : c.key === "stage" ? r.return_notes ?? r.approver_notes ?? undefined : undefined}>{c.cell(r, dl)}</TableCell>
                    : <TableCell key="actions" data-pin={i < pins ? i : undefined} className={cn("whitespace-nowrap", pinCls(i))}>{actions?.(r)}</TableCell>))}
                  {endActions && <TableCell className="whitespace-nowrap">{endActions(r)}</TableCell>}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ScrollTable></div>
    </div>
  );
}

export const statusCounts = (rows: ScRow[]) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.status, (m.get(r.status) ?? 0) + 1);
  return m;
};

type HeaderForm = {
  system: string; category: string; nature: string; priority: string; client_id: string; due_date: string;
  delivery_kind: "ab5" | "cliente" | "outro" | "retirar"; delivery_place: string; justification: string; notes: string; observer_ids: string[];
};
const EMPTY: HeaderForm = {
  system: "PLANILHA", category: "", nature: "", priority: "", client_id: "", due_date: "", delivery_kind: "ab5", delivery_place: "", justification: "", notes: "",
  observer_ids: FIXED_OBSERVERS,
};

/** Usuários ativos (observadores em cópia). */
export function useScUsers() {
  return useQuery({
    queryKey: ["sc-users"],
    staleTime: 10 * 60_000,
    queryFn: async () => (await supabase.from("users_profiles").select("id, full_name, email, active").order("full_name")).data ?? [],
  });
}

/** Observadores em cópia: Marcelo Barrella e Vitória Brasilino ficam sempre (cadeado; nunca o próprio solicitante); os demais se incluem e tiram. */
export function ObserversField({ value, onChange, requesterId }: { value: string[]; onChange: (v: string[]) => void; requesterId?: string | null | undefined }) {
  const users = useScUsers();
  const { user } = useCurrentUser();
  requesterId = requesterId ?? user?.id;
  const name = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const list = [...new Set([...FIXED_OBSERVERS, ...value])].filter((id) => id !== requesterId);
  const options = (users.data ?? []).filter((u) => u.active !== false && !list.includes(u.id) && u.id !== requesterId)
    .map((u) => ({ value: u.id, label: u.full_name || u.email || "—", hint: u.full_name ? u.email ?? undefined : undefined }));
  return (
    <div className="space-y-1">
      <Label className="block">Observadores em cópia</Label>
      <div className="flex flex-wrap gap-1.5">
        {list.map((id) => {
          const fixed = FIXED_OBSERVERS.includes(id);
          return (
            <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs">
              {name.get(id) ?? "…"}
              {fixed
                ? <Lock className="h-3 w-3 text-muted-foreground" aria-label="Fixo" />
                : <button type="button" aria-label={`Tirar ${name.get(id) ?? ""}`} onClick={() => onChange(value.filter((x) => x !== id))}><X className="h-3 w-3" /></button>}
            </span>
          );
        })}
      </div>
      <SearchSelect value="" onChange={(v) => onChange([...new Set([...value, v])])} options={options} placeholder="+ Incluir observador" searchPlaceholder="Digite o nome" className="h-8 sm:w-72" />
      <p className="text-xs text-muted-foreground">Os observadores recebem a SC só para acompanhar.</p>
    </div>
  );
}

/**
 * Formulário de controle (cabeçalho da SC). Novo: cria pela função purchase_request_create (número
 * SC-NOME-001 e solicitante automáticos) e abre a página da solicitação; edição: só enquanto está com o solicitante.
 * TOTVS: Nº SC TOTVS + Buscar (atualiza e lê a planilha do TOTVS); "Criar e importar itens" cria a SC com os itens da
 * planilha e envia (validador ou Comprador). Sem o número na planilha: "Salvar e aguardar planilha". Print opcional.
 */
export function ScHeaderDialog({ open, onOpenChange, editing, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; editing?: ScRow | null; onCreated?: (id: string) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const clients = useClientsList();
  const [f, setF] = useState<HeaderForm>(EMPTY);
  const [totvs, setTotvs] = useState<{ number: string; file: File | null }>({ number: "", file: null });
  const [lookup, setLookup] = useState<TotvsLookup | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const key = open ? editing?.id ?? "new" : null;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (open) {
      // Edição: já traz o nº do TOTVS para trocar no cabeçalho (só antes de os itens virem da planilha).
      setTotvs({ number: editing?.system === "TOTVS" ? editing.totvs_number ?? (editing.number.startsWith("TOTVS-") ? editing.number.slice(6) : "") : "", file: null });
      setLookup(null);
      setF(editing ? {
        system: editing.system, category: editing.category ?? "", nature: editing.nature ?? "", priority: editing.priority ?? "", client_id: editing.client_id ?? "",
        due_date: editing.due_date ?? "", delivery_kind: editing.delivery_kind as HeaderForm["delivery_kind"], delivery_place: editing.delivery_place ?? "",
        justification: editing.justification ?? "", notes: editing.notes ?? "", observer_ids: editing.observer_ids ?? [],
      } : EMPTY);
    }
  }
  const isTotvs = !editing && f.system === "TOTVS";
  // Cabeçalho igual para planilha e TOTVS.
  const checkHeader = () => {
    const miss = [!f.category && "categoria", !f.nature && "natureza", !f.priority && "prioridade", !f.client_id && "cliente", !f.due_date && "data prazo",
      f.delivery_kind === "outro" && !f.delivery_place.trim() && "local de entrega", !f.justification.trim() && "justificativa"].filter(Boolean);
    if (miss.length) throw new Error(`Preencha: ${miss.join(", ")}.`);
    if (!editing && f.due_date < todayISO()) throw new Error("A data prazo não pode ser antes de hoje.");
  };
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const totvsDest = useRef<string>("");
  // Busca do nº da SC do TOTVS: todos os itens no CC de um cliente = já sugere o cliente (pode trocar).
  const onLookup = (r: TotvsLookup | null) => {
    setLookup(r);
    if (r?.kind === "found" && r.suggestClient && !f.client_id) setF((s) => ({ ...s, client_id: r.suggestClient! }));
  };
  const totvsReady = lookup?.kind === "found" || (lookup?.kind === "missing" && lookup.synced);
  const save = useMutation({
    mutationFn: async () => {
      checkHeader();
      if (isTotvs) {
        if (!totvs.number.trim()) throw new Error("Informe o número da SC do TOTVS.");
        if (!totvsReady || lookup?.numero !== (totvs.number.replace(/\D/g, "").replace(/^0+/, "") || "0").padStart(6, "0")) throw new Error("Clique em Buscar para ler a SC na planilha do TOTVS.");
        // Print da solicitação: opcional.
        let path = "";
        if (totvs.file) {
          path = `totvs/${crypto.randomUUID()}-${totvs.file.name.replace(/[^\w.-]/g, "_")}`;
          const up = await supabase.storage.from("purchase-photos").upload(path, totvs.file);
          if (up.error) throw up.error;
        }
        const header = { ...f, justification: f.justification.trim(), delivery_place: f.delivery_kind === "outro" ? f.delivery_place.trim() : "" };
        const { data, error } = await supabase.rpc("purchase_request_create_totvs", { _number: totvs.number, _photo: path, _observers: f.observer_ids, _p: header as never });
        if (error) throw error;
        // Envia já: passa pela Validação como a da planilha (ou vai direto ao Comprador se o solicitante não precisa de validador).
        const sent = await supabase.rpc("purchase_request_send", { _id: data as string });
        if (sent.error) throw new Error(`SC do TOTVS salva como rascunho, mas não foi enviada: ${sent.error.message}`);
        totvsDest.current = sent.data as string;
        return data as string;
      }
      const payload = { ...f, justification: f.justification.trim(), delivery_place: f.delivery_kind === "outro" ? f.delivery_place.trim() : "" };
      if (editing) {
        // Planilha/TOTVS e nº do TOTVS: pela função (número único; voltar à planilha gera o próximo SC-NOME-nnn).
        const totvsNumber = totvs.number.replace(/\D/g, "") ? (totvs.number.replace(/\D/g, "").replace(/^0+/, "") || "0").padStart(6, "0") : "";
        if (f.system === "TOTVS" && !totvsNumber) throw new Error("Informe o número da SC do TOTVS.");
        if (f.system !== editing.system || (f.system === "TOTVS" && totvsNumber !== (editing.totvs_number ?? ""))) {
          const sys = await supabase.rpc("purchase_request_set_system" as never, { _id: editing.id, _system: f.system, _totvs_number: totvsNumber } as never);
          if (sys.error) throw sys.error;
        }
        const { error } = await supabase.from("purchase_requests").update({
          category: payload.category, nature: payload.nature, priority: payload.priority, client_id: payload.client_id,
          due_date: payload.due_date, delivery_kind: payload.delivery_kind, delivery_place: payload.delivery_place || null, notes: payload.notes.trim() || null,
          justification: payload.justification, observer_ids: payload.observer_ids,
        }).eq("id", editing.id);
        if (error) throw error;
        return editing.id;
      }
      const { data, error } = await supabase.rpc("purchase_request_create", { _p: payload as never });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["sc-requests"] });
      qc.invalidateQueries({ queryKey: ["sc-request", id] });
      qc.invalidateQueries({ queryKey: ["sc-header-edits", id] });
      onOpenChange(false);
      if (isTotvs) {
        onCreated?.(id);
        const where = totvsDest.current === "compras" ? "o Comprador" : "o validador";
        toast.success(lookup?.kind === "found" ? `SC do TOTVS criada com ${lookup.rows.length} item(ns) e enviada para ${where}` : `SC do TOTVS salva aguardando a planilha e enviada para ${where}`);
        navigate({ to: "/compras/solicitacoes/$id", params: { id }, search: { from: "solicitacoes" } });
      } else if (!editing) { onCreated?.(id); toast.success("Solicitação criada. Agora inclua os itens."); navigate({ to: "/compras/solicitacoes/$id", params: { id }, search: { from: "solicitacoes" } }); }
      else toast.success("Solicitação atualizada");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const set = <K extends keyof HeaderForm>(k: K, v: HeaderForm[K]) => setF((s) => ({ ...s, [k]: v }));
  const sel = (label: string, k: keyof HeaderForm, options: readonly string[], render?: (v: string) => ReactNode) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={f[k] as string} onValueChange={(v) => set(k, v as never)}>
        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
        <SelectContent className="max-h-72">{options.map((o) => <SelectItem key={o} value={o}>{render ? render(o) : o}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.number}` : "Nova solicitação de compra"}</DialogTitle>
          <DialogDescription>
            {editing ? "Controle da solicitação." : isTotvs
              ? "Informe o nº da SC aberta no TOTVS e clique em Buscar: o Hub atualiza a planilha do TOTVS e traz os itens. Ao criar, ela vai para o validador (ou direto ao Comprador, se você não precisa de validador)."
              : "Data, solicitante e número (SC-NOME-001) são preenchidos sozinhos. Depois de salvar, você inclui os itens."}
          </DialogDescription>
        </DialogHeader>
        {!editing && sel("Planilha ou TOTVS", "system", SC_SYSTEMS)}
        {isTotvs && <TotvsLookupField value={totvs.number} onChange={(v) => setTotvs((t) => ({ ...t, number: v }))} result={lookup} onResult={onLookup} />}
        {editing && (
          <div className="grid gap-3 sm:grid-cols-2">
            {sel("Planilha ou TOTVS", "system", SC_SYSTEMS)}
            {editing.totvs_imported_at ? (
              <p className="self-end text-xs text-muted-foreground"><Lock className="mr-1 inline h-3 w-3" />SC {editing.totvs_number} do TOTVS: os itens já vieram da planilha. Para trocar, cancele e crie outra.</p>
            ) : f.system === "TOTVS" ? (
              <div className="space-y-1">
                <Label htmlFor="sc-edit-totvs">Nº da SC no TOTVS</Label>
                <Input id="sc-edit-totvs" value={totvs.number} onChange={(e) => setTotvs((t) => ({ ...t, number: e.target.value }))} />
                <p className="text-xs text-muted-foreground">Os itens entram na próxima leitura da planilha do TOTVS.</p>
              </div>
            ) : editing.system === "TOTVS" ? (
              <p className="self-end text-xs text-muted-foreground">Ao salvar, a SC volta para a planilha e ganha o próximo número SC do solicitante.</p>
            ) : null}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
            {sel("Categoria", "category", SC_CATEGORIES)}
            {sel("Natureza da compra", "nature", SC_NATURES)}
            {sel("Prioridade", "priority", SC_PRIORITIES.map((p) => p.value), (v) => <Pill className={priorityClass(v)}>{v}</Pill>)}
            <div className="space-y-1">
              <Label>Cliente</Label>
              <SearchSelect value={f.client_id} onChange={(v) => set("client_id", v)} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente"
                options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sc-due">Data prazo dos itens</Label>
              <Input id="sc-due" type="date" min={todayISO()} value={f.due_date} onChange={(e) => set("due_date", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Local de entrega</Label>
              <Select value={f.delivery_kind} onValueChange={(v) => set("delivery_kind", v as HeaderForm["delivery_kind"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ab5">AB5</SelectItem>
                  <SelectItem value="cliente">{f.client_id ? clientName.get(f.client_id) ?? "Cliente" : "Cliente (o escolhido acima)"}</SelectItem>
                  <SelectItem value="retirar">Retirar</SelectItem>
                  <SelectItem value="outro">Outro (escrever)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {f.delivery_kind === "outro" && (
              <div className="space-y-1">
                <Label htmlFor="sc-place">Endereço / local</Label>
                <Input id="sc-place" value={f.delivery_place} onChange={(e) => set("delivery_place", e.target.value)} />
              </div>
            )}
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="sc-just">Justificativa <span className="text-destructive">*</span></Label>
              <Textarea id="sc-just" rows={3} value={f.justification} onChange={(e) => set("justification", e.target.value)} placeholder="Por que esta compra é necessária" />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="sc-notes">Observações</Label>
              <Textarea id="sc-notes" rows={3} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
            </div>
        </div>
        {isTotvs && (
          <div className="space-y-1">
            <Label className="block">Print da solicitação (opcional)</Label>
            <PastePrint file={totvs.file} onPaste={(file) => setTotvs((t) => ({ ...t, file }))} />
          </div>
        )}
        <ObserversField value={f.observer_ids} onChange={(v) => set("observer_ids", v)} requesterId={editing?.requester_id} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={save.isPending || (isTotvs && !totvsReady)} title={isTotvs && !totvsReady ? "Busque a SC do TOTVS primeiro" : undefined} onClick={() => save.mutate()}>
            {editing ? "Salvar" : isTotvs
              ? lookup?.kind === "missing" ? <><Send className="h-4 w-4" /> Salvar e aguardar planilha</> : <><Download className="h-4 w-4" /> Criar e importar itens</>
              : "Criar e incluir itens"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Apagar (nunca enviada) ou cancelar (já enviada) uma SC do próprio solicitante. */
export function useScRemove(onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: ScRow) => {
      if (r.stage === "rascunho") {
        const { error } = await supabase.from("purchase_requests").delete().eq("id", r.id);
        if (error) throw error;
        return "apagada";
      }
      const { error } = await supabase.rpc("purchase_request_cancel", { _id: r.id });
      if (error) throw error;
      return "cancelada";
    },
    onSuccess: (what) => { toast.success(`Solicitação ${what}`); qc.invalidateQueries({ queryKey: ["sc-requests"] }); qc.invalidateQueries({ queryKey: ["sc-request"] }); onDone?.(); },
    onError: (e: Error) => toast.error(e.message),
  });
}
export function ScRemoveDialog({ row, onClose, onConfirm, pending }: { row: ScRow | null; onClose: () => void; onConfirm: (r: ScRow) => void; pending: boolean }) {
  const del = row?.stage === "rascunho";
  return (
    <AlertDialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{del ? "Apagar esta solicitação?" : "Cancelar esta solicitação?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {row?.number}. {del ? "Ela ainda não foi enviada e será apagada com os itens." : "Ela já foi enviada: fica no histórico com o status CANCELADA e sai do validador e do Comprador."}
            {row?.system === "TOTVS" && <b className="mt-2 block">Cancele também no TOTVS (SC {row.totvs_number ?? row.number}): cancelar no Hub não altera o TOTVS.</b>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); if (row) onConfirm(row); }}>{del ? "Apagar" : "Cancelar SC"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
