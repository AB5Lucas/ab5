import { ScrollTable } from "@/components/compras/scroll-table";
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Paperclip, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { fetchAll } from "@/lib/fetch-all";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayISO } from "@/components/compras/sc-shared";
import { EmergencialForm, NF_ACCEPT, nfProblem, uploadNf } from "@/components/compras/emergencial-form";
import { EmergencialAutorizacao, useMyAuthorizations } from "@/components/compras/emergencial-autorizacao";
import { EmergencialRelatorios } from "@/components/compras/emergencial-relatorios";
import { MonthNav, NfLinks, monthName } from "@/components/compras/emergencial-shared";
import { brDate, brl } from "@/lib/purchase-requests";
import { EMERGENCY_LIMIT, limitStatus, nfFiles, type EmergencyPurchase } from "@/lib/emergency-purchases";

export const Route = createFileRoute("/_authenticated/compras/emergencial")({
  head: () => ({ meta: [{ title: "Emergencial | AB5 Hub" }, { name: "description", content: "Compras emergenciais de baixo valor, com limite mensal por pessoa." }] }),
  component: Page,
});

/** Compras › Emergencial (mig 0371): cada um vê as suas e o limite do mês; compradores têm também Relatórios. */
function Page() {
  const { user } = useCurrentUser();
  // Abas de cada pessoa (mig 0381): Fábio e Barrella só autorizam; quem autoriza vê sempre Autorização; compradores veem Relatórios.
  const access = useQuery({
    queryKey: ["emergency-my-tabs", user?.id], enabled: !!user?.id, staleTime: 10 * 60_000,
    queryFn: async () => { const { data, error } = await supabase.rpc("emergency_my_tabs" as never); if (error) throw error; return data as unknown as { mine: boolean; auth: boolean; report: boolean }; },
  });
  const auths = useMyAuthorizations(access.data?.auth ? user?.id : undefined);
  const waiting = (auths.data ?? []).filter((r) => !r.ack_at).length;
  const [chosen, setTab] = useState(() => (typeof location !== "undefined" && location.hash.slice(1)) || "minhas");
  const changeTab = (v: string) => { setTab(v); try { history.replaceState(history.state, "", `${location.pathname}${location.search}${v === "minhas" ? "" : `#${v}`}`); } catch { /* ignora */ } };
  const tabs = !user || !access.data ? [] : [
    ...(access.data.mine ? [{ v: "minhas", label: "Minhas compras", body: <Mine uid={user.id} /> }] : []),
    ...(access.data.auth ? [{
      v: "autorizacao", label: `Autorização${waiting ? ` (${waiting})` : ""}`,
      body: auths.data ? <EmergencialAutorizacao rows={auths.data} /> : <p className="text-sm text-muted-foreground">{auths.error ? `Não foi possível carregar: ${(auths.error as Error).message}` : "Carregando..."}</p>,
    }] : []),
    ...(access.data.report ? [{ v: "relatorios", label: "Relatórios", body: <EmergencialRelatorios today={todayISO()} /> }] : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Emergencial" description="Registro das compras emergenciais de baixo valor, no lugar do formulário do Microsoft Forms. Cada pessoa vê só as próprias compras e as que autorizou; a área de Compras e a Diretoria acompanham todas." />
      {access.error ? <p className="text-sm text-destructive">Não foi possível carregar: {(access.error as Error).message}</p>
        : !access.data ? <p className="text-sm text-muted-foreground">Carregando...</p>
        : tabs.length === 1 ? tabs[0]!.body : tabs.length > 1 && (
          <Tabs pageTabs value={tabs.some((t) => t.v === chosen) ? chosen : tabs[0]!.v} onValueChange={changeTab}>
            <TabsList>{tabs.map((t) => <TabsTrigger key={t.v} value={t.v}>{t.label}</TabsTrigger>)}</TabsList>
            {tabs.map((t) => <TabsContent key={t.v} value={t.v} className="mt-4">{t.body}</TabsContent>)}
          </Tabs>
        )}
    </div>
  );
}

function Mine({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [creating, setCreating] = useState(false);
  const q = useQuery({
    queryKey: ["emergency-purchases", "mine", uid],
    queryFn: () => fetchAll<EmergencyPurchase>((a, b) => (supabase.from("emergency_purchases" as never).select("*") as any).eq("user_id", uid).order("purchase_date", { ascending: false }).order("id").range(a, b)),
  });
  const all = useMemo(() => (q.data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })), [q.data]);
  const inMonth = (m: string) => all.filter((r) => r.purchase_date.startsWith(m));
  const rows = inMonth(month);
  const s = limitStatus(rows);
  const attach = useMutation({
    mutationFn: async ({ id, files }: { id: string; files: File[] }) => {
      const bad = files.map(nfProblem).find(Boolean);
      if (bad) throw new Error(bad);
      for (const file of files) {
        const path = await uploadNf(uid, file);
        const { error } = await supabase.rpc("emergency_purchase_attach_nf" as never, { _id: id, _path: path } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success("Nota fiscal anexada"); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ["emergency-purchases"] }),
  });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando...</p>;
  if (q.error) return <p className="text-sm text-destructive">Não foi possível carregar: {(q.error as Error).message}</p>;
  const bar = s.state === "over" || s.state === "reached" ? "bg-destructive" : s.state === "near" ? "bg-warning" : "bg-success";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={month} onChange={setMonth} max={today.slice(0, 7)} />
        <Button size="lg" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Nova compra</Button>
      </div>
      <section className="panel p-6">
        <div className="grid gap-6 sm:grid-cols-3">
          <div><p className="text-sm text-muted-foreground">Você já gastou</p><p className={`mt-1 text-5xl font-medium xl:text-6xl ${s.over ? "text-destructive" : ""}`}>{brl(s.spent)}</p></div>
          <div><p className="text-sm text-muted-foreground">Seu limite no mês</p><p className="mt-1 text-5xl font-medium xl:text-6xl">{brl(EMERGENCY_LIMIT)}</p></div>
          <div><p className="text-sm text-muted-foreground">{s.over ? "Passou do limite em" : "Ainda pode gastar"}</p><p className={`mt-1 text-5xl font-medium xl:text-6xl ${s.over ? "text-destructive" : ""}`}>{brl(s.over || s.left)}</p></div>
        </div>
        <div className="mt-6 h-3 overflow-hidden rounded bg-muted" role="progressbar" aria-label="Limite usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((s.spent / EMERGENCY_LIMIT) * 100))}>
          <div className={`h-full ${bar}`} style={{ width: `${Math.min(100, (s.spent / EMERGENCY_LIMIT) * 100)}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">O limite vale para {monthName(month)} e não acumula para o mês seguinte.{s.over ? " Você ainda pode registrar novas compras." : ""}</p>
      </section>
      <ScrollTable className="rounded-md border [--head:var(--background)]">
        <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Fornecedor e motivo</TableHead><TableHead>Destino</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Nota fiscal</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Nenhuma compra emergencial neste mês.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">{brDate(r.purchase_date)}</TableCell>
                <TableCell className="min-w-48"><p>{r.supplier}</p><p className="whitespace-pre-line text-xs text-muted-foreground">{r.reason}</p></TableCell>
                <TableCell>{[r.destination, r.department].filter(Boolean).join(" · ")}{r.cc_code && <span className="block font-mono text-xs text-muted-foreground">CC {r.cc_code}</span>}</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums"><p className="font-medium">{brl(r.amount)}</p>{!r.counts && <p className="text-xs text-muted-foreground">não desconta do limite</p>}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <NfLinks paths={nfFiles(r)} />
                    <Button asChild size="sm" variant="ghost"><label className="cursor-pointer" title="Incluir mais arquivos nesta compra"><Paperclip className="h-3.5 w-3.5" /> Adicionar
                      <input type="file" accept={NF_ACCEPT} multiple className="sr-only" disabled={attach.isPending} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) attach.mutate({ id: r.id, files }); }} />
                    </label></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollTable>
      {creating && <EmergencialForm uid={uid} spentIn={(m) => limitStatus(inMonth(m)).spent} onClose={() => setCreating(false)} />}
    </div>
  );
}
