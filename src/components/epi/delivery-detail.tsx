import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, FileDown, Loader2, MessageCircle, ShieldCheck, ShieldAlert, Stamp, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useWarehouses } from "@/components/almoxarifado/use-alm";
import { useScUsers } from "@/components/compras/sc-shared";
import { epiCancelPending, epiRetryStamp } from "@/lib/epi-delivery.functions";
import { deliveryPdf, verifyUrl } from "@/lib/epi-pdf";
import { evidenceUrl, urlToDataUrl, whatsappLink } from "./use-epi";

const sb = supabase as any;
const dt = (s: string | null) => s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
const d = (s: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—";
export const statusBadge = (s: string) => s === "assinada" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : s === "pendente" ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" : "bg-muted text-muted-foreground line-through";

export function DeliveryDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const whs = useWarehouses(); const users = useScUsers();
  const cancelFn = useServerFn(epiCancelPending); const stampFn = useServerFn(epiRetryStamp);
  const [cancelReason, setCancelReason] = useState(""); const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["epi-delivery", id], queryFn: async () => {
    const del = (await sb.from("epi_deliveries").select("*").eq("id", id).maybeSingle()).data;
    const [items, col, ev, consent, cli, work] = await Promise.all([
      sb.from("epi_delivery_items").select("*").eq("delivery_id", id).order("name"),
      sb.from("collaborators").select("full_name, cpf, registration_number, phone").eq("id", del.collaborator_id).maybeSingle(),
      sb.from("epi_events").select("*").eq("delivery_id", id).order("at"),
      del.consent_id ? sb.from("epi_consents").select("doc_hash, verify_code").eq("id", del.consent_id).maybeSingle() : Promise.resolve({ data: null }),
      sb.from("clients").select("name").eq("id", del.client_id).maybeSingle(),
      del.work_id ? sb.from("works").select("code, name").eq("id", del.work_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    return { del, items: items.data ?? [], col: col.data, events: ev.data ?? [], consent: consent.data, client: cli.data?.name ?? null, work: work.data ? [work.data.code, work.data.name].filter(Boolean).join(" · ") : null };
  } });
  const [imgs, setImgs] = useState<{ kind: string; url: string }[]>([]);
  useEffect(() => {
    const ev = (q.data?.del?.evidence ?? []) as { kind: string; path: string }[];
    Promise.all(ev.map(async (e) => ({ kind: e.kind, url: (await evidenceUrl(e.path)) ?? "" }))).then((r) => setImgs(r.filter((x) => x.url)));
  }, [q.data?.del?.evidence]);

  const x = q.data;
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const whName = new Map((whs.data ?? []).map((w) => [w.id, w.name]));

  async function pdf() {
    if (!x) return;
    setBusy(true);
    try {
      const sig = imgs.find((i) => i.kind === "assinatura"); const selfie = imgs.find((i) => i.kind.startsWith("selfie"));
      await deliveryPdf({ ...x.del, warehouse: x.del.warehouse_id ? whName.get(x.del.warehouse_id) ?? null : null, operator: names.get(x.del.operator_id) ?? null, client: x.client, work: x.work,
        collaborator: x.col, items: x.items, signature: sig ? await urlToDataUrl(sig.url) : null, selfie: selfie ? await urlToDataUrl(selfie.url) : null, consentHash: x.consent?.doc_hash ?? null });
    } finally { setBusy(false); }
  }
  async function cancel() {
    setBusy(true);
    try { await cancelFn({ data: { id, reason: cancelReason } }); toast.success("Entrega cancelada"); qc.invalidateQueries({ queryKey: ["epi-deliveries"] }); q.refetch(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function restamp() {
    setBusy(true);
    try { const r = await stampFn({ data: { id, table: "epi_deliveries" } }); if (r.ok) toast.success("Carimbo de tempo registrado"); else toast.error("Os serviços de carimbo não responderam; tente mais tarde"); q.refetch(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={(o) => !o && onClose()}>
    <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
      {!x ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div> : <>
        <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">{x.del.number}<Badge className={statusBadge(x.del.status)}>{x.del.status}</Badge></DialogTitle>
          <DialogDescription>{x.del.kind === "entrega" ? "Entrega" : "Devolução"} · {x.del.reason} · {x.col?.full_name}</DialogDescription></DialogHeader>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <p><span className="text-muted-foreground">Assinada em:</span> {dt(x.del.signed_at)}</p>
          <p><span className="text-muted-foreground">Modo:</span> {x.del.mode === "link" ? "Link no celular" : "Presencial"}</p>
          <p><span className="text-muted-foreground">Cliente:</span> {x.client ?? "—"}</p>
          <p><span className="text-muted-foreground">Serviço:</span> {x.work ?? "—"}</p>
          <p><span className="text-muted-foreground">Almoxarifado:</span> {x.del.warehouse_id ? whName.get(x.del.warehouse_id) : "—"}</p>
          <p><span className="text-muted-foreground">Responsável:</span> {names.get(x.del.operator_id) ?? "—"}</p>
          {x.del.notes && <p className="sm:col-span-2"><span className="text-muted-foreground">Observações:</span> {x.del.notes}</p>}
          {x.del.status === "cancelada" && <p className="sm:col-span-2 text-destructive">Cancelada: {x.del.cancel_reason}</p>}
        </div>
        <div className="panel overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="p-2">Item</th><th className="p-2">Qtd.</th><th className="p-2">CA</th><th className="p-2">Validade CA</th><th className="p-2">Próxima troca</th></tr></thead>
          <tbody>{x.items.map((i: any) => <tr key={i.id} className="border-t"><td className="p-2">{i.name}</td><td className="p-2">{i.quantity} {i.unit}</td><td className="p-2">{i.ca_number ?? "—"}</td><td className="p-2">{d(i.ca_valid_until)}</td><td className="p-2">{d(i.next_replacement)}</td></tr>)}</tbody></table></div>

        {x.del.status === "assinada" && <>
          <div className="flex flex-wrap gap-2">{imgs.map((i) => <figure key={i.url} className="space-y-1"><img src={i.url} alt={i.kind} className={`h-24 rounded border object-cover ${i.kind === "assinatura" ? "w-48 bg-white" : "w-32"}`} /><figcaption className="text-[11px] text-muted-foreground">{i.kind === "assinatura" ? "Assinatura" : i.kind === "selfie_termo" ? "Prova de vida (termo)" : "Prova de vida"}</figcaption></figure>)}</div>
          <div className="space-y-1 rounded-md border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed">
            <p>Prova de vida: {(x.del.liveness?.challenges ?? []).join(", ")} · distância facial {x.del.face_distance}</p>
            <p className="break-all">SHA-256: {x.del.doc_hash}</p>
            <p>Carimbo de tempo: {x.del.tsa ? `${dt(x.del.tsa.gen_time)} · ${x.del.tsa.url}` : "pendente"}</p>
            <p>IP: {x.del.ip ?? "—"} · Local: {x.del.geo ? `${x.del.geo.lat.toFixed(5)}, ${x.del.geo.lon.toFixed(5)}` : "não informado"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={pdf} disabled={busy}><FileDown className="h-4 w-4" />Comprovante PDF</Button>
            <Button variant="outline" asChild><a href={verifyUrl(x.del.verify_code)} target="_blank" rel="noreferrer"><ShieldCheck className="h-4 w-4" />Conferir</a></Button>
            <Button variant="outline" asChild><a href={whatsappLink(x.col?.phone, `Comprovante do seu EPI ${x.del.number}: ${verifyUrl(x.del.verify_code)}`)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />Enviar cópia</a></Button>
            {!x.del.tsa && <Button variant="outline" onClick={restamp} disabled={busy}><Stamp className="h-4 w-4" />Carimbar agora</Button>}
          </div>
        </>}

        {x.del.status === "pendente" && <div className="space-y-2 rounded-md border p-3">
          <p className="flex items-center gap-2 text-sm"><ShieldAlert className="h-4 w-4 text-amber-600" />Aguardando assinatura pelo link (vence em {dt(x.del.token_expires_at)}).</p>
          <div className="flex gap-2"><Input placeholder="Motivo do cancelamento" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            <Button variant="destructive" disabled={!cancelReason.trim() || busy} onClick={cancel}><XCircle className="h-4 w-4" />Cancelar</Button></div>
        </div>}

        <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">Histórico</summary>
          <ul className="mt-2 space-y-1">{x.events.map((e: any) => <li key={e.id}>{dt(e.at)} · {e.action.replaceAll("_", " ")}{e.actor_id ? ` · ${names.get(e.actor_id) ?? ""}` : ""}{e.data?.distance != null ? ` · distância ${e.data.distance}` : ""}{e.data?.reason ? ` · ${e.data.reason}` : ""}</li>)}</ul></details>
        <a className="inline-flex items-center gap-1 text-xs text-muted-foreground underline" href={verifyUrl(x.del.verify_code ?? "")} hidden={!x.del.verify_code} target="_blank" rel="noreferrer"><ExternalLink className="h-3 w-3" />{x.del.verify_code}</a>
      </>}
    </DialogContent>
  </Dialog>;
}
