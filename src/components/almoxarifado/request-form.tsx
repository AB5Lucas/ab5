import { useState } from "react";
import { Lock } from "lucide-react";
import { useClientsList, useScUsers, todayISO } from "@/components/compras/sc-shared";
import { useCurrentUser } from "@/hooks/use-auth";
import { SC_CATEGORIES, SC_NATURES, SC_PRIORITIES, FIXED_OBSERVERS } from "@/lib/purchase-requests";
import { SearchSelect } from "@/components/search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlmField, AlmSelect } from "./fields";

export function AlmRequestForm({ onClose }: { onClose: () => void }) {
  const clients = useClientsList();
  const users = useScUsers();
  const { profile } = useCurrentUser();
  const [f, setF] = useState({ category: "", nature: "", priority: "", client: "", warehouseDue: "", itemsDue: "", delivery: "AB5", place: "", justification: "", notes: "" });
  const [observers, setObservers] = useState<string[]>([]);
  const set = (key: keyof typeof f, value: string) => setF((s) => ({ ...s, [key]: value }));
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Nova requisição</DialogTitle><DialogDescription>Salvamento indisponível enquanto o Almoxarifado aguarda ativação.</DialogDescription></DialogHeader>
    <div className="border-b border-border pb-3 text-sm"><span className="text-muted-foreground">Requisitante</span><p className="font-medium">{profile?.full_name ?? "—"}</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <AlmField label="Almoxarifado *" id="alm-warehouse"><Input id="alm-warehouse" disabled placeholder="Aguardando cadastro dos responsáveis" /></AlmField>
      <AlmField label="Categoria *"><AlmSelect id="alm-category" value={f.category} onChange={(v) => set("category", v)} options={SC_CATEGORIES} /></AlmField>
      <AlmField label="Natureza da compra *"><AlmSelect id="alm-nature" value={f.nature} onChange={(v) => set("nature", v)} options={SC_NATURES} /></AlmField>
      <AlmField label="Prioridade *"><AlmSelect id="alm-priority" value={f.priority} onChange={(v) => set("priority", v)} options={SC_PRIORITIES.map((p) => p.value)} /></AlmField>
      <AlmField label="Cliente *" id="alm-client"><SearchSelect id="alm-client" value={f.client} onChange={(v) => set("client", v)} options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente" /></AlmField>
      <AlmField label="Local de entrega *"><AlmSelect id="alm-delivery" value={f.delivery} onChange={(v) => set("delivery", v)} options={["AB5", "Cliente", "Retirar", "Outro"]} /></AlmField>
      <AlmField label="Data prazo Almoxarifado *" id="alm-due"><Input id="alm-due" type="date" min={todayISO()} value={f.warehouseDue} onChange={(e) => set("warehouseDue", e.target.value)} /></AlmField>
      <AlmField label="Data prazo dos itens *" id="alm-items-due"><Input id="alm-items-due" type="date" min={f.warehouseDue || todayISO()} value={f.itemsDue} onChange={(e) => set("itemsDue", e.target.value)} /></AlmField>
      {f.delivery === "Outro" && <AlmField label="Endereço / local *" id="alm-place"><Input id="alm-place" value={f.place} onChange={(e) => set("place", e.target.value)} /></AlmField>}
      <div className="sm:col-span-2"><AlmField label="Justificativa *" id="alm-just"><Textarea id="alm-just" value={f.justification} onChange={(e) => set("justification", e.target.value)} /></AlmField></div>
      <div className="sm:col-span-2"><AlmField label="Observações" id="alm-notes"><Textarea id="alm-notes" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></AlmField></div>
    </div>
    <AlmField label="Observadores em cópia"><div className="mb-2 flex flex-wrap gap-2">{[...FIXED_OBSERVERS, ...observers].map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-xs">{names.get(id) ?? "…"}{FIXED_OBSERVERS.includes(id) ? <Lock className="h-3 w-3" /> : <Button size="icon" variant="ghost" className="h-4 w-4" aria-label={`Remover ${names.get(id) ?? "observador"}`} onClick={() => setObservers((s) => s.filter((x) => x !== id))}>×</Button>}</span>)}</div><SearchSelect value="" onChange={(v) => setObservers((s) => [...s, v])} options={(users.data ?? []).filter((u) => u.active && !FIXED_OBSERVERS.includes(u.id) && !observers.includes(u.id)).map((u) => ({ value: u.id, label: u.full_name || u.email || "—" }))} placeholder="Incluir observador" /></AlmField>
    <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled title="Aguardando ativação dos registros">Criar e incluir itens</Button></DialogFooter>
  </DialogContent></Dialog>;
}