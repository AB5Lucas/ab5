import { useMemo, useState } from "react";
import { Download, FileText, Plus, Undo2, Wrench } from "lucide-react";
import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { SearchSelect } from "@/components/search-select";
import { useClientsList } from "@/components/compras/sc-shared";
import { useAlmItems, useAlmCollaborators, useAlmWorks } from "@/components/almoxarifado/use-catalog";
import { brl, fmtQty, LOSS_KINDS, LOSS_LABEL, matches } from "@/lib/almoxarifado-stock";
import { AlmField } from "./fields";
import { useWarehouses } from "./use-alm";
import { useLosses, useMaintenance, useServeWarehouses, useStockAction, useToolboxes } from "./use-stock";
import { ClientWorkPick, CollaboratorPick, ItemPick, WarehousePick } from "./stock-shared";
import { num } from "@/lib/almoxarifado-stock";

const TOOL_KINDS = ["ferramenta", "equipamento"] as const;
const d = (s: string | null | undefined) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

function useNames() {
  const items = useAlmItems(); const cols = useAlmCollaborators(); const whs = useWarehouses(); const clients = useClientsList(); const works = useAlmWorks();
  return useMemo(() => ({
    item: new Map((items.data ?? []).map((i) => [i.id, i])), col: new Map((cols.data ?? []).map((c) => [c.id, c])), wh: new Map((whs.data ?? []).map((w) => [w.id, w.name])),
    cl: new Map((clients.data ?? []).map((c) => [c.id, c.name])), wk: new Map((works.data ?? []).map((w) => [w.id, w.name])),
  }), [items.data, cols.data, whs.data, clients.data, works.data]);
}

/* ───────────── Caixas de ferramentas ───────────── */

export function ToolboxesTab() {
  const q = useToolboxes(); const n = useNames(); const serve = useServeWarehouses();
  const [showClosed, setShowClosed] = useState(false); const [text, setText] = useState("");
  const [edit, setEdit] = useState<any | null>(null); const [open, setOpen] = useState<string | null>(null);
  const boxes = (q.data?.boxes ?? []).filter((b) => (showClosed || b.active) && matches(`${b.name} ${n.col.get(b.collaborator_id)?.full_name ?? ""}`, text));
  const content = (id: string) => (q.data?.items ?? []).filter((i) => i.toolbox_id === id && Number(i.qty) > 0);
  const value = (id: string) => content(id).reduce((s, i) => s + Number(i.qty) * Number(n.item.get(i.item_id)?.avg_cost ?? 0), 0);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <AlmField label="Busca" id="tb-q"><Input id="tb-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Caixa ou funcionário" className="w-64" /></AlmField>
      <label className="flex items-center gap-2 pb-2 text-sm"><Checkbox checked={showClosed} onCheckedChange={(v) => setShowClosed(!!v)} />Mostrar encerradas</label>
      <Button className="sm:ml-auto" disabled={!serve.data?.size} onClick={() => setEdit({})}><Plus className="h-4 w-4" />Nova caixa</Button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{boxes.map((b) => { const its = content(b.id);
      return <button key={b.id} type="button" onClick={() => setOpen(b.id)} className="panel space-y-1 p-4 text-left transition-colors hover:bg-muted/50">
        <div className="flex items-start justify-between gap-2"><p className="font-medium">{b.name}</p>{!b.active && <Badge variant="secondary">Encerrada</Badge>}</div>
        <p className="text-sm">{n.col.get(b.collaborator_id)?.full_name ?? "—"}</p>
        <p className="text-xs text-muted-foreground">{n.wh.get(b.warehouse_id)}{b.client_id ? ` · ${n.cl.get(b.client_id)}` : ""}{b.work_id ? ` · ${n.wk.get(b.work_id)}` : ""}</p>
        <p className="text-xs">{its.length} ferramenta(s) · {fmtQty(its.reduce((s, i) => s + Number(i.qty), 0))} un. · <b>{brl(value(b.id))}</b></p>
      </button>; })}
      {!boxes.length && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">{q.isLoading ? "Carregando…" : "Nenhuma caixa. Monte uma caixa para entregar ferramentas a um funcionário."}</p>}
    </div>
    {edit && <BoxForm box={edit} onClose={() => setEdit(null)} />}
    {open && <BoxDetail id={open} onClose={() => setOpen(null)} onEdit={(b) => { setOpen(null); setEdit(b); }} />}
  </div>;
}

function BoxForm({ box, onClose }: { box: any; onClose: () => void }) {
  const [f, setF] = useState({ name: box.name ?? "", collab: box.collaborator_id ?? "", wh: box.warehouse_id ?? "", client: box.client_id ?? "", work: box.work_id ?? "", notes: box.notes ?? "" });
  const act = useStockAction(onClose);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-lg">
    <DialogHeader><DialogTitle>{box.id ? "Editar caixa" : "Nova caixa de ferramentas"}</DialogTitle><DialogDescription>A caixa fica sob responsabilidade do funcionário. As ferramentas saem do almoxarifado escolhido.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <AlmField label="Nome da caixa" id="bx-n"><Input id="bx-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex.: Caixa elétrica 01" /></AlmField>
      <CollaboratorPick label="Responsável" value={f.collab} onChange={(v) => setF({ ...f, collab: v })} />
      {box.id ? <div /> : <WarehousePick value={f.wh} onChange={(v) => setF({ ...f, wh: v })} />}
      <div />
      <ClientWorkPick client={f.client} work={f.work} optionalClient clientLabel="Cliente (opcional)" onChange={(v) => setF({ ...f, ...v })} />
      <div className="sm:col-span-2"><AlmField label="Observações" id="bx-o"><Input id="bx-o" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></AlmField></div>
    </div>
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button>
      <Button disabled={!f.name.trim() || !f.collab || !f.wh || act.isPending} onClick={() => act.mutate({ fn: "alm_toolbox_save", args: { _p: { id: box.id ?? "", name: f.name, collaborator_id: f.collab, warehouse_id: f.wh, client_id: f.client, work_id: f.work, notes: f.notes } }, ok: "Caixa salva" })}>Salvar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function BoxDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (b: any) => void }) {
  const q = useToolboxes(); const n = useNames(); const serve = useServeWarehouses(); const losses = useLosses();
  const b = (q.data?.boxes ?? []).find((x) => x.id === id);
  const [add, setAdd] = useState<{ item: string; qty: string } | null>(null);
  const [back, setBack] = useState<{ item: string; qty: string; max: number } | null>(null);
  const [loss, setLoss] = useState<{ item: string; max: number } | null>(null);
  const act = useStockAction(() => { setAdd(null); setBack(null); });
  if (!b) return null;
  const its = (q.data?.items ?? []).filter((i) => i.toolbox_id === id && Number(i.qty) > 0);
  const can = b.active && !!serve.data?.has(b.warehouse_id);
  const boxLosses = (losses.data ?? []).filter((l) => l.toolbox_id === id);
  function pdf() {
    const doc = new jsPDF(); const col = n.col.get(b.collaborator_id);
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text("Termo de responsabilidade · Caixa de ferramentas", 14, 16);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    doc.text([`Caixa: ${b.name}`, `Responsável: ${col?.full_name ?? ""}${col?.registration_number ? ` (matrícula ${col.registration_number})` : ""}`, `Almoxarifado: ${n.wh.get(b.warehouse_id) ?? ""}`,
      `Cliente / serviço: ${[n.cl.get(b.client_id ?? ""), n.wk.get(b.work_id ?? "")].filter(Boolean).join(" / ") || "—"}`, `Emitido em: ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`], 14, 26);
    let y = 56; doc.setFont("helvetica", "bold"); doc.text("Qtd", 14, y); doc.text("Ferramenta", 34, y); doc.text("Código", 150, y); doc.setFont("helvetica", "normal");
    for (const i of its) { y += 7; if (y > 250) { doc.addPage(); y = 20; } const it = n.item.get(i.item_id); doc.text(`${fmtQty(i.qty)} ${it?.unit ?? ""}`, 14, y); doc.text(doc.splitTextToSize(it?.name ?? "", 110)[0], 34, y); doc.text(it?.code ?? "", 150, y); }
    y += 14; if (y > 240) { doc.addPage(); y = 20; }
    doc.text(doc.splitTextToSize("Declaro ter recebido as ferramentas acima em perfeito estado, comprometendo-me a zelar por sua guarda e conservação e a devolvê-las quando solicitado. Perda, quebra por mau uso ou extravio serão registrados em meu nome, nos termos do art. 462, § 1º, da CLT e do que foi acordado.", 180), 14, y);
    y += 30; doc.line(14, y, 100, y); doc.text("Assinatura do responsável", 14, y + 5); doc.line(115, y, 196, y); doc.text("Almoxarifado", 115, y + 5);
    doc.save(`caixa-${b.name.replace(/\W+/g, "-").toLowerCase()}.pdf`);
  }
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
    <DialogHeader><DialogTitle>{b.name}{!b.active && " (encerrada)"}</DialogTitle>
      <DialogDescription>{n.col.get(b.collaborator_id)?.full_name} · {n.wh.get(b.warehouse_id)}{b.client_id ? ` · ${n.cl.get(b.client_id)}` : ""}{b.work_id ? ` · ${n.wk.get(b.work_id)}` : ""}{b.notes ? ` · ${b.notes}` : ""}</DialogDescription></DialogHeader>
    <div className="overflow-x-auto rounded-md border border-border"><Table className="text-xs"><TableHeader><TableRow>{["Ferramenta", "Código", "Qtd", "Valor", ""].map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{its.length ? its.map((i) => { const it = n.item.get(i.item_id);
        return <TableRow key={i.item_id}><TableCell className="font-medium">{it?.name}</TableCell><TableCell>{it?.code ?? "—"}</TableCell><TableCell>{fmtQty(i.qty)} {it?.unit}</TableCell><TableCell>{brl(Number(i.qty) * Number(it?.avg_cost ?? 0))}</TableCell>
          <TableCell className="whitespace-nowrap">{can && <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setBack({ item: i.item_id, qty: String(i.qty), max: Number(i.qty) })}><Undo2 className="h-4 w-4" />Devolver</Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setLoss({ item: i.item_id, max: Number(i.qty) })}>Perda</Button></div>}</TableCell></TableRow>; })
        : <TableRow><TableCell colSpan={5} className="h-16 text-center text-muted-foreground">Caixa vazia.</TableCell></TableRow>}</TableBody></Table></div>
    {add && <div className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto_auto] sm:items-end">
      <ItemPick label="Ferramenta / equipamento" value={add.item} onChange={(v) => setAdd({ ...add, item: v })} warehouseId={b.warehouse_id} kinds={TOOL_KINDS} onlyWithStock />
      <AlmField label="Qtd" id="bx-aq"><Input id="bx-aq" inputMode="decimal" value={add.qty} onChange={(e) => setAdd({ ...add, qty: e.target.value })} /></AlmField>
      <Button disabled={!add.item || !(num(add.qty) > 0) || act.isPending} onClick={() => act.mutate({ fn: "alm_toolbox_move", args: { _box: id, _item: add.item, _qty: num(add.qty) }, ok: "Ferramenta incluída" })}>Incluir</Button>
      <Button variant="ghost" onClick={() => setAdd(null)}>Cancelar</Button></div>}
    {back && <div className="flex flex-wrap items-end gap-2 rounded-md border border-border p-3"><p className="flex-1 text-sm">Devolver <b>{n.item.get(back.item)?.name}</b> ao almoxarifado</p>
      <AlmField label="Qtd" id="bx-bq"><Input id="bx-bq" inputMode="decimal" className="w-24" value={back.qty} onChange={(e) => setBack({ ...back, qty: e.target.value })} /></AlmField>
      <Button disabled={!(num(back.qty) > 0) || num(back.qty) > back.max || act.isPending} onClick={() => act.mutate({ fn: "alm_toolbox_move", args: { _box: id, _item: back.item, _qty: -num(back.qty) }, ok: "Devolvido ao estoque" })}>Devolver</Button>
      <Button variant="ghost" onClick={() => setBack(null)}>Cancelar</Button></div>}
    {boxLosses.length > 0 && <details className="text-xs"><summary className="cursor-pointer font-medium">Perdas registradas nesta caixa ({boxLosses.length})</summary>
      <ul className="mt-1 space-y-0.5">{boxLosses.map((l) => <li key={l.id}>{d(l.occurred_on)} · {LOSS_LABEL[l.kind]} · {fmtQty(l.qty)} {n.item.get(l.item_id)?.name} · {brl(l.total)}</li>)}</ul></details>}
    <DialogFooter className="flex-wrap gap-2">
      <Button variant="ghost" onClick={pdf}><FileText className="h-4 w-4" />Termo (PDF)</Button>
      {can && <><Button variant="ghost" onClick={() => onEdit(b)}>Editar</Button>
        {!its.length && <Button variant="outline" disabled={act.isPending} onClick={() => act.mutate({ fn: "alm_toolbox_close", args: { _box: id }, ok: "Caixa encerrada" }, { onSuccess: onClose })}>Encerrar caixa</Button>}
        <Button onClick={() => setAdd({ item: "", qty: "1" })}><Plus className="h-4 w-4" />Incluir ferramenta</Button></>}
    </DialogFooter>
    {loss && <LossDialog init={{ item: loss.item, collab: b.collaborator_id, toolbox: id, max: loss.max, client: b.client_id ?? "", work: b.work_id ?? "" }} onClose={() => setLoss(null)} />}
  </DialogContent></Dialog>;
}

/* ───────────── Manutenção ───────────── */

export function MaintenanceTab() {
  const q = useMaintenance(); const n = useNames(); const serve = useServeWarehouses();
  const [st, setSt] = useState<string[]>(["aberta"]); const [send, setSend] = useState(false); const [ret, setRet] = useState<any | null>(null);
  const t = today();
  const rows = (q.data ?? []).filter((m) => !st.length || st.includes(m.status));
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <MultiFilter title="Status" options={[{ value: "aberta", label: "Em manutenção" }, { value: "retornada", label: "Retornada" }]} values={st} onChange={setSt} />
      <Button className="sm:ml-auto" disabled={!serve.data?.size} onClick={() => setSend(true)}><Wrench className="h-4 w-4" />Enviar para manutenção</Button>
    </div>
    <p className="text-sm text-muted-foreground">O item enviado sai do saldo disponível (fica sinalizado aqui) e volta ao estoque no retorno. O que não tiver conserto vira descarte, lançado como perda ao custo médio.</p>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Enviado", "Item", "Qtd", "Almoxarifado", "Defeito / motivo", "Fornecedor", "Previsão", "Funcionário", "Status", ""].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.length ? rows.map((m) => { const late = m.status === "aberta" && m.expected_at && m.expected_at < t;
        return <TableRow key={m.id}>
          <TableCell className="whitespace-nowrap">{d(m.created_at.slice(0, 10))}</TableCell><TableCell className="min-w-40 font-medium">{n.item.get(m.item_id)?.name}</TableCell><TableCell>{fmtQty(m.qty)}</TableCell>
          <TableCell className="whitespace-nowrap">{n.wh.get(m.warehouse_id)}</TableCell><TableCell className="min-w-40">{m.reason}</TableCell><TableCell>{m.supplier ?? "—"}</TableCell>
          <TableCell className={late ? "font-medium text-destructive" : ""}>{d(m.expected_at)}{late ? " (atrasada)" : ""}</TableCell><TableCell>{n.col.get(m.collaborator_id ?? "")?.full_name ?? "—"}</TableCell>
          <TableCell>{m.status === "aberta" ? <Badge className="bg-amber-500 hover:bg-amber-500">Em manutenção</Badge>
            : <span>Retornada {d(m.returned_at?.slice(0, 10))}<span className="block text-muted-foreground">{fmtQty(m.returned_qty)} ok{Number(m.scrapped_qty) ? ` · ${fmtQty(m.scrapped_qty)} descarte` : ""}{m.repair_cost != null ? ` · ${brl(m.repair_cost)}` : ""}</span></span>}</TableCell>
          <TableCell>{m.status === "aberta" && serve.data?.has(m.warehouse_id) && <Button size="sm" variant="outline" onClick={() => setRet(m)}>Retorno</Button>}</TableCell>
        </TableRow>; }) : <TableRow><TableCell colSpan={10} className="h-24 text-center text-muted-foreground">{q.isLoading ? "Carregando…" : "Nenhum item em manutenção."}</TableCell></TableRow>}</TableBody></Table></div>
    {send && <SendDialog onClose={() => setSend(false)} />}
    {ret && <ReturnDialog m={ret} name={n.item.get(ret.item_id)?.name ?? ""} onClose={() => setRet(null)} />}
  </div>;
}

function SendDialog({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ wh: "", item: "", qty: "1", reason: "", supplier: "", expected: "", collab: "" });
  const act = useStockAction(onClose);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-lg">
    <DialogHeader><DialogTitle>Enviar para manutenção</DialogTitle><DialogDescription>O item sai do saldo do almoxarifado até o retorno.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <WarehousePick value={f.wh} onChange={(v) => setF({ ...f, wh: v })} />
      <AlmField label="Quantidade" id="mt-q"><Input id="mt-q" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></AlmField>
      <div className="sm:col-span-2"><ItemPick value={f.item} onChange={(v) => setF({ ...f, item: v })} warehouseId={f.wh || undefined} onlyWithStock /></div>
      <div className="sm:col-span-2"><AlmField label="Defeito / motivo" id="mt-r"><Input id="mt-r" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></AlmField></div>
      <AlmField label="Fornecedor / assistência" id="mt-s"><Input id="mt-s" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} /></AlmField>
      <AlmField label="Previsão de retorno" id="mt-e"><Input id="mt-e" type="date" value={f.expected} onChange={(e) => setF({ ...f, expected: e.target.value })} /></AlmField>
      <div className="sm:col-span-2"><CollaboratorPick label="Funcionário que usava (opcional)" placeholder="Opcional" value={f.collab} onChange={(v) => setF({ ...f, collab: v })} /></div>
    </div>
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button>
      <Button disabled={!f.wh || !f.item || !(num(f.qty) > 0) || !f.reason.trim() || act.isPending} onClick={() => act.mutate({ fn: "alm_maintenance_send", args: { _wh: f.wh, _item: f.item, _qty: num(f.qty), _p: { reason: f.reason, supplier: f.supplier, expected_at: f.expected, collaborator_id: f.collab } }, ok: "Enviado para manutenção" })}>Enviar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function ReturnDialog({ m, name, onClose }: { m: any; name: string; onClose: () => void }) {
  const [ok, setOk] = useState(String(m.qty)); const [cost, setCost] = useState("");
  const act = useStockAction(onClose); const okN = num(ok); const scrap = Number(m.qty) - (okN || 0);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Retorno de {name}</DialogTitle><DialogDescription>Enviadas: {fmtQty(m.qty)}. O que não voltar consertado é lançado como descarte.</DialogDescription></DialogHeader>
    <AlmField label="Voltaram consertadas" id="rt-ok"><Input id="rt-ok" inputMode="decimal" value={ok} onChange={(e) => setOk(e.target.value)} /></AlmField>
    <AlmField label="Custo do conserto (R$, opcional)" id="rt-c"><Input id="rt-c" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></AlmField>
    {scrap > 0 && okN >= 0 && <p className="text-sm text-destructive">{fmtQty(scrap)} sem conserto: vira descarte.</p>}
    <DialogFooter><Button disabled={!(okN >= 0) || okN > Number(m.qty) || (cost.trim() !== "" && !(num(cost) >= 0)) || act.isPending}
      onClick={() => act.mutate({ fn: "alm_maintenance_return", args: { _id: m.id, _ok: okN, _scrap: scrap, _p: { repair_cost: cost.trim() === "" ? null : num(cost) } }, ok: "Retorno lançado" })}>Confirmar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

/* ───────────── Perdas ───────────── */

function LossDialog({ init, onClose }: { init?: { item?: string; collab?: string; toolbox?: string; max?: number; client?: string; work?: string }; onClose: () => void }) {
  const boxes = useToolboxes(); const n = useNames();
  const [f, setF] = useState({ kind: "perda", item: init?.item ?? "", qty: "1", collab: init?.collab ?? "", src: init?.toolbox ? "caixa" : "almox", wh: "", box: init?.toolbox ?? "",
    client: init?.client ?? "", work: init?.work ?? "", date: today(), notes: "" });
  const act = useStockAction(onClose);
  const myBoxes = (boxes.data?.boxes ?? []).filter((b) => b.active && (!f.collab || b.collaborator_id === f.collab));
  const inBox = (boxes.data?.items ?? []).filter((i) => i.toolbox_id === f.box && Number(i.qty) > 0);
  const max = f.src === "caixa" ? Number(inBox.find((i) => i.item_id === f.item)?.qty ?? 0) : Infinity;
  const q = num(f.qty);
  const it = n.item.get(f.item);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-lg">
    <DialogHeader><DialogTitle>Registrar perda</DialogTitle><DialogDescription>Fica atrelada ao funcionário, ao custo médio do item. Sai do almoxarifado ou da caixa de ferramentas dele.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <AlmField label="Tipo" id="ls-k"><Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}><SelectTrigger id="ls-k"><SelectValue /></SelectTrigger>
        <SelectContent>{LOSS_KINDS.map((k) => <SelectItem key={k} value={k}>{LOSS_LABEL[k]}</SelectItem>)}</SelectContent></Select></AlmField>
      <AlmField label="Data" id="ls-d"><Input id="ls-d" type="date" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} /></AlmField>
      <div className="sm:col-span-2"><CollaboratorPick label="Funcionário responsável" value={f.collab} onChange={(v) => setF({ ...f, collab: v, box: init?.toolbox ?? "" })} /></div>
      {!init?.toolbox && <AlmField label="Saiu de" id="ls-s"><Select value={f.src} onValueChange={(v) => setF({ ...f, src: v, item: "" })}><SelectTrigger id="ls-s"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="almox">Almoxarifado</SelectItem><SelectItem value="caixa">Caixa de ferramentas</SelectItem></SelectContent></Select></AlmField>}
      {f.src === "almox" ? <WarehousePick value={f.wh} onChange={(v) => setF({ ...f, wh: v })} />
        : !init?.toolbox && <AlmField label="Caixa"><SearchSelect value={f.box} onChange={(v) => setF({ ...f, box: v, item: "" })} placeholder={f.collab ? "Caixa do funcionário" : "Escolha o funcionário"} options={myBoxes.map((b) => ({ value: b.id, label: b.name }))} /></AlmField>}
      <div className="sm:col-span-2">{f.src === "almox" ? <ItemPick value={f.item} onChange={(v) => setF({ ...f, item: v })} warehouseId={f.wh || undefined} onlyWithStock />
        : <AlmField label="Item"><SearchSelect value={f.item} onChange={(v) => setF({ ...f, item: v })} placeholder="Item da caixa" options={inBox.map((i) => ({ value: i.item_id, label: n.item.get(i.item_id)?.name ?? "", hint: `na caixa: ${fmtQty(i.qty)}` }))} /></AlmField>}</div>
      <AlmField label="Quantidade" id="ls-q"><Input id="ls-q" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></AlmField>
      <div className="self-end pb-2 text-sm text-muted-foreground">{it && q > 0 ? <>Valor: <b className="text-foreground">{brl(q * Number(it.avg_cost))}</b></> : null}</div>
      <ClientWorkPick client={f.client} work={f.work} optionalClient clientLabel="Cliente (opcional)" onChange={(v) => setF({ ...f, ...v })} />
      <div className="sm:col-span-2"><AlmField label="Como aconteceu" id="ls-n"><Input id="ls-n" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></AlmField></div>
    </div>
    {q > max && <p className="text-sm text-destructive">A caixa tem {fmtQty(max)}.</p>}
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button>
      <Button variant="destructive" disabled={!f.item || !f.collab || !(q > 0) || q > max || (f.src === "almox" ? !f.wh : !f.box) || act.isPending}
        onClick={() => act.mutate({ fn: "alm_loss_register", args: { _item: f.item, _qty: q, _p: { kind: f.kind, collaborator_id: f.collab, warehouse_id: f.src === "almox" ? f.wh : "", toolbox_id: f.src === "caixa" ? f.box : "",
          client_id: f.client, work_id: f.work, occurred_on: f.date, notes: f.notes } }, ok: "Perda registrada" })}>Registrar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

export function LossesTab() {
  const q = useLosses(); const n = useNames(); const serve = useServeWarehouses(); const boxes = useToolboxes();
  const [reg, setReg] = useState(false); const [colF, setColF] = useState<string[]>([]); const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const boxName = new Map((boxes.data?.boxes ?? []).map((b) => [b.id, b.name]));
  const rows = (q.data ?? []).filter((l) => l.occurred_on >= from && (!colF.length || colF.includes(l.collaborator_id ?? "")));
  const byCol = new Map<string, { n: number; total: number }>();
  for (const l of rows) { const k = l.collaborator_id ?? ""; const c = byCol.get(k) ?? { n: 0, total: 0 }; byCol.set(k, { n: c.n + 1, total: c.total + Number(l.total) }); }
  const ranking = [...byCol.entries()].sort((a, b) => b[1].total - a[1].total);
  const origin = (l: any) => l.toolbox_id ? `Caixa ${boxName.get(l.toolbox_id) ?? ""}` : l.maintenance_id ? "Manutenção" : n.wh.get(l.warehouse_id ?? "") ?? "—";
  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(rows.map((l) => ({ Data: d(l.occurred_on), "Funcionário": n.col.get(l.collaborator_id ?? "")?.full_name ?? "", Tipo: LOSS_LABEL[l.kind], Item: n.item.get(l.item_id)?.name ?? "",
      Quantidade: Number(l.qty), "Custo unit.": Number(l.unit_cost), Total: Number(l.total), Origem: origin(l), Cliente: n.cl.get(l.client_id ?? "") ?? "", "Serviço": n.wk.get(l.work_id ?? "") ?? "", "Observações": l.notes ?? "" })));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Perdas"); XLSX.writeFile(wb, `perdas-almoxarifado-${from}.xlsx`);
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <AlmField label="Desde" id="ls-from"><Input id="ls-from" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-40" /></AlmField>
      <MultiFilter title="Funcionário" options={[...new Set((q.data ?? []).map((l) => l.collaborator_id ?? ""))].map((id) => ({ value: id, label: n.col.get(id)?.full_name ?? "Sem funcionário" })).sort((a, b) => a.label.localeCompare(b.label))} values={colF} onChange={setColF} />
      <div className="flex gap-2 sm:ml-auto"><Button variant="ghost" onClick={exportXlsx}><Download className="h-4 w-4" />Exportar</Button>
        <Button variant="destructive" disabled={!serve.data?.size} onClick={() => setReg(true)}><Plus className="h-4 w-4" />Registrar perda</Button></div>
    </div>
    {ranking.length > 0 && <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{ranking.slice(0, 8).map(([k, v]) => <button key={k} type="button" onClick={() => setColF(k ? [k] : [])} className="panel p-3 text-left hover:bg-muted/50">
      <p className="truncate text-sm font-medium">{n.col.get(k)?.full_name ?? "Sem funcionário"}</p><p className="text-xs text-muted-foreground">{v.n} registro(s) · <b className="text-destructive">{brl(v.total)}</b></p></button>)}</div>}
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Data", "Funcionário", "Tipo", "Item", "Qtd", "Valor", "Origem", "Cliente / serviço", "Observações"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.length ? rows.map((l) => <TableRow key={l.id}>
        <TableCell className="whitespace-nowrap">{d(l.occurred_on)}</TableCell><TableCell className="font-medium">{n.col.get(l.collaborator_id ?? "")?.full_name ?? "—"}</TableCell><TableCell>{LOSS_LABEL[l.kind]}</TableCell>
        <TableCell className="min-w-40">{n.item.get(l.item_id)?.name}</TableCell><TableCell>{fmtQty(l.qty)}</TableCell><TableCell className="whitespace-nowrap">{brl(l.total)}</TableCell><TableCell>{origin(l)}</TableCell>
        <TableCell>{n.cl.get(l.client_id ?? "") ?? "—"}{l.work_id && <span className="block text-muted-foreground">{n.wk.get(l.work_id)}</span>}</TableCell><TableCell className="min-w-32 text-muted-foreground">{l.notes ?? ""}</TableCell>
      </TableRow>) : <TableRow><TableCell colSpan={9} className="h-24 text-center text-muted-foreground">{q.isLoading ? "Carregando…" : "Nenhuma perda no período."}</TableCell></TableRow>}</TableBody></Table></div>
    {reg && <LossDialog onClose={() => setReg(false)} />}
  </div>;
}
