import { toast } from "sonner";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { shiftMonth } from "@/lib/emergency-purchases";

export const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

export function MonthNav({ month, onChange, max }: { month: string; onChange: (m: string) => void; max: string }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Mês anterior" onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
      <span className="w-44 text-center text-base font-medium first-letter:uppercase">{monthName(month)}</span>
      <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Próximo mês" disabled={month >= max} onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  );
}

/** Abre a nota fiscal (link assinado de 2 minutos; a aba abre antes para o navegador não bloquear). */
export function NfLink({ path, label = "Ver nota" }: { path: string; label?: string }) {
  const open = async () => {
    const w = window.open("", "_blank");
    const { data, error } = await supabase.storage.from("emergency-nf").createSignedUrl(path, 120);
    if (error || !data) { w?.close(); toast.error("Não foi possível abrir a nota fiscal"); return; }
    if (w) { w.opener = null; w.location.href = data.signedUrl; } else window.location.href = data.signedUrl;
  };
  return <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void open()}><FileText className="h-3.5 w-3.5" /> {label}</Button>;
}
export const NfLinks = ({ paths }: { paths: string[] }) => <div className="flex flex-col items-start gap-1">{paths.map((p, i) => <NfLink key={p} path={p} label={paths.length > 1 ? `Nota ${i + 1}` : "Ver nota"} />)}</div>;
