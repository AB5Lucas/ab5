import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { AlmRequestForm } from "@/components/almoxarifado/request-form";
import { AlmRequestDetail } from "@/components/almoxarifado/request-detail";
import { AlmField } from "@/components/almoxarifado/fields";
import { useAlmRequests, useWarehouses } from "@/components/almoxarifado/use-alm";
import { useClientsList, todayISO } from "@/components/compras/sc-shared";
import { deadlineState, requestStatus } from "@/lib/almoxarifado";

export const Route = createFileRoute("/_authenticated/almoxarifado/requisicoes")({
  validateSearch: (s: Record<string, unknown>) => ({ req: typeof s["req"] === "string" ? (s["req"] as string) : undefined }),
  head: () => ({ meta: [{ title: "Requisições do Almoxarifado | AB5 Hub" }, { name: "description", content: "Requisições de materiais por almoxarifado, atendimento e encaminhamento para Compras no AB5 Hub." }] }),
  component: Page,
});
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const STATUSES = ["REQUISIÇÃO ENVIADA", "EM ATENDIMENTO", "AGUARDANDO SC", "SC GERADA", "ATENDIDA", "CANCELADA"];
const dlClass = (s: string) => s === "Atrasada" ? "text-destructive font-medium" : s === "Vence hoje" || s === "Vence amanhã" ? "text-amber-600 font-medium" : "text-muted-foreground";

function Page() {
  const { req } = Route.useSearch(); const nav = Route.useNavigate();
  const [creating, setCreating] = useState(false);
  const [whF, setWhF] = useState<string[]>([]); const [stF, setStF] = useState<string[]>([]); const [text, setText] = useState("");
  const data = useAlmRequests(); const whs = useWarehouses(); const clients = useClientsList();
  const today = todayISO();
  const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name]));
  const cName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const rows = useMemo(() => (data.data?.requests ?? []).map((r) => {
    const items = (data.data?.items ?? []).filter((i) => i.request_id === r.id);
    return { r, status: requestStatus(items, r.cancelled), dl: deadlineState(r.warehouse_due, today, !r.cancelled && items.some((i) => i.status === "REQUISIÇÃO ENVIADA")) };
  }), [data.data, today]);
  const seenWh = [...new Set(rows.map((x) => x.r.warehouse_id))];
  const t = text.trim().toLowerCase();
  const shown = rows.filter((x) => (!whF.length || whF.includes(x.r.warehouse_id)) && (!stF.length || stF.includes(x.status))
    && (!t || `${x.r.number} ${x.r.requester_name} ${cName.get(x.r.client_id) ?? ""}`.toLowerCase().includes(t)));
  return <div className="space-y-4"><PageHeader title="Requisições" />
    <div className="flex flex-wrap items-end gap-3">
      {seenWh.length > 1 && <MultiFilter title="Almoxarifado" options={seenWh.map((id) => ({ value: id, label: whName.get(id) ?? "—" }))} values={whF} onChange={setWhF} />}
      <MultiFilter title="Status" options={STATUSES.map((s) => ({ value: s, label: s }))} values={stF} onChange={setStF} />
      <AlmField label="Busca" id="alm-q"><Input id="alm-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nº, requisitante ou cliente" /></AlmField>
      <Button className="sm:ml-auto" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Nova requisição</Button></div>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Nº da requisição", "Data", "Status", "Requisitante", "Almoxarifado", "Cliente", "Prazo Almoxarifado", "Prazo dos itens", "Controle de prazo"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{shown.length ? shown.map(({ r, status, dl }) => <TableRow key={r.id} className="cursor-pointer" onClick={() => nav({ search: { req: r.id } })}>
        <TableCell className="font-medium underline-offset-2 hover:underline">{r.number}</TableCell><TableCell>{br(r.created_at.slice(0, 10))}</TableCell><TableCell className="whitespace-nowrap">{status}</TableCell>
        <TableCell>{r.requester_name}</TableCell><TableCell>{whName.get(r.warehouse_id) ?? "—"}</TableCell><TableCell>{cName.get(r.client_id) ?? "—"}</TableCell>
        <TableCell>{br(r.warehouse_due)}</TableCell><TableCell>{br(r.items_due)}</TableCell><TableCell className={dlClass(dl)}>{dl}</TableCell></TableRow>)
        : <TableRow><TableCell colSpan={9} className="h-32 text-center text-muted-foreground">{data.isLoading ? "Carregando…" : "Nenhuma requisição."}</TableCell></TableRow>}</TableBody></Table></div>
    {creating && <AlmRequestForm onClose={() => setCreating(false)} onCreated={(id) => nav({ search: { req: id } })} />}
    {req && <AlmRequestDetail id={req} onClose={() => nav({ search: { req: undefined } })} />}
  </div>;
}
