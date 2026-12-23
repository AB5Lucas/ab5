import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, PackageCheck } from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { useClientsList, useScUsers } from "@/components/compras/sc-shared";
import { useAlmItems, useAlmCollaborators, useAlmWorks } from "@/components/almoxarifado/use-catalog";
import { brl, fmtQty, MOVEMENT_LABEL, ORIGIN_LABEL, matches } from "@/lib/almoxarifado-stock";
import { AlmField } from "./fields";
import { useWarehouses } from "./use-alm";
import { useMovements, useStockAction } from "./use-stock";
import { ItemPick } from "./stock-shared";
import { num } from "@/lib/almoxarifado-stock";

const dt = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

export function MovementsTab() {
  const [from, setFrom] = useState(daysAgo(30));
  const mv = useMovements(from); const items = useAlmItems(); const whs = useWarehouses(); const clients = useClientsList(); const works = useAlmWorks();
  const users = useScUsers(); const cols = useAlmCollaborators();
  const [whF, setWhF] = useState<string[]>([]); const [kindF, setKindF] = useState<string[]>([]); const [clF, setClF] = useState<string[]>([]); const [text, setText] = useState("");
  const m = useMemo(() => ({
    item: new Map((items.data ?? []).map((i) => [i.id, i])), wh: new Map((whs.data ?? []).map((w) => [w.id, w.name])), cl: new Map((clients.data ?? []).map((c) => [c.id, c.name])),
    wk: new Map((works.data ?? []).map((w) => [w.id, w.name])), us: new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"])), co: new Map((cols.data ?? []).map((c) => [c.id, c.full_name])),
  }), [items.data, whs.data, clients.data, works.data, users.data, cols.data]);
  const rows = (mv.data ?? []).filter((r) => (!whF.length || whF.includes(r.warehouse_id)) && (!kindF.length || kindF.includes(r.kind)) && (!clF.length || clF.includes(r.client_id ?? ""))
    && matches(`${m.item.get(r.item_id)?.name ?? ""} ${m.item.get(r.item_id)?.code ?? ""} ${r.doc ?? ""} ${r.notes ?? ""} ${m.co.get(r.collaborator_id ?? "") ?? ""}`, text));
  const out = rows.filter((r) => r.kind === "saida" || r.kind === "perda").reduce((s, r) => s + Number(r.total), 0);
  const inn = rows.filter((r) => r.kind === "entrada").reduce((s, r) => s + Number(r.total), 0);
  const line = (r: (typeof rows)[number]) => ({ Data: dt(r.at), Almoxarifado: m.wh.get(r.warehouse_id) ?? "", Item: m.item.get(r.item_id)?.name ?? "", Tipo: MOVEMENT_LABEL[r.kind] ?? r.kind, Origem: ORIGIN_LABEL[r.origin] ?? r.origin,
    Quantidade: Number(r.delta), "Custo unit.": Number(r.unit_cost), Total: Number(r.total) * Math.sign(Number(r.delta)), "Saldo após": Number(r.balance_after), Cliente: m.cl.get(r.client_id ?? "") ?? "",
    "Serviço": m.wk.get(r.work_id ?? "") ?? "", "Funcionário": m.co.get(r.collaborator_id ?? "") ?? "", Documento: r.doc ?? "", "Observações": r.notes ?? "", "Lançado por": m.us.get(r.actor_id ?? "") ?? "Sistema" });
  function exportXlsx() { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(line)), "Movimentações"); XLSX.writeFile(wb, `movimentacoes-almoxarifado-${from}.xlsx`); }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <AlmField label="Desde" id="mv-from"><Input id="mv-from" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-40" /></AlmField>
      <AlmField label="Busca" id="mv-t"><Input id="mv-t" value={text} onChange={(e) => setText(e.target.value)} placeholder="Item, NF, funcionário" className="w-56" /></AlmField>
      <MultiFilter title="Almoxarifado" options={(whs.data ?? []).map((w) => ({ value: w.id, label: w.name }))} values={whF} onChange={setWhF} />
      <MultiFilter title="Tipo" options={Object.entries(MOVEMENT_LABEL).map(([value, label]) => ({ value, label }))} values={kindF} onChange={setKindF} />
      <MultiFilter title="Cliente" options={[...new Set((mv.data ?? []).map((r) => r.client_id ?? ""))].map((id) => ({ value: id, label: id ? m.cl.get(id) ?? "—" : "Sem cliente" }))} values={clF} onChange={setClF} />
      <Button variant="ghost" className="sm:ml-auto" onClick={exportXlsx}><Download className="h-4 w-4" />Exportar</Button>
    </div>
    <p className="text-sm text-muted-foreground">{rows.length} movimentação(ões) · entradas <b className="text-foreground">{brl(inn)}</b> · consumo (saídas e perdas) <b className="text-foreground">{brl(out)}</b></p>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Data", "Almoxarifado", "Item", "Tipo", "Qtd", "Custo unit.", "Total", "Saldo após", "Cliente / serviço", "Funcionário", "Doc. / obs.", "Por"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.length ? rows.slice(0, 500).map((r) => <TableRow key={r.id}>
        <TableCell className="whitespace-nowrap">{dt(r.at)}</TableCell><TableCell className="whitespace-nowrap">{m.wh.get(r.warehouse_id)}</TableCell><TableCell className="min-w-40 font-medium">{m.item.get(r.item_id)?.name}</TableCell>
        <TableCell className="whitespace-nowrap">{MOVEMENT_LABEL[r.kind] ?? r.kind}<span className="block text-muted-foreground">{ORIGIN_LABEL[r.origin] ?? r.origin}</span></TableCell>
        <TableCell className={Number(r.delta) < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}>{Number(r.delta) > 0 ? "+" : ""}{fmtQty(r.delta)}</TableCell>
        <TableCell className="whitespace-nowrap">{brl(r.unit_cost)}</TableCell><TableCell className="whitespace-nowrap">{brl(r.total)}</TableCell><TableCell>{fmtQty(r.balance_after)}</TableCell>
        <TableCell className="min-w-32">{m.cl.get(r.client_id ?? "") ?? "—"}{r.work_id && <span className="block text-muted-foreground">{m.wk.get(r.work_id)}</span>}</TableCell>
        <TableCell>{m.co.get(r.collaborator_id ?? "") ?? "—"}</TableCell><TableCell className="min-w-32 text-muted-foreground">{[r.doc, r.notes].filter(Boolean).join(" · ") || "—"}</TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">{m.us.get(r.actor_id ?? "") ?? "Sistema"}</TableCell>
      </TableRow>) : <TableRow><TableCell colSpan={12} className="h-24 text-center text-muted-foreground">{mv.isLoading ? "Carregando…" : "Nenhuma movimentação no período."}</TableCell></TableRow>}</TableBody></Table></div>
    {rows.length > 500 && <p className="text-xs text-muted-foreground">Mostrando as 500 mais recentes. Use Exportar para ver todas.</p>}
  </div>;
}

type Receipt = { purchase_item_id: string; sc_number: string; sc_status: string; description: string; unit: string; quantity: number; received: number; request_item_id: string;
  request_status: string; restock: boolean; item_id: string | null; request_id: string; request_number: string; warehouse_id: string; client_id: string | null; quote_price: number | null };

export function ReceiptsTab() {
  const q = useQuery({ queryKey: ["alm-receipts"], queryFn: async () => { const { data, error } = await (supabase as any).rpc("alm_receipts_pending"); if (error) throw error; return data as Receipt[]; } });
  const whs = useWarehouses(); const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name]));
  const [rec, setRec] = useState<Receipt | null>(null);
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">Itens comprados pelas SCs geradas das requisições, aguardando chegada. Ao receber, o item entra no estoque com o custo da compra (recalcula o custo médio).
      Se não era reposição, sai na hora para o cliente e serviço da requisição.</p>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Requisição", "SC", "Status na SC", "Descrição", "Comprado", "Recebido", "Almoxarifado", "Destino", ""].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{(q.data ?? []).length ? q.data!.map((r) => <TableRow key={r.purchase_item_id}>
        <TableCell className="whitespace-nowrap font-medium">{r.request_number}</TableCell><TableCell className="whitespace-nowrap">{r.sc_number}</TableCell><TableCell>{r.sc_status}</TableCell>
        <TableCell className="min-w-48">{r.description}</TableCell><TableCell className="whitespace-nowrap">{fmtQty(r.quantity)} {r.unit}</TableCell><TableCell>{fmtQty(r.received)}</TableCell>
        <TableCell className="whitespace-nowrap">{whName.get(r.warehouse_id)}</TableCell><TableCell>{r.restock || r.request_status === "ALMOXARIFADO" ? "Repor estoque" : "Entregar ao requisitante"}</TableCell>
        <TableCell><Button size="sm" variant="outline" onClick={() => setRec(r)}><PackageCheck className="h-4 w-4" />Receber</Button></TableCell>
      </TableRow>) : <TableRow><TableCell colSpan={9} className="h-24 text-center text-muted-foreground">{q.isLoading ? "Carregando…" : q.error ? (q.error as Error).message : "Nada aguardando recebimento."}</TableCell></TableRow>}</TableBody></Table></div>
    {rec && <ReceiveDialog r={rec} onClose={() => setRec(null)} />}
  </div>;
}

function ReceiveDialog({ r, onClose }: { r: Receipt; onClose: () => void }) {
  const left = Number(r.quantity) - Number(r.received);
  const [item, setItem] = useState(r.item_id ?? ""); const [qty, setQty] = useState(String(left)); const [cost, setCost] = useState(r.quote_price != null ? String(r.quote_price) : ""); const [doc, setDoc] = useState("");
  const act = useStockAction(onClose); const q = num(qty), c = num(cost);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-lg">
    <DialogHeader><DialogTitle>Receber {r.description}</DialogTitle><DialogDescription>{r.request_number} · {r.sc_number}. Faltam {fmtQty(left)} {r.unit}. {r.quote_price != null ? "Custo sugerido pela cotação vencedora." : ""}</DialogDescription></DialogHeader>
    <ItemPick label="Item do catálogo" value={item} onChange={setItem} warehouseId={r.warehouse_id} />
    <div className="grid gap-3 sm:grid-cols-3">
      <AlmField label="Quantidade" id="rc-q"><Input id="rc-q" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></AlmField>
      <AlmField label="Custo unitário (R$)" id="rc-c"><Input id="rc-c" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></AlmField>
      <AlmField label="Nota fiscal" id="rc-d"><Input id="rc-d" value={doc} onChange={(e) => setDoc(e.target.value)} /></AlmField>
    </div>
    {q > 0 && c >= 0 && <p className="text-sm text-muted-foreground">Total: <b className="text-foreground">{brl(q * c)}</b></p>}
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button>
      <Button disabled={!item || !(q > 0) || q > left || !(c >= 0) || act.isPending} onClick={() => act.mutate({ fn: "alm_receive", args: { _purchase_item: r.purchase_item_id, _item: item, _qty: q, _unit_cost: c, _p: { doc } }, ok: "Recebimento lançado" })}>Receber</Button></DialogFooter>
  </DialogContent></Dialog>;
}
