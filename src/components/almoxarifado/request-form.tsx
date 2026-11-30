import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useClientsList, useScUsers, todayISO } from "@/components/compras/sc-shared";
import { useCurrentUser } from "@/hooks/use-auth";
import { SC_CATEGORIES, SC_NATURES, SC_PRIORITIES, FIXED_OBSERVERS } from "@/lib/purchase-requests";
import { dueError } from "@/lib/almoxarifado";
import { SearchSelect } from "@/components/search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlmField, AlmSelect } from "./fields";
import { almRpc, useWarehouses } from "./use-alm";

const DELIVERY = { AB5: "ab5", Cliente: "cliente", Retirar: "retirar", Outro: "outro" } as const;
type Line = { k: number; quantity: string; unit: string; description: string; notes: string; work_id: string; budget: string };
const blank = (k: number): Line => ({ k, quantity: "", unit: "UN", description: "", notes: "", work_id: "", budget: "" });

export function AlmRequestForm({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) {
  const clients = useClientsList(); const users = useScUsers(); const whs = useWarehouses(); const qc = useQueryClient();
  const { profile, user } = useCurrentUser();
  const active = (whs.data ?? []).filter((w) => w.active);
  const [f, setF] = useState({ warehouse: "", category: "", nature: "", priority: "", client: "", warehouseDue: "", itemsDue: "", delivery: "AB5", place: "", justification: "", notes: "" });
  const [observers, setObservers] = useState<string[]>([]);
  const [lines, setLines] = useState<Line[]>([blank(1)]);
  const set = (key: keyof typeof f, value: string) => setF((s) => ({ ...s, [key]: value }));
  const wh = active.find((w) => w.id === f.warehouse) ?? (active.length === 1 ? active[0] : undefined);
  const pickWh = (id: string) => { const w = active.find((x) => x.id === id); setF((s) => ({ ...s, warehouse: id, client: s.client || w?.client_id || "" })); };
  const works = useQuery({ queryKey: ["alm-works", f.client], enabled: !!f.client,
    queryFn: async () => (await supabase.from("works").select("id, name").eq("client_id", f.client).eq("active", true).order("name")).data ?? [] });
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const fixed = [...FIXED_OBSERVERS, ...(wh ? [wh.titular_id] : [])].filter((id, i, a) => id !== user?.id && a.indexOf(id) === i);
  const today = todayISO();
  const due = dueError(f.warehouseDue, f.itemsDue, today);
  const full = lines.filter((l) => l.description.trim() && Number(l.quantity) > 0 && l.unit.trim());
  const missing = !wh ? "Escolha o almoxarifado" : !f.category || !f.nature || !f.priority || !f.client || !f.justification.trim() || (f.delivery === "Outro" && !f.place.trim()) ? "Preencha os campos obrigatórios (*)" : due ?? (!full.length ? "Inclua ao menos um item completo" : full.length < lines.filter((l) => l.description || l.quantity).length ? "Há item incompleto (quantidade, unidade e descrição)" : full.some((l) => l.budget.trim() && !(Number(l.budget.replace(",", ".")) > 0)) ? "A verba do item deve ser maior que zero" : null);
  const create = useMutation({
    mutationFn: () => almRpc<string>("alm_request_create", {
      _p: { warehouse_id: wh!.id, category: f.category, nature: f.nature, priority: f.priority, client_id: f.client, delivery_kind: DELIVERY[f.delivery as keyof typeof DELIVERY],
        delivery_place: f.place, warehouse_due: f.warehouseDue, items_due: f.itemsDue, justification: f.justification, notes: f.notes, observer_ids: observers },
      _items: full.map((l) => ({ quantity: Number(l.quantity), unit: l.unit, description: l.description, notes: l.notes, work_id: l.work_id, budget: l.budget.trim() ? Number(l.budget.replace(",", ".")) : null })),
    }),
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["alm-requests"] }); toast.success("Requisição enviada ao almoxarifado."); onClose(); onCreated?.(id); },
    onError: (e: Error) => toast.error(e.message),
  });
  const upd = (k: number, patch: Partial<Line>) => setLines((s) => s.map((l) => (l.k === k ? { ...l, ...patch } : l)));
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90dvh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle>Nova requisição</DialogTitle><DialogDescription>O número (REQ-…) é gerado ao enviar.</DialogDescription></DialogHeader>
    <div className="border-b border-border pb-3 text-sm"><span className="text-muted-foreground">Requisitante</span><p className="font-medium">{profile?.full_name ?? "—"}</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      {active.length !== 1 ? <AlmField label="Almoxarifado *" id="alm-warehouse"><SearchSelect id="alm-warehouse" value={f.warehouse} onChange={pickWh} options={active.map((w) => ({ value: w.id, label: w.name }))} placeholder="Selecione o almoxarifado" /></AlmField>
        : <AlmField label="Almoxarifado"><p className="py-2 text-sm font-medium">{active[0]!.name}</p></AlmField>}
      <AlmField label="Categoria *"><AlmSelect id="alm-category" value={f.category} onChange={(v) => set("category", v)} options={SC_CATEGORIES} /></AlmField>
      <AlmField label="Natureza da compra *"><AlmSelect id="alm-nature" value={f.nature} onChange={(v) => set("nature", v)} options={SC_NATURES} /></AlmField>
      <AlmField label="Prioridade *"><AlmSelect id="alm-priority" value={f.priority} onChange={(v) => set("priority", v)} options={SC_PRIORITIES.map((p) => p.value)} /></AlmField>
      <AlmField label="Cliente *" id="alm-client"><SearchSelect id="alm-client" value={f.client} onChange={(v) => { set("client", v); setLines((s) => s.map((l) => ({ ...l, work_id: "" }))); }} options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente" /></AlmField>
      <AlmField label="Local de entrega *"><AlmSelect id="alm-delivery" value={f.delivery} onChange={(v) => set("delivery", v)} options={Object.keys(DELIVERY)} /></AlmField>
      <AlmField label="Data prazo Almoxarifado *" id="alm-due"><Input id="alm-due" type="date" min={today} value={f.warehouseDue} onChange={(e) => set("warehouseDue", e.target.value)} /></AlmField>
      <AlmField label="Data prazo dos itens *" id="alm-items-due"><Input id="alm-items-due" type="date" min={f.warehouseDue || today} value={f.itemsDue} onChange={(e) => set("itemsDue", e.target.value)} /></AlmField>
      {f.delivery === "Outro" && <AlmField label="Endereço / local *" id="alm-place"><Input id="alm-place" value={f.place} onChange={(e) => set("place", e.target.value)} /></AlmField>}
      <div className="sm:col-span-2"><AlmField label="Justificativa *" id="alm-just"><Textarea id="alm-just" value={f.justification} onChange={(e) => set("justification", e.target.value)} /></AlmField></div>
      <div className="sm:col-span-2"><AlmField label="Observações" id="alm-notes"><Textarea id="alm-notes" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></AlmField></div>
    </div>
    <AlmField label="Observadores em cópia"><div className="mb-2 flex flex-wrap gap-2">{[...fixed, ...observers].map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-xs">{names.get(id) ?? "…"}{fixed.includes(id) ? <Lock className="h-3 w-3" /> : <Button size="icon" variant="ghost" className="h-4 w-4" aria-label={`Remover ${names.get(id) ?? "observador"}`} onClick={() => setObservers((s) => s.filter((x) => x !== id))}>×</Button>}</span>)}</div><SearchSelect value="" onChange={(v) => setObservers((s) => [...s, v])} options={(users.data ?? []).filter((u) => u.active && u.id !== user?.id && !fixed.includes(u.id) && !observers.includes(u.id)).map((u) => ({ value: u.id, label: u.full_name || u.email || "—" }))} placeholder="Incluir observador" /></AlmField>
    <div className="space-y-2"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Itens</h3><Button size="sm" variant="outline" onClick={() => setLines((s) => [...s, blank(Math.max(0, ...s.map((l) => l.k)) + 1)])}><Plus className="h-4 w-4" />Item</Button></div>
      {lines.map((l, i) => <div key={l.k} className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-[2.5rem_5rem_5rem_minmax(0,1fr)_7rem_minmax(0,12rem)_auto] sm:items-end">
        <span className="pb-2 text-xs text-muted-foreground">{i + 1}</span>
        <AlmField label="Qtd *"><Input type="number" min="0" step="any" value={l.quantity} onChange={(e) => upd(l.k, { quantity: e.target.value })} /></AlmField>
        <AlmField label="Un. *"><Input value={l.unit} onChange={(e) => upd(l.k, { unit: e.target.value.toUpperCase() })} /></AlmField>
        <AlmField label="Descrição *"><Input value={l.description} onChange={(e) => upd(l.k, { description: e.target.value })} /></AlmField>
        <AlmField label="Verba (R$)"><Input type="number" min="0" step="0.01" value={l.budget} onChange={(e) => upd(l.k, { budget: e.target.value })} /></AlmField>
        <AlmField label="Serviço / CC"><SearchSelect value={l.work_id} onChange={(v) => upd(l.k, { work_id: v })} options={(works.data ?? []).map((w) => ({ value: w.id, label: w.name }))} placeholder={f.client ? "Rateio" : "Escolha o cliente"} /></AlmField>
        <Button size="icon" variant="ghost" aria-label="Remover item" disabled={lines.length === 1} onClick={() => setLines((s) => s.filter((x) => x.k !== l.k))}><Trash2 className="h-4 w-4" /></Button>
        <div className="sm:col-span-7"><Input placeholder="Observações do item" value={l.notes} onChange={(e) => upd(l.k, { notes: e.target.value })} /></div>
      </div>)}
    </div>
    <DialogFooter className="items-center gap-2">{missing && <span className="mr-auto text-xs text-muted-foreground">{missing}</span>}<Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!!missing || create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Enviando…" : "Enviar requisição"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
