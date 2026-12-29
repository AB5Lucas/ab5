import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, History, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ScColumnsButton, useScColumns } from "@/components/compras/sc-columns";
import { ScFocusNote, ScIndicators, useScFocus } from "@/components/compras/sc-indicators";
import { RowMenu } from "@/components/compras/row-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useCurrentUser } from "@/hooks/use-auth";
import { useAccess } from "@/hooks/use-access";
import { scValidationPerms } from "@/lib/purchase-requests";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CronogramaAviso } from "@/components/compras/cronograma-aviso";
import { ScTable, useClientsList, useScRequests, type ScRow } from "@/components/compras/sc-shared";

export const Route = createFileRoute("/_authenticated/compras/aprovacao")({
  head: () => ({ meta: [{ title: "Validação de Compras | AB5 Hub" }, { name: "description", content: "Solicitações de compra para eu validar e as que já validei." }] }),
  component: Page,
});

type View = "pendentes" | "aprovadas" | "devolvidas" | "todas";

/**
 * Validador = gestor do cliente da SC (ou o substituto enquanto ele está de férias; a RLS só mostra o que é dele).
 * Pendentes para validar/devolver; validadas e devolvidas por ele para consulta.
 */
function Page() {
  const { user, role } = useCurrentUser();
  const uid = user?.id ?? "";
  const { canAccess } = useAccess();
  // Administrador, Marcelo e Compradores veem todas as SCs em validação e podem validar/devolver (migração 0214).
  const perms = scValidationPerms({ uid, isAdmin: role === "admin", isBuyer: canAccess("/compras/comprador") });
  const seesAll = perms.any;
  const qc = useQueryClient();
  const [view, setView] = useState<View>("pendentes");
  const [client, setClient] = useState("all");
  const [eventsOpen, setEventsOpen] = useState(false);
  const list = useScRequests(`approval-${uid}`, (q) => q.or(`stage.eq.aprovacao,decided_by.eq.${uid || "00000000-0000-0000-0000-000000000000"}`));
  const clients = useClientsList();
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const all = list.data ?? [];
  const pending = all.filter((r) => r.stage === "aprovacao" && (seesAll || r.approver_id === uid || r.substitute_id === uid));
  const approved = all.filter((r) => r.decided_by === uid && r.stage !== "rascunho");
  const returned = all.filter((r) => r.decided_by === uid && r.stage === "rascunho");
  const base = view === "pendentes" ? pending : view === "aprovadas" ? approved : view === "devolvidas" ? returned : [...new Map([...pending, ...approved, ...returned].map((r) => [r.id, r])).values()];
  // Indicadores: as SCs que ainda esperam a validação (do cliente escolhido).
  const focus = useScFocus(pending.filter((r) => client === "all" || r.client_id === client), "em validação");
  const columns = useScColumns("validacao");
  const rows = (focus.focused ? focus.focused.rows : base).filter((r) => client === "all" || r.client_id === client)
    .sort((a, b) => (focus.focused || view === "pendentes" ? (a.due_date ?? "").localeCompare(b.due_date ?? "") : (b.sent_at ?? "").localeCompare(a.sent_at ?? "")));
  const usedClients = [...new Set([...pending, ...approved, ...returned].map((r) => r.client_id).filter((x): x is string => !!x))];

  const [deciding, setDeciding] = useState<{ row: ScRow; approve: boolean } | null>(null);
  const [notes, setNotes] = useState("");
  const notesRequired = !!deciding && perms.notesRequired(deciding.row);
  const decide = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("purchase_request_decide", { _id: deciding!.row.id, _approve: deciding!.approve, _notes: notes });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(deciding?.approve ? "Validada e enviada para o Comprador" : "Devolvida ao solicitante"); setDeciding(null); setNotes(""); qc.invalidateQueries({ queryKey: ["sc-requests"] }); qc.invalidateQueries({ queryKey: ["nav-badges"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Validação" description={seesAll
        ? "Todas as solicitações em validação. Comprador que não é gestor da obra precisa escrever uma observação ao validar. Clique no número para ver os itens."
        : "Solicitações dos clientes em que você é o gestor (ou substituto durante as férias dele). Clique no número para ver os itens."} />
      <CronogramaAviso history={eventsOpen} onHistoryChange={setEventsOpen} />
      <ScIndicators focus={focus} ready={!!list.data} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Situação</Label>
          <Select value={view} onValueChange={(v) => { focus.clear(); setView(v as View); }}>
            <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pendentes">{seesAll ? "Em validação (todas)" : "Para validar"} ({pending.length})</SelectItem>
              <SelectItem value="aprovadas">Validadas por mim ({approved.length})</SelectItem>
              <SelectItem value="devolvidas">Devolvidas por mim ({returned.length})</SelectItem>
              <SelectItem value="todas">Todas</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Cliente</Label>
          <Select value={client} onValueChange={(v) => { focus.clear(); setClient(v); }}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="all">Todos</SelectItem>
              {usedClients.map((id) => <SelectItem key={id} value={id}>{clientName.get(id) ?? "—"}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex flex-wrap gap-2"><Button variant="outline" title="Eventos do Cronograma em que você participa" onClick={() => setEventsOpen(true)}><History className="h-4 w-4" /> Eventos</Button><ScColumnsButton {...columns} /></div>
      </div>
      <ScFocusNote focus={focus} />
      {list.isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> : (
        <ScTable rows={rows} clientName={clientName} linkFrom="validacao" layout={columns.prefs} actions={(r) => perms.canValidate(r) ? (
          <div className="flex items-center gap-1">
            <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setDeciding({ row: r, approve: true })}><Check className="h-3.5 w-3.5" /> Validar</Button>
            <RowMenu of={r.number}><DropdownMenuItem title="Devolver ao solicitante" onSelect={() => setDeciding({ row: r, approve: false })}><Undo2 className="h-4 w-4" /> Devolver</DropdownMenuItem></RowMenu>
          </div>
        ) : null} />
      )}
      <Dialog open={!!deciding} onOpenChange={(o) => { if (!o) { setDeciding(null); setNotes(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deciding?.approve ? "Validar solicitação" : "Devolver ao solicitante"}</DialogTitle>
            <DialogDescription>{deciding?.row.number}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="appr-notes">{deciding?.approve ? (notesRequired ? "Observação (obrigatória)" : "Observação (opcional)") : "Motivo da devolução"}</Label>
            {deciding?.approve && notesRequired && <p className="text-xs text-muted-foreground">Você não é gestor desta obra: explique por que está validando.</p>}
            <Textarea id="appr-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeciding(null)}>Cancelar</Button>
            <Button disabled={decide.isPending || ((!deciding?.approve || notesRequired) && !notes.trim())} onClick={() => decide.mutate()}>{deciding?.approve ? "Validar" : "Devolver"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
