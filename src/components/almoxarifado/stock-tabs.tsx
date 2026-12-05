import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, PackageCheck, Wand2 } from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { useClientsList, useScUsers } from "@/components/compras/sc-shared";
import { useAlmItems, useEpiCollaborators, useEpiWorks } from "@/components/epi/use-epi";
import { brl, fmtQty, MOVEMENT_LABEL, ORIGIN_LABEL, matches } from "@/lib/almoxarifado-stock";
import { AlmField } from "./fields";
import { useWarehouses } from "./use-alm";
import { useLocations, useMovements, useServeWarehouses, useStock, useStockAction } from "./use-stock";
import { ItemPick } from "./stock-shared";
import { num } from "@/lib/almoxarifado-stock";

const dt = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

export function MovementsTab() {
  const [from, setFrom] = useState(daysAgo(30));
  const mv = useMovements(from); const items = useAlmItems(); const whs = useWarehouses(); const clients = useClientsList(); const works = useEpiWorks();
  const users = useScUsers(); const cols = useEpiCollaborators();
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

export function LocationsTab() {
  const locs = useLocations(); const stock = useStock(); const whs = useWarehouses(); const serve = useServeWarehouses(); const items = useAlmItems();
  const [wh, setWh] = useState(""); const [g, setG] = useState({ aisles: "3", bays: "6", levels: "4" });
  const act = useStockAction();
  const itemName = new Map((items.data ?? []).map((i) => [i.id, i.name]));
  const wl = (locs.data ?? []).filter((l) => l.warehouse_id === wh);
  const byLoc = new Map<string, string[]>();
  for (const s of stock.data ?? []) if (s.warehouse_id === wh && s.location_id && Number(s.qty) > 0) byLoc.set(s.location_id, [...(byLoc.get(s.location_id) ?? []), itemName.get(s.item_id) ?? ""]);
  const aisles = [...new Set(wl.map((l) => l.aisle))].sort();
  const summary = (whs.data ?? []).map((w) => { const l = (locs.data ?? []).filter((x) => x.warehouse_id === w.id); return { w, n: l.length, aisles: new Set(l.map((x) => x.aisle)).size }; });
  const n = { a: Number(g.aisles), b: Number(g.bays), l: Number(g.levels) };
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Monte o almoxarifado em ruas (A, B, C…), estantes (01, 02…) e níveis (1 = chão). Cada posição vira um código como <b>A-01-2</b>, usado no saldo, na planilha e no modelo 3D do painel. Gerar de novo só acrescenta posições.</p>
    <div className="grid gap-3 sm:grid-cols-4">{summary.map(({ w, n: c, aisles: a }) => <button key={w.id} type="button" onClick={() => setWh(w.id)}
      className={`rounded-lg border p-3 text-left text-sm hover:bg-muted ${wh === w.id ? "border-primary" : "border-border"}`}><p className="font-medium">{w.name}</p><p className="text-xs text-muted-foreground">{c ? `${a} rua(s) · ${c} posições` : "Sem localizações"}</p></button>)}</div>
    {wh && <>
      {serve.data?.has(wh) && <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3">
        <AlmField label="Ruas (1–26)" id="lg-a"><Input id="lg-a" inputMode="numeric" className="w-24" value={g.aisles} onChange={(e) => setG({ ...g, aisles: e.target.value.replace(/\D/g, "") })} /></AlmField>
        <AlmField label="Estantes por rua (1–60)" id="lg-b"><Input id="lg-b" inputMode="numeric" className="w-24" value={g.bays} onChange={(e) => setG({ ...g, bays: e.target.value.replace(/\D/g, "") })} /></AlmField>
        <AlmField label="Níveis (1–10)" id="lg-l"><Input id="lg-l" inputMode="numeric" className="w-24" value={g.levels} onChange={(e) => setG({ ...g, levels: e.target.value.replace(/\D/g, "") })} /></AlmField>
        <Button disabled={act.isPending || !(n.a >= 1 && n.a <= 26 && n.b >= 1 && n.b <= 60 && n.l >= 1 && n.l <= 10)}
          onClick={() => act.mutate({ fn: "alm_locations_generate", args: { _wh: wh, _aisles: n.a, _bays: n.b, _levels: n.l }, ok: "Localizações geradas" })}><Wand2 className="h-4 w-4" />Gerar {n.a * n.b * n.l || 0} posições</Button>
      </div>}
      {aisles.map((a) => { const al = wl.filter((l) => l.aisle === a); const bays = Math.max(...al.map((l) => l.bay)); const levels = Math.max(...al.map((l) => l.level));
        return <div key={a} className="space-y-1"><p className="text-sm font-medium">Rua {a}</p>
          <div className="overflow-x-auto"><div className="inline-grid gap-1" style={{ gridTemplateColumns: `repeat(${bays}, minmax(4.5rem, 1fr))` }}>
            {Array.from({ length: levels }, (_, i) => levels - i).flatMap((lv) => Array.from({ length: bays }, (_, b) => { const l = al.find((x) => x.bay === b + 1 && x.level === lv); const its = l ? byLoc.get(l.id) ?? [] : [];
              return <div key={`${lv}-${b}`} title={its.join("\n")} className={`rounded border px-1.5 py-1 text-[10px] ${!l ? "border-dashed opacity-30" : its.length ? "border-slate-400 bg-slate-100 dark:bg-slate-800" : "border-border"}`}>
                <span className="font-mono">{l?.code ?? "—"}</span><span className="block truncate text-muted-foreground">{its.length ? `${its.length} item(ns)` : "vazia"}</span></div>; }))}
          </div></div></div>; })}
    </>}
  </div>;
}

