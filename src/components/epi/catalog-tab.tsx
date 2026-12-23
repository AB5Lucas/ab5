import { lazy, Suspense, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, MapPin, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlmField } from "@/components/almoxarifado/fields";
import { catalogRowFromSheet, caExpired } from "@/lib/epi-delivery";
import { brl, fmtQty, ITEM_KINDS, KIND_LABEL, type ItemKind } from "@/lib/almoxarifado-stock";
import { SC_UNITS } from "@/lib/purchase-requests";
import { useAlmCategories } from "@/components/almoxarifado/use-alm";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect } from "@/components/search-select";
import { useAlmItems } from "./use-epi";
import { cdSpotKey, cdSpotLabel, parseCdSpot, type CdSpot } from "@/lib/almoxarifado-cd-zones";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const CdModel3D = lazy(() => import("@/components/almoxarifado/cd-model-3d"));

const sb = supabase as any;
const d = (s: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—";
const empty = { id: "", code: "", tag: "", name: "", unit: "UN", category: "", kind: "epi" as ItemKind, is_epi: true, ca_number: "", ca_valid_until: "", replace_days: "", min_qty: "", active: true, cd_spot: null as CdSpot | null };
const in30 = () => { const t = new Date(); t.setDate(t.getDate() + 30); return t.toISOString().slice(0, 10); };

/** general: catálogo inteiro do almoxarifado (Itens); sem ele, a aba da Entrega de EPI (começa só com EPIs). */
export function CatalogTab({ canEdit, general = false }: { canEdit: boolean; general?: boolean }) {
  const qc = useQueryClient(); const items = useAlmItems();
  const categories = useAlmCategories(); const cats = (categories.data ?? []).filter((c) => c.active).map((c) => c.name).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const [text, setText] = useState(""); const [onlyEpi, setOnlyEpi] = useState(!general);
  const [form, setForm] = useState<typeof empty | null>(null);
  const [picking, setPicking] = useState<CdSpot | null | undefined>(undefined); // undefined = maquete fechada
  const file = useRef<HTMLInputElement>(null);
  const save = useMutation({ mutationFn: async (p: typeof empty) => { const { error } = await sb.rpc("alm_item_save", { _p: { ...p, is_epi: p.kind === "epi" } }); if (error) throw new Error(error.message); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["alm-items"] }); setForm(null); toast.success("Item salvo"); }, onError: (e: Error) => toast.error(e.message) });
  const [del, setDel] = useState<{ id: string; name: string } | null>(null);
  const remove = useMutation({ mutationFn: async (id: string) => { const { error } = await sb.rpc("alm_item_delete", { _id: id }); if (error) throw new Error(error.message); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["alm-items"] }); setDel(null); toast.success("Item excluído"); }, onError: (e: Error) => { setDel(null); toast.error(e.message); } });
  const today = new Date().toISOString().slice(0, 10);
  const t = text.trim().toLowerCase();
  const rows = (items.data ?? []).filter((i) => (!onlyEpi || i.is_epi) && (!t || `${i.code ?? ""} ${i.tag ?? ""} ${i.name} ${i.ca_number ?? ""} ${i.category ?? ""}`.toLowerCase().includes(t)));

  async function importFile(f: File) {
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]!]!, { defval: "" });
      // Categoria não vem da planilha: mantém a do item já cadastrado (pelo código) para a importação não apagá-la.
      const parsed = raw.map(catalogRowFromSheet).filter((r) => r.name).map((r) => ({ ...r, category: (r.code && (items.data ?? []).find((i) => i.code === r.code)?.category) || r.category }));
      const bad = parsed.filter((r) => r.is_epi && !r.ca_number);
      if (!parsed.length) throw new Error("Nenhuma linha com Nome/Descrição");
      const { data, error } = await sb.rpc("alm_items_import", { _rows: parsed });
      if (error) throw new Error(error.message);
      toast.success(`Importados: ${data.inserted} novos, ${data.updated} atualizados${bad.length ? ` · ${bad.length} EPI(s) sem CA` : ""}`);
      qc.invalidateQueries({ queryKey: ["alm-items"] });
    } catch (e) { toast.error((e as Error).message); } finally { if (file.current) file.current.value = ""; }
  }
  function template() {
    const ws = XLSX.utils.aoa_to_sheet([["Código", "Descrição", "Unidade", "Tipo", "CA", "Validade CA", "Troca (dias)", "Estoque mínimo", "Custo unitário"],
      ["EPI-001", "Luva nitrílica", "PAR", "EPI", "12345", "31/12/2027", 30, 20, 4.5], ["FER-001", "Furadeira de impacto", "UN", "Ferramenta", "", "", "", 2, 350]]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Itens"); XLSX.writeFile(wb, "modelo-catalogo-almoxarifado.xlsx");
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <AlmField label="Busca" id="cat-q"><Input id="cat-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Código, TAG, nome, CA ou categoria" /></AlmField>
      <label className="flex items-center gap-2 pb-2 text-sm"><Checkbox checked={onlyEpi} onCheckedChange={(v) => setOnlyEpi(!!v)} />Só EPIs</label>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <Button variant="ghost" onClick={template}><Download className="h-4 w-4" />Modelo</Button>
        <Button variant="outline" disabled={!canEdit} onClick={() => file.current?.click()}><Upload className="h-4 w-4" />Importar planilha</Button>
        <input ref={file} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        <Button disabled={!canEdit} onClick={() => setForm({ ...empty, ...(general ? { kind: "consumo" as ItemKind, is_epi: false } : {}) })}><Plus className="h-4 w-4" />Incluir item</Button>
      </div></div>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Código", "TAG", "Item", "Un.", "Tipo", "Categoria", "CA", "Validade CA", "Troca", "Mínimo", "Custo médio", "Ativo", ""].map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.length ? rows.map((i) => {
        const exp = caExpired(i.ca_valid_until, today), soon = !exp && i.ca_valid_until && i.ca_valid_until <= in30();
        return <TableRow key={i.id}><TableCell>{i.code ?? "—"}</TableCell><TableCell>{i.tag ?? "—"}</TableCell><TableCell className="font-medium">{i.name}</TableCell><TableCell>{i.unit}</TableCell><TableCell>{KIND_LABEL[i.kind as ItemKind] ?? "—"}</TableCell><TableCell>{i.category ?? "—"}</TableCell>
          <TableCell>{i.ca_number ?? "—"}</TableCell><TableCell className={exp ? "font-medium text-destructive" : soon ? "font-medium text-amber-600" : ""}>{d(i.ca_valid_until)}{exp ? " (vencido)" : soon ? " (vence em breve)" : ""}</TableCell>
          <TableCell>{i.replace_days ? `${i.replace_days} dias` : "—"}</TableCell><TableCell>{i.min_qty != null ? fmtQty(i.min_qty) : "—"}</TableCell>
          <TableCell className="whitespace-nowrap">{Number(i.avg_cost) ? brl(i.avg_cost) : "—"}</TableCell><TableCell>{i.active ? "Sim" : "Não"}</TableCell>
          <TableCell>{canEdit && <Button size="icon" variant="ghost" aria-label={`Editar ${i.name}`} onClick={() => setForm({ ...empty, ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v ?? ""])), replace_days: i.replace_days ? String(i.replace_days) : "", min_qty: i.min_qty != null ? String(i.min_qty) : "", cd_spot: parseCdSpot(i.cd_spot) } as any)}><Pencil className="h-4 w-4" /></Button>}
            {canEdit && <Button size="icon" variant="ghost" aria-label={`Excluir ${i.name}`} className="text-muted-foreground hover:text-destructive" onClick={() => setDel({ id: i.id, name: i.name })}><Trash2 className="h-4 w-4" /></Button>}</TableCell></TableRow>;
      }) : <TableRow><TableCell colSpan={13} className="h-24 text-center text-muted-foreground">{items.isLoading ? "Carregando…" : "Nenhum item. Inclua ou importe uma planilha (baixe o Modelo)."}</TableCell></TableRow>}</TableBody></Table></div>

    {form && <Dialog open onOpenChange={(o) => !o && setForm(null)}><DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>{form.id ? "Editar item" : "Novo item"}</DialogTitle><DialogDescription>Consulte o CA em caepi.mte.gov.br. Vários CAs: separe por vírgula. EPI sem CA ou com CA vencido não pode ser entregue pelo HUB.</DialogDescription></DialogHeader>
      {/* Campos em pares de mesma altura: Código | TAG, Descrição (linha inteira), Unidade | Categoria, Tipo | Estoque mínimo. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <AlmField label="Código" id="f-code"><Input id="f-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></AlmField>
        <AlmField label="TAG" id="f-tag"><Input id="f-tag" value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })} placeholder="Opcional" /></AlmField>
        <div className="sm:col-span-2"><AlmField label="Descrição" id="f-name"><Input id="f-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></AlmField></div>
        <AlmField label="Unidade" id="f-unit"><Input id="f-unit" list="f-units" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value.toUpperCase() })} /><datalist id="f-units">{SC_UNITS.map((u) => <option key={u} value={u} />)}</datalist></AlmField>
        <AlmField label="Categoria" id="f-cat"><SearchSelect id="f-cat" value={form.category} onChange={(v) => setForm({ ...form, category: v })} placeholder="Selecione" searchPlaceholder="Digite a categoria"
          options={[...cats, ...(form.category && !cats.includes(form.category) ? [form.category] : [])].map((c) => ({ value: c, label: c }))} /></AlmField>
        <AlmField label="Tipo" id="f-kind"><Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v as ItemKind, is_epi: v === "epi" })}><SelectTrigger id="f-kind"><SelectValue /></SelectTrigger>
          <SelectContent>{ITEM_KINDS.map((k) => <SelectItem key={k} value={k}>{KIND_LABEL[k]}{k === "epi" ? " (CA para entregar)" : ""}</SelectItem>)}</SelectContent></Select></AlmField>
        <AlmField label="Estoque mínimo padrão" id="f-min"><Input id="f-min" inputMode="decimal" value={form.min_qty} onChange={(e) => setForm({ ...form, min_qty: e.target.value.replace(",", ".") })} placeholder="Opcional" /></AlmField>
        {form.kind === "epi" && <>
          <AlmField label="Nº do CA" id="f-ca"><Input id="f-ca" placeholder="Ex.: 16553, 38316" value={form.ca_number} onChange={(e) => setForm({ ...form, ca_number: e.target.value })} /></AlmField>
          <AlmField label="Validade do CA" id="f-cav"><Input id="f-cav" type="date" value={form.ca_valid_until} onChange={(e) => setForm({ ...form, ca_valid_until: e.target.value })} /></AlmField>
          <AlmField label="Troca a cada (dias)" id="f-rd"><Input id="f-rd" inputMode="numeric" value={form.replace_days} onChange={(e) => setForm({ ...form, replace_days: e.target.value.replace(/\D/g, "") })} /></AlmField>
          <div className="hidden sm:block" />
        </>}
        <div className="space-y-1 sm:col-span-2"><span className="text-sm font-medium">Local no CD</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPicking(form.cd_spot ?? null)}><MapPin className="mr-1 h-4 w-4" />{form.cd_spot ? "Trocar na maquete" : "Marcar na maquete"}</Button>
            {form.cd_spot ? <><span className="text-sm">{cdSpotLabel(form.cd_spot)}</span><button type="button" className="text-xs text-muted-foreground underline" onClick={() => setForm({ ...form, cd_spot: null })}>tirar</button></>
              : <span className="text-xs text-muted-foreground">Sem local marcado</span>}
          </div></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: !!v })} />Ativo</label>
      </div>
      <DialogFooter><Button variant="ghost" onClick={() => setForm(null)}>Cancelar</Button><Button disabled={save.isPending} onClick={() => save.mutate(form)}>Salvar</Button></DialogFooter>
    </DialogContent></Dialog>}
    <AlertDialog open={!!del} onOpenChange={(o) => !o && setDel(null)}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Excluir {del?.name}?</AlertDialogTitle>
        <AlertDialogDescription>O item sai do catálogo. Se ele já teve movimentação, entrega ou requisição, não pode ser excluído: nesse caso, edite e desmarque Ativo.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel>
        <AlertDialogAction disabled={remove.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); if (del) remove.mutate(del.id); }}>Excluir</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    {form && picking !== undefined && <Dialog open onOpenChange={(o) => !o && setPicking(undefined)}><DialogContent className="max-w-5xl">
      <DialogHeader><DialogTitle>Onde fica {form.name.trim() || "o item"}?</DialogTitle>
        <DialogDescription>Clique na caixa onde o item fica. Na área reservada de estoque (faixa amarela), clique no palete. Passe o mouse para ver o que já está em cada caixa.</DialogDescription></DialogHeader>
      <div className="relative h-[60vh] min-h-80 rounded-xl border border-border bg-card">
        <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Carregando a maquete 3D…</div>}>
          <CdModel3D onPickSpot={setPicking} selectedBox={cdSpotKey(picking ?? null)}
            marks={(items.data ?? []).filter((i) => i.id !== form.id).flatMap((i) => { const k = cdSpotKey(parseCdSpot(i.cd_spot)); return k ? [{ key: k, state: "ok" as const, label: i.name as string }] : []; })} />
        </Suspense></div>
      <DialogFooter className="items-center sm:justify-between"><span className="text-sm">{picking ? cdSpotLabel(picking) : "Nenhuma caixa escolhida"}</span>
        <div className="flex gap-2"><Button variant="ghost" onClick={() => setPicking(undefined)}>Cancelar</Button>
          <Button disabled={!picking} onClick={() => { setForm({ ...form, cd_spot: picking ?? null }); setPicking(undefined); }}>Usar esta caixa</Button></div></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
