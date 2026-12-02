import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHeader, TableRow } from "@/components/ui/table";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { setTcProductNow, syncTcNow } from "@/lib/billing-sync.functions";
import { RUN_STATUS, syncPoll } from "@/components/industry-billing";
import { TC_CLIENT, TC_ITEM_PREFIX, TC_START, tcFile } from "@/lib/tc-sync";

const brl = (n: number | null) => (n == null ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const when = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const br = (d: string | null) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const year = () => new Date(Date.now() - 3 * 3600_000).getUTCFullYear();
const RESULT = (r: any) => (!r.work_id ? "Pendente" : r.action === "created" ? "Lançado pela leitura" : "Já estava lançado");
const TABLE: Record<string, string> = { "3c-faturamento": "Faturamento", "3c-ordens": "Ordens de serviço" };
const one = (get: (r: any) => unknown) => (r: any) => [String(get(r) ?? "")];
const num = (r: any) => Number(r.value ?? 0);
const COLS: ColumnDef<any>[] = [
  { key: "data", label: "Data", values: one((r) => br(r.ref_month)), sort: (r) => String(r.ref_month) },
  { key: "orc", label: "Nº Orç.", values: one((r) => r.quote) },
  { key: "pedido", label: "Pedido", values: one((r) => r.order_number) },
  { key: "descricao", label: "Descrição", values: one((r) => r.description) },
  { key: "valor", label: "Valor", values: one((r) => brl(num(r))), sort: num },
  { key: "tabela", label: "Tabela", values: one((r) => TABLE[r.source] ?? r.source) },
  { key: "info", label: "NF / Status", values: one((r) => r.sheet_status) },
  { key: "resultado", label: "Resultado", values: one(RESULT) },
  { key: "servico", label: "Serviço", values: one((r) => r.works?.name ?? "") },
  { key: "obs", label: "Observação", values: one((r) => r.notes) },
];

/**
 * Pedidos › Três Corações: leitura diária (06h, job billing-sync) da planilha "GM - FATURAMENTO - <ano>.xlsx", abas de
 * agosto/2026 em diante. Cada pedido vira uma linha do serviço do produto (lib/tc-sync.ts); produto sem serviço fica
 * pendente aqui até alguém escolher o serviço.
 */
export function TcOrders() {
  const qc = useQueryClient();
  const syncFn = useServerFn(syncTcNow);
  const chooseFn = useServerFn(setTcProductNow);
  const runs = useQuery({
    queryKey: ["tc-sync", "runs"],
    refetchInterval: (q) => syncPoll(q.state.data),
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_sync_runs").select("*").eq("category", "tres_coracoes").order("started_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });
  const items = useQuery({
    queryKey: ["tc-sync", "items"],
    queryFn: async () => {
      const { data, error } = await supabase.from("mars_sync_items").select("*, works(name)").like("key", `${TC_ITEM_PREFIX}%`).order("ref_month", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const works = useQuery({
    queryKey: ["tc-sync", "works"],
    queryFn: async () => {
      const { data, error } = await supabase.from("works").select("id, name, active, clients!inner(name)").eq("clients.name", TC_CLIENT).order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; active: boolean | null }[];
    },
  });
  const done = async (r: any) => {
    if (r?.status === "completed" || r?.status === "completed_pending") {
      toast.success(`Leitura concluída: ${r.added ?? 0} pedido(s) lançado(s), ${r.updated ?? 0} acertado(s)${r.pending ? `, ${r.pending} pendente(s)` : ""}`);
    } else if (r?.status === "saved") toast.success("Escolha salva; os pedidos entram na próxima leitura");
    else toast.warning(`${RUN_STATUS[r?.status] ?? r?.status}${r?.message ? ` · ${r.message}` : ""}`);
    await qc.invalidateQueries({ queryKey: ["tc-sync"] });
    await qc.invalidateQueries({ queryKey: ["work-result"] });
  };
  const sync = useMutation({ mutationFn: () => syncFn(), onSuccess: done, onError: (e: Error) => toast.error(e.message) });
  const choose = useMutation({
    mutationFn: (v: { product: string; workId: string }) => chooseFn({ data: v }),
    onSuccess: done,
    onError: (e: Error) => toast.error(e.message),
  });
  const last = runs.data?.[0];
  const all = items.data ?? [];
  // Produtos pendentes: um seletor por produto (a escolha vale para todos os pedidos dele, agora e nas próximas leituras).
  const pendingProducts = useMemo(() => {
    const m = new Map<string, { count: number; total: number }>();
    for (const r of all.filter((x) => !x.work_id)) {
      const p = String(r.category ?? "");
      const cur = m.get(p) ?? { count: 0, total: 0 };
      m.set(p, { count: cur.count + 1, total: cur.total + num(r) });
    }
    return [...m];
  }, [all]);
  const [filters, setFilters] = useState<ColumnFilters>({});
  const [sort, setSort] = useState<ColumnSort>(null);
  const rows = useMemo(() => applyColumnFilters(all, COLS, filters, sort), [all, filters, sort]);
  const total = rows.reduce((a: number, r: any) => a + num(r), 0);
  const file = tcFile(year());
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="text-sm">
          <p className="font-medium">{file.split("/").pop()}</p>
          <p className="text-muted-foreground">{file} · abas de {br(`${TC_START}-01`).slice(3)} em diante · consulta diária às 06h</p>
        </div>
        <Button onClick={() => sync.mutate()} disabled={sync.isPending || choose.isPending}>
          <RefreshCw className={`h-4 w-4 ${sync.isPending ? "animate-spin" : ""}`} />{sync.isPending ? "Sincronizando…" : "Sincronizar"}
        </Button>
      </div>
      <div className="border-b border-border pb-3 text-sm">
        <p>Última leitura: <strong>{when(last?.started_at ?? null)}</strong></p>
        <p className="text-muted-foreground">
          {last ? `${RUN_STATUS[last.status] ?? last.status} · ${last.analyzed} linhas · ${last.inserted} lançados · ${last.updated} acertados · ${last.pending} pendentes · ${last.ignored} ignorados` : "Nenhuma leitura registrada"}
        </p>
        {last?.error_message && (
          <p role="alert" className={`mt-1 ${last.status.includes("error") ? "text-destructive" : "text-muted-foreground"}`}>
            {last.status.includes("error") && <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />}{last.error_message}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Cada pedido da planilha entra como uma linha (número, valor e data) do serviço do produto da descrição: BATATA no Limpeza Setor de
        Batatas, EXTRUSADOS no Yokitos, AMENDOIM no Amendoim. Do faturamento vale a data de conclusão; das ordens de serviço, só as linhas com
        Nº PC, com a data de programação. As colunas Cliente e Categoria não são usadas. Pedido que já está num serviço fica nele e recebe o
        valor e a data da planilha. O arquivo do ano seguinte (GM - FATURAMENTO - {year() + 1}.xlsx) passa a ser lido na virada do ano.
      </p>
      {pendingProducts.length > 0 && (
        <div className="panel space-y-3 border-destructive/40 p-3">
          <p className="text-sm font-medium text-destructive"><AlertTriangle className="mr-1 inline h-4 w-4" />Pedidos sem serviço: escolha o serviço de cada produto</p>
          {pendingProducts.map(([product, info]) => (
            <div key={product} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="min-w-40 font-medium">{product || "Sem produto"}</span>
              <span className="text-muted-foreground">{info.count} pedido{info.count === 1 ? "" : "s"} · {brl(info.total)}</span>
              <Select disabled={choose.isPending || !product} onValueChange={(workId) => choose.mutate({ product, workId })}>
                <SelectTrigger className="w-72"><SelectValue placeholder="Escolher o serviço" /></SelectTrigger>
                <SelectContent>
                  {(works.data ?? []).filter((w) => w.active !== false).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}
      <div className="panel overflow-x-auto">
        <Table className="text-xs">
          <TableHeader><TableRow>{COLS.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(all, COLS, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />)}</TableRow></TableHeader>
          <TableBody>
            {!rows.length ? (
              <TableRow><TableCell colSpan={COLS.length} className="text-center text-muted-foreground">{items.isLoading ? "Carregando..." : all.length ? "Nenhuma linha com esses filtros." : "Nada lido ainda."}</TableCell></TableRow>
            ) : rows.map((r: any) => (
              <TableRow key={r.key}>
                <TableCell className="whitespace-nowrap">{br(r.ref_month)}</TableCell>
                <TableCell className="whitespace-nowrap">{r.quote ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">{r.order_number ?? "—"}</TableCell>
                <TableCell className="min-w-64">{r.description}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">{brl(num(r))}</TableCell>
                <TableCell className="whitespace-nowrap">{TABLE[r.source] ?? r.source}</TableCell>
                <TableCell className="whitespace-nowrap">{r.sheet_status ?? "—"}</TableCell>
                <TableCell><Badge variant="outline" className={!r.work_id ? "text-destructive" : r.action === "created" ? "text-success" : "text-muted-foreground"}>{RESULT(r)}</Badge></TableCell>
                <TableCell className="min-w-48">{r.works?.name ?? "—"}</TableCell>
                <TableCell className="min-w-48 text-muted-foreground">{r.notes ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={4} className="font-medium">Total de pedidos · {rows.length} linha{rows.length === 1 ? "" : "s"}{rows.length !== all.length ? ` de ${all.length}` : ""}</TableCell>
              <TableCell className="whitespace-nowrap font-medium tabular-nums">{brl(total)}</TableCell>
              <TableCell colSpan={5} />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
