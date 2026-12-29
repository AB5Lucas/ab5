import { useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, ClipboardCheck, Download, Settings2, Upload } from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { MultiFilter } from "@/components/multi-filter";
import { SearchSelect } from "@/components/search-select";
import { useAlmItems } from "@/components/almoxarifado/use-catalog";
import { brl, effectiveMin, fmtQty, isBelowMin, ITEM_KINDS, KIND_LABEL, matches, stockRowFromSheet, type ItemKind } from "@/lib/almoxarifado-stock";
import { AlmField } from "./fields";
import { useWarehouses } from "./use-alm";
import { useLocations, useServeWarehouses, useStock, useStockAction } from "./use-stock";
import { ValidaStatus } from "./valida-status";
import { ClientWorkPick, CollaboratorPick, ItemPick, WarehousePick } from "./stock-shared";
import { num } from "@/lib/almoxarifado-stock";

export type MoveMode = "entrada" | "saida" | "transferencia" | "inventario";
const MODE_TITLE: Record<MoveMode, string> = { entrada: "Entrada no estoque", saida: "Saída para cliente/serviço", transferencia: "Transferência entre almoxarifados", inventario: "Inventário (contagem)" };
const MODE_DESC: Record<MoveMode, string> = {
  entrada: "Compra avulsa, devolução de obra ou doação. O custo informado recalcula o custo médio do item.",
  saida: "Baixa ao custo médio, lançada no cliente e serviço informados.",
  transferencia: "Do almoxarifado central para a obra (ou o contrário). O custo segue o médio do item.",
  inventario: "Informe a quantidade contada: a diferença vira ajuste de inventário no histórico.",
};

export function MoveDialog({ mode, init, onClose }: { mode: MoveMode; init?: { wh?: string; item?: string }; onClose: () => void }) {
  const [f, setF] = useState({ wh: init?.wh ?? "", to: "", item: init?.item ?? "", qty: "", cost: "", client: "", work: "", collab: "", doc: "", notes: "" });
  const whs = useWarehouses(); const items = useAlmItems(); const stock = useStock();
  const act = useStockAction(onClose);
  const it = (items.data ?? []).find((i) => i.id === f.item);
  const cur = Number((stock.data ?? []).find((s) => s.warehouse_id === f.wh && s.item_id === f.item)?.qty ?? 0);
  const q = num(f.qty), c = num(f.cost);
  const p = { client_id: f.client || null, work_id: f.work || null, collaborator_id: f.collab || null, doc: f.doc, notes: f.notes };
  const valid = !!f.wh && !!f.item && (mode === "inventario" ? q >= 0 : q > 0) && (mode !== "entrada" || c >= 0) && (mode !== "saida" || (!!f.client && q <= cur))
    && (mode !== "transferencia" || (!!f.to && q <= cur));
  function submit() {
    if (mode === "entrada") act.mutate({ fn: "alm_stock_in", args: { _wh: f.wh, _item: f.item, _qty: q, _unit_cost: c, _p: p }, ok: "Entrada lançada" });
    else if (mode === "saida") act.mutate({ fn: "alm_stock_out", args: { _wh: f.wh, _item: f.item, _qty: q, _p: p }, ok: "Saída lançada" });
    else if (mode === "transferencia") act.mutate({ fn: "alm_stock_transfer", args: { _from: f.wh, _to: f.to, _item: f.item, _qty: q, _p: { doc: f.doc, notes: f.notes } }, ok: "Transferência feita" });
    else act.mutate({ fn: "alm_stock_count", args: { _wh: f.wh, _item: f.item, _counted: q, _p: { notes: f.notes } }, ok: q === cur ? "Contagem confere com o saldo" : `Ajuste de ${fmtQty(q - cur)} lançado` });
  }
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-xl">
    <DialogHeader><DialogTitle>{MODE_TITLE[mode]}</DialogTitle><DialogDescription>{MODE_DESC[mode]}</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <WarehousePick label={mode === "transferencia" ? "De" : "Almoxarifado"} value={f.wh} onChange={(v) => { const w = (whs.data ?? []).find((x) => x.id === v); setF({ ...f, wh: v, client: f.client || (mode === "saida" ? w?.client_id ?? "" : "") }); }} />
      {mode === "transferencia" ? <WarehousePick label="Para" onlyServe={false} exclude={f.wh} value={f.to} onChange={(v) => setF({ ...f, to: v })} /> : <div className="hidden sm:block" />}
      <div className="sm:col-span-2"><ItemPick value={f.item} onChange={(v) => setF({ ...f, item: v })} warehouseId={f.wh || undefined} onlyWithStock={mode === "saida" || mode === "transferencia"} /></div>
      <AlmField label={mode === "inventario" ? `Quantidade contada${it ? ` (${it.unit})` : ""}` : `Quantidade${it ? ` (${it.unit})` : ""}`} id="mv-q">
        <Input id="mv-q" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></AlmField>
      {mode === "entrada" ? <AlmField label="Custo unitário (R$)" id="mv-c"><Input id="mv-c" inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder={it ? `Médio atual ${brl(it.avg_cost)}` : ""} /></AlmField>
        : <div className="self-end pb-2 text-sm text-muted-foreground">{f.item && f.wh ? <>Saldo atual: <b className="text-foreground">{fmtQty(cur)} {it?.unit}</b>{it ? ` · custo médio ${brl(it.avg_cost)}` : ""}</> : null}</div>}
      {mode === "saida" && <><ClientWorkPick client={f.client} work={f.work} onChange={(v) => setF({ ...f, ...v })} /><CollaboratorPick label="Retirado por (opcional)" placeholder="Opcional" value={f.collab} onChange={(v) => setF({ ...f, collab: v })} /></>}
      {(mode === "entrada" || mode === "transferencia") && <AlmField label={mode === "entrada" ? "Nota fiscal / documento" : "Documento (romaneio)"} id="mv-doc"><Input id="mv-doc" value={f.doc} onChange={(e) => setF({ ...f, doc: e.target.value })} /></AlmField>}
      <div className="sm:col-span-2"><AlmField label="Observações" id="mv-n"><Input id="mv-n" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></AlmField></div>
    </div>
    {(mode === "saida" || mode === "transferencia") && q > cur && <p className="text-sm text-destructive">Saldo insuficiente: há {fmtQty(cur)} {it?.unit}.</p>}
    {mode === "entrada" && q > 0 && c >= 0 && <p className="text-sm text-muted-foreground">Total da entrada: <b className="text-foreground">{brl(q * c)}</b></p>}
    {mode === "saida" && q > 0 && it && <p className="text-sm text-muted-foreground">Custo da saída: <b className="text-foreground">{brl(q * Number(it.avg_cost))}</b></p>}
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={!valid || act.isPending} onClick={submit}>Confirmar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function ConfigDialog({ wh, item, onClose }: { wh: string; item: string; onClose: () => void }) {
  const stock = useStock(); const locs = useLocations(); const items = useAlmItems();
  const s = (stock.data ?? []).find((x) => x.warehouse_id === wh && x.item_id === item);
  const it = (items.data ?? []).find((i) => i.id === item);
  const [min, setMin] = useState(s?.min_qty != null ? String(s.min_qty) : ""); const [loc, setLoc] = useState(s?.location_id ?? "");
  const act = useStockAction(onClose);
  const opts = (locs.data ?? []).filter((l) => l.warehouse_id === wh).map((l) => ({ value: l.id, label: l.code }));
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>{it?.name}</DialogTitle><DialogDescription>Estoque mínimo neste almoxarifado (vazio usa o padrão do item{it?.min_qty != null ? `: ${fmtQty(it.min_qty)}` : ""}) e posição no mapa.</DialogDescription></DialogHeader>
    <AlmField label="Estoque mínimo" id="cf-min"><Input id="cf-min" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></AlmField>
    <AlmField label="Localização (rua-estante-nível)">{opts.length ? <SearchSelect value={loc} onChange={setLoc} placeholder="Sem posição" options={[{ value: "", label: "Sem posição" }, ...opts]} />
      : <p className="text-sm text-muted-foreground">As posições do CD serão criadas com o modelo da planta baixa.</p>}</AlmField>
    <DialogFooter><Button disabled={act.isPending || (min.trim() !== "" && !(num(min) >= 0))} onClick={() => act.mutate({ fn: "alm_stock_config", args: { _wh: wh, _item: item, _p: { min_qty: min.trim() === "" ? null : num(min), location_id: loc || null } }, ok: "Configuração salva" })}>Salvar</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const [wh, setWh] = useState(""); const file = useRef<HTMLInputElement>(null);
  const act = useStockAction(); const items = useAlmItems();
  async function load(f: File) {
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]!]!, { defval: "" }).map(stockRowFromSheet).filter((r) => r.code || r.name)
        // Sem custo na planilha = custo médio cadastrado no item (senão a entrada entraria a R$ 0 e derrubaria o médio).
        .map((r) => r.unit_cost != null ? r : { ...r, unit_cost: Number((items.data ?? []).find((i) => (r.code && i.code === r.code) || (!r.code && i.name.toLowerCase() === r.name.toLowerCase()))?.avg_cost ?? 0) });
      if (!rows.length) throw new Error("Nenhuma linha com Código ou Descrição");
      const res = await act.mutateAsync({ fn: "alm_stock_import", args: { _wh: wh, _rows: rows } }) as { ok: number; missing: string[] };
      toast.success(`${res.ok} linha(s) importada(s)`);
      if (res.missing.length) toast.warning(`Não estão no catálogo (cadastre em Itens e importe de novo): ${res.missing.slice(0, 10).join(", ")}${res.missing.length > 10 ? "…" : ""}`, { duration: 15000 });
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { if (file.current) file.current.value = ""; }
  }
  function template() {
    const ws = XLSX.utils.aoa_to_sheet([["Código", "Quantidade"], ["EPI-001", 100]]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Saldo"); XLSX.writeFile(wb, "modelo-saldo-inicial.xlsx");
  }
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-md">
    <DialogHeader><DialogTitle>Importar saldo inicial</DialogTitle><DialogDescription>Planilha com Código e Quantidade (a mesma do Exportar). O custo vem do cadastro do item; Custo unitário, Mínimo e Localização são opcionais. Cada linha vira uma entrada no histórico.</DialogDescription></DialogHeader>
    <WarehousePick value={wh} onChange={setWh} />
    <input ref={file} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
    <DialogFooter className="gap-2"><Button variant="ghost" onClick={template}><Download className="h-4 w-4" />Modelo</Button>
      <Button disabled={!wh || act.isPending} onClick={() => file.current?.click()}><Upload className="h-4 w-4" />Escolher planilha</Button></DialogFooter>
  </DialogContent></Dialog>;
}

export function BalancesTab() {
  const stock = useStock(); const items = useAlmItems(); const whs = useWarehouses(); const locs = useLocations(); const serve = useServeWarehouses();
  const [whF, setWhF] = useState<string[]>([]); const [kindF, setKindF] = useState<string[]>([]); const [text, setText] = useState(""); const [onlyLow, setOnlyLow] = useState(false);
  const [filters, setFilters] = useState<ColumnFilters>({}); const [sort, setSort] = useState<ColumnSort>(null);
  const [move, setMove] = useState<{ mode: MoveMode; wh?: string; item?: string } | null>(null);
  const [cfg, setCfg] = useState<{ wh: string; item: string } | null>(null); const [imp, setImp] = useState(false);
  const itemMap = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name])); const locCode = new Map((locs.data ?? []).map((l) => [l.id, l.code]));
  const canMove = (serve.data?.size ?? 0) > 0;
  const base = (stock.data ?? []).filter((s) => {
    const it = itemMap.get(s.item_id);
    return it && (Number(s.qty) > 0 || s.min_qty != null) && (!whF.length || whF.includes(s.warehouse_id)) && (!kindF.length || kindF.includes(it.kind))
      && (!onlyLow || isBelowMin(s, it)) && matches(`${it.code ?? ""} ${it.name} ${it.category ?? ""} ${locCode.get(s.location_id ?? "") ?? ""}`, text);
  }).sort((a, b) => (whName.get(a.warehouse_id) ?? "").localeCompare(whName.get(b.warehouse_id) ?? "") || (itemMap.get(a.item_id)?.name ?? "").localeCompare(itemMap.get(b.item_id)?.name ?? ""));
  // Filtro nos títulos, como em Compras (components/column-filter.tsx): soma com os filtros de cima.
  type Row = (typeof base)[number];
  const item = (s: Row) => itemMap.get(s.item_id)!; const min = (s: Row) => effectiveMin(s, item(s)); const value = (s: Row) => Number(s.qty) * Number(item(s).avg_cost);
  const cols: ColumnDef<Row>[] = [
    { key: "wh", label: "Almoxarifado", values: (s) => [whName.get(s.warehouse_id) ?? ""] },
    { key: "code", label: "Código", values: (s) => [item(s).code ?? ""] },
    { key: "item", label: "Item", values: (s) => [item(s).name] },
    { key: "kind", label: "Tipo", values: (s) => [KIND_LABEL[item(s).kind as ItemKind]] },
    { key: "qty", label: "Saldo", values: (s) => [`${fmtQty(s.qty)} ${item(s).unit}`], sort: (s) => Number(s.qty) },
    { key: "min", label: "Mínimo", values: (s) => [min(s) ? fmtQty(min(s)) : ""], sort: (s) => min(s) || null },
    { key: "cost", label: "Custo médio", values: (s) => [brl(item(s).avg_cost)], sort: (s) => Number(item(s).avg_cost) },
    { key: "value", label: "Valor", values: (s) => [brl(value(s))], sort: value },
    { key: "loc", label: "Posição", values: (s) => [locCode.get(s.location_id ?? "") ?? ""] },
  ];
  const rows = applyColumnFilters(base, cols, filters, sort);
  const total = rows.reduce((s, r) => s + Number(r.qty) * Number(itemMap.get(r.item_id)?.avg_cost ?? 0), 0);
  // Só Código e Quantidade: é o que basta para dar entrada ou saída (o custo vem do cadastro do item). Cabeçalho sempre sai, mesmo sem saldo.
  function exportXlsx() {
    // Sem saldo nos filtros de cima: sai o catálogo (itens ativos com código) com a quantidade em branco, para preencher.
    const body = base.length ? rows.map((s) => [itemMap.get(s.item_id)?.code ?? "", Number(s.qty)])
      : (items.data ?? []).filter((i) => i.active && i.code && (!kindF.length || kindF.includes(i.kind)) && matches(`${i.code} ${i.name} ${i.category ?? ""}`, text)).map((i) => [i.code!, ""]);
    const ws = XLSX.utils.aoa_to_sheet([["Código", "Quantidade"], ...body]);
    ws["!cols"] = [{ wch: 16 }, { wch: 12 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Saldos"); XLSX.writeFile(wb, "saldos-almoxarifado.xlsx");
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <AlmField label="Busca" id="bal-q"><Input id="bal-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Item, código, categoria ou posição" className="w-64" /></AlmField>
      <MultiFilter title="Almoxarifado" options={(whs.data ?? []).map((w) => ({ value: w.id, label: w.name }))} values={whF} onChange={setWhF} />
      <MultiFilter title="Tipo" options={ITEM_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} values={kindF} onChange={setKindF} />
      <label className="flex items-center gap-2 pb-2 text-sm"><Checkbox checked={onlyLow} onCheckedChange={(v) => setOnlyLow(!!v)} />Abaixo do mínimo</label>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <Button variant="ghost" onClick={exportXlsx}><Download className="h-4 w-4" />Exportar</Button>
        <Button variant="outline" disabled={!canMove} onClick={() => setImp(true)}><Upload className="h-4 w-4" />Saldo inicial</Button>
        <Button variant="outline" disabled={!canMove} onClick={() => setMove({ mode: "inventario" })}><ClipboardCheck className="h-4 w-4" />Inventário</Button>
        <Button variant="outline" disabled={!canMove} onClick={() => setMove({ mode: "transferencia" })}><ArrowLeftRight className="h-4 w-4" />Transferir</Button>
        <Button variant="outline" disabled={!canMove} onClick={() => setMove({ mode: "saida" })}><ArrowUpFromLine className="h-4 w-4" />Saída</Button>
        <Button disabled={!canMove} onClick={() => setMove({ mode: "entrada" })}><ArrowDownToLine className="h-4 w-4" />Entrada</Button>
      </div>
    </div>
    <ValidaStatus canSync={canMove} />
    <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <p>{rows.length}{rows.length !== base.length ? ` de ${base.length}` : ""} saldo(s) · valor <b className="text-foreground">{brl(total)}</b> pelo custo médio</p>
      {(Object.values(filters).some(Boolean) || sort) && <Button variant="outline" size="sm" onClick={() => { setFilters({}); setSort(null); }}>Limpar filtros</Button>}
    </div>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{cols.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(base, cols, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />)}<TableHead /></TableRow></TableHeader>
      <TableBody>{rows.length ? rows.map((s) => { const it = itemMap.get(s.item_id)!; const low = isBelowMin(s, it); const can = serve.data?.has(s.warehouse_id);
        return <TableRow key={s.warehouse_id + s.item_id}>
          <TableCell className="whitespace-nowrap">{whName.get(s.warehouse_id)}</TableCell><TableCell>{it.code ?? "—"}</TableCell><TableCell className="min-w-48 font-medium">{it.name}</TableCell>
          <TableCell>{KIND_LABEL[it.kind as ItemKind]}</TableCell>
          <TableCell className={low ? "whitespace-nowrap font-semibold text-amber-600" : "whitespace-nowrap"}>{fmtQty(s.qty)} {it.unit}</TableCell>
          <TableCell>{effectiveMin(s, it) ? fmtQty(effectiveMin(s, it)) : "—"}</TableCell><TableCell className="whitespace-nowrap">{brl(it.avg_cost)}</TableCell>
          <TableCell className="whitespace-nowrap">{brl(Number(s.qty) * Number(it.avg_cost))}</TableCell><TableCell>{locCode.get(s.location_id ?? "") ?? "—"}</TableCell>
          <TableCell className="whitespace-nowrap">{can && <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setMove({ mode: "saida", wh: s.warehouse_id, item: s.item_id })}>Saída</Button>
            <Button size="icon" variant="ghost" aria-label={`Mínimo e posição de ${it.name}`} onClick={() => setCfg({ wh: s.warehouse_id, item: s.item_id })}><Settings2 className="h-4 w-4" /></Button></div>}</TableCell>
        </TableRow>; }) : <TableRow><TableCell colSpan={10} className="h-24 text-center text-muted-foreground">{stock.isLoading ? "Carregando…" : base.length ? "Nenhum saldo com esses filtros." : "Nenhum saldo. Lance uma entrada ou importe o saldo inicial."}</TableCell></TableRow>}</TableBody></Table></div>
    {move && <MoveDialog mode={move.mode} init={move} onClose={() => setMove(null)} />}
    {cfg && <ConfigDialog wh={cfg.wh} item={cfg.item} onClose={() => setCfg(null)} />}
    {imp && <ImportDialog onClose={() => setImp(false)} />}
  </div>;
}
