import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, FileDown, Loader2, PackagePlus, ScanFace, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MultiFilter } from "@/components/multi-filter";
import { AlmField } from "@/components/almoxarifado/fields";
import { EPI_TERM_TEXT, replacementState } from "@/lib/epi-delivery";
import { epiRevokeConsent, epiSignConsent } from "@/lib/epi-delivery.functions";
import { fichaPdf } from "@/lib/epi-pdf";
import { FaceCapture, type FaceResult } from "./face-capture";
import { SignaturePad, getGeo } from "./signature-pad";
import { useClientsList } from "@/components/compras/sc-shared";
import { useEpiCollaborators, useEpiDeliveries, useEpiWorks } from "./use-epi";

const d = (s: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—";
const STATES = ["Sem termo", "Troca vencida", "Troca em 15 dias", "Em dia"];

/** Situação de cada colaborador: termo, última entrega e trocas (o último registro de cada item vale). */
export function useFichas() {
  const cols = useEpiCollaborators(); const data = useEpiDeliveries();
  const today = new Date().toISOString().slice(0, 10);
  return useMemo(() => {
    const signed = (data.data?.deliveries ?? []).filter((x) => x.status === "assinada");
    const delById = new Map(signed.map((x) => [x.id, x]));
    const byCol = new Map<string, { last: string | null; next: Map<string, { name: string; next: string | null; kind: string; at: string }> }>();
    for (const i of data.data?.items ?? []) {
      const del = delById.get(i.delivery_id); if (!del) continue;
      const e = byCol.get(del.collaborator_id) ?? { last: null, next: new Map() }; byCol.set(del.collaborator_id, e);
      if (!e.last || del.signed_at > e.last) e.last = del.signed_at;
      const k = i.item_id ?? i.name; const cur = e.next.get(k);
      if (!cur || del.signed_at > cur.at) e.next.set(k, { name: i.name, next: del.kind === "entrega" ? i.next_replacement : null, kind: del.kind, at: del.signed_at });
    }
    const consents = new Map((data.data?.consents ?? []).filter((c) => !c.revoked_at).map((c) => [c.collaborator_id, c]));
    return { loading: cols.isLoading || data.isLoading, rows: (cols.data ?? []).filter((c) => c.status === "active" || byCol.has(c.id)).map((c) => {
      const e = byCol.get(c.id);
      const items = [...(e?.next.values() ?? [])].filter((x) => x.kind === "entrega");
      const overdue = items.filter((x) => replacementState(x.next, today) === "Vencida");
      const soon = items.filter((x) => replacementState(x.next, today) === "Vence em 15 dias");
      const consent = consents.get(c.id) ?? null;
      const state = !consent ? "Sem termo" : overdue.length ? "Troca vencida" : soon.length ? "Troca em 15 dias" : "Em dia";
      return { c, consent, last: e?.last ?? null, items, overdue, soon, state };
    }) };
  }, [cols.data, data.data, cols.isLoading, data.isLoading, today]);
}

export function FichasTab({ canEdit, onDeliver }: { canEdit: boolean; onDeliver: (collabId: string) => void }) {
  const qc = useQueryClient(); const data = useEpiDeliveries(); const clients = useClientsList(); const works = useEpiWorks();
  const { rows, loading } = useFichas();
  const [text, setText] = useState(""); const [stF, setStF] = useState<string[]>([]);
  const [consentFor, setConsentFor] = useState<any | null>(null);
  const [revoke, setRevoke] = useState<{ id: string; name: string } | null>(null);
  const revokeFn = useServerFn(epiRevokeConsent);
  const [reason, setReason] = useState("");
  const t = text.trim().toLowerCase();
  const shown = rows.filter((r) => (!stF.length || stF.includes(r.state)) && (!t || `${r.c.full_name} ${r.c.registration_number ?? ""}`.toLowerCase().includes(t)));

  async function pdf(r: (typeof rows)[number]) {
    const signed = (data.data?.deliveries ?? []).filter((x) => x.collaborator_id === r.c.id && x.status === "assinada");
    const byId = new Map(signed.map((x) => [x.id, x]));
    const lines = (data.data?.items ?? []).filter((i) => byId.has(i.delivery_id)).map((i) => { const x = byId.get(i.delivery_id)!; const cn = (clients.data ?? []).find((c) => c.id === x.client_id)?.name ?? "—"; const wn = x.work_id ? (works.data ?? []).find((w) => w.id === x.work_id)?.name : null;
      return { signed_at: x.signed_at, number: x.number, kind: x.kind, reason: x.reason, place: wn ? `${cn} / ${wn}` : cn, name: i.name, quantity: Number(i.quantity), unit: i.unit, ca_number: i.ca_number, next_replacement: i.next_replacement, verify_code: x.verify_code }; })
      .sort((a, b) => a.signed_at.localeCompare(b.signed_at));
    await fichaPdf({ collaborator: r.c, consent: r.consent, rows: lines });
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <AlmField label="Busca" id="fi-q"><Input id="fi-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nome ou matrícula" /></AlmField>
      <MultiFilter title="Situação" options={STATES.map((s) => ({ value: s, label: s }))} values={stF} onChange={setStF} />
    </div>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Colaborador", "Matrícula", "Termo", "Última entrega", "Trocas", "Situação", ""].map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{shown.length ? shown.map((r) => <TableRow key={r.c.id}>
        <TableCell className="font-medium">{r.c.full_name}</TableCell><TableCell>{r.c.registration_number ?? "—"}</TableCell>
        <TableCell>{r.consent ? <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" />{d(r.consent.signed_at)}</span> : "—"}</TableCell>
        <TableCell>{r.last ? d(r.last) : "—"}</TableCell>
        <TableCell title={[...r.overdue, ...r.soon].map((x) => `${x.name}: ${d(x.next)}`).join("\n")}>{r.overdue.length ? <span className="font-medium text-destructive">{r.overdue.length} vencida(s)</span> : r.soon.length ? <span className="text-amber-600">{r.soon.length} em 15 dias</span> : r.items.length ? `${r.items.length} item(ns)` : "—"}</TableCell>
        <TableCell>{r.state}</TableCell>
        <TableCell className="whitespace-nowrap text-right">
          {canEdit && <Button size="sm" variant="ghost" onClick={() => onDeliver(r.c.id)}><PackagePlus className="h-4 w-4" />Entregar</Button>}
          {canEdit && !r.consent && <Button size="sm" variant="ghost" onClick={() => setConsentFor(r.c)}><ScanFace className="h-4 w-4" />Termo</Button>}
          {canEdit && r.consent && <Button size="icon" variant="ghost" aria-label="Revogar termo" title="Revogar termo (refazer cadastro facial)" onClick={() => setRevoke({ id: r.consent!.id, name: r.c.full_name })}><UserX className="h-4 w-4" /></Button>}
          <Button size="icon" variant="ghost" aria-label="Ficha em PDF" title="Ficha de EPI em PDF" disabled={!r.last && !r.consent} onClick={() => pdf(r)}><FileDown className="h-4 w-4" /></Button>
        </TableCell></TableRow>)
        : <TableRow><TableCell colSpan={7} className="h-24 text-center text-muted-foreground">{loading ? "Carregando…" : "Nenhum colaborador."}</TableCell></TableRow>}</TableBody></Table></div>

    {consentFor && <ConsentDialog collab={consentFor} onClose={() => setConsentFor(null)} />}
    {revoke && <Dialog open onOpenChange={(o) => !o && setRevoke(null)}><DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Revogar termo de {revoke.name}</DialogTitle><DialogDescription>Os registros já assinados continuam válidos. Para voltar a assinar eletronicamente, o colaborador faz um novo termo (novo cadastro facial).</DialogDescription></DialogHeader>
      <Input placeholder="Motivo (ex.: pedido do colaborador, refazer cadastro facial)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button variant="destructive" disabled={!reason.trim()} onClick={async () => { try { await revokeFn({ data: { id: revoke.id, reason } }); toast.success("Termo revogado"); setRevoke(null); setReason(""); qc.invalidateQueries({ queryKey: ["epi-deliveries"] }); } catch (e) { toast.error((e as Error).message); } }}>Revogar</Button>
    </DialogContent></Dialog>}
  </div>;
}

function ConsentDialog({ collab, onClose }: { collab: { id: string; full_name: string }; onClose: () => void }) {
  const qc = useQueryClient(); const fn = useServerFn(epiSignConsent);
  const [agree, setAgree] = useState(false); const [face, setFace] = useState<FaceResult | null>(null); const [sig, setSig] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try { await fn({ data: { collaboratorId: collab.id, capture: { ...face!, signature: sig!, geo: await getGeo() } } }); toast.success("Termo assinado"); qc.invalidateQueries({ queryKey: ["epi-deliveries"] }); onClose(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={(o) => !o && !busy && onClose()}><DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
    <DialogHeader><DialogTitle>Termo de adesão · {collab.full_name}</DialogTitle><DialogDescription>Entregue o aparelho ao colaborador.</DialogDescription></DialogHeader>
    <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">{EPI_TERM_TEXT}</div>
    <label className="flex items-start gap-2 text-sm"><Checkbox checked={agree} onCheckedChange={(v) => setAgree(!!v)} className="mt-0.5" />Li o termo e concordo com a assinatura eletrônica e com o uso da minha biometria facial.</label>
    {agree && (face ? <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" />Rosto cadastrado.</p> : <FaceCapture title="Cadastro facial" onDone={setFace} />)}
    {agree && face && <SignaturePad onChange={setSig} />}
    <Button disabled={!agree || !face || !sig || busy} onClick={submit}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Assinar termo</Button>
  </DialogContent></Dialog>;
}
