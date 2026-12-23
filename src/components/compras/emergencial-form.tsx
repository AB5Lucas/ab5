import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Paperclip, RefreshCw, TriangleAlert, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/search-select";
import { todayISO, useClientsList } from "@/components/compras/sc-shared";
import { parseBrNumber } from "@/lib/sc-import";
import { brl } from "@/lib/purchase-requests";
import {
  AUTHORIZERS, AUTH_HOW, EMERGENCY_CATEGORIES, EMERGENCY_LIMIT, OTHER, PAYMENTS,
} from "@/lib/emergency-purchases";

export const NF_ACCEPT = "image/*,application/pdf";
/** Mensagem de erro do arquivo, ou null se serve. */
export const nfProblem = (file: File) =>
  !/^image\/|^application\/pdf$/.test(file.type) ? `"${file.name}": envie a nota fiscal em foto ou PDF` : file.size > 20 * 1024 * 1024 ? `"${file.name}" passa de 20 MB` : null;
/** Envia a nota para a pasta da própria pessoa e devolve o caminho. */
export async function uploadNf(uid: string, file: File) {
  const bad = nfProblem(file);
  if (bad) throw new Error(bad);
  const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
  const { error } = await supabase.storage.from("emergency-nf").upload(path, file);
  if (error) throw error;
  return path;
}

/** Sem serviço escolhido, o centro de custo é o rateio geral do cliente (prefixo + 999), como nas Solicitações. */
const RATEIO = "__rateio__";
type Work = { name: string; order_number: string | null };
const workLabel = (w: Work) => {
  const orders = (w.order_number ?? "").split(/[\s/;,]+/).filter(Boolean);
  return orders.length ? `${orders[0]}${orders.length > 1 ? "…" : ""} - ${w.name}` : w.name;
};

const empty = () => ({
  authorizedBy: "", how: "", howOther: "", category: "", categoryOther: "", client: "", work: RATEIO, cc: "",
  date: todayISO(), supplier: "", amount: "", reason: "", payment: "", refund: "",
});
type Form = ReturnType<typeof empty>;
const pick = (v: string, other: string) => (v === OTHER ? other.trim() : v);

function Field({ id, label, optional, hint, children }: { id: string; label: string; optional?: boolean; hint?: string | undefined; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}{optional ? <span className="font-normal text-muted-foreground"> (opcional)</span> : <span className="text-destructive"> *</span>}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Nova compra emergencial, com as perguntas do antigo Forms (nome e código pessoal saem: quem registra é o usuário conectado). */
export function EmergencialForm({ uid, spentIn, onClose }: { uid: string; spentIn: (month: string) => number; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(empty);
  const [files, setFiles] = useState<File[]>([]);
  // Um seletor só: replacing = posição do arquivo a trocar (null = incluir).
  const picker = useRef<HTMLInputElement>(null);
  const replacing = useRef<number | null>(null);
  const choose = (i: number | null) => { replacing.current = i; if (picker.current) { picker.current.multiple = i == null; picker.current.click(); } };
  const picked = (list: File[]) => {
    const ok = list.filter((x) => { const bad = nfProblem(x); if (bad) toast.error(bad); return !bad; });
    if (!ok.length) return;
    const at = replacing.current;
    setFiles((l) => (at == null ? [...l, ...ok] : l.map((x, k) => (k === at ? ok[0]! : x))));
  };
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const amount = parseBrNumber(f.amount);
  const valid = amount != null && Number.isFinite(amount) && amount > 0;
  const clients = useClientsList();
  const client = (clients.data ?? []).find((c) => c.id === f.client);
  const prefix = useQuery({
    queryKey: ["sc-client-prefix", f.client], enabled: !!f.client,
    queryFn: async () => { const { data, error } = await supabase.from("clients").select("cc_prefix").eq("id", f.client).maybeSingle(); if (error) throw error; return data?.cc_prefix ?? null; },
  });
  const works = useQuery({
    queryKey: ["emergency-works", f.client], enabled: !!f.client,
    queryFn: async () => { const { data, error } = await supabase.from("works").select("id, name, cc_suffix, order_number").eq("client_id", f.client).eq("active", true).order("name"); if (error) throw error; return data; },
  });
  const work = (works.data ?? []).find((w) => w.id === f.work);
  const ccOf = (id: string) => {
    const suffix = id === RATEIO ? "999" : (works.data ?? []).find((w) => w.id === id)?.cc_suffix;
    return prefix.data && suffix ? `${prefix.data}${suffix}` : "";
  };
  const after = valid && f.date ? EMERGENCY_LIMIT - spentIn(f.date.slice(0, 7)) - amount : null;

  const save = useMutation({
    mutationFn: async () => {
      if (f.client && (prefix.isLoading || works.isLoading)) throw new Error("Aguarde carregar os centros de custo");
      const row = {
        user_id: uid, authorized_by: f.authorizedBy, authorized_how: pick(f.how, f.howOther), category: pick(f.category, f.categoryOther),
        client_id: f.client || null, work_id: work?.id ?? null, cc_code: f.cc.trim() || ccOf(f.work) || null,
        destination: client?.name ?? "", department: work ? workLabel(work) : "Rateio geral do cliente",
        purchase_date: f.date, supplier: f.supplier.trim(), reason: f.reason.trim(), amount: valid ? Math.round(amount * 100) / 100 : 0, payment: f.payment, refund: f.refund === "sim",
      };
      const miss = [
        !row.authorized_by && "quem autorizou", !row.authorized_how && "como foi autorizada", !row.category && "categoria", !row.destination && "destino",
        !row.purchase_date && "data da compra", !row.supplier && "fornecedor",
        !row.amount && "valor total", !row.reason && "motivo", !row.payment && "forma de pagamento", !f.refund && "reembolso", !files.length && "nota fiscal",
      ].filter(Boolean);
      if (miss.length) throw new Error(`Preencha: ${miss.join(", ")}`);
      if (row.purchase_date > todayISO()) throw new Error("A data da compra não pode ser futura");
      const nf_paths = await Promise.all(files.map((x) => uploadNf(uid, x)));
      const { error } = await supabase.from("emergency_purchases" as never).insert({ ...row, nf_path: nf_paths[0], nf_paths } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Compra emergencial registrada"); qc.invalidateQueries({ queryKey: ["emergency-purchases"] }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const choice = (id: keyof Form, options: string[], placeholder = "Selecione") => (
    <Select value={f[id]} onValueChange={(v) => set({ [id]: v })}>
      <SelectTrigger id={`em-${id}`}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );
  const other = (id: keyof Form, show: boolean) => show && <Input className="mt-1" aria-label="Qual?" placeholder="Qual?" value={f[id]} onChange={(e) => set({ [id]: e.target.value })} />;

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nova compra emergencial</DialogTitle>
          <DialogDescription>Só para material de consumo imediato, em seu nome. Anexe a nota fiscal. Compras fora das regras podem ser recusadas ou bloqueadas.</DialogDescription>
        </DialogHeader>
        <form id="em-form" className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="em-authorizedBy" label="Quem autorizou esta compra?">
              <SearchSelect id="em-authorizedBy" value={f.authorizedBy} onChange={(v) => set({ authorizedBy: v })} options={AUTHORIZERS.map((n) => ({ value: n, label: n }))} />
            </Field>
            <Field id="em-how" label="Como foi autorizada?">{choice("how", AUTH_HOW)}{other("howOther", f.how === OTHER)}</Field>
          </div>
          <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field id="em-category" label="Categoria" hint={EMERGENCY_CATEGORIES.find((c) => c.v === f.category)?.hint ?? "Material usado para atender cliente é sempre OBRA EXTERNA/CLIENTE."}>
                {choice("category", EMERGENCY_CATEGORIES.map((c) => c.v))}{other("categoryOther", f.category === OTHER)}
              </Field>
            </div>
            <Field id="em-client" label="Destino do material">
              <SearchSelect id="em-client" value={f.client} onChange={(v) => set({ client: v, work: RATEIO, cc: "" })} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente"
                options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
            </Field>
            <Field id="em-work" label="Centro de custo">
              <SearchSelect id="em-work" value={f.client ? f.work : ""} disabled={!f.client || works.isLoading} onChange={(v) => set({ work: v, cc: "" })}
                placeholder={f.client ? "Selecione" : "Escolha o destino antes"} searchPlaceholder="Digite o pedido, serviço ou CC"
                options={[{ value: RATEIO, label: "Rateio geral do cliente", hint: ccOf(RATEIO) }, ...(works.data ?? []).map((w) => ({ value: w.id, label: workLabel(w), hint: [w.order_number, ccOf(w.id)].filter(Boolean).join(" ") }))]} />
            </Field>
            <Field id="em-cc" label="CC" optional hint="Preenchido sozinho pelo centro de custo. Digite só para trocar.">
              <Input id="em-cc" className="font-mono" value={f.cc} placeholder={f.client ? ccOf(f.work) || "—" : ""} disabled={!f.client} onChange={(e) => set({ cc: e.target.value.replace(/[^\w]/g, "") })} />
            </Field>
          </div>
          <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
            <Field id="em-date" label="Data da compra"><Input id="em-date" type="date" max={todayISO()} value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
            <Field id="em-supplier" label="Fornecedor"><Input id="em-supplier" value={f.supplier} onChange={(e) => set({ supplier: e.target.value })} /></Field>
            <Field id="em-amount" label="Valor total (R$)" hint="Some só os itens comprados sem Pedido de Compras.">
              <Input id="em-amount" inputMode="decimal" placeholder="0,00" value={f.amount} onChange={(e) => set({ amount: e.target.value })} />
            </Field>
            <Field id="em-payment" label="Forma de pagamento">{choice("payment", PAYMENTS)}</Field>
            {after != null && (
              <p className={`flex items-center gap-2 text-sm sm:col-span-2 ${after < 0 ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                {after < 0 && <TriangleAlert className="h-4 w-4 shrink-0" />}
                {after < 0 ? `Com esta compra, você passa ${brl(-after)} do limite do mês. Dá para registrar mesmo assim.` : `Depois desta compra, sobram ${brl(after)} do limite do mês.`}
              </p>
            )}
            <div className="sm:col-span-2"><Field id="em-reason" label="Motivo da compra"><Textarea id="em-reason" rows={3} value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></Field></div>
            <Field id="em-refund" label="Precisará de reembolso?">
              <Select value={f.refund} onValueChange={(v) => set({ refund: v })}>
                <SelectTrigger id="em-refund"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent><SelectItem value="sim">Sim</SelectItem><SelectItem value="nao">Não</SelectItem></SelectContent>
              </Select>
            </Field>
          </div>
          <div className="space-y-2 border-t pt-4">
            <Label htmlFor="em-nf">Nota fiscal<span className="text-destructive"> *</span></Label>
            {files.length > 0 && (
              <ul className="divide-y rounded-md border">
                {files.map((file, i) => (
                  <li key={i} className="flex items-center gap-1 px-3 py-1 text-sm">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="ml-1 min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
                    <Button type="button" variant="ghost" size="sm" aria-label={`Trocar ${file.name}`} disabled={save.isPending} onClick={() => choose(i)}><RefreshCw className="h-3.5 w-3.5" /> Trocar</Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Remover" aria-label={`Remover ${file.name}`} disabled={save.isPending} onClick={() => setFiles((l) => l.filter((_, k) => k !== i))}><X className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
            <Button id="em-nf" type="button" variant="outline" className="w-full" disabled={save.isPending} onClick={() => choose(null)}><Paperclip className="h-4 w-4" /> {files.length ? "Adicionar mais arquivos" : "Escolher arquivos"}</Button>
            <input ref={picker} type="file" accept={NF_ACCEPT} multiple hidden onChange={(e) => { picked([...(e.target.files ?? [])]); e.target.value = ""; }} />
            <p className="text-xs text-muted-foreground">Foto ou PDF. Dá para escolher mais de um arquivo de uma vez.</p>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="em-form" disabled={save.isPending}>{save.isPending ? "Salvando..." : "Registrar compra"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
