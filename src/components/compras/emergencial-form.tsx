import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/search-select";
import { todayISO } from "@/components/compras/sc-shared";
import { parseBrNumber } from "@/lib/sc-import";
import { brl } from "@/lib/purchase-requests";
import {
  AUTHORIZERS, AUTH_HOW, DEPARTMENTS, DESTINATIONS, EMERGENCY_CATEGORIES, EMERGENCY_LIMIT, EXECUTIONS, NF_MISSING, OTHER, PAYMENTS,
} from "@/lib/emergency-purchases";

export const NF_ACCEPT = "image/*,application/pdf";
/** Envia a nota para a pasta da própria pessoa e devolve o caminho. */
export async function uploadNf(uid: string, file: File) {
  if (!/^image\/|^application\/pdf$/.test(file.type)) throw new Error("Envie a nota fiscal em foto ou PDF");
  if (file.size > 20 * 1024 * 1024) throw new Error("O arquivo passa de 20 MB");
  const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
  const { error } = await supabase.storage.from("emergency-nf").upload(path, file);
  if (error) throw error;
  return path;
}

const empty = () => ({
  authorizedBy: "", how: "", howOther: "", category: "", categoryOther: "", destination: "", destinationOther: "", department: "", departmentOther: "",
  execution: "", executionOther: "", date: todayISO(), supplier: "", amount: "", reason: "", payment: "", refund: "", nfWhy: "", nfWhyOther: "",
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
  const [file, setFile] = useState<File | null>(null);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const amount = parseBrNumber(f.amount);
  const valid = amount != null && Number.isFinite(amount) && amount > 0;
  const depts = DEPARTMENTS[f.destination];
  const isTres = f.destination === "TRÊS CORAÇÕES";
  const after = valid && f.date ? EMERGENCY_LIMIT - spentIn(f.date.slice(0, 7)) - amount : null;

  const save = useMutation({
    mutationFn: async () => {
      const department = depts ? pick(f.department, f.departmentOther) : f.department.trim();
      const row = {
        user_id: uid, authorized_by: f.authorizedBy, authorized_how: pick(f.how, f.howOther), category: pick(f.category, f.categoryOther),
        destination: pick(f.destination, f.destinationOther), department: department || null, execution: isTres ? pick(f.execution, f.executionOther) || null : null,
        purchase_date: f.date, supplier: f.supplier.trim(), reason: f.reason.trim(), amount: valid ? Math.round(amount * 100) / 100 : 0, payment: f.payment, refund: f.refund === "sim",
        nf_missing_reason: file ? null : pick(f.nfWhy, f.nfWhyOther) || null,
      };
      const miss = [
        !row.authorized_by && "quem autorizou", !row.authorized_how && "como foi autorizada", !row.category && "categoria", !row.destination && "destino",
        depts && !row.department && "departamento", isTres && !row.execution && "execução", !row.purchase_date && "data da compra", !row.supplier && "fornecedor",
        !row.amount && "valor total", !row.reason && "motivo", !row.payment && "forma de pagamento", !f.refund && "reembolso", !file && !row.nf_missing_reason && "nota fiscal ou o motivo de não anexar",
      ].filter(Boolean);
      if (miss.length) throw new Error(`Preencha: ${miss.join(", ")}`);
      if (row.purchase_date > todayISO()) throw new Error("A data da compra não pode ser futura");
      const nf_path = file ? await uploadNf(uid, file) : null;
      const { error } = await supabase.from("emergency_purchases" as never).insert({ ...row, nf_path } as never);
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
            <Field id="em-destination" label="Destino do material">
              <SearchSelect id="em-destination" value={f.destination} onChange={(v) => set({ destination: v, department: "", departmentOther: "", execution: "", executionOther: "" })} options={DESTINATIONS.map((n) => ({ value: n, label: n }))} />
              {other("destinationOther", f.destination === OTHER)}
            </Field>
            <Field id="em-department" label="Obra ou departamento" optional={!depts} hint={depts ? undefined : "Obra, número do pedido do cliente ou local onde foi usado."}>
              {depts ? choice("department", depts) : <Input id="em-department" value={f.department} onChange={(e) => set({ department: e.target.value })} />}
              {other("departmentOther", !!depts && f.department === OTHER)}
            </Field>
            {isTres && <Field id="em-execution" label="Qual execução?">{choice("execution", EXECUTIONS)}{other("executionOther", f.execution === OTHER)}</Field>}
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
          <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
            <Field id="em-nf" label="Nota fiscal" optional={!!f.nfWhy} hint="Foto ou PDF.">
              <Input id="em-nf" type="file" accept={NF_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
            {!file && <Field id="em-nfWhy" label="Sem a nota agora? Diga o motivo" optional hint="Depois, anexe a nota na sua lista de compras.">{choice("nfWhy", NF_MISSING)}{other("nfWhyOther", f.nfWhy === OTHER)}</Field>}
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
