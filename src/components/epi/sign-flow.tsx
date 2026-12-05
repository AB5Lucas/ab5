import { useState, type ReactNode } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FaceCapture, type FaceResult } from "./face-capture";
import { SignaturePad, getGeo } from "./signature-pad";
import type { EpiCapture } from "@/lib/epi-delivery.functions";

export const RECEIPT_DECLARATION = {
  entrega: "Declaro que recebi gratuitamente os EPIs acima, em perfeito estado, e que fui orientado(a) sobre o uso correto, a guarda e a conservação, comprometendo-me a usá-los conforme a NR-6.",
  devolucao: "Declaro que devolvi os EPIs acima ao almoxarifado da AB5.",
} as const;

/**
 * Passo a passo de assinatura (aparelho do almoxarifado ou celular do colaborador):
 * termo de adesão (se ainda não houver) → prova de vida + assinatura da entrega.
 */
export function SignFlow({ needsConsent, termText, kind, summary, onSubmit, busy }: {
  needsConsent: boolean; termText: string; kind: "entrega" | "devolucao"; summary: ReactNode; busy: boolean;
  onSubmit: (p: { consent: EpiCapture | null; capture: EpiCapture }) => void;
}) {
  const [agree, setAgree] = useState(false);
  const [consentFace, setConsentFace] = useState<FaceResult | null>(null);
  const [consentSig, setConsentSig] = useState<string | null>(null);
  const [consentDone, setConsentDone] = useState(!needsConsent);
  const [face, setFace] = useState<FaceResult | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const [ack, setAck] = useState(false);

  if (!consentDone) return <div className="space-y-4">
    <div><h3 className="font-display text-base font-semibold">1. Termo de adesão</h3>
      <p className="text-xs text-muted-foreground">Feito uma vez por colaborador. Cadastra o rosto que será conferido nas próximas entregas.</p></div>
    <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">{termText}</div>
    <label className="flex items-start gap-2 text-sm"><Checkbox checked={agree} onCheckedChange={(v) => setAgree(!!v)} className="mt-0.5" />Li o termo e concordo com a assinatura eletrônica e com o uso da minha biometria facial.</label>
    {agree && (consentFace ? <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />Rosto cadastrado.</p>
      : <FaceCapture title="Cadastro facial" onDone={setConsentFace} />)}
    {agree && consentFace && <div className="space-y-1"><p className="text-sm font-medium">Assinatura do termo</p><SignaturePad onChange={setConsentSig} /></div>}
    <Button className="w-full" disabled={!agree || !consentFace || !consentSig} onClick={() => setConsentDone(true)}>Assinar termo e continuar</Button>
  </div>;

  const submit = async () => {
    const geo = await getGeo();
    const consent: EpiCapture | null = needsConsent && consentFace && consentSig ? { ...consentFace, signature: consentSig, geo } : null;
    const f = consent ? { frames: [], descriptors: [], liveness: consent.liveness } : face!;
    onSubmit({ consent, capture: { ...f, signature: sig!, geo } });
  };

  return <div className="space-y-4">
    <div><h3 className="font-display text-base font-semibold">{needsConsent ? "2. " : ""}{kind === "entrega" ? "Recebimento dos EPIs" : "Devolução dos EPIs"}</h3></div>
    {summary}
    {needsConsent ? <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />Identidade confirmada no termo desta mesma sessão.</p>
      : face ? <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />Prova de vida concluída.</p>
      : <FaceCapture onDone={setFace} />}
    {(needsConsent || face) && <>
      <div className="space-y-1"><p className="text-sm font-medium">Assinatura</p><SignaturePad onChange={setSig} /></div>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={ack} onCheckedChange={(v) => setAck(!!v)} className="mt-0.5" />{RECEIPT_DECLARATION[kind]}</label>
      <Button className="w-full" disabled={!sig || !ack || busy} onClick={submit}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Assinar {kind === "entrega" ? "recebimento" : "devolução"}</Button>
    </>}
  </div>;
}
