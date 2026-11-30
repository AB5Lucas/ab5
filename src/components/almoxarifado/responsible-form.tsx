import { useState } from "react";
import { useClientsList, useScUsers } from "@/components/compras/sc-shared";
import { SearchSelect } from "@/components/search-select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlmField, AlmSelect } from "./fields";

export function AlmResponsibleForm({ onClose }: { onClose: () => void }) {
  const clients = useClientsList(); const users = useScUsers();
  const [f, setF] = useState({ name: "", kind: "Obra", client: "", cc: "", titular: "", substitute: "", active: true });
  const set = (key: Exclude<keyof typeof f, "active">, value: string) => setF((s) => ({ ...s, [key]: value }));
  const options = (users.data ?? []).filter((u) => u.active).map((u) => ({ value: u.id, label: u.full_name || u.email || "—" }));
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Responsável do almoxarifado</DialogTitle><DialogDescription>Salvamento indisponível enquanto o Almoxarifado aguarda ativação.</DialogDescription></DialogHeader><div className="grid gap-3 sm:grid-cols-2">
    <AlmField label="Almoxarifado *" id="alm-name"><Input id="alm-name" value={f.name} onChange={(e) => set("name", e.target.value)} /></AlmField>
    <AlmField label="Tipo *"><AlmSelect id="alm-kind" value={f.kind} onChange={(v) => set("kind", v)} options={["Central", "Obra"]} /></AlmField>
    <div className="sm:col-span-2"><AlmField label={f.kind === "Obra" ? "Cliente vinculado *" : "Cliente vinculado"} id="alm-linked"><SearchSelect id="alm-linked" value={f.client} onChange={(v) => set("client", v)} options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} /></AlmField></div>
    <AlmField label="Centro de custo padrão" id="alm-cc"><Input id="alm-cc" value={f.cc} onChange={(e) => set("cc", e.target.value)} /></AlmField>
    <AlmField label="Ativo" id="alm-active"><Switch id="alm-active" checked={f.active} onCheckedChange={(active) => setF((s) => ({ ...s, active }))} /></AlmField>
    <div className="sm:col-span-2"><AlmField label="Responsável titular *" id="alm-titular"><SearchSelect id="alm-titular" value={f.titular} onChange={(v) => set("titular", v)} options={options} searchPlaceholder="Digite o nome" /></AlmField></div>
    <div className="sm:col-span-2"><AlmField label="Responsável substituto" id="alm-sub"><SearchSelect id="alm-sub" value={f.substitute} onChange={(v) => set("substitute", v)} options={options.filter((o) => o.value !== f.titular)} searchPlaceholder="Digite o nome" /></AlmField></div>
  </div><DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled title="Aguardando ativação dos registros">Salvar</Button></DialogFooter></DialogContent></Dialog>;
}