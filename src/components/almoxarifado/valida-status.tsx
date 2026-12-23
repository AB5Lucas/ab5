import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtQty } from "@/lib/almoxarifado-stock";
import { syncValidaCosts, syncValidaNow } from "@/lib/valida-epi.functions";
import { useValidaRuns } from "./use-stock";

const when = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Linha do Estoque com a última leitura do Valida EPI, os avisos dela e o botão para ler agora. */
export function ValidaStatus({ canSync }: { canSync: boolean }) {
  const runs = useValidaRuns(); const qc = useQueryClient(); const fn = useServerFn(syncValidaNow); const costs = useServerFn(syncValidaCosts); const [open, setOpen] = useState(false);
  const sync = useMutation({ mutationFn: async () => { const r = await fn(); await costs(); return r; },
    onSuccess: (r) => toast.success(`Valida EPI: ${r?.conferidos ?? 0} saldo(s) conferido(s), ${r?.movimentacoes ?? 0} movimentação(ões) lançada(s)`),
    onError: (e: Error) => toast.error(e.message, { duration: 12000 }),
    onSettled: () => { for (const k of ["alm-valida-runs", "alm-stock", "alm-movements", "purchase-lines"]) qc.invalidateQueries({ queryKey: [k] }); } });
  if (!runs.data) return null;
  const { last, good, cost } = runs.data; const c = cost?.details ?? {}; const d = good?.details ?? {};
  const groups = [
    { title: "Sem cadastro no HUB (mesmo código do Valida)", rows: (d.sem_cadastro ?? []).map((x) => `${x.codigo} · ${x.item}`) },
    { title: "Saldo negativo no Valida (no HUB fica zero)", rows: (d.negativos ?? []).map((x) => `${x.almoxarifado} · ${x.codigo} · ${x.item}: ${fmtQty(x.saldo)}`) },
    { title: "Diferenças ajustadas para o saldo do Valida", rows: (d.diferencas ?? []).map((x) => `${x.almoxarifado} · ${x.codigo} · ${x.item}: HUB ${fmtQty(x.hub)}, Valida ${fmtQty(x.valida)}`) },
    { title: "Custo de EPI: item sem preço nas compras (não entrou no custo)", rows: (c.semPreco ?? []).map((x) => `${x.ym.split("-").reverse().join("/")} · ${x.codigo} · ${x.item}: ${fmtQty(x.qtd)}`) },
    { title: "Custo de EPI: entregas a pessoas sem escala no HUB (foram para a Indústria)", rows: c.semObra ?? [] },
    { title: "Custo de EPI: centro de custo do Valida sem cliente no HUB (não entrou no custo)", rows: c.semCliente ?? [] },
    { title: "Custo de EPI: item sem código no Valida (não entrou no custo)", rows: c.semCodigo ?? [] },
  ].filter((g) => g.rows.length);
  const n = groups.reduce((s, g) => s + g.rows.length, 0);
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
    <span>Valida EPI: {good ? `atualizado em ${when(good.at)}` : "ainda não atualizado"}</span>
    {last && !last.ok && <span className="text-destructive">Última tentativa falhou ({when(last.at)}): {last.message}</span>}
    {cost && !cost.ok && <span className="text-destructive">Custo de EPI falhou ({when(cost.at)}): {cost.message}</span>}
    {n > 0 && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setOpen(true)}>{n} aviso(s)</Button>}
    {canSync && <Button size="sm" variant="ghost" disabled={sync.isPending} onClick={() => sync.mutate()}><RefreshCw className={sync.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"} />{sync.isPending ? "Atualizando…" : "Atualizar do Valida"}</Button>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[80vh] max-w-xl overflow-y-auto">
      <DialogHeader><DialogTitle>Avisos do Valida EPI</DialogTitle><DialogDescription>Leitura de {good ? when(good.at) : "—"}. O saldo do Valida vale no HUB.</DialogDescription></DialogHeader>
      {groups.map((g) => <section key={g.title} className="space-y-1"><h3 className="text-sm font-medium">{g.title} ({g.rows.length})</h3>
        <ul className="space-y-0.5 text-xs text-muted-foreground">{g.rows.map((r) => <li key={r}>{r}</li>)}</ul></section>)}
    </DialogContent></Dialog>
  </div>;
}
