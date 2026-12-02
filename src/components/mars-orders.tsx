import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHeader, TableRow } from "@/components/ui/table";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { syncMarsNow } from "@/lib/billing-sync.functions";
import { RUN_STATUS, syncPoll } from "@/components/industry-billing";
import { marsFile } from "@/lib/mars-sync";

const brl = (n: number | null) => (n == null ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const when = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const curMonth = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
const ACTION: Record<string, { label: string; cls: string }> = {
  created: { label: "Serviço criado", cls: "text-success" },
  existing: { label: "Já existia", cls: "text-muted-foreground" },
  contract: { label: "Medição do contrato", cls: "text-primary" },
};

const isSaldoIn = (r: any) => String(r.key).startsWith("SC:");
const one = (get: (r: any) => unknown) => (r: any) => [String(get(r) ?? "")];
const num = (r: any) => Number(r.value ?? 0);
/** Colunas das duas tabelas, com filtro e ordenação como no Excel (components/column-filter.tsx). */
const SALDO_COLS: ColumnDef<any>[] = [
  { key: "tipo", label: "Tipo", values: one((r) => r.category) },
  { key: "conta", label: "Conta", values: one((r) => r.requester) },
  { key: "ref", label: "Pedido / Nº Orç.", values: one((r) => (isSaldoIn(r) ? r.order_number ?? "Residual" : r.quote)) },
  { key: "descricao", label: "Descrição", values: one((r) => r.description) },
  { key: "valor", label: "Valor", values: one((r) => brl(num(r))), sort: num },
  { key: "abatimento", label: "Abatimento", values: one((r) => r.notes) },
  { key: "item", label: "Adicional de", values: one((r) => (isSaldoIn(r) ? "" : r.sheet_status)) },
  { key: "servico", label: "Serviço no Hub", values: one((r) => (r.work_id ? r.works?.name : "")) },
];
const MAIN_COLS: ColumnDef<any>[] = [
  { key: "orc", label: "Nº Orç.", values: one((r) => r.quote) },
  { key: "pedido", label: "Pedido", values: one((r) => r.order_number ?? "sem pedido") },
  { key: "descricao", label: "Descrição", values: one((r) => r.description) },
  { key: "valor", label: "Valor", values: one((r) => brl(num(r))), sort: num },
  { key: "cliente", label: "Cliente (MARS)", values: one((r) => r.requester) },
  { key: "categoria", label: "Categoria", values: one((r) => r.category) },
  { key: "status", label: "Status na planilha", values: one((r) => r.sheet_status) },
  { key: "aba", label: "Aba", values: one((r) => r.ref_month) },
  { key: "resultado", label: "Resultado", values: one((r) => ACTION[r.action]?.label ?? r.action) },
  { key: "servico", label: "Serviço", values: one((r) => (r.work_id ? r.works?.name : r.action === "contract" ? "Serviços do contrato" : "")) },
];

/**
 * Pedidos › MARS MM: leitura diária da planilha "Faturamento MARS <ano>.xlsx" (aba do mês, tabela GESTÃO DE ORDENS DE
 * SERVIÇOS). Cada item vira um serviço (BDI, andamento 100%, gestor Felipe Hideki Oki); cada item do CONTRATO
 * SANITATION (uma linha "Medição" por item) vira a linha do mês no serviço do contrato que já existe.
 */
export function MarsOrders() {
  const qc = useQueryClient();
  const fn = useServerFn(syncMarsNow);
  const [month, setMonth] = useState(curMonth());
  const [view, setView] = useState("all");
  const runs = useQuery({
    queryKey: ["mars-sync", "runs"],
    refetchInterval: (q) => syncPoll(q.state.data),
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_sync_runs").select("*").eq("category", "mars").order("started_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });
  const items = useQuery({
    queryKey: ["mars-sync", "items"],
    queryFn: async () => {
      // Linhas "3C…" são da aba Três Corações (mesma tabela de controle).
      const { data, error } = await supabase.from("mars_sync_items").select("*, works(name)").not("key", "like", "3C%").order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const sync = useMutation({
    mutationFn: () => fn({ data: { month } }),
    onSuccess: async (r: any) => {
      if (r?.status === "completed") toast.success(`Leitura concluída: ${r.created ?? 0} serviço(s) criado(s), ${r.updated ?? 0} atualizado(s)`);
      else toast.warning(`${RUN_STATUS[r?.status] ?? r?.status}${r?.message ? ` · ${r.message}` : ""}`);
      await qc.invalidateQueries({ queryKey: ["mars-sync"] });
      await qc.invalidateQueries({ queryKey: ["work-result"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const last = runs.data?.[0];
  // Saldo do cliente (aba SALDO CLIENTE): entradas e saídas ficam num quadro próprio, fora da lista dos itens.
  const main = useMemo(() => (items.data ?? []).filter((r) => r.source !== "saldo"), [items.data]);
  const saldoIn = useMemo(() => (items.data ?? []).filter((r) => r.source === "saldo" && String(r.key).startsWith("SC:")).sort((a, b) => String(a.key).localeCompare(String(b.key))), [items.data]);
  const saldoOut = useMemo(() => (items.data ?? []).filter((r) => r.source === "saldo" && String(r.key).startsWith("SD:")).sort((a, b) => String(a.quote ?? "").localeCompare(String(b.quote ?? ""))), [items.data]);
  const saldoLeft = saldoIn.reduce((a, r) => a + Number(r.value ?? 0), 0) - saldoOut.reduce((a, r) => a + Number(r.value ?? 0), 0);
  const rows = useMemo(() => main.filter((r) => view === "all" || r.action === view), [main, view]);
  // Filtros e ordenação por coluna (como no Excel) e totais no pé de cada tabela, sempre sobre as linhas filtradas.
  const [mainF, setMainF] = useState<ColumnFilters>({});
  const [mainS, setMainS] = useState<ColumnSort>(null);
  const [saldoF, setSaldoF] = useState<ColumnFilters>({});
  const [saldoS, setSaldoS] = useState<ColumnSort>(null);
  const saldoAll = useMemo(() => [...saldoIn, ...saldoOut], [saldoIn, saldoOut]);
  const saldoRows = useMemo(() => applyColumnFilters(saldoAll, SALDO_COLS, saldoF, saldoS), [saldoAll, saldoF, saldoS]);
  const mainRows = useMemo(() => applyColumnFilters(rows, MAIN_COLS, mainF, mainS), [rows, mainF, mainS]);
  const sumOf = (list: any[]) => list.reduce((a: number, r: any) => a + Number(r.value ?? 0), 0);
  const saldoInSum = sumOf(saldoRows.filter(isSaldoIn));
  const saldoOutSum = sumOf(saldoRows.filter((r) => !isSaldoIn(r)));
  // A medição cheia do contrato (C:<mês>) repete a soma dos itens do mesmo mês (CI:): no total entra uma vez só.
  const itemMonths = new Set(mainRows.filter((r) => String(r.key).startsWith("CI:")).map((r) => String(r.ref_month)));
  const isFullDup = (r: any) => String(r.key).startsWith("C:") && itemMonths.has(String(r.key).slice(2));
  const fullSkipped = mainRows.some(isFullDup);
  const mainTotal = sumOf(mainRows.filter((r) => !isFullDup(r)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="text-sm">
          <p className="font-medium">{marsFile(month).split("/").pop()}</p>
          <p className="text-muted-foreground">{marsFile(month)} · aba do mês, tabela Gestão de Ordens de Serviços · consulta diária às 06h</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="mars-ym" className="block">Mês da aba</Label>
            <Input id="mars-ym" type="month" min="2026-01" className="w-40" value={month} onChange={(e) => setMonth(e.target.value || curMonth())} />
          </div>
          <Button onClick={() => sync.mutate()} disabled={sync.isPending}>
            <RefreshCw className={`h-4 w-4 ${sync.isPending ? "animate-spin" : ""}`} />{sync.isPending ? "Sincronizando…" : "Sincronizar"}
          </Button>
        </div>
      </div>
      <div className="border-b border-border pb-3 text-sm">
        <p>Última leitura: <strong>{when(last?.started_at ?? null)}</strong> · Aba {last?.ref_month ?? "—"}</p>
        <p className="text-muted-foreground">
          {last ? `${RUN_STATUS[last.status] ?? last.status} · ${last.analyzed} linhas · ${last.inserted} serviços criados · ${last.updated} atualizados · ${last.ignored} ignorados` : "Nenhuma leitura registrada"}
        </p>
        {last?.error_message && (
          <p role="alert" className={`mt-1 ${last.status.includes("error") ? "text-destructive" : "text-muted-foreground"}`}>
            {last.status.includes("error") && <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />}{last.error_message}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Cada item da planilha vira um serviço próprio (não mensal), com BDI e andamento 100% (dá para mudar depois em Resultados). O
        CONTRATO SANITATION não cria serviço: cada item do contrato (linhas "Medição" abaixo dele na planilha) entra como a linha do mês
        no serviço que já existe, com o valor da planilha. A linha nasce sem número no começo do mês e recebe o pedido quando ele chega
        (pela planilha ou pelo faturamento da MARS com o valor do contrato); a nota cheia é repartida entre os serviços. Itens cancelados
        e pedidos já lançados em algum serviço não são criados de novo.
      </p>
      {(saldoIn.length > 0 || saldoOut.length > 0) && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Saldo do cliente <span className="font-normal text-muted-foreground">· aba SALDO CLIENTE · {new Set(saldoAll.map((r) => r.requester ?? "")).size} conta(s) · saldo atual {brl(saldoLeft)}</span></p>
          <p className="text-xs text-muted-foreground">
            Cada saída é abatida dos pedidos de saldo, do mais antigo para o mais novo, e pode pegar um pouco de cada um. O valor abatido entra no serviço
            de destino (o próprio serviço ou o item do contrato da coluna "Adicional de") e sai da linha do pedido no serviço de origem, para o pedido não
            contar em dobro. Adicional sem o item preenchido fica "a classificar" e não vira serviço.
          </p>
          <div className="panel overflow-x-auto">
            <Table className="text-xs">
              <TableHeader><TableRow>{SALDO_COLS.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(saldoAll, SALDO_COLS, saldoF, c.key)} filters={saldoF} setFilters={setSaldoF} sort={saldoS} setSort={setSaldoS} />)}</TableRow></TableHeader>
              <TableBody>
                {!saldoRows.length ? (
                  <TableRow><TableCell colSpan={SALDO_COLS.length} className="text-center text-muted-foreground">Nenhuma linha com esses filtros.</TableCell></TableRow>
                ) : saldoRows.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="whitespace-nowrap"><Badge variant="outline" className={r.category === "Adicional a classificar" ? "text-destructive" : isSaldoIn(r) ? "text-success" : "text-muted-foreground"}>{r.category ?? "—"}</Badge></TableCell>
                    <TableCell className="whitespace-nowrap">{r.requester ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{isSaldoIn(r) ? r.order_number ?? "Residual" : r.quote ?? "—"}</TableCell>
                    <TableCell className="min-w-64">{r.description}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{brl(Number(r.value))}</TableCell>
                    <TableCell className="min-w-48">{r.notes ?? "—"}</TableCell>
                    <TableCell>{isSaldoIn(r) ? "—" : r.sheet_status ?? "—"}</TableCell>
                    <TableCell className="min-w-48">{r.work_id ? r.works?.name ?? "—" : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={4} className="font-medium">Total · {saldoRows.length} linha{saldoRows.length === 1 ? "" : "s"}{saldoRows.length !== saldoAll.length ? ` de ${saldoAll.length}` : ""}</TableCell>
                  <TableCell colSpan={4} className="whitespace-nowrap font-medium tabular-nums">
                    Entradas {brl(saldoInSum)} · Saídas {brl(saldoOutSum)} · Saldo {brl(saldoInSum - saldoOutSum)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </div>
      )}
      <div className="space-y-1">
        <Label className="block text-xs">Mostrar</Label>
        <Select value={view} onValueChange={setView}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos ({main.length})</SelectItem>
            {Object.entries(ACTION).map(([k, v]) => <SelectItem key={k} value={k}>{v.label} ({main.filter((r) => r.action === k).length})</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="panel overflow-x-auto">
        <Table className="text-xs">
          <TableHeader><TableRow>{MAIN_COLS.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(rows, MAIN_COLS, mainF, c.key)} filters={mainF} setFilters={setMainF} sort={mainS} setSort={setMainS} />)}</TableRow></TableHeader>
          <TableBody>
            {!mainRows.length ? (
              <TableRow><TableCell colSpan={MAIN_COLS.length} className="text-center text-muted-foreground">{items.isLoading ? "Carregando..." : rows.length ? "Nenhuma linha com esses filtros." : "Nada lido ainda."}</TableCell></TableRow>
            ) : mainRows.map((r) => (
              <TableRow key={r.key}>
                <TableCell className="whitespace-nowrap">{r.quote ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">{r.order_number ?? <span className="text-muted-foreground">sem pedido</span>}</TableCell>
                <TableCell className="min-w-64">{r.description}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">{brl(Number(r.value))}</TableCell>
                <TableCell className="whitespace-nowrap">{r.requester ?? "—"}</TableCell>
                <TableCell>{r.category ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">{r.sheet_status ?? "—"}</TableCell>
                <TableCell>{r.ref_month}</TableCell>
                <TableCell><Badge variant="outline" className={ACTION[r.action]?.cls}>{ACTION[r.action]?.label ?? r.action}</Badge></TableCell>
                <TableCell className="min-w-48">{r.work_id ? r.works?.name ?? "—" : r.action === "contract" ? "Serviços do contrato" : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3} className="font-medium">Total de pedidos · {mainRows.length} linha{mainRows.length === 1 ? "" : "s"}{mainRows.length !== rows.length ? ` de ${rows.length}` : ""}</TableCell>
              <TableCell className="whitespace-nowrap font-medium tabular-nums">{brl(mainTotal)}</TableCell>
              <TableCell colSpan={6} className="text-muted-foreground">{fullSkipped ? "A medição cheia do contrato não soma quando os itens do mesmo mês estão na lista." : ""}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
