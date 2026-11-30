import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useClientsList, useScUsers } from "@/components/compras/sc-shared";
import { SearchSelect } from "@/components/search-select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlmField, AlmSelect } from "./fields";
import { almRpc } from "./use-alm";

type Wh = { id: string; name: string; kind: string; client_id: string | null; cc_code: string | null; titular_id: string; substitute_id: string | null; active: boolean };
const KINDS = { Central: "central", Obra: "obra" } as const;

export function AlmResponsibleForm({ onClose, editing }: { onClose: () => void; editing?: Wh | null }) {
  const clients = useClientsList(); const users = useScUsers(); const qc = useQueryClient();
  const [f, setF] = useState({ name: editing?.name ?? "", kind: editing?.kind === "central" ? "Central" : "Obra", client: editing?.client_id ?? "", cc: editing?.cc_code ?? "",
    titular: editing?.titular_id ?? "", substitute: editing?.substitute_id ?? "", active: editing?.active ?? true });
  const set = (key: Exclude<keyof typeof f, "active">, value: string) => setF((s) => ({ ...s, [key]: value }));
  const options = (users.data ?? []).filter((u) => u.active).map((u) => ({ value: u.id, label: u.full_name || u.email || "—" }));
  const save = useMutation({
    mutationFn: () => almRpc("alm_warehouse_save", { _p: { id: editing?.id ?? "", name: f.name, kind: KINDS[f.kind as keyof typeof KINDS], client_id: f.client, cc_code: f.cc, titular_id: f.titular, substitute_id: f.substitute, active: f.active } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["alm-warehouses"] }); toast.success("Almoxarifado salvo."); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const ok = f.name.trim() && f.titular && (f.kind === "Central" || f.client);
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing ? "Editar almoxarifado" : "Novo almoxarifado"}</DialogTitle><DialogDescription>Titular e substituto atendem as requisições deste almoxarifado.</DialogDescription></DialogHeader><div className="grid gap-3 sm:grid-cols-2">
    <AlmField label="Almoxarifado *" id="alm-name"><Input id="alm-name" value={f.name} onChange={(e) => set("name", e.target.value)} /></AlmField>
    <AlmField label="Tipo *"><AlmSelect id="alm-kind" value={f.kind} onChange={(v) => set("kind", v)} options={["Central", "Obra"]} /></AlmField>
    <div className="sm:col-span-2"><AlmField label={f.kind === "Obra" ? "Cliente vinculado *" : "Cliente vinculado"} id="alm-linked"><SearchSelect id="alm-linked" value={f.client} onChange={(v) => set("client", v)} options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} /></AlmField></div>
    <AlmField label="Centro de custo padrão" id="alm-cc"><Input id="alm-cc" value={f.cc} onChange={(e) => set("cc", e.target.value)} /></AlmField>
    <AlmField label="Ativo" id="alm-active"><Switch id="alm-active" checked={f.active} onCheckedChange={(active) => setF((s) => ({ ...s, active }))} /></AlmField>
    <div className="sm:col-span-2"><AlmField label="Responsável titular *" id="alm-titular"><SearchSelect id="alm-titular" value={f.titular} onChange={(v) => set("titular", v)} options={options} searchPlaceholder="Digite o nome" /></AlmField></div>
    <div className="sm:col-span-2"><AlmField label="Responsável substituto" id="alm-sub"><SearchSelect id="alm-sub" value={f.substitute} onChange={(v) => set("substitute", v)} options={options.filter((o) => o.value !== f.titular)} searchPlaceholder="Digite o nome" /></AlmField></div>
  </div><DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!ok || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Salvando…" : "Salvar"}</Button></DialogFooter></DialogContent></Dialog>;
}
