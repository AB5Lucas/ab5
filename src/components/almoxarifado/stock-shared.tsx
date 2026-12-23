import { useMemo } from "react";
import { SearchSelect } from "@/components/search-select";
import { useClientsList } from "@/components/compras/sc-shared";
import { useAlmItems, useAlmCollaborators, useAlmWorks } from "@/components/almoxarifado/use-catalog";
import { fmtQty, KIND_LABEL, type ItemKind } from "@/lib/almoxarifado-stock";
import { AlmField } from "./fields";
import { useWarehouses } from "./use-alm";
import { useServeWarehouses, useStock } from "./use-stock";

/** Almoxarifados ativos; com onlyServe, só os que o usuário pode movimentar. */
export function WarehousePick({ value, onChange, onlyServe = true, label = "Almoxarifado", exclude, id }: {
  value: string; onChange: (v: string) => void; onlyServe?: boolean; label?: string; exclude?: string; id?: string;
}) {
  const whs = useWarehouses(); const serve = useServeWarehouses();
  const opts = (whs.data ?? []).filter((w) => w.active && w.id !== exclude && (!onlyServe || serve.data?.has(w.id)));
  return <AlmField label={label} {...(id ? { id } : {})}><SearchSelect {...(id ? { id } : {})} value={value} onChange={onChange} placeholder="Escolha o almoxarifado" options={opts.map((w) => ({ value: w.id, label: w.name }))} /></AlmField>;
}

/** Item do catálogo, com o saldo do almoxarifado como dica. */
export function ItemPick({ value, onChange, warehouseId, kinds, label = "Item", onlyWithStock, id }: {
  value: string; onChange: (v: string) => void; warehouseId?: string | undefined; kinds?: readonly ItemKind[]; label?: string; onlyWithStock?: boolean; id?: string;
}) {
  const items = useAlmItems(); const stock = useStock();
  const qty = useMemo(() => new Map((stock.data ?? []).filter((s) => s.warehouse_id === warehouseId).map((s) => [s.item_id, Number(s.qty)])), [stock.data, warehouseId]);
  const opts = (items.data ?? []).filter((i) => (i.active || i.id === value) && (!kinds || kinds.includes(i.kind)) && (!onlyWithStock || (qty.get(i.id) ?? 0) > 0 || i.id === value))
    .map((i) => ({ value: i.id, label: `${i.code ? `${i.code} · ` : ""}${i.name}`, hint: `${KIND_LABEL[i.kind as ItemKind] ?? ""}${warehouseId ? ` · saldo ${fmtQty(qty.get(i.id) ?? 0)} ${i.unit}` : ""}` }));
  return <AlmField label={label} {...(id ? { id } : {})}><SearchSelect {...(id ? { id } : {})} value={value} onChange={onChange} placeholder="Escolha o item do catálogo" searchPlaceholder="Código ou nome" options={opts} /></AlmField>;
}

/** Cliente e serviço (o serviço filtra pelo cliente e preenche o cliente). */
export function ClientWorkPick({ client, work, onChange, clientLabel = "Cliente (custo)", optionalClient }: {
  client: string; work: string; onChange: (v: { client: string; work: string }) => void; clientLabel?: string; optionalClient?: boolean;
}) {
  const clients = useClientsList(); const works = useAlmWorks();
  const wopts = (works.data ?? []).filter((w) => (!client || w.client_id === client) && (w.active || w.is_stock || w.id === work));
  return <>
    <AlmField label={clientLabel}><SearchSelect value={client} onChange={(v) => onChange({ client: v, work: (works.data ?? []).find((w) => w.id === work)?.client_id === v ? work : "" })}
      placeholder={optionalClient ? "Opcional" : "Escolha o cliente"} options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} /></AlmField>
    <AlmField label="Serviço"><SearchSelect value={work} onChange={(v) => onChange({ client: (works.data ?? []).find((w) => w.id === v)?.client_id ?? client, work: v })}
      placeholder="Opcional" options={wopts.map((w) => ({ value: w.id, label: `${w.code ? `${w.code} · ` : ""}${w.name}` }))} /></AlmField>
  </>;
}

export function CollaboratorPick({ value, onChange, label = "Funcionário", placeholder = "Escolha o funcionário" }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string }) {
  const cols = useAlmCollaborators();
  const opts = (cols.data ?? []).filter((c) => c.status === "active" || c.id === value).map((c) => ({ value: c.id, label: c.full_name, hint: c.registration_number ?? undefined }));
  return <AlmField label={label}><SearchSelect value={value} onChange={onChange} placeholder={placeholder} searchPlaceholder="Nome ou matrícula" options={opts} /></AlmField>;
}

