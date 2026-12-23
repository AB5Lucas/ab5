import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CircleAlert, CircleCheck, CircleDot, ListChecks, Trash2, TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { applyColumnFilters, FilterHead, rowsForColumn, type ColumnDef, type ColumnFilters, type ColumnSort } from "@/components/column-filter";
import { PedidoCell } from "@/components/compras/emergencial-pedido";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useScUsers } from "@/components/compras/sc-shared";
import { MonthNav, NfLinks, monthName } from "@/components/compras/emergencial-shared";
import { splitOrders } from "@/lib/purchase-orders";
import { brDate, brl } from "@/lib/purchase-requests";
import { EMERGENCY_LIMIT, byPerson, nfFiles, personKey, shiftMonth, totalBy, totalOf, type EmergencyPurchase, type LimitState } from "@/lib/emergency-purchases";

/** Compra sem o nº do Pedido de Compras. */
const PENDING = "Pendente";
/** Histórico importado do Forms: a nota ficou na pasta do Forms, não no HUB. */
const SENT_BY_FORMS = "Enviada pelo Forms";

/** Ciência de quem autorizou (aba Autorização). */
const ackLabel = (r: EmergencyPurchase) => (r.ack_at ? "Ciente" : r.authorized_user_id ? "Aguardando" : "Sem usuário");

const STATE: Record<LimitState, { label: string; bar: string; text: string; Icon: typeof CircleCheck }> = {
  over: { label: "Ultrapassou", bar: "bg-destructive", text: "text-destructive", Icon: CircleAlert },
  reached: { label: "Atingiu", bar: "bg-destructive/60", text: "text-destructive", Icon: CircleDot },
  near: { label: "Perto do limite", bar: "bg-warning", text: "text-foreground", Icon: TriangleAlert },
  ok: { label: "Dentro do limite", bar: "bg-success", text: "text-muted-foreground", Icon: CircleCheck },
};

function Tile({ label, value, sub, hot }: { label: string; value: string | number; sub: string; hot?: boolean }) {
  return (
    <div className="panel p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-3xl font-medium ${hot ? "text-destructive" : ""}`}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

/** Barras horizontais de uma cor só, com o valor escrito em cada linha. */
function Bars({ rows }: { rows: { label: string; value: number; n: number }[] }) {
  const top = rows.length > 8 ? [...rows.slice(0, 7), rows.slice(7).reduce((s, r) => ({ label: "Demais", value: s.value + r.value, n: s.n + r.n }), { label: "Demais", value: 0, n: 0 })] : rows;
  const max = Math.max(1, ...top.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {top.map((r) => (
        <li key={r.label} title={`${r.label}: ${brl(r.value)} em ${r.n} compra(s)`}>
          <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{r.label}</span><span className="shrink-0 tabular-nums">{brl(r.value)}</span></div>
          <div className="mt-1 h-2"><div className="h-full rounded-r bg-foreground/60" style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Emergencial › Relatórios (compradores): limite de cada pessoa no mês, evolução e a lista completa com o "descontar do limite". */
export function EmergencialRelatorios({ today }: { today: string }) {
  const qc = useQueryClient();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [listing, setListing] = useState(false);
  const [filters, setFilters] = useState<ColumnFilters>({});
  const [sort, setSort] = useState<ColumnSort>(null);
  const first = shiftMonth(month, -5);
  const users = useScUsers();
  const names = useMemo(() => new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"])), [users.data]);
  const nameOf = (key: string) => names.get(key) ?? (/^[0-9a-f-]{36}$/.test(key) ? "Usuário" : key);
  const review = useQuery({ queryKey: ["emergency-can-review"], staleTime: 10 * 60_000, queryFn: async () => (await supabase.rpc("emergency_can_review" as never)).data as unknown === true });
  const q = useQuery({
    queryKey: ["emergency-purchases", "all", month],
    queryFn: () => fetchAll<EmergencyPurchase>((a, b) => (supabase.from("emergency_purchases" as never).select("*") as any)
      .gte("purchase_date", `${first}-01`).lt("purchase_date", `${shiftMonth(month, 1)}-01`).order("purchase_date", { ascending: false }).order("id").range(a, b)),
  });
  const all = useMemo(() => (q.data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })), [q.data]);
  const rows = all.filter((r) => r.purchase_date.startsWith(month));
  const people = byPerson(rows);
  const count = (s: LimitState) => people.filter((p) => p.state === s).length;
  const noPo = rows.filter((r) => !r.po_number);
  const olderNoPo = all.filter((r) => r.purchase_date < month && !r.po_number).length;
  const refunds = rows.filter((r) => r.refund);
  const scale = Math.max(EMERGENCY_LIMIT * 1.2, ...people.map((p) => p.spent * 1.02));
  const trend = Array.from({ length: 6 }, (_, i) => { const m = shiftMonth(first, i); const list = all.filter((r) => r.purchase_date.startsWith(m)); return { m, value: totalOf(list), n: list.length }; });
  const trendMax = Math.max(1, ...trend.map((t) => t.value));

  const refresh = () => qc.invalidateQueries({ queryKey: ["emergency-purchases"] });
  const setCounts = useMutation({
    mutationFn: async ({ id, counts }: { id: string; counts: boolean }) => {
      const { error } = await supabase.rpc("emergency_purchase_set_counts" as never, { _id: id, _counts: counts } as never);
      if (error) throw error;
    },
    onSuccess: (_d, v) => { toast.success(v.counts ? "A compra desconta do limite" : "A compra não desconta mais do limite"); return refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const openList = (pending: boolean) => { setFilters(pending ? { po: new Set([PENDING]) } : {}); setSort(null); setListing(true); };
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("emergency_purchases" as never).delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Compra excluída"); return refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const head = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <MonthNav month={month} onChange={(m) => { setMonth(m); setFilters({}); }} max={today.slice(0, 7)} />
      {listing
        ? <Button variant="outline" onClick={() => setListing(false)}><ArrowLeft className="h-4 w-4" /> Voltar ao dashboard</Button>
        : <Button onClick={() => openList(false)}><ListChecks className="h-4 w-4" /> Analisar todas as compras</Button>}
    </div>
  );
  if (q.isLoading) return <div className="space-y-4">{head}<p className="text-sm text-muted-foreground">Carregando...</p></div>;
  if (q.error) return <div className="space-y-4">{head}<p className="text-sm text-destructive">Não foi possível carregar: {(q.error as Error).message}</p></div>;

  if (listing) {
    // Filtro em cada coluna, como nas Solicitações.
    const cols: ColumnDef<EmergencyPurchase>[] = [
      { key: "counts", label: "Desconta do limite", values: (r) => [r.counts ? "Sim" : "Não"] },
      { key: "date", label: "Data", values: (r) => [brDate(r.purchase_date)], sort: (r) => r.purchase_date },
      { key: "person", label: "Pessoa", values: (r) => [nameOf(personKey(r))] },
      { key: "amount", label: "Valor", align: "right", values: (r) => [brl(r.amount)], sort: (r) => r.amount },
      { key: "refund", label: "Reembolso", values: (r) => [r.refund ? "Sim" : "Não"] },
      { key: "po", label: "Pedido de Compras", values: (r) => (r.po_number ? splitOrders(r.po_number) : [PENDING]) },
      { key: "supplier", label: "Fornecedor e motivo", values: (r) => [r.supplier] },
      { key: "category", label: "Categoria", values: (r) => [r.category] },
      { key: "destination", label: "Destino", values: (r) => [[r.destination, r.department].filter(Boolean).join(" · ")] },
      { key: "auth", label: "Autorização", values: (r) => [r.authorized_by] },
      { key: "ack", label: "Ciência", values: (r) => [ackLabel(r)], sort: (r) => r.ack_at },
      { key: "payment", label: "Pagamento", values: (r) => [r.payment] },
      { key: "nf", label: "Nota fiscal", values: (r) => [nfFiles(r).length ? "Com nota" : r.nf_missing_reason === SENT_BY_FORMS ? SENT_BY_FORMS : "Sem nota"] },
    ];
    const shown = applyColumnFilters(rows, cols, filters, sort);
    return (
      <div className="space-y-4">
        {head}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {shown.length} compra(s), {brl(totalOf(shown))}; {brl(totalOf(shown.filter((r) => r.counts)))} descontam do limite.
            {review.data === false && " Só a Vitória e o Marcelo Barrella mudam o que desconta."}
          </p>
          {(Object.values(filters).some(Boolean) || sort) && <Button variant="outline" size="sm" onClick={() => { setFilters({}); setSort(null); }}>Limpar filtros</Button>}
        </div>
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader><TableRow>
              {cols.map((c) => <FilterHead key={c.key} column={c} rows={rowsForColumn(rows, cols, filters, c.key)} filters={filters} setFilters={setFilters} sort={sort} setSort={setSort} />)}{review.data && <TableHead />}
            </TableRow></TableHeader>
            <TableBody>
              {shown.length === 0 && <TableRow><TableCell colSpan={14} className="py-6 text-center text-muted-foreground">{rows.length ? "Nenhuma compra com esse filtro." : "Nenhuma compra emergencial neste mês."}</TableCell></TableRow>}
              {shown.map((r) => (
                <TableRow key={r.id} className={r.counts ? "" : "text-muted-foreground"}>
                  <TableCell>
                    <Checkbox checked={r.counts} disabled={!review.data || setCounts.isPending} aria-label={`Descontar do limite a compra de ${brl(r.amount)} de ${nameOf(personKey(r))}`}
                      title={r.counts_by && r.counts_at ? `Alterado por ${nameOf(r.counts_by)} em ${new Date(r.counts_at).toLocaleString("pt-BR")}` : "Desconto automático"}
                      onCheckedChange={(v) => setCounts.mutate({ id: r.id, counts: v === true })} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{brDate(r.purchase_date)}</TableCell>
                  <TableCell className="min-w-40">{nameOf(personKey(r))}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">{brl(r.amount)}</TableCell>
                  <TableCell>{r.refund ? "Sim" : "Não"}</TableCell>
                  <TableCell>
                    <PedidoCell row={r} label={`Pedido de Compras da compra de ${brl(r.amount)} de ${nameOf(personKey(r))}`}
                      title={r.po_by && r.po_at ? `Alterado por ${nameOf(r.po_by)} em ${new Date(r.po_at).toLocaleString("pt-BR")}` : 'Digite o número do pedido (vários: separe por ";"); vazio fica pendente'} />
                  </TableCell>
                  <TableCell className="min-w-56"><p>{r.supplier}</p><p className="whitespace-pre-line text-xs text-muted-foreground">{r.reason}</p></TableCell>
                  <TableCell className="min-w-40 text-xs">{r.category}</TableCell>
                  <TableCell className="min-w-32 text-xs">{[r.destination, r.department].filter(Boolean).join(" · ")}{r.cc_code && <span className="block font-mono text-xs text-muted-foreground">CC {r.cc_code}</span>}</TableCell>
                  <TableCell className="min-w-40 text-xs">{r.authorized_by} ({r.authorized_how})</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{ackLabel(r)}{r.ack_at && ` em ${new Date(r.ack_at).toLocaleDateString("pt-BR")}`}</TableCell>
                  <TableCell className="min-w-28 text-xs">{r.payment}</TableCell>
                  <TableCell className="text-xs">{nfFiles(r).length ? <NfLinks paths={nfFiles(r)} /> : <span>{r.nf_missing_reason === SENT_BY_FORMS ? SENT_BY_FORMS : `Falta: ${r.nf_missing_reason}`}</span>}</TableCell>
                  {review.data && <TableCell><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Excluir compra" title="Excluir compra" disabled={remove.isPending}
                    onClick={() => { if (confirm(`Excluir a compra de ${brl(r.amount)} de ${nameOf(personKey(r))}? Não dá para desfazer.`)) remove.mutate(r.id); }}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {head}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Gasto no mês" value={brl(totalOf(rows))} sub={`${rows.length} compra(s) de ${people.length} pessoa(s)${refunds.length ? `; ${brl(totalOf(refunds))} a reembolsar` : ""}`} />
        <Tile label="Ultrapassaram o limite" value={count("over")} hot={count("over") > 0} sub={`${brl(people.reduce((s, p) => s + p.over, 0))} acima do limite, somados`} />
        <Tile label="Atingiram ou estão perto" value={count("reached") + count("near")} sub={`${count("reached")} em ${brl(EMERGENCY_LIMIT)} exatos, ${count("near")} com 80% ou mais`} />
        <button type="button" className="rounded-lg text-left" title="Ver as compras pendentes" onClick={() => openList(true)}>
          <Tile label="Pedido de Compras pendente" value={noPo.length} hot={noPo.length > 0} sub={`${brl(totalOf(noPo))} sem pedido no mês${olderNoPo ? `; mais ${olderNoPo} nos 5 meses anteriores` : ""}`} />
        </button>
      </div>
      <section className="panel p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-medium">Limite de cada pessoa em {monthName(month)}</h2>
          <p className="text-xs text-muted-foreground">A linha vertical marca {brl(EMERGENCY_LIMIT)}. Só entram as compras que descontam do limite.</p>
        </div>
        {people.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma compra emergencial neste mês.</p> : (
          <ul className="mt-4 space-y-1">
            {people.map((p) => {
              const s = STATE[p.state];
              return (
                <li key={p.key}>
                  <button type="button" onClick={() => { openList(false); setFilters({ person: new Set([nameOf(p.key)]) }); }} title={`${nameOf(p.key)}: ${p.n} compra(s), ${brl(p.total)} no total. Clique para ver.`}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded px-2 py-1.5 text-left text-sm hover:bg-muted/60 md:grid-cols-[13rem_minmax(0,1fr)_6rem_15rem]">
                    <span className="truncate">{nameOf(p.key)}</span>
                    <span className="relative order-last col-span-2 block h-5 md:order-none md:col-span-1">
                      <span className={`absolute inset-y-1 left-0 rounded-r ${s.bar}`} style={{ width: `${(p.spent / scale) * 100}%` }} />
                      <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${(EMERGENCY_LIMIT / scale) * 100}%` }} />
                    </span>
                    <span className="text-right font-medium tabular-nums">{brl(p.spent)}</span>
                    <span className={`col-span-2 flex items-center gap-1.5 text-xs md:col-span-1 ${s.text}`}><s.Icon className="h-3.5 w-3.5 shrink-0" />{s.label}{p.over > 0 ? ` em ${brl(p.over)}` : p.left > 0 ? `, sobram ${brl(p.left)}` : ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="panel p-4">
          <h2 className="text-base font-medium">Gasto nos últimos 6 meses</h2>
          <div className="mt-4 flex h-44 gap-2">
            {trend.map((t) => (
              <button key={t.m} type="button" onClick={() => setMonth(t.m)} title={`${monthName(t.m)}: ${brl(t.value)} em ${t.n} compra(s)`} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs">
                <span className="tabular-nums">{Math.round(t.value).toLocaleString("pt-BR")}</span>
                <span className="flex w-full flex-1 items-end border-b"><span className={`mx-auto w-full max-w-8 rounded-t ${t.m === month ? "bg-destructive" : "bg-foreground/30"}`} style={{ height: `${(t.value / trendMax) * 100}%` }} /></span>
                <span className="text-muted-foreground">{monthName(t.m).slice(0, 3)}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Em reais. Clique num mês para abrir.</p>
        </section>
        <section className="panel p-4"><h2 className="mb-4 text-base font-medium">Por categoria</h2>{rows.length ? <Bars rows={totalBy(rows, (r) => r.category)} /> : <p className="text-sm text-muted-foreground">Sem compras no mês.</p>}</section>
        <section className="panel p-4"><h2 className="mb-4 text-base font-medium">Por destino</h2>{rows.length ? <Bars rows={totalBy(rows, (r) => r.destination)} /> : <p className="text-sm text-muted-foreground">Sem compras no mês.</p>}</section>
      </div>
    </div>
  );
}
