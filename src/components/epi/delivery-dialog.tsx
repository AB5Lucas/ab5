import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Link2, MessageCircle, Plus, Smartphone, Tablet, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/search-select";
import { AlmField, AlmSelect } from "@/components/almoxarifado/fields";
import { useWarehouses } from "@/components/almoxarifado/use-alm";
import { EPI_REASONS, EPI_TERM_TEXT, caExpired } from "@/lib/epi-delivery";
import { epiCreateLink, epiSignPresencial } from "@/lib/epi-delivery.functions";
import { SignFlow } from "./sign-flow";
import { useClientsList } from "@/components/compras/sc-shared";
import { lastAllocation, useAlmItems, useEpiCollaborators, useEpiDeliveries, useEpiWorks, whatsappLink } from "./use-epi";

type Line = { item_id: string; quantity: string };
const today = () => new Date().toISOString().slice(0, 10);

export function DeliveryDialog({ onClose, onSigned, preset }: { onClose: () => void; onSigned: (id: string) => void; preset?: { collaboratorId?: string } }) {
  const qc = useQueryClient();
  const items = useAlmItems(); const cols = useEpiCollaborators(); const whs = useWarehouses(); const data = useEpiDeliveries();
  const signFn = useServerFn(epiSignPresencial); const linkFn = useServerFn(epiCreateLink);
  const [collab, setCollab] = useState(preset?.collaboratorId ?? "");
  const [wh, setWh] = useState("");
  const [client, setClient] = useState(""); const [work, setWork] = useState(""); const [allocHint, setAllocHint] = useState("");
  const clients = useClientsList(); const works = useEpiWorks();
  // cliente e serviço sugeridos pela última alocação do funcionário (pode trocar)
  useEffect(() => {
    if (!collab) return; let live = true; setAllocHint("");
    lastAllocation(collab).then((a) => {
      if (!live || !a) return;
      setWork(a.work_id); if (a.client_id) setClient(a.client_id);
      setAllocHint(`Sugerido pela alocação de ${a.date.slice(8, 10)}/${a.date.slice(5, 7)}/${a.date.slice(0, 4)}.`);
    });
    return () => { live = false; };
  }, [collab]);
  const [kind, setKind] = useState<"entrega" | "devolucao">("entrega");
  const [reason, setReason] = useState<string>("Primeira entrega");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([{ item_id: "", quantity: "1" }]);
  const [step, setStep] = useState<"form" | "sign" | "link">("form");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ url: string; qr: string; number: string } | null>(null);

  const col = (cols.data ?? []).find((c) => c.id === collab);
  const needsConsent = !(data.data?.consents ?? []).some((c) => c.collaborator_id === collab && !c.revoked_at);
  const catalog = (items.data ?? []).filter((i) => i.active);
  const byId = new Map(catalog.map((i) => [i.id, i]));
  const warnings = lines.flatMap((l) => { const i = byId.get(l.item_id); if (!i || kind !== "entrega" || !i.is_epi) return []; return !i.ca_number ? [`${i.name}: sem CA`] : caExpired(i.ca_valid_until, today()) ? [`${i.name}: CA vencido`] : []; });
  const workOptions = (works.data ?? []).filter((w) => (!client || w.client_id === client) && (w.active || w.is_stock || w.id === work));
  const valid = collab && client && reason && lines.some((l) => l.item_id && Number(l.quantity.replace(",", ".")) > 0) && !warnings.length;
  const payload = () => ({ collaboratorId: collab, clientId: client, workId: work || null, warehouseId: wh || null, kind, reason, notes, items: lines.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id, quantity: Number(l.quantity.replace(",", ".")) })) });
  const whOptions = (whs.data ?? []).filter((w) => w.active);

  const summary = <div className="rounded-md border p-3 text-sm">
    <p className="font-medium">{col?.full_name}</p>
    <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{lines.filter((l) => l.item_id).map((l, k) => { const i = byId.get(l.item_id); return <li key={k}>{l.quantity} {i?.unit} · {i?.name}{i?.ca_number ? ` · CA ${i.ca_number}` : ""}</li>; })}</ul>
  </div>;

  async function sign(p: { consent: any; capture: any }) {
    setBusy(true);
    try {
      const r = await signFn({ data: { delivery: payload(), consent: p.consent, capture: p.capture } });
      toast.success(`${r.number} assinada${r.tsa ? " e carimbada" : ""}`);
      await qc.invalidateQueries({ queryKey: ["epi-deliveries"] });
      onSigned(r.id);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function makeLink() {
    setBusy(true);
    try {
      const r = await linkFn({ data: { delivery: payload() } });
      const url = `${window.location.origin}/epi/assinar/${r.token}`;
      setLink({ url, number: r.number, qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }) });
      setStep("link"); qc.invalidateQueries({ queryKey: ["epi-deliveries"] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
    <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>{kind === "entrega" ? "Nova entrega de EPI" : "Devolução de EPI"}</DialogTitle>
        <DialogDescription>{step === "form" ? "O número (EPI-…) é gerado ao assinar." : step === "sign" ? "Entregue o aparelho ao colaborador para a prova de vida e a assinatura." : "Envie o link ao colaborador. Ele vale por 72 horas e só pode ser usado uma vez."}</DialogDescription></DialogHeader>

      {step === "form" && <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <AlmField label="Colaborador"><SearchSelect value={collab} onChange={setCollab} placeholder="Escolha o colaborador" searchPlaceholder="Nome ou matrícula"
            options={(cols.data ?? []).filter((c) => c.status === "active" || c.id === collab).map((c) => ({ value: c.id, label: c.full_name, hint: c.registration_number ?? undefined }))} /></AlmField>
          <AlmField label="Almoxarifado (saída)"><SearchSelect value={wh} onChange={(v) => { setWh(v); const w = whOptions.find((x) => x.id === v); if (w?.client_id && !client) setClient(w.client_id); }} placeholder="Opcional" options={whOptions.map((w) => ({ value: w.id, label: w.name }))} /></AlmField>
          <AlmField label="Cliente"><SearchSelect value={client} onChange={(v) => { setClient(v); if (work && (works.data ?? []).find((w) => w.id === work)?.client_id !== v) setWork(""); }} placeholder="Escolha o cliente" options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} /></AlmField>
          <AlmField label="Serviço"><SearchSelect value={work} onChange={(v) => { setWork(v); const w = (works.data ?? []).find((x) => x.id === v); if (w?.client_id) setClient(w.client_id); }} placeholder="Opcional (ex.: admissão)"
            options={workOptions.map((w) => ({ value: w.id, label: w.is_stock ? `${w.name} (almoxarifado)` : w.name, hint: w.code ?? undefined }))} /></AlmField>
          <AlmField label="Tipo" id="epi-kind"><AlmSelect id="epi-kind" value={kind === "entrega" ? "Entrega" : "Devolução"} options={["Entrega", "Devolução"]} onChange={(v) => { const k = v === "Entrega" ? "entrega" : "devolucao"; setKind(k); setReason(k === "entrega" ? "Primeira entrega" : "Devolução"); }} /></AlmField>
          <AlmField label="Motivo" id="epi-reason"><AlmSelect id="epi-reason" value={reason} onChange={setReason} options={kind === "entrega" ? EPI_REASONS.filter((r) => r !== "Devolução") : ["Devolução", "Desligamento", "Troca (devolvendo o usado)"]} /></AlmField>
        </div>
        {allocHint && <p className="text-xs text-muted-foreground">Cliente e serviço: {allocHint}</p>}
        {collab && <p className={`text-xs ${needsConsent ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>{needsConsent ? "Este colaborador ainda não tem termo de adesão: ele assinará o termo e fará o cadastro facial antes da entrega." : "Termo de adesão ativo: o rosto será conferido com o cadastro."}</p>}
        <div className="space-y-2">
          <p className="text-sm font-medium">Itens</p>
          {lines.map((l, k) => <div key={k} className="flex items-end gap-2">
            <div className="flex-1"><SearchSelect value={l.item_id} onChange={(v) => setLines(lines.map((x, j) => j === k ? { ...x, item_id: v } : x))} placeholder="Escolha o item do catálogo"
              options={catalog.filter((i) => kind === "devolucao" || i.is_epi).map((i) => ({ value: i.id, label: i.name, hint: [i.ca_number && `CA ${i.ca_number}`, i.unit].filter(Boolean).join(" · ") }))} /></div>
            <Input className="w-20" inputMode="decimal" value={l.quantity} aria-label="Quantidade" onChange={(e) => setLines(lines.map((x, j) => j === k ? { ...x, quantity: e.target.value } : x))} />
            <Button size="icon" variant="ghost" aria-label="Remover item" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== k))}><Trash2 className="h-4 w-4" /></Button>
          </div>)}
          <Button size="sm" variant="outline" onClick={() => setLines([...lines, { item_id: "", quantity: "1" }])}><Plus className="h-4 w-4" />Incluir item</Button>
          {!catalog.some((i) => i.is_epi) && <p className="text-xs text-muted-foreground">Cadastre os EPIs (com CA) na aba Catálogo.</p>}
          {warnings.map((w) => <p key={w} className="text-xs font-medium text-destructive">{w} — atualize o catálogo; EPI sem CA válido não pode ser entregue.</p>)}
        </div>
        <AlmField label="Observações" id="epi-notes"><Textarea id="epi-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></AlmField>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button disabled={!valid} onClick={() => setStep("sign")}><Tablet className="h-4 w-4" />Assinar agora neste aparelho</Button>
          <Button variant="outline" disabled={!valid || busy} onClick={makeLink}><Smartphone className="h-4 w-4" />Enviar link para o celular</Button>
        </div>
      </div>}

      {step === "sign" && <div className="space-y-3">
        <SignFlow needsConsent={needsConsent} termText={EPI_TERM_TEXT} kind={kind} summary={summary} busy={busy} onSubmit={sign} />
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setStep("form")}>Voltar</Button>
      </div>}

      {step === "link" && link && <div className="space-y-3 text-center">
        <p className="text-sm">Entrega <b>{link.number}</b> aguardando a assinatura de <b>{col?.full_name}</b>.</p>
        <img src={link.qr} alt="QR Code do link de assinatura" className="mx-auto h-48 w-48" />
        <div className="flex gap-2"><Input readOnly value={link.url} onFocus={(e) => e.target.select()} />
          <Button variant="outline" size="icon" aria-label="Copiar link" onClick={() => { navigator.clipboard.writeText(link.url); toast.success("Link copiado"); }}><Copy className="h-4 w-4" /></Button></div>
        <Button className="w-full" asChild><a href={whatsappLink(col?.phone, `Olá, ${col?.full_name?.split(" ")[0]}! Assine o recebimento dos seus EPIs (${link.number}) pelo link: ${link.url}`)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />Enviar pelo WhatsApp</a></Button>
        <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground"><Link2 className="h-3 w-3" />O link aparece só agora. Se perder, cancele a entrega pendente e gere outra.</p>
        <Button variant="ghost" onClick={onClose}>Fechar</Button>
      </div>}
    </DialogContent>
  </Dialog>;
}
