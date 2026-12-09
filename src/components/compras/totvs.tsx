import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, KeyRound, Lock, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { totvsSyncNow, totvsSyncStatus } from "@/lib/totvs-sc.functions";
import { TOTVS_AGENT_ONLINE_MS, TOTVS_IMPORT_FROM, brDateTime, totvsNumber, totvsRequesterMatches } from "@/lib/totvs-sc";
import { brDate } from "@/lib/purchase-requests";

export type TotvsState = {
  last_read_at: string | null; file_modified_at: string | null; row_count: number | null; last_result: string | null; last_error: string | null;
  last_error_at: string | null; refresh_requested_at: string | null; agent_seen_at: string | null; agent_refreshed_at: string | null; agent_error: string | null;
};
export type TotvsRow = {
  numero: string; item: string; issued_on: string | null; product: string | null; description: string; quantity: number; unit: string | null;
  notes: string | null; cc_code: string | null; order_number: string | null; order_item: string | null; requester_login: string | null;
};
export type CcInfo = { cc: string; label: string | null; client_id: string | null; work_id: string | null };

const sb = supabase as any; // tabelas/funções novas (totvs_*) ainda fora dos tipos gerados

export function useTotvsState() {
  return useQuery({
    queryKey: ["totvs-state"],
    refetchInterval: 60_000,
    queryFn: async () => ((await sb.from("totvs_sync_state").select("*").eq("id", 1).maybeSingle()).data ?? null) as TotvsState | null,
  });
}
export const agentOnline = (s: TotvsState | null | undefined) => !!s?.agent_seen_at && Date.now() - new Date(s.agent_seen_at).getTime() < TOTVS_AGENT_ONLINE_MS;

/** Nome de cada CC (serviço do cliente, rateio geral ou Item Conta); sem nome = "CC não cadastrado". */
export function useCcNames(ccs: (string | null | undefined)[]) {
  const list = [...new Set(ccs.filter((c): c is string => !!c))].sort();
  return useQuery({
    queryKey: ["totvs-cc-names", list.join(",")],
    enabled: list.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => new Map((((await sb.rpc("totvs_cc_names", { _ccs: list })).data ?? []) as CcInfo[]).map((x) => [x.cc, x])),
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * "Primeiro atualiza, depois lê": pede ao script do PC para atualizar a planilha (Dados › Atualizar tudo), espera ele
 * avisar e o OneDrive gravar o arquivo, e lê. Com o script desligado, lê a planilha como está.
 */
export function useTotvsRefresh() {
  const qc = useQueryClient();
  const sync = useServerFn(totvsSyncNow);
  const status = useServerFn(totvsSyncStatus);
  const [step, setStep] = useState<string | null>(null);
  const run = async (): Promise<{ ok: boolean; message: string; refreshed: boolean }> => {
    let refreshed = false;
    try {
      setStep("Pedindo a atualização da planilha ao TOTVS…");
      const { data: req, error } = await sb.rpc("totvs_request_refresh");
      if (error) throw error;
      if (req?.agent_online) {
        const asked = new Date(req.requested_at).getTime();
        const until = Date.now() + 4 * 60_000;
        while (Date.now() < until) {
          await sleep(5000);
          const s = await status();
          const st = s.state as TotvsState | null;
          const done = !!st?.agent_refreshed_at && new Date(st.agent_refreshed_at).getTime() >= asked;
          const saved = !!s.fileModifiedAt && new Date(s.fileModifiedAt).getTime() >= asked - 60_000;
          setStep(done ? "Planilha atualizada; esperando o OneDrive gravar…" : "Atualizando a planilha no TOTVS (pode levar 1–2 min)…");
          if (done && saved) { refreshed = true; break; }
        }
      }
      setStep("Lendo a planilha…");
      const res = await sync({ data: { onlyIfChanged: false } });
      return { ok: res.ok, message: res.message, refreshed };
    } finally {
      setStep(null);
      void qc.invalidateQueries({ queryKey: ["totvs-state"] });
      void qc.invalidateQueries({ queryKey: ["sc-items"] });
      void qc.invalidateQueries({ queryKey: ["sc-request"] });
      void qc.invalidateQueries({ queryKey: ["sc-requests"] });
    }
  };
  return { run, step, busy: step !== null };
}

/** "Planilha TOTVS lida em …" com o Sincronizar (Compras e administração) e, para o administrador, a chave do script. */
export function TotvsSyncBar({ canSync }: { canSync: boolean }) {
  const { role } = useCurrentUser();
  const st = useTotvsState();
  const refresh = useTotvsRefresh();
  const s = st.data;
  const [keyOpen, setKeyOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span title={s?.last_result ?? undefined}>Planilha TOTVS lida em <b className="text-foreground">{brDateTime(s?.last_read_at)}</b></span>
      <span title="Última vez que a planilha foi atualizada pelo TOTVS e salva no OneDrive">
        atualizada pelo TOTVS em <b className={agentOnline(s) ? "text-foreground" : "text-amber-600"}>{brDateTime(s?.file_modified_at)}</b>
      </span>
      <span className="inline-flex items-center gap-1" title={s?.agent_seen_at ? `Script do PC visto em ${brDateTime(s.agent_seen_at)}` : "O script do PC ainda não se conectou"}>
        <span className={`inline-block h-2 w-2 rounded-full ${agentOnline(s) ? "bg-emerald-500" : "bg-zinc-400"}`} />
        {agentOnline(s) ? "atualização automática ligada" : "script do PC desligado"}
      </span>
      {s?.agent_error && <span className="inline-flex items-center gap-1 text-destructive" title={s.agent_error}><AlertTriangle className="h-3.5 w-3.5" /> Script do PC: {s.agent_error.slice(0, 80)}</span>}
      {s?.last_error && <span className="inline-flex items-center gap-1 text-destructive" title={s.last_error}><AlertTriangle className="h-3.5 w-3.5" /> {s.last_error}</span>}
      {canSync && (
        <Button variant="outline" size="sm" className="h-7" disabled={refresh.busy} title="Atualiza a planilha pelo TOTVS (script do PC) e lê de novo"
          onClick={() => void refresh.run().then((r) => {
            if (!r.ok) { toast.error(r.message); return; }
            if (r.refreshed) { toast.success(r.message); return; }
            toast.warning("A planilha não foi atualizada pelo TOTVS: o script do PC está desligado", {
              description: `O Hub leu a versão salva em ${brDateTime(st.data?.file_modified_at)}. SCs e pedidos lançados no TOTVS depois disso só entram quando a planilha for atualizada (Dados › Atualizar tudo no Excel de um PC com o TOTVS, ou o script do PC ligado).`,
              duration: 15000,
            });
          }).catch((e: Error) => toast.error(e.message))}>
          <RefreshCw className={`h-3.5 w-3.5 ${refresh.busy ? "animate-spin" : ""}`} /> {refresh.busy ? "Sincronizando…" : "Sincronizar"}
        </Button>
      )}
      {refresh.step && <span>{refresh.step}</span>}
      {role === "admin" && <Button variant="ghost" size="sm" className="h-7" onClick={() => setKeyOpen(true)}><KeyRound className="h-3.5 w-3.5" /> Chave do script</Button>}
      <AgentKeyDialog open={keyOpen} onOpenChange={setKeyOpen} />
    </div>
  );
}

function AgentKeyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const gen = async () => {
    setBusy(true);
    const { data, error } = await sb.rpc("totvs_agent_new_token");
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setToken(data as string);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setToken(null); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Chave do script da planilha SC TOTVS</DialogTitle>
          <DialogDescription>
            O script do PC (Atualizar-SC-TOTVS.ps1) usa esta chave para saber quando o Hub pede a atualização. Ela aparece uma vez só;
            gerar outra desliga a anterior.
          </DialogDescription>
        </DialogHeader>
        {token ? (
          <div className="space-y-1">
            <Label>Chave (copie para o arquivo config.json do script)</Label>
            <Input readOnly className="font-mono text-xs" value={token} onFocus={(e) => e.target.select()} />
          </div>
        ) : <p className="text-sm text-muted-foreground">Gerar uma chave nova desliga a que estiver no script hoje.</p>}
        <DialogFooter>
          {token
            ? <Button onClick={() => { void navigator.clipboard.writeText(token); toast.success("Chave copiada"); }}>Copiar</Button>
            : <Button disabled={busy} onClick={() => void gen()}>Gerar chave</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type TotvsLookup =
  | { kind: "found"; numero: string; rows: TotvsRow[]; first: string | null; requester: string | null; requesterMismatch: boolean; suggestClient: string | null }
  | { kind: "missing"; numero: string; synced: boolean }
  | { kind: "old"; numero: string; first: string }
  | { kind: "dup"; numero: string; id: string; number: string; requester: string | null };

/**
 * Campo "Nº SC TOTVS" + Buscar da nova SC: atualiza a planilha (script do PC), lê e mostra o resumo e os itens.
 * Bloqueia nº já usado no Hub e SC de antes de 2026; avisa solicitante diferente; sugere o cliente pelo CC.
 */
export function TotvsLookupField({ value, onChange, result, onResult }: {
  value: string; onChange: (v: string) => void; result: TotvsLookup | null; onResult: (r: TotvsLookup | null) => void;
}) {
  const { user } = useCurrentUser();
  const st = useTotvsState();
  const refresh = useTotvsRefresh();
  const [searching, setSearching] = useState(false);
  const lookup = async (numero: string, synced: boolean): Promise<TotvsLookup> => {
    const { data: dup } = await sb.rpc("totvs_sc_in_hub", { _number: numero });
    const d = (dup as { id: string; number: string; requester_name: string | null }[] | null)?.[0];
    if (d) return { kind: "dup", numero, id: d.id, number: d.number, requester: d.requester_name };
    const rows = (((await sb.from("totvs_sc_rows").select("*").eq("numero", numero).order("item")).data ?? []) as TotvsRow[]);
    if (!rows.length) return { kind: "missing", numero, synced };
    const first = rows.map((r) => r.issued_on).filter(Boolean).sort()[0] ?? null;
    if (first && first < TOTVS_IMPORT_FROM) return { kind: "old", numero, first };
    const requester = rows.find((r) => r.requester_login)?.requester_login ?? null;
    const { data: me } = await supabase.from("users_profiles").select("full_name").eq("id", user?.id ?? "").maybeSingle();
    const requesterMismatch = totvsRequesterMatches(requester, me?.full_name) === false;
    // Todos os itens no CC do mesmo cliente: sugere o cliente.
    const ccs = [...new Set(rows.map((r) => r.cc_code).filter((c): c is string => !!c))];
    const { data: names } = ccs.length ? await sb.rpc("totvs_cc_names", { _ccs: ccs }) : { data: [] };
    const clients = [...new Set(((names ?? []) as CcInfo[]).map((n) => n.client_id))];
    const suggestClient = clients.length === 1 && clients[0] && ((names ?? []) as CcInfo[]).length === ccs.length ? clients[0] : null;
    return { kind: "found", numero, rows, first, requester, requesterMismatch, suggestClient };
  };
  const search = async (forceSync: boolean) => {
    const numero = totvsNumber(value);
    if (!numero) { toast.error("Informe o número da SC do TOTVS."); return; }
    setSearching(true);
    onResult(null);
    try {
      // Sempre: primeiro atualiza a planilha, depois lê (pedido do usuário).
      const sync = await refresh.run();
      if (!sync.ok && !forceSync) toast.warning(`Planilha não lida: ${sync.message}`);
      onResult(await lookup(numero, true));
    } catch (e) {
      toast.error((e as Error).message);
      onResult(await lookup(numero, false).catch(() => null));
    } finally {
      setSearching(false);
    }
  };
  const busy = searching || refresh.busy;
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor="sc-totvs-number">Nº SC TOTVS <span className="text-destructive">*</span></Label>
        <div className="flex gap-2">
          <Input id="sc-totvs-number" className="max-w-40 font-mono" inputMode="numeric" placeholder="000037" value={value}
            onChange={(e) => { onChange(e.target.value); if (result) onResult(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(false); } }} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => void search(false)}>
            {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Buscar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {refresh.step ?? `Ao buscar, o Hub atualiza a planilha do TOTVS e lê os itens. Última leitura: ${brDateTime(st.data?.last_read_at)}.`}
        </p>
      </div>
      {result?.kind === "dup" && (
        <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          A SC {result.numero} do TOTVS já está no Hub:{" "}
          <Link to="/compras/solicitacoes/$id" params={{ id: result.id }} className="font-medium underline">{result.number}</Link>
          {result.requester ? ` (${result.requester})` : ""}.
        </p>
      )}
      {result?.kind === "old" && (
        <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          A SC {result.numero} do TOTVS é de {brDate(result.first)}: só entram no Hub SCs do TOTVS de 2026 em diante.
        </p>
      )}
      {result?.kind === "missing" && (
        <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
          <p>SC {result.numero} não encontrada na planilha (última leitura em {brDateTime(st.data?.last_read_at)}).</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => void search(true)}>
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Sincronizar agora
            </Button>
            <span className="text-muted-foreground">Se continuar sem aparecer, use "Salvar e aguardar planilha": os itens entram sozinhos quando o número aparecer.</span>
          </div>
        </div>
      )}
      {result?.kind === "found" && (
        <div className="space-y-2 rounded-md border border-border p-2 text-xs">
          <p>
            <b>SC {result.numero}</b> · {result.rows.length} {result.rows.length === 1 ? "item" : "itens"} · emitida em {brDate(result.first)}
            {result.requester ? <> · solicitante <b>{result.requester}</b></> : null} · planilha lida em {brDateTime(st.data?.last_read_at)}
          </p>
          {result.requesterMismatch && (
            <p className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5" /> No TOTVS o solicitante é {result.requester}, não você. Confira o número (pode seguir).
            </p>
          )}
          <div className="max-h-48 overflow-y-auto rounded border border-border">
            <table className="w-full">
              <thead className="sticky top-0 bg-muted text-left"><tr><th className="px-2 py-1">Item</th><th className="px-2 py-1">Qtd</th><th className="px-2 py-1">Un.</th><th className="px-2 py-1">Descrição</th><th className="px-2 py-1">CC</th></tr></thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.item} className="border-t border-border/60">
                    <td className="px-2 py-1">{Number(r.item)}</td>
                    <td className="px-2 py-1 tabular-nums">{String(r.quantity).replace(".", ",")}</td>
                    <td className="px-2 py-1">{r.unit ?? "—"}</td>
                    <td className="px-2 py-1">{r.description}</td>
                    <td className="px-2 py-1 font-mono">{r.cc_code ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/** Cadeado dos campos que vêm do TOTVS (corrigir no TOTVS; a próxima leitura atualiza o Hub). */
export function TotvsLock() {
  return <Lock className="inline h-3 w-3 shrink-0 text-muted-foreground" aria-label="Vem do TOTVS" />;
}
