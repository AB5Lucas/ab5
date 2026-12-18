import { useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Image as ImageIcon, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/search-select";
import { useScUsers } from "@/components/compras/sc-shared";
import { statusClass, statusDot } from "@/lib/purchase-requests";

/** Situação da requisição com as cores da SC equivalente (mesma etiqueta e bolinha das Solicitações de compra). */
const REQ_AS_SC: Record<string, string> = {
  "REQUISIÇÃO ENVIADA": "SOLICITAÇÃO ENVIADA", "EM ATENDIMENTO": "EM ANÁLISE", "AGUARDANDO SC": "APROVAÇÃO PENDENTE",
  "SC GERADA": "COTAR", ATENDIDA: "COMPRA EFETIVADA", CANCELADA: "CANCELADA",
};
export const reqStatusClass = (s: string) => statusClass(REQ_AS_SC[s] ?? s);
export const reqStatusDot = (s: string) => statusDot(REQ_AS_SC[s] ?? s);
export const REQ_DONE = ["ATENDIDA", "SC GERADA", "CANCELADA"];

/** Controle do prazo do almoxarifado como etiqueta (cores do Controle de prazo da SC). */
export const deadlinePill = (s: string) =>
  s === "Atrasada" ? { label: "ATRASADA", cls: "bg-red-200 text-red-950 dark:bg-red-900/60 dark:text-red-100" }
  : s === "Vence hoje" ? { label: "VENCE HOJE", cls: "bg-orange-200 text-orange-950 dark:bg-orange-900/60 dark:text-orange-100" }
  : s === "Vence amanhã" ? { label: "VENCE AMANHÃ", cls: "bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100" }
  : s === "No prazo" ? { label: "DENTRO DO PRAZO", cls: "bg-emerald-100 text-emerald-950 dark:bg-emerald-900/50 dark:text-emerald-100" }
  : { label: "RESPONDIDA", cls: "text-muted-foreground" };

export const RATEIO = "__rateio__";
/** Serviços do cliente e CC como na SC: prefixo do cliente + sufixo do serviço; rateio geral = prefixo + 999. */
export function useClientCc(clientId: string | null | undefined) {
  const prefix = useQuery({ queryKey: ["sc-client-prefix", clientId], enabled: !!clientId,
    queryFn: async () => (await supabase.from("clients").select("cc_prefix").eq("id", clientId!).maybeSingle()).data?.cc_prefix ?? null });
  const works = useQuery({ queryKey: ["sc-works", clientId], enabled: !!clientId,
    queryFn: async () => (await supabase.from("works").select("id, name, cc_suffix, active, order_number").eq("client_id", clientId!).order("name")).data ?? [] });
  const workLabel = (w: { name: string; order_number: string | null }) => {
    const orders = (w.order_number ?? "").split(/[\s/;,]+/).filter(Boolean);
    return orders.length ? `${orders[0]}${orders.length > 1 ? "…" : ""} - ${w.name}` : w.name;
  };
  const workName = useMemo(() => new Map((works.data ?? []).map((w) => [w.id, workLabel(w)])), [works.data]);
  const ccOf = (workId: string | null | undefined) => {
    const p = prefix.data;
    if (!p) return "—";
    if (!workId || workId === RATEIO) return `${p}999`;
    const w = (works.data ?? []).find((x) => x.id === workId);
    return w?.cc_suffix ? `${p}${w.cc_suffix}` : "—";
  };
  const options = [{ value: RATEIO, label: "Rateio geral do cliente" },
    ...(works.data ?? []).filter((w) => w.active).map((w) => ({ value: w.id, label: workLabel(w), hint: [w.order_number, ccOf(w.id)].filter((v) => v && v !== "—").join(" ") }))];
  return { works: works.data ?? [], workName, ccOf, options, workText: (id: string | null | undefined) => (!id || id === RATEIO ? "Rateio geral" : workName.get(id) ?? "—") };
}

/** Foto do item (mesmo bucket da SC: segue para a SC gerada). */
export async function uploadReqPhoto(file: File) {
  const path = `alm/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
  const up = await supabase.storage.from("purchase-photos").upload(path, file);
  if (up.error) throw up.error;
  return path;
}
export async function openReqPhoto(path: string) {
  if (/^https?:\/\//.test(path)) { window.open(path, "_blank", "noopener"); return; }
  const { data, error } = await supabase.storage.from("purchase-photos").createSignedUrl(path, 60);
  if (error || !data) { toast.error(error?.message ?? "Foto indisponível"); return; }
  window.open(data.signedUrl, "_blank", "noopener");
}

/** Botão de foto da linha: câmera para anexar; anexada, abre a foto (com X para tirar quando editável). */
export function PhotoCell({ path, editable, onChange }: { path: string | null; editable: boolean; onChange?: (p: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  if (!path && !editable) return <span className="text-muted-foreground">—</span>;
  return <div className="flex items-center gap-1">
    {path && <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent" title="Ver foto" aria-label="Ver foto" onClick={() => void openReqPhoto(path)}><ImageIcon className="h-4 w-4 text-primary" /></button>}
    {editable && (path
      ? <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent" title="Tirar foto" aria-label="Tirar foto" onClick={() => onChange?.(null)}><X className="h-3.5 w-3.5 text-muted-foreground" /></button>
      : <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent" title="Anexar foto" aria-label="Anexar foto" onClick={() => input.current?.click()}><Camera className="h-4 w-4 text-muted-foreground" /></button>)}
    <input ref={input} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
      try { onChange?.(await uploadReqPhoto(f)); } catch (err) { toast.error((err as Error).message); } }} />
  </div>;
}

/** Observadores em cópia no mesmo visual da SC; fixos (cadeado) = observadores fixos da SC + titular do almoxarifado. */
export function ReqObserversField({ value, onChange, fixed }: { value: string[]; onChange: (v: string[]) => void; fixed: string[] }) {
  const users = useScUsers();
  const name = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const list = [...new Set([...fixed, ...value])];
  const options = (users.data ?? []).filter((u) => u.active !== false && !list.includes(u.id))
    .map((u) => ({ value: u.id, label: u.full_name || u.email || "—", hint: u.full_name ? u.email ?? undefined : undefined }));
  return <div className="space-y-1">
    <Label className="block">Observadores em cópia</Label>
    <div className="flex flex-wrap gap-1.5">{list.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs">
      {name.get(id) ?? "…"}
      {fixed.includes(id) ? <Lock className="h-3 w-3 text-muted-foreground" aria-label="Fixo" />
        : <button type="button" aria-label={`Tirar ${name.get(id) ?? ""}`} onClick={() => onChange(value.filter((x) => x !== id))}><X className="h-3 w-3" /></button>}
    </span>)}</div>
    <SearchSelect value="" onChange={(v) => onChange([...new Set([...value, v])])} options={options} placeholder="+ Incluir observador" searchPlaceholder="Digite o nome" className="h-8 sm:w-72" />
    <p className="text-xs text-muted-foreground">Os observadores recebem a requisição só para acompanhar.</p>
  </div>;
}
